"use strict";

const workbenchSync = (() => {
  const loopback = ["127.0.0.1", "localhost"];
  const phone = !loopback.includes(location.hostname) || new URLSearchParams(location.search).has("mobile-preview");
  const organizerDefaults = () => ({plans: [], habits: [], knowledge: [], academics: []});
  const empty = () => ({version: 2, revision: 0,
    profile: {name: "", stage: "", intro: "", achievements: "", journey: "", ideas: ""},
    deadlines: [], entries: [], studio: {room: "", theme: "dusk", goals: [], sessions: [], projects: [], ...organizerDefaults()},
    reader: {groups: [], papers: [], cards: []}});
  const missing = Symbol("missing");
  const encoder = new TextEncoder();
  const aad = encoder.encode("workbench-snapshot-v1");
  let opened;
  let options;
  let paired;
  let running = false;
  let scheduled;
  let pendingConflict;
  let pairingFragment = "";
  let desktopPairing;
  let retryDelay = 2_000;

  function retryable(message) {
    const error = new Error(message);
    error.retry = true;
    return error;
  }

  function database() {
    opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("pixel-workbench", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("workbench");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error("浏览器无法打开本机存储。"));
    });
    return opened;
  }

  async function storage(key, update) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("workbench", update ? "readwrite" : "readonly");
      const store = tx.objectStore("workbench");
      const request = store.get(key);
      let result;
      let failure;
      request.onsuccess = () => {
        try {
          result = update ? update(request.result) : request.result;
          if (update) store.put(result, key);
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure || new Error("本机存储失败，请检查剩余空间。"));
    });
  }

  async function localApi(path, data) {
    if (path === "state") {
      if (data === undefined) return await storage("phone-state") || empty();
      return storage("phone-state", (saved = empty()) => {
        if (data.revision !== saved.revision) throw new Error("另一个窗口已有新修改。请刷新后再保存。");
        const studio = {...organizerDefaults(), ...data.studio};
        if (!workbenchOrganizer.validSubtasks(data.deadlines)) throw new Error("DDL 子项目的数据格式有误。");
        if (!workbenchOrganizer.validCollections(studio)) throw new Error("计划、打卡或知识库的数据格式有误。");
        if (!academicRules.valid(studio.academics)) throw new Error("推免与综测的数据格式有误。");
        return {...data, studio, revision: saved.revision + 1};
      });
    }
    if (path === "focus-session") {
      return storage("phone-state", (saved = empty()) => saved.studio.sessions.some((item) => item.id === data.id)
        ? saved : {...saved, revision: saved.revision + 1,
          studio: {...saved.studio, sessions: [...saved.studio.sessions, data]}});
    }
    throw new Error("这个功能在电脑端使用。");
  }

  function same(a, b) {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => same(item, b[i]));
    if (!isRecord(a) || !isRecord(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key]));
  }

  function isRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value);
  }

  function content(state) {
    const {revision, ...data} = state;
    data.reader ??= {groups: [], papers: [], cards: []};
    data.studio = {...organizerDefaults(), ...data.studio};
    const projects = data.studio.projects;
    const months = new Map(projects.filter((item) => item.month).map((item) => [item.id, "campus-month-" + item.month]));
    if ([...months].some(([id, canonical]) => id !== canonical)) {
      const relink = (item) => months.has(item.project) ? {...item, project: months.get(item.project)} : item;
      const plans = data.studio.plans.map((plan) => plan.source?.type === "project" && months.has(plan.source.id)
        ? {...plan, source: {...plan.source, id: months.get(plan.source.id)}} : plan);
      return {...data, entries: data.entries.map(relink), deadlines: data.deadlines.map(relink),
        studio: {...data.studio, plans, projects: projects.map((item) => months.has(item.id) ? {...item, id: months.get(item.id)} : item)}};
    }
    return data;
  }

  function merge(base, local, remote, prefer) {
    const conflicts = [];
    const entityPaths = new Set(["deadlines", "entries", "studio.goals", "studio.sessions", "studio.projects",
      "studio.plans", "studio.habits", "studio.knowledge", "studio.academics", "reader.groups", "reader.papers", "reader.cards"]);

    function value(old, here, there, path) {
      if (same(here, there)) return here;
      if (same(old, here)) return there;
      if (same(old, there)) return here;
      const checklist = path.length === 4 && path[0] === "deadlines" && path[3] === "subtasks";
      if (entityPaths.has(path.join(".")) || checklist) {
        const index = (list) => Object.fromEntries((Array.isArray(list) ? list : []).map((item) => [item.id, item]));
        const joined = value(index(old), index(here), index(there), [...path, "记录"]);
        return Object.values(joined);
      }
      if ((old === missing || isRecord(old)) && isRecord(here) && isRecord(there)) {
        const original = old === missing ? {} : old;
        const keys = new Set([...Object.keys(here), ...Object.keys(there)]);
        const at = (source, key) => Object.hasOwn(source, key) ? source[key] : missing;
        return Object.fromEntries([...keys].map((key) => [key,
          value(at(original, key), at(here, key), at(there, key), [...path, key])])
          .filter(([, item]) => item !== missing));
      }
      const saved = (item) => item === missing ? null : item;
      conflicts.push({path, local: saved(here), remote: saved(there)});
      return prefer === "remote" ? there : here;
    }

    return {merged: value(base, local, remote, []), conflicts};
  }

  function base64(bytes) {
    let binary = "";
    for (let index = 0; index < bytes.length; index += 16_384) {
      binary += String.fromCharCode(...bytes.subarray(index, index + 16_384));
    }
    return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  }

  function unbase64(text) {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  async function secretMaterial(key) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error("请粘贴电脑提供的完整配对密钥。");
    const bytes = unbase64(key);
    if (bytes.length !== 32 || base64(bytes) !== key) throw new Error("配对密钥格式不正确。");
    const prefix = encoder.encode("workbench-relay-v1:");
    const authentication = new Uint8Array(prefix.length + bytes.length);
    authentication.set(prefix);
    authentication.set(bytes, prefix.length);
    const [digest, cipher] = await Promise.all([
      crypto.subtle.digest("SHA-256", authentication),
      crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]),
    ]);
    return {auth: base64(new Uint8Array(digest)), cipher};
  }

  function relayOrigin(raw) {
    const url = new URL(raw.trim());
    if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback.includes(url.hostname)))
        || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error("请填写工作台的 HTTPS 同步地址。");
    }
    if (phone && url.origin !== location.origin) throw new Error("请打开这台电脑提供的手机版地址再配对。");
    return url.origin;
  }

  async function relay(pair, secret, data) {
    const headers = {Authorization: "Bearer " + secret.auth};
    const init = {headers, cache: "no-store", signal: AbortSignal.timeout(10_000)};
    if (data) {
      init.method = "PUT";
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(data);
    }
    const endpoint = !phone && desktopPairing?.origin === pair.origin ? "/api/sync-relay" : pair.origin + "/sync/snapshot";
    let response;
    try {
      response = await fetch(endpoint, init);
    } catch (error) {
      if (error.name !== "TypeError" && error.name !== "TimeoutError") throw error;
      throw retryable(navigator.onLine
        ? "当前网络连不上加密中转。资料已保存在这台设备，稍后会自动重试。"
        : "当前设备没有联网。资料已保存在本机，联网后会自动同步。");
    }
    if (response.status === 409) throw retryable("另一台设备刚刚同步过，稍后会重试。");
    if (response.status === 401) throw new Error("中转服务不接受这组密钥，请检查配对地址和密钥。");
    if (response.status === 413) throw new Error("同步数据超过容量。资料已经保存在当前设备。");
    if (response.status === 429 || response.status >= 500) {
      throw retryable("加密中转暂未响应。资料已保存在这台设备，稍后会自动重试。");
    }
    if (!response.ok) throw new Error("加密中转拒绝了请求（" + response.status + "）。资料仍保存在本机。");
    return response.json();
  }

  async function decrypt(secret, item) {
    if (item.revision === 0) return content(empty());
    const raw = await crypto.subtle.decrypt({name: "AES-GCM", iv: unbase64(item.iv), additionalData: aad},
      secret.cipher, unbase64(item.ciphertext));
    const snapshot = JSON.parse(new TextDecoder().decode(raw));
    if (snapshot.version !== 2 || !isRecord(snapshot.profile) || !Array.isArray(snapshot.deadlines)
        || !Array.isArray(snapshot.entries) || !isRecord(snapshot.studio) || !Array.isArray(snapshot.studio.projects)) {
      throw new Error("云端数据版本无法识别。");
    }
    return content(snapshot);
  }

  async function encrypt(secret, snapshot, revision) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const raw = await crypto.subtle.encrypt({name: "AES-GCM", iv, additionalData: aad},
      secret.cipher, encoder.encode(JSON.stringify(snapshot)));
    return {revision, iv: base64(iv), ciphertext: base64(new Uint8Array(raw))};
  }

  async function writePair(next) {
    await storage("pair", () => next);
    paired = next;
  }

  function setStatus(text) {
    document.querySelector("#sync-status").textContent = text;
    const footer = document.querySelector("#sync-footer");
    footer.hidden = !phone && !paired;
    footer.textContent = text;
  }

  function describeConflicts(conflicts) {
    const section = document.querySelector("#sync-conflicts");
    const list = document.querySelector("#sync-conflict-list");
    list.replaceChildren();
    section.hidden = !conflicts.length;
    for (const conflict of conflicts.slice(0, 8)) {
      const item = document.createElement("details");
      const label = document.createElement("summary");
      label.textContent = "第 " + (list.children.length + 1) + " 处修改";
      item.append(label);
      const excerpt = (value) => value === null ? "空白或已删除" : typeof value === "string" ? value : JSON.stringify(value, null, 2);
      for (const [name, value] of [["这台设备", conflict.local], ["云端", conflict.remote]]) {
        const side = document.createElement("pre");
        side.textContent = name + "\n" + excerpt(value).slice(0, 1800);
        item.append(side);
      }
      list.append(item);
    }
  }

  async function applyJournal(preference) {
    const journal = paired.journal;
    const latest = await options.read();
    const plan = merge(journal.before, content(latest), journal.target, preference);
    if (plan.conflicts.length && !preference) {
      pendingConflict = {stage: "local", revision: latest.revision};
      describeConflicts(plan.conflicts);
      setStatus("同步期间这台设备有新修改。请核对冲突后继续。");
      return false;
    }
    const saved = same(plan.merged, content(latest)) ? latest
      : await options.write({...plan.merged, revision: latest.revision});
    await writePair({...paired, base: journal.remote, journal: null});
    options.changed(saved);
    return true;
  }

  async function sync(preference, manual) {
    if (!(paired && options) || running) return;
    if (options.busy()) {
      if (manual) setStatus("这台设备正在编辑，保存后会继续同步。");
      schedule(3_000);
      return;
    }
    if (!manual && pendingConflict) return;
    running = true;
    const priorConflict = pendingConflict;
    if (manual) setStatus("正在同步…");
    try {
      if (paired.journal) {
        const local = await options.read();
        const resolution = priorConflict?.stage === "local" && priorConflict.revision === local.revision ? preference : undefined;
        if (!await applyJournal(resolution)) return;
      }

      const secret = await secretMaterial(paired.key);
      const head = await relay(paired, secret);
      const remote = await decrypt(secret, head);
      if (options.busy()) {
        schedule(3_000);
        return;
      }
      const local = await options.read();
      const localData = content(local);
      const resolution = priorConflict?.stage === "merge" && priorConflict.revision === local.revision
        && priorConflict.cloudRevision === head.revision ? preference : undefined;
      const plan = merge(content(paired.base || empty()), localData, remote, resolution);
      if (plan.conflicts.length && !resolution) {
        pendingConflict = {stage: "merge", revision: local.revision, cloudRevision: head.revision};
        describeConflicts(plan.conflicts);
        setStatus("检测到 " + plan.conflicts.length + " 处两端不同的修改。两边的记录都已保留。");
        return;
      }
      pendingConflict = null;
      describeConflicts([]);
      if (!same(plan.merged, localData)) {
        await writePair({...paired, journal: {before: localData, target: plan.merged, remote}});
        if (!await applyJournal()) return;
      } else if (!same(paired.base, remote)) {
        await writePair({...paired, base: remote});
      }
      if (!same(plan.merged, remote)) {
        if (options.busy()) {
          schedule(3_000);
          return;
        }
        await relay(paired, secret, await encrypt(secret, plan.merged, head.revision));
        await writePair({...paired, base: plan.merged});
      }
      const now = new Date();
      retryDelay = 2_000;
      setStatus("已同步 · " + now.toLocaleTimeString("zh-CN", {hour: "2-digit", minute: "2-digit"}));
    } catch (error) {
      setStatus(error.retry ? error.message : error instanceof TypeError || error.name === "TimeoutError"
        ? "暂未连上中转服务。当前设备的修改已保存。" : error.message || "同步未完成，资料已保存在当前设备。");
      if (error.retry) {
        schedule(retryDelay);
        retryDelay = Math.min(retryDelay * 2, 60_000);
      }
    } finally {
      running = false;
    }
  }

  function run(preference, manual = false) {
    if (!navigator.locks) return sync(preference, manual);
    return navigator.locks.request("workbench-sync", {ifAvailable: !manual}, async (lock) => {
      if (!lock) {
        schedule(3_000);
        return;
      }
      paired = await storage("pair");
      await sync(preference, manual);
    });
  }

  function schedule(delay = 600) {
    if (!paired) return;
    clearTimeout(scheduled);
    scheduled = setTimeout(() => { void run().catch((error) => setStatus(error.message)); }, delay);
  }

  function savedLocally() {
    if (paired && !pendingConflict) setStatus("已保存在这台设备 · 等待同步");
    schedule();
  }

  function displayPair() {
    const form = document.querySelector("#sync-form");
    const origin = form.elements.origin;
    origin.value = paired?.origin || (phone ? location.origin : desktopPairing?.origin || "");
    origin.readOnly = phone || Boolean(paired);
    form.elements.key.value = paired?.key || pairingFragment || desktopPairing?.key || "";
    form.elements.key.readOnly = Boolean(paired);
    document.querySelector("#sync-connect").hidden = Boolean(paired);
    document.querySelector("#sync-now").hidden = !paired;
    document.querySelector("#sync-copy-link").hidden = phone || !paired;
    document.querySelector("#sync-show-qr").hidden = phone || !paired;
  }

  function mobilePairingLink() {
    return paired.origin + "/refresh-mobile.html#pair=" + paired.key;
  }

  async function connect(event) {
    event.preventDefault();
    if (paired) return;
    const form = event.currentTarget;
    const button = document.querySelector("#sync-connect");
    button.disabled = true;
    try {
      const pair = {origin: relayOrigin(form.elements.origin.value), key: form.elements.key.value.trim(),
        base: content(empty()), journal: null};
      const secret = await secretMaterial(pair.key);
      await decrypt(secret, await relay(pair, secret));
      await writePair(pair);
      pairingFragment = "";
      displayPair();
      await run(undefined, true);
    } catch (error) {
      setStatus(error instanceof TypeError ? "无法连接同步地址。请确认手机可以打开它。" : error.message);
    } finally {
      button.disabled = false;
    }
  }

  function open() {
    displayPair();
    document.querySelector("#sync-dialog").showModal();
  }

  async function boot(config) {
    options = config;
    try {
      paired = await storage("pair");
    } catch (error) {
      setStatus(error.message);
      return;
    }
    const fragment = location.hash.match(/^#pair=([A-Za-z0-9_-]{43})$/);
    if (fragment) {
      pairingFragment = fragment[1];
      history.replaceState(null, "", location.pathname + location.search);
    }
    if (!phone) {
      try {
        const response = await fetch("/api/sync-config", {cache: "no-store", signal: AbortSignal.timeout(2000)});
        if (response.ok) {
          desktopPairing = await response.json();
          if (!paired) {
            const pair = {origin: relayOrigin(desktopPairing.origin), key: desktopPairing.key,
              base: content(empty()), journal: null};
            await secretMaterial(pair.key);
            paired = await storage("pair", (existing) => existing || pair);
          }
        }
      } catch {
        // The desktop can still be paired by entering its address and key.
      }
    }
    if (phone && navigator.serviceWorker) {
      navigator.serviceWorker.register("service-worker.js").then(() => navigator.storage?.persist?.()).catch(() => {
        setStatus("离线安装还没准备好，重新打开一次网页后再试。");
      });
    }
    if (paired) {
      setStatus("已配对，等待同步");
      schedule(0);
    } else if (phone) setStatus("尚未配对。请在电脑的「手机同步」复制配对链接，再在当前手机浏览器打开。");

    document.querySelector("#sync-form").addEventListener("submit", connect);
    document.querySelector("#sync-now").addEventListener("click", () => { void run(undefined, true).catch((error) => setStatus(error.message)); });
    for (const button of document.querySelectorAll("[data-sync-preference]")) {
      button.addEventListener("click", () => { void run(button.dataset.syncPreference, true).catch((error) => setStatus(error.message)); });
    }
    document.querySelector("#sync-copy-link").addEventListener("click", async () => {
      const link = document.querySelector("#sync-mobile-link");
      link.value = mobilePairingLink();
      link.hidden = false;
      try {
        await navigator.clipboard.writeText(link.value);
        setStatus("已复制手机配对链接。仅在自己的安卓手机上打开。");
      } catch {
        link.focus();
        link.select();
        setStatus("已选中手机配对链接，可按 Ctrl+C 复制。");
      }
    });
    document.querySelector("#sync-show-qr").addEventListener("click", () => {
      const qr = qrcode(0, "M");
      qr.addData(mobilePairingLink());
      qr.make();
      document.querySelector("#sync-qr-image").src = qr.createDataURL(5, 20);
      document.querySelector("#sync-qr").hidden = false;
    });
    document.querySelector("#sync-dialog").addEventListener("close", () => {
      document.querySelector("#sync-qr").hidden = true;
      document.querySelector("#sync-qr-image").removeAttribute("src");
      const link = document.querySelector("#sync-mobile-link");
      link.hidden = true;
      link.value = "";
    });
    window.addEventListener("online", () => schedule(0));
    window.addEventListener("focus", () => schedule(0));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(0); });
    setInterval(() => { if (!document.hidden) schedule(0); }, 60_000);
    if (pairingFragment && !paired) open();
  }

  return {phone, localApi, boot, open, savedLocally};
})();

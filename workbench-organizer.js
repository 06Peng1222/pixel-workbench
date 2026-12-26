"use strict";

const workbenchOrganizer = (() => {
  const types = {
    concept: {label: "知识卡", icon: "book", title: "知识点", day: "学习日期", body: "知识内容", hint: "写下你的理解、例子或容易混淆的地方"},
    paper: {label: "论文与资料", icon: "flask", title: "标题", day: "阅读日期", body: "阅读笔记", hint: "Zotero 条目、论文方法、结论或疑问"},
    reproduction: {label: "实验与复现", icon: "terminal", title: "项目名称", day: "复现日期", body: "复现记录", hint: "项目路径、运行环境、关键结果或待解决的问题"},
  };
  const dateFormat = new Intl.DateTimeFormat("zh-CN", {year: "numeric", month: "long", day: "numeric"});
  const planSources = {deadline: "DDL", project: "项目下一步", learning: "学习验收"};
  const items = (key) => state.studio[key] ?? [];
  let planDay = "";
  let knowledgeType = "paper";
  let editing;
  let scheduledSource;

  function progress(done, total, label) {
    return `<div class="organizer-progress">
      <span>${label} <strong>${done}/${total}</strong></span>
      <progress value="${done}" max="${total || 1}" aria-label="${label}"></progress>
    </div>`;
  }

  function planList(day, label, compact) {
    const tasks = items("plans").filter((row) => row.day === day);
    const done = tasks.filter((row) => row.done).length;
    const rows = [...tasks].sort((a, b) => Number(a.done) - Number(b.done));
    const visible = compact ? rows.slice(0, 4) : rows;
    const list = visible.length ? `<ul class="row-list">${visible.map((row) => `<li class="organizer-row plan-row${row.done ? " is-done" : ""}">
      <button class="organizer-check" type="button" data-action="toggle-plan" data-id="${escaped(row.id)}" aria-pressed="${row.done}" aria-label="${row.done ? "恢复待办" : "标记完成"}：${escaped(row.title)}">
        <span class="organizer-check-box">${icon("check")}</span>
      </button>
      <button class="organizer-item-name" type="button" data-action="edit-plan" data-id="${escaped(row.id)}" title="编辑计划">${escaped(row.title)}</button>
      ${planSourceActions(row)}
    </li>`).join("")}</ul>` : empty("这天还没有计划。");
    const form = `<form class="plan-add" data-day="${day}">
      <input name="title" aria-label="${label}的新计划" placeholder="添加${label}的计划" maxlength="160" required>
      <button type="submit" class="button primary">${icon("plus")}添加</button>
    </form>`;
    return `<section class="plan-day"><header class="plan-day-header">
      <h3>${label}</h3><time datetime="${day}">${dateFormat.format(dayAt(day))}</time>
      </header>${progress(done, tasks.length, label + "已完成") + form + list
      + (compact && rows.length > visible.length
        ? `<div class="organizer-more">${viewLink("plans", `查看${label}全部 ${rows.length} 项`, "quiet")}</div>` : "")}</section>`;
  }

  function plans(compact) {
    if (!compact && planDay) {
      const picker = `<label class="plan-history-date">查看日期 <input type="date" id="plan-history-day"
        value="${planDay}" min="0001-01-01" max="${offsetDay(today, -1)}" required></label>`;
      return panel("历史计划", "calendar", picker + planList(planDay, "当天", false),
        action("plan-history", "返回今天和明天"), "organizer-panel plans-panel");
    }
    const lists = planList(today, "今天", compact) + planList(offsetDay(today, 1), "明天", compact);
    return panel("两日计划", "target", `<div class="plan-days">${lists}</div>`,
      compact ? viewLink("plans", "查看每日计划") : action("plan-history", "历史计划", "quiet", "", "calendar"),
      "organizer-panel plans-panel");
  }

  function planContext(source) {
    if (source?.type === "project") {
      const project = state.studio.projects.find((item) => item.id === source.id);
      if (project) return {title: project.next || project.title, project};
    }
    if (source?.type === "deadline") {
      const ddl = state.deadlines.find((item) => item.id === source.id);
      if (ddl) return {title: ddl.title, ddl,
        project: state.studio.projects.find((item) => item.id === ddl.project)};
    }
  }

  function planSourceActions(row) {
    if (!row.source) return "";
    const target = planContext(row.source);
    if (!target) return '<small class="plan-origin">原事项已移除</small>';
    const saved = state.entries.some((item) => item.id === row.id);
    const label = row.source.type === "project" ? target.project.title : planSources[row.source.type];
    return `<div class="plan-origin"><small>${escaped(label)}</small>
      ${action("open-plan-source", "查看原事项", "quiet", row.id, "arrow")}
      ${action("record-plan", saved ? "编辑记录" : "写记录", "quiet", row.id, "pen")}</div>`;
  }

  function scheduleButton(type, id) {
    return `<button type="button" class="quiet" data-action="schedule-plan"
      data-source="${type}" data-id="${escaped(id)}">${icon("target")}排入计划</button>`;
  }

  function plannedOn(source, day) {
    return items("plans").some((row) => row.day === day && row.source?.type === source.type && row.source.id === source.id);
  }

  function schedule(type, id) {
    const source = {type, id};
    const target = planContext(source);
    if (!target) return;
    scheduledSource = source;
    const dialog = $("#schedule-plan-dialog");
    $("#schedule-plan-item").textContent = target.title;
    for (const button of dialog.querySelectorAll("[data-action=save-scheduled-plan]")) {
      const nextDay = button.dataset.id === "tomorrow";
      const label = nextDay ? "明天" : "今天";
      button.disabled = plannedOn(source, offsetDay(dateKey(), Number(nextDay)));
      button.textContent = button.disabled ? "已排到" + label : "排到" + label;
    }
    openDialog(dialog);
  }

  async function addScheduledPlan(button) {
    const dialog = $("#schedule-plan-dialog");
    const source = scheduledSource;
    const nextDay = button.dataset.id === "tomorrow";
    const day = offsetDay(dateKey(), Number(nextDay));
    const seed = new TextEncoder().encode(JSON.stringify([source.type, source.id, day]));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", seed));
    const id = "plan-" + Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (!dialog.open || source !== scheduledSource) return;
    const target = planContext(source);
    if (!target) return announce("原事项已移除。", dialog);
    if (plannedOn(source, day)) return announce("该事项已经排到这一天。", dialog);
    const row = {id, title: Array.from(target.title).slice(0, 160).join(""), day, done: false, source};
    await write("plans", [row, ...items("plans")], nextDay ? "已排到明天" : "已排到今天", dialog);
  }

  function openPlanSource(id) {
    const target = planContext(items("plans").find((row) => row.id === id)?.source);
    if (!target) return announce("原事项已移除。");
    if (target.ddl) return editDeadline(target.ddl.id);
    navigate(target.project.category, {project: target.project.id});
  }

  function recordPlan(id) {
    const plan = items("plans").find((row) => row.id === id);
    const target = planContext(plan?.source);
    if (!target) return announce("原事项已移除。");
    const {project, ddl} = target;
    editRecord({id: plan.id, plan, project, planDeadline: ddl,
      area: ddl && areaOf(ddl.category), draft: {title: plan.title, kind: "progress"}});
  }

  let habitDay = "";
  let habitFilter = "";

  function dailyTarget(row, day) {
    let effective = "";
    for (const date of Object.keys(row.targets || {})) {
      if (date <= day && date > effective) effective = date;
    }
    return row.targets?.[effective] ?? 1;
  }

  function habitStats(rows, day) {
    let total = 0, done = 0, count = 0, goal = 0;
    for (const row of rows) {
      if (row.day > day) continue;
      const target = dailyTarget(row, day);
      const checked = Number(row.checks[day] || 0);
      total++;
      if (checked >= target) done++;
      count += Math.min(checked, target);
      goal += target;
    }
    return {total, done, count, goal};
  }

  function habitCalendar(rows, day) {
    const first = day.slice(0, 7) + "-01";
    const end = dayAt(first);
    end.setMonth(end.getMonth() + 1, 0);
    const last = dateKey(end);
    const previous = offsetDay(first, -1);
    const next = offsetDay(last, 1);
    const weekdays = [..."一二三四五六日"].map((name) => `<span>${name}</span>`).join("");
    const blanks = "<span></span>".repeat((dayAt(first).getDay() + 6) % 7);
    let complete = 0;
    const cells = Array.from({length: end.getDate()}, (_, index) => {
      const date = offsetDay(first, index);
      const {total, done, count, goal} = habitStats(rows, date);
      const future = date > today;
      const level = future || !total ? "off" : done === total ? "full" : count ? "part" : "none";
      if (level === "full") complete++;
      const label = date + (future ? " 未到" : total ? ` 打卡 ${count}/${goal} 次，达标 ${done}/${total} 项` : " 暂无习惯");
      return `<button type="button" class="habit-cell" data-level="${level}" data-action="habit-day" data-id="${date}"
        aria-label="${label}" title="${label}" aria-pressed="${date === day}"${date === today ? ' aria-current="date"' : ""}${future ? " disabled" : ""}>
        ${index + 1}<i aria-hidden="true"></i></button>`;
    }).join("");
    return `<section class="habit-calendar" aria-label="打卡日历">
      <div class="habit-month">
        <button class="icon-button" type="button" data-action="habit-day" data-id="${previous}" aria-label="上个月"${first === "0001-01-01" ? " disabled" : ""}>${icon("arrow")}</button>
        <strong>${first.slice(0, 4)} 年 ${Number(first.slice(5, 7))} 月</strong>
        <button class="icon-button" type="button" data-action="habit-day" data-id="${next}" aria-label="下个月"${next > today ? " disabled" : ""}>${icon("arrow")}</button>
        <span>达标 ${complete} 天</span>
      </div>
      <div class="habit-grid">${weekdays}${blanks}${cells}</div>
      <div class="habit-legend"><span data-level="none"><i></i>未打卡</span><span data-level="part"><i></i>进行中</span><span data-level="full"><i></i>全达标</span></div>
    </section>`;
  }

  function habitRow(row, day) {
    const count = Number(row.checks[day] || 0);
    const goal = dailyTarget(row, day);
    const step = (delta, label, disabled) => `<button type="button" data-action="habit-step" data-step="${delta}"
      data-id="${escaped(row.id)}" data-day="${day}" aria-label="${escaped(row.title)}，${label}"${disabled ? " disabled" : ""}>
        ${delta < 0 ? "−" : disabled ? icon("check") : "＋1"}</button>`;
    return `<li class="organizer-row habit-row${count >= goal ? " reached" : ""}">
      <div><button class="organizer-item-name" type="button" data-action="edit-habit" data-id="${escaped(row.id)}" title="编辑习惯">${escaped(row.title)}</button>
        <progress value="${Math.min(count, goal)}" max="${goal}" aria-label="${escaped(row.title)}进度"></progress></div>
      <div class="habit-counter">${step(-1, "撤销一次", !count)}
        <strong>${count}/${goal}</strong>${step(1, "打卡一次", count >= goal)}</div>
    </li>`;
  }

  function todayHabits() {
    const rows = items("habits").filter((row) => row.day <= today);
    const {done, total} = habitStats(rows, today);
    const body = total ? progress(done, total, "已达标")
      + `<ul class="row-list">${rows.map((row) => habitRow(row, today)).join("")}</ul>`
      : empty("添加一件想每天坚持的事。", action("new-habit", "添加习惯", "quiet", "", "plus"));
    return panel("今日打卡", "leaf", body, viewLink("life", "查看月历 " + icon("arrow")), "organizer-panel today-habits");
  }

  function habits() {
    const all = items("habits");
    if (!all.some((row) => row.id === habitFilter)) habitFilter = "";
    const rows = all.filter((row) => !habitFilter || row.id === habitFilter);
    const day = habitDay || today;
    const {done, total} = habitStats(rows, day);
    const list = total ? `<ul class="row-list">${rows.filter((row) => row.day <= day).map((row) => habitRow(row, day)).join("")}</ul>`
      : empty(all.length ? "这一天还没有开始记录。" : "添加一件想每天坚持的事。");
    const filter = `<select id="habit-filter" aria-label="按习惯查看日历">${selectOptions({
      "": "全部习惯", ...Object.fromEntries(all.map((row) => [row.id, row.title])),
    }, habitFilter)}</select>`;
    return panel("每日打卡", "leaf", `<div class="habit-layout"><div>
      <div class="habit-tools"><strong>${day === today ? "今天" : "补记"} · ${shortDay(day)}</strong>
        ${day !== today ? action("habit-day", "回到今天", "quiet", today) : ""}${filter}</div>
      ${progress(done, total, "达标习惯")}${list}</div>${habitCalendar(rows, day)}</div>`,
      action("new-habit", "添加习惯", "quiet", "", "plus"), "organizer-panel habits-panel");
  }

  function selectDay(day) {
    habitDay = day === today ? "" : day;
    render();
    workbenchPixels.switchContent($(".habit-layout > div"));
    $(".habit-cell[aria-pressed=true]")?.focus({preventScroll: true});
  }

  function filterHabits(id) {
    habitFilter = id;
    render();
    $("#habit-filter")?.focus({preventScroll: true});
  }

  function knowledge() {
    const tabs = ["paper", "reproduction", "concept"].map((id) => `<button type="button" data-action="knowledge-tab" data-id="${id}" aria-pressed="${knowledgeType === id}">
      ${icon(types[id].icon)}${types[id].label}
    </button>`).join("");
    const controls = `<div class="knowledge-controls">
      <div class="knowledge-tabs" role="group" aria-label="知识库分类">${tabs}</div>
      <label class="search knowledge-search">${icon("search")}<input type="search" id="knowledge-search" aria-label="搜索当前分类" placeholder="搜索当前分类"></label>
    </div><div id="knowledge-results"></div>`;
    return panel("研究资料", "book", controls, action("new-knowledge", "新增记录", "quiet", "", "plus"),
      "organizer-panel knowledge-panel");
  }

  function renderKnowledge() {
    const search = $("#knowledge-search");
    if (!search) return;
    const query = search.value.trim().toLowerCase();
    const rows = items("knowledge").filter((item) => item.type === knowledgeType &&
      [item.title, item.body, item.source].some((part) => part.toLowerCase().includes(query)));
    rows.sort((a, b) => b.day.localeCompare(a.day));
    const type = types[knowledgeType];
    const messages = {concept: "还没有知识卡。", paper: "还没有论文或资料。", reproduction: "还没有复现记录。"};
    $("#knowledge-results").innerHTML = rows.length ? `<ul class="knowledge-grid">${rows.map((row) =>
      `<li class="knowledge-card" data-type="${row.type}">
        <div class="knowledge-card-meta"><span class="knowledge-card-icon">${icon(type.icon)}</span><time datetime="${row.day}">${row.day}</time></div>
        <h3><button class="organizer-item-name" type="button" data-action="open-knowledge" data-id="${escaped(row.id)}"><span>${escaped(row.title)}</span>${icon("arrow")}</button></h3>
        ${row.body ? `<p>${escaped(row.body)}</p>` : ""}
      </li>`).join("")}</ul>` : empty(query ? "当前分类没有匹配的记录。" : messages[knowledgeType]);
  }

  function edit(key, id) {
    const row = id && items(key).find((item) => item.id === id);
    if (id && !row) return;
    const form = $("#organizer-form");
    editing = {key, id};
    form.reset();
    form.elements.title.value = row?.title ?? "";
    const type = key === "knowledge" ? types[row?.type ?? knowledgeType] : null;
    $("#habit-fields").hidden = key !== "habits";
    form.elements.target.disabled = key !== "habits";
    form.elements.startDay.disabled = key !== "habits" || Boolean(row);
    form.elements.startDay.max = dateKey();
    form.elements.startDay.value = row?.day || habitDay || dateKey();
    form.elements.target.value = row && key === "habits" ? dailyTarget(row, dateKey()) : 1;
    $("#habit-target-note").hidden = !row;
    $("#knowledge-fields").hidden = !type;
    for (const name of ["day", "body", "source"]) form.elements[name].disabled = !type;
    form.elements.day.required = Boolean(type);
    form.elements.body.required = type === types.concept;
    $("#organizer-title-label").textContent = type?.title ?? (key === "plans" ? "计划事项" : "习惯名称");
    $("#organizer-dialog-title").textContent = (row ? "编辑" : "新增") + (type?.label ?? (key === "plans" ? "计划" : "习惯"));
    form.querySelector("[data-action=delete-organizer]").hidden = !row;
    if (type) {
      form.elements.day.value = row?.day ?? dateKey();
      form.elements.body.value = row?.body ?? "";
      form.elements.body.placeholder = type.hint;
      form.elements.source.value = row?.source ?? "";
      $("#knowledge-date-label").textContent = type.day;
      $("#knowledge-body-label").textContent = type.body;
    } else {
      form.elements.title.placeholder = key === "plans" ? "例如 整理论文笔记" : "例如 喝水";
    }
    if (type) form.elements.title.removeAttribute("placeholder");
    openDialog($("#organizer-dialog"));
  }

  function sourceUrl(value) {
    if (!/^https?:\/\//i.test(value) || /[\s\\]/.test(value)) return "";
    try {
      const url = new URL(value);
      return url.username || url.password ? "" : url.href;
    } catch {
      return "";
    }
  }

  function validSubtasks(deadlines) {
    return Array.isArray(deadlines) && deadlines.every((ddl) => {
      if (!ddl || typeof ddl !== "object") return false;
      if (!Object.hasOwn(ddl, "subtasks")) return true;
      const seen = new Set();
      return Array.isArray(ddl.subtasks) && ddl.subtasks.every((task) => {
        if (!task || typeof task.id !== "string" || !task.id.trim() || [...task.id].length > 100
            || task.id.includes("|") || seen.has(task.id)) return false;
        seen.add(task.id);
        return typeof task.title === "string" && task.title.trim() && [...task.title].length <= 160
          && typeof task.done === "boolean";
      });
    });
  }

  function validCollections(studio) {
    const record = (value) => value && typeof value === "object" && !Array.isArray(value);
    const text = (value, limit, required = false) =>
      typeof value === "string" && [...value].length <= limit && (!required || Boolean(value.trim()));
    const date = (value) => {
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
      const parsed = new Date(value + "T00:00:00Z");
      return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
    };
    const count = (value) => Number.isInteger(value) && value >= 1 && value <= 999;
    const rows = (key, valid) => {
      const collection = studio[key];
      const seen = new Set();
      return Array.isArray(collection) && collection.every((row) => {
        if (!record(row) || !text(row.id, 100, true) || row.id.includes("|") || seen.has(row.id)
            || !text(row.title, 160, true) || !date(row.day)) return false;
        seen.add(row.id);
        return valid(row);
      });
    };
    return rows("plans", (row) => typeof row.done === "boolean" && (!Object.hasOwn(row, "source")
      || (record(row.source) && typeof row.source.type === "string" && Object.hasOwn(planSources, row.source.type)
        && text(row.source.id, 100, true) && !row.source.id.includes("|"))))
      && rows("habits", (row) => record(row.checks)
        && Object.entries(row.checks).every(([day, checked]) => date(day) && (checked === true || count(checked)))
        && (!Object.hasOwn(row, "targets") || (record(row.targets)
          && Object.entries(row.targets).every(([day, value]) => date(day) && count(value)))))
      && rows("knowledge", (row) => typeof row.type === "string" && Object.hasOwn(types, row.type)
        && text(row.body, 16000, row.type === "concept") && text(row.source, 1200)
        && (row.source === "" || Boolean(sourceUrl(row.source))));
  }

  function openKnowledge(id) {
    const row = items("knowledge").find((item) => item.id === id);
    if (!row) return;
    const dialog = $("#knowledge-dialog");
    $("#knowledge-dialog-title").textContent = row.title;
    const source = sourceUrl(row.source);
    $("#knowledge-detail").innerHTML = `<p class="knowledge-detail-date">${types[row.type].day} <time datetime="${row.day}">${row.day}</time></p>
      ${row.body ? `<p class="knowledge-detail-body">${escaped(row.body)}</p>` : ""}
      ${source ? `<a class="knowledge-source" href="${escaped(source)}" target="_blank" rel="noopener noreferrer">打开来源链接 ${icon("arrow")}</a>` : ""}`;
    dialog.querySelector("[data-action=edit-knowledge]").dataset.id = id;
    openDialog(dialog);
  }

  function write(key, rows, message, container, feedback) {
    return save({studio: {...state.studio, [key]: rows}}, message, container, false, feedback);
  }

  async function addPlan(form) {
    const field = form.elements.title;
    const value = field.value;
    const title = value.trim();
    if (!title) return announce("请填写计划内容。", form);
    const row = {id: crypto.randomUUID(), title, day: form.dataset.day, done: false};
    if (await write("plans", [row, ...items("plans")], "计划已添加", form)) {
      const current = $(`.plan-add[data-day="${row.day}"]`);
      if (current?.elements.title.value === value) current.elements.title.value = "";
    }
  }

  function saveEdit(form) {
    const {key, id} = editing;
    const existing = id && items(key).find((item) => item.id === id);
    if (id && !existing) return announce("这条记录已移除，请关闭后重新打开。", form);
    const fields = form.elements;
    const title = fields.title.value.trim();
    if (!title) return announce("请填写名称。", form);
    const row = {...existing, id: id || crypto.randomUUID(), title};
    if (key === "knowledge") {
      const type = existing?.type ?? knowledgeType;
      const body = fields.body.value.trim();
      const source = fields.source.value.trim();
      if (type === "concept" && !body) return announce("请填写知识内容。", form);
      if (source && !sourceUrl(source)) return announce("请输入有效的 HTTP 或 HTTPS 链接。", form);
      Object.assign(row, {type, body, source, day: fields.day.value});
    } else if (key === "habits") {
      if (!existing) Object.assign(row, {day: fields.startDay.value, checks: {}});
      const effective = existing ? dateKey() : row.day;
      const goal = fields.target.valueAsNumber;
      if (goal !== dailyTarget(row, effective)) row.targets = {...row.targets, [effective]: goal};
      if (!existing) habitFilter = "";
    }
    const rows = items(key);
    void write(key, existing ? replace(rows, row) : [...rows, row], "已保存", form);
  }

  function remove(button) {
    const {key, id} = editing;
    if (id && askDelete(button)) void write(key, items(key).filter((row) => row.id !== id), "已删除", button.closest("form"));
  }

  async function toggle(button, key) {
    const row = items(key).find((item) => item.id === button.dataset.id);
    if (!row) return;
    let updated, message, tone;
    if (key === "plans") {
      updated = {...row, done: !row.done};
      if (updated.done) tone = "complete";
      message = updated.done ? "已划去这项计划" : "已恢复待完成";
    } else {
      const day = button.dataset.day;
      if (day < row.day || day > dateKey()) return;
      const goal = dailyTarget(row, day);
      const count = Number(row.checks[day] || 0);
      const delta = Number(button.dataset.step);
      if (delta === 1 ? count >= goal : delta !== -1 || !count) return;
      const checks = {...row.checks};
      if (count + delta) checks[day] = count + delta;
      else delete checks[day];
      updated = {...row, checks};
      if (delta > 0) tone = count + delta === goal ? "goal" : "step";
      message = `${shortDay(day)} · ${row.title} ${count + delta}/${goal}${count + delta === goal ? " 已达标" : ""}`;
    }
    const feedback = tone && {tone, point: button.getBoundingClientRect?.()};
    if (await write(key, replace(items(key), updated), message, null, feedback)) {
      const sameControl = `[data-action="${button.dataset.action}"][data-id="${CSS.escape(row.id)}"]`;
      const preferred = key === "habits" ? sameControl + `[data-step="${button.dataset.step}"]:enabled` : sameControl;
      ($(preferred) || $(sameControl + ":enabled") || $(`.plan-add[data-day="${row.day}"] input`))?.focus({preventScroll: true});
    }
  }

  function planHistory(picker) {
    if (picker && !picker.checkValidity()) {
      picker.reportValidity();
      return;
    }
    planDay = picker ? picker.value : planDay ? "" : offsetDay(today, -1);
    render();
    workbenchPixels.switchContent($(".plans-panel"));
    ($("#plan-history-day") || $("[data-action=plan-history]"))?.focus();
  }

  function selectKnowledge(type, button) {
    knowledgeType = type;
    for (const tab of button.parentElement.children) tab.setAttribute("aria-pressed", tab === button);
    renderKnowledge();
    workbenchPixels.switchContent($("#knowledge-results"));
  }

  return {plans, habits, todayHabits, knowledge, renderKnowledge, edit, openKnowledge, addPlan, saveEdit, remove,
    toggle, planHistory, selectKnowledge, validCollections, scheduleButton, schedule, addScheduledPlan,
    openPlanSource, recordPlan, selectDay, filterHabits, validSubtasks,
    resetDays: () => { planDay = ""; habitDay = ""; habitFilter = ""; }};
})();

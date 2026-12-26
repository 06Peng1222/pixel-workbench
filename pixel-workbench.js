"use strict";

const workbenchPixels = (() => {
  const assetPath = "assets/pixel/";
  const garden = document.querySelector("#garden");
  const canvas = document.querySelector("#garden-scene");
  const countLabel = document.querySelector("#garden-count");
  const effects = document.querySelector("#garden-effects");
  const pet = document.querySelector("#desk-pet-image");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = canvas.getContext("2d");
  const tiles = new Map();
  const companion = document.querySelector("#companion");
  const stage = companion.getContext("2d");
  const atlas = new Image();
  const fx = document.querySelector("#pixel-effects");
  const toast = document.querySelector("#toast");
  let completed, scene, animationTimer, celebrationTimer, toastTimer;
  let frame = 0, arrival = 0, cheering = false, visible = true;

  // Rows of the existing 8-column desktop pet atlas. Each pose returns to idle.
  const poses = {overview: 3, plans: 5, desk: 2, projects: 4, campus: 3, competition: 8,
    research: 5, academics: 6, life: 6, growth: 7, notes: 2};

  function render(view, count) {
    if (count !== undefined && count !== completed) {
      completed = count;
      countLabel.textContent = `本周完成 ${count} 项 DDL`;
    }
    if (scene !== view) {
      scene = view;
      arrival = frame;
    }
    paint();
  }

  function paint() {
    if (!scene) return;
    if (ctx && !garden.hidden) paintGarden(completed);
    if (stage) drawCompanion();
  }

  function updateClock() {
    clearInterval(animationTimer);
    if (!visible || document.hidden) return;
    if (reducedMotion.matches) frame = arrival = 0;
    paint();
    if (!reducedMotion.matches) {
      animationTimer = setInterval(() => {
        if (reducedMotion.matches || document.hidden) return;
        frame++;
        paint();
      }, 125);
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateClock();
  });
  observer.observe(document.querySelector("#page-heading"));
  document.addEventListener("visibilitychange", updateClock);
  reducedMotion.addEventListener("change", () => {
    fx.replaceChildren();
    effects.replaceChildren();
    cheering = false;
    pet.src = assetPath + "plus-desk.png";
    updateClock();
  });
  atlas.onload = () => {
    document.documentElement.classList.add("pet-ready");
    paint();
  };
  atlas.src = assetPath + "desktop-pet.png";

  function drawCompanion() {
    stage.clearRect(0, 0, 96, 56);
    const rect = (x, y, w, h, color) => {
      stage.fillStyle = color;
      stage.fillRect(x, y, w, h);
    };
    const ink = "#4c3263";
    // A floating shelf, a stack of notebooks and a tiny climbing plant.
    rect(7, 48, 82, 3, ink);
    rect(9, 48, 78, 1, "#ffdaae");
    rect(12, 51, 72, 1, "#b687b7");
    for (let i = 0; i < 3; i++) {
      const x = i === 1 ? 6 : 9, y = 43 - 5 * i;
      rect(x, y, 16, 5, ink);
      rect(x + 1, y + 1, 14, 3, ["#99d9bc", "#ef95ac", "#af95ed"][i]);
      rect(x + 4, y + 2, 10, 1, "#fff5de");
    }
    rect(73, 39, 11, 9, ink);
    rect(74, 40, 9, 7, "#e48688");
    rect(75, 40, 6, 6, "#ffb784");
    rect(72, 37, 13, 4, ink);
    rect(73, 38, 11, 2, "#ffe1a5");
    rect(78, 29, 1, 8, "#436448");
    const breeze = frame % 32 < 16 ? 0 : 1;
    for (const [x, y] of [[72, 30], [79 + breeze, 26], [79, 32]]) {
      rect(x, y, 6, 4, "#436448");
      rect(x + 1, y + 1, 4, 2, "#96ca66");
      rect(x + 2, y, 3, 1, "#c1e588");
    }
    for (const [x, y, offset] of [[14, 17, 2], [69, 13, 10], [87, 23, 18], [24, 7, 25]]) {
      const size = [1, 2, 3, 2, 1, 0, 0, 0][Math.floor((frame + offset) / 4) % 8];
      if (!size) continue;
      rect(x - size, y, 2 * size + 1, 1, "#aa6ca2");
      rect(x, y - size, 1, 2 * size + 1, "#aa6ca2");
      rect(x - 1, y - 1, 3, 3, "#ffbb50");
      rect(x, y, 1, 1, "#fff9c7");
    }
    if (!atlas.naturalWidth) {
      rect(30, 21, 36, 24, "#553469");
      rect(32, 23, 32, 20, "#9c77d4");
      rect(35, 26, 26, 14, "#bfeafa");
      rect(41, 45, 14, 3, "#553469");
      rect(40, 30, 2, 3, "#553469");
      rect(54, 30, 2, 3, "#553469");
      rect(46, 34, 4, 1, "#553469");
      return;
    }
    const t = (frame - arrival) % 56;
    const row = cheering ? 8 : t < 8 ? poses[scene] || 0 : t >= 32 && t < 40 ? 2 : 0;
    const col = reducedMotion.matches ? 0 : (row ? t : Math.floor(t / 2)) % 8;
    stage.drawImage(atlas, col * 48, row * 48, 48, 48, 24, 4, 48, 48);
  }

  function celebrate() {
    clearTimeout(celebrationTimer);
    cheering = !reducedMotion.matches;
    arrival = frame;
    paint();
    if (!reducedMotion.matches) pet.src = assetPath + "plus-desk-happy.png";
    if (!garden.hidden && !reducedMotion.matches) {
      effects.replaceChildren(...Array.from({length: 6}, () => document.createElement("span")));
    } else effects.replaceChildren();
    celebrationTimer = setTimeout(() => {
      cheering = false;
      pet.src = assetPath + "plus-desk.png";
      effects.replaceChildren();
    }, 900);
  }

  function rectangle(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function tile(id, x, y) {
    const image = tiles.get(id);
    if (image?.complete && image.naturalWidth) ctx.drawImage(image, x, y);
  }

  function cloud(x, y, shade) {
    rectangle(x, y + 4, 22, 4, shade);
    rectangle(x + 3, y + 2, 16, 3, shade);
    rectangle(x + 7, y, 9, 3, shade);
    rectangle(x + 3, y + 7, 16, 2, "#bfaae8");
  }

  function house(x, y) {
    const ink = "#3e284e";
    rectangle(x + 2, y + 9, 27, 16, ink);
    rectangle(x + 4, y + 11, 23, 12, "#ffe6c5");
    rectangle(x + 4, y + 21, 23, 2, "#efb59c");
    for (let row = 0; row < 9; row++) {
      rectangle(x + 12 - row, y + row, 7 + 2 * row, 1, ink);
      if (row > 1) rectangle(x + 13 - row, y + row, 5 + 2 * row, 1, row % 2 ? "#9d6fda" : "#b991ef");
    }
    rectangle(x + 2, y + 9, 27, 2, "#4a355d");
    rectangle(x + 7, y + 13, 6, 6, ink);
    rectangle(x + 8, y + 14, 4, 4, "#b6def6");
    rectangle(x + 8, y + 15, 4, 1, "#fff7e8");
    rectangle(x + 17, y + 13, 7, 11, ink);
    rectangle(x + 18, y + 14, 5, 9, "#dc91ae");
    rectangle(x + 21, y + 19, 1, 1, "#fff3b8");
    rectangle(x + 16, y + 24, 10, 2, "#fac9ac");
  }

  function paintGarden(completed) {
    rectangle(0, 0, 160, 49, "#d7c3f5");
    rectangle(0, 20, 160, 14, "#cab1e9");
    const drift = Math.floor(frame / 3) % 192;
    for (const [x, y] of [[12, 5], [72, 4], [124, 7]]) {
      cloud((x + drift + 26) % 192 - 26, y, "#f7efff");
    }
    for (const x of [53, 105]) {
      const radius = 1 + Math.floor((frame + x) / 5) % 3;
      rectangle(x, 9 - radius, 1, radius * 2 + 1, "#fff4bf");
      rectangle(x - radius, 9, radius * 2 + 1, 1, "#fff4bf");
    }
    // Layered hills and hedges behind the flower bed.
    for (const [x, y, w] of [[30, 21, 36], [75, 23, 28], [116, 18, 41], [155, 20, 29]]) {
      for (let level = 0; level < 5; level++) {
        const width = Math.floor(w * (level + 1) / 5);
        rectangle(x - width, y + level * 2, width * 2, 11, "#b1b9da");
      }
    }
    for (let x = 0; x < 160; x += 9) {
      const y = 24 + x % 4;
      rectangle(x, y + 1, 10, 5, "#68a788");
      rectangle(x + 2, y, 6, 3, "#92c696");
    }
    rectangle(0, 28, 160, 21, "#84c96a");
    rectangle(0, 28, 160, 2, "#a4d582");
    for (let x = 0; x < 160; x += 16) tile(x % 48 ? 1 : 2, x, 33);
    tile(16, 2, 15);
    tile(5, 44, 23);
    tile(15, 129, 16);
    tile(16, 144, 11);
    tile(5, 146, 26);
    house(17, 10);
    for (let x = 5; x < 160; x += 19) {
      rectangle(x, 37 + x % 4, 2, 1, "#e5f0a8");
      rectangle(x + 1, 36 + x % 4, 1, 1, "#5a9e66");
    }
    if (completed > 5) {
      for (let index = 0; index < Math.min(completed - 5, 5); index++) {
        const x = 61 + index * 13;
        rectangle(x, 20, 1, 8, "#54844c");
        rectangle(x - 1, 19, 3, 3, "#f8a8c4");
        rectangle(x, 20, 1, 1, "#fff1ae");
      }
    }
    rectangle(47, 34, 73, 7, "#5d4749");
    rectangle(48, 35, 71, 5, "#c38b70");
    rectangle(48, 39, 71, 1, "#ae795d");
    const petals = ["#ffd783", "#ff98bf", "#f6dcfb", "#b892ff", "#f6ad80"];
    for (let i = 0; i < petals.length; i++) {
      const x = 55 + i * 13;
      if (i < completed) {
        rectangle(x, 28, 2, 8, "#487649");
        rectangle(x - 2, 32, 3, 2, "#5a8f4b");
        rectangle(x + 2, 30, 3, 2, "#5a8f4b");
        rectangle(x - 2, 24, 6, 6, "#584462");
        rectangle(x - 1, 23, 4, 8, petals[i]);
        rectangle(x - 3, 25, 8, 4, petals[i]);
        rectangle(x, 26, 2, 2, "#fff4bf");
      } else {
        rectangle(x - 2, 35, 6, 2, "#976c5a");
        rectangle(x, 34, 2, 2, "#d7ae82");
      }
    }
    rectangle(114, 31, 2, 9, "#513851");
    rectangle(115, 30, 8, 5, "#fff0a6");
    rectangle(120, 34, 3, 1, "#ceb278");
    // Stepped figure-eight flight, with wings moving independently.
    for (const [center, phase, color] of [[69, 0, "#ff87af"], [118, 21, "#ffcf60"]]) {
      const t = frame + phase;
      const x = center + Math.round(13 * Math.sin(t / 11));
      const y = 15 + Math.round(3 * Math.sin(t / 5.5));
      const w = t % 3 === 1 ? 1 : 3;
      for (const left of [x - w, x + 1]) {
        rectangle(left, y - 2, w, 3, "#775478");
        rectangle(left, y - 2, w, 2, color);
        rectangle(left, y + 1, w, 1, "#ffebbd");
      }
      rectangle(x, y - 1, 1, 3, "#563f66");
    }
  }

  for (const id of [1, 2, 5, 15, 16]) {
    const image = new Image();
    tiles.set(id, image);
    image.onload = () => {
      if (ctx && completed !== undefined) paintGarden(completed);
    };
    image.src = assetPath + `tile_${String(id).padStart(4, "0")}.png`;
  }

  function element(tag, className) {
    const item = document.createElement(tag);
    item.className = className;
    item.setAttribute("aria-hidden", "true");
    return item;
  }

  function switchContent(target) {
    if (reducedMotion.matches || !target) return;
    target.animate([{opacity: .65, transform: "translateY(6px)"}, {opacity: 1, transform: "none"}],
      {duration: 160, easing: "steps(4, end)"});
  }

  // Dissolve a low-resolution curtain from the top left. The new screen is already interactive.
  function transition() {
    fx.querySelector(".pixel-wipe")?.remove();
    if (reducedMotion.matches || document.hidden) return;
    const bounds = document.querySelector("#main").getBoundingClientRect();
    const top = Math.max(0, bounds.top);
    const height = Math.min(innerHeight, bounds.bottom) - top;
    if (height <= 0) return;
    const wipe = element("canvas", "pixel-wipe");
    const pen = wipe.getContext("2d");
    if (!pen) return;
    const block = bounds.width < 600 ? 12 : 20;
    wipe.width = Math.ceil(bounds.width / block);
    wipe.height = Math.ceil(height / block);
    Object.assign(wipe.style, {left: bounds.left + "px", top: top + "px",
      width: bounds.width + "px", height: height + "px"});
    fx.append(wipe);
    const start = performance.now();
    let last = -1;
    function draw(now) {
      const tick = Math.floor((now - start) / 23);
      if (!wipe.isConnected || tick >= 11) return wipe.remove();
      if (last !== tick) {
        last = tick;
        pen.clearRect(0, 0, wipe.width, wipe.height);
        for (let y = 0; y < wipe.height; y++) {
          for (let x = 0; x < wipe.width; x++) {
            const d = Math.floor(5 * x / wipe.width + 3 * y / wipe.height) + (x + y) % 2 - tick;
            if (d < -1) continue;
            pen.fillStyle = d > 1 ? "#fff8eb" : ["#eccffa", "#d9b7f6", "#ffdeb4"][(x + 2 * y) % 3];
            pen.fillRect(x, y, 1, 1);
          }
        }
      }
      requestAnimationFrame(draw);
    }
    draw(start);
  }

  function burst(point, tone) {
    if (reducedMotion.matches || document.hidden || !point.width) return;
    const cloud = element("div", "pixel-burst");
    cloud.style.left = Math.round(point.left + point.width / 2) + "px";
    cloud.style.top = Math.round(point.top + point.height / 2) + "px";
    fx.append(cloud);
    const count = tone === "step" ? 5 : 10;
    for (let i = 0; i < count; i++) {
      const particle = element("i", "pixel-glyph");
      const angle = Math.PI * 2 * i / count;
      const radius = 22 + (i % 3) * 10;
      particle.style.setProperty("--sprite-index", i % 3 ? 11 : tone === "goal" ? 3 : 8);
      particle.style.setProperty("--dx", Math.round(Math.cos(angle) * radius) + "px");
      particle.style.setProperty("--dy", Math.round(Math.sin(angle) * radius - 20) + "px");
      cloud.append(particle);
    }
    if (tone === "step" || tone === "goal") {
      const plus = element("b", "pixel-plus");
      plus.textContent = "+1";
      cloud.append(plus);
    }
    setTimeout(() => cloud.remove(), 800);
  }

  function notify(message, inline, tone) {
    const target = inline || toast;
    const celebrateNow = tone === "complete" || tone === "goal";
    if (celebrateNow) celebrate();
    target.dataset.tone = tone;
    const text = document.createElement("span");
    text.textContent = message;
    if (inline) {
      target.replaceChildren(element("i", "pixel-glyph"), text);
      switchContent(target);
      return;
    }
    clearTimeout(toastTimer);
    const bubble = document.createElement("div");
    bubble.className = "pixel-bubble";
    const badge = element("span", "toast-badge");
    badge.append(element("i", "toast-pet"), element("i", "pixel-glyph"));
    bubble.append(badge, text);
    toast.replaceChildren(bubble);
    toastTimer = setTimeout(() => toast.replaceChildren(), 4000);
  }

  return {render, notify, burst, transition, switchContent};
})();

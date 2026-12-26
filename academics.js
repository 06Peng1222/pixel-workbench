"use strict";

const academics = (() => {
  const rules = academicRules;
  const tabs = {year: "年度综测", recommend: "推免测算", scholarship: "奖学金", ledger: "课程与成果"};
  const years = {1: "大一 · 2025–26", 2: "大二 · 2026–27", 3: "大三 · 2027–28", 4: "大四 · 2028–29"};
  const names = {course: "课程", award: "成果", activity: "活动", review: "评议与排名", target: "推免目标"};
  const scopes = {both: "两项都计", year: "仅综测", recommend: "仅推免", none: "均不计入"};
  const exams = {exam: "正考", delay: "备案缓考", retry: "补考或重修"};
  const dialog = document.querySelector("#academic-dialog");
  const now = new Date();
  let year = Math.min(4, Math.max(1, now.getFullYear() - 2025 + Number(now.getMonth() >= 8)));
  let tab = "year", simulation = false, filter = "all", allYears = false;
  const rows = () => state.studio.academics || [];
  const fmt = n => n == null ? "—" : String(Number(n.toFixed(2)));
  const opt = (values, selected) => Object.entries(values).map(([v, label]) =>
    `<option value="${escaped(v)}"${String(selected) === v ? " selected" : ""}>${escaped(label)}</option>`).join("");
  const button = (cmd, label, cls = "quiet", id = "") =>
    `<button type="button" class="${cls}" data-ac="${cmd}" data-ref="${escaped(id)}">${label}</button>`;
  const note = text => `<p class="ac-note">${text}</p>`;
  const line = (name, value, sub = "") => `<div class="ac-line"><div><b>${name}</b>${sub ? `<small>${sub}</small>` : ""}</div><strong>${value}</strong></div>`;
  const segments = (values, active, cmd) => `<div class="segments">${Object.entries(values).map(([id, label]) =>
    `<button type="button" data-ac="${cmd}" data-ref="${id}" aria-pressed="${id === active}">${label}</button>`).join("")}</div>`;
  const meter = (value, max = 100) => `<progress aria-label="完成度" value="${value}" max="${max}"></progress>`;

  function metric(title, score, explanation, tone, before) {
    const diff = score == null || before == null ? null : score - before;
    const delta = simulation && Math.abs(diff) >= .005 ? `<em>${diff > 0 ? "+" : ""}${fmt(diff)}</em>` : "";
    return `<div class="ac-stat ${tone}"><span>${title}</span><div><strong>${fmt(score)}</strong>${delta}</div><small>${explanation}</small></div>`;
  }

  function overview(s, original) {
    const n = s.candidates.filter(r => !r.approved).length;
    return `<div class="ac-stats">
      ${metric("基础性素质", s.basic, s.basic == null ? "需专业成绩及四项等级" : "专业素质占 65%", "purple", original.basic)}
      ${metric("发展性素质", s.dev, `本学年计入 ${s.counted.filter(r => rules.development(r)).length} 项`, "green", original.dev)}
      ${metric("推免加分", s.bonus, `上限 5 分 · ${n} 项待认定`, "orange", original.bonus)}
      ${metric("推免综合成绩", s.total, `智育 ${fmt(s.intellect.score)} · ${fmt(s.intellect.credits)} 学分`, "blue", original.total)}
    </div>`;
  }

  function annual(s) {
    const {objectiveScores: obj, review, professional} = s;
    const hints = {ethics: "每次 10 分，上限 100", health: `体育 ${obj.physical}/50 · 心理 ${obj.mental}/50`,
      arts: "每次 20 分，符合条件的校代表可满分", labor: `已记 ${fmt(obj.hours)} 学时${obj.required ? " / " + obj.required + " 学时可满分" : ""}`};
    const items = Object.entries(rules.dimensions).map(([k, label]) =>
      `<div class="ac-dim"><div><b>${label} · ${Math.round(100 * rules.weights[k])}%</b><small>${hints[k]}</small></div>
        <div>${meter(obj[k])}<small>客观 ${obj[k]} · 评议后 ${fmt(s.marks[k])}</small></div>
        <strong>${review[k] ? review[k] + " · " + rules.grades[review[k]] : "待定级"}</strong></div>`).join("");
    const basic = panel("基础性素质", "book",
      line("专业素质 · 65%", fmt(professional.score), `学年加权均分 · ${professional.list.length} 门 / ${fmt(professional.credits)} 学分`)
      + items + note("客观 40% + 互评 30% + 辅导员 30%。按班级排序定级，缺少等级时不推算基础分。"),
      button("review", "填写评议与排名"));
    const awards = panel("发展性素质", "star", s.awards.length ? s.awards.map(r => {
      const score = rules.development(r);
      return line(button("edit", escaped(r.title), "quiet ac-name", r.id),
        s.counted.includes(r) ? (score ? "+" + fmt(score) : "未计分") : "同项取高",
        `${fmt(r.base)} × ${fmt(r.weight)}${r.half ? " × ½" : ""}${r.plan ? " · 模拟" : ""}`);
    }).join("") : empty("还没有计入本学年的成果。", button("award", "添加竞赛、任职或证书")), button("award", "＋ 成果"), "growth-panel");
    const bands = ["前 10%", "10–30%", "30–70%", "后 30%"];
    const band = panel("综合排名分档", "path", `<div class="ac-bands">${bands.map((b, i) =>
      `<div class="${s.band === i ? "active" : ""}">第${"一二三四"[i]}档<small>${b}</small></div>`).join("")}</div>`
      + note(s.band == null ? "填入基础性素质排名百分比后定位档位。" :
        `基础排名前 ${review.band}%，同档再按发展分排序。${s.band ? "上一档边界为前 " + [10, 30, 70][s.band - 1] + "%。" : "已在第一档。"}`)
      + note("同分依据有冲突，正文用基础分，附表用智育分。保留学院最终排名。"), button("review", "填排名"), "projects-panel");
    return `<div class="ac-columns"><div class="column">${basic}${panel("活动明细", "leaf", records("activity"), button("activity", "＋ 活动"))}</div>
      <div class="column">${band}${awards}</div></div>`;
  }

  function recommend(s) {
    const {intellect, target} = s;
    const bonus = Object.entries(rules.groups).map(([key, label]) => {
      const winner = s.winners.find(r => r.group === key);
      return line(label, winner ? "+" + fmt(winner.points) : "0", winner ? escaped(winner.title) : "暂无计入项目");
    }).join("");
    const contributions = panel("加分构成", "star", bonus + line("计入加分", fmt(s.bonus) + " / 5",
      s.raw > 5 ? `合计 ${fmt(s.raw)} 分，超出部分不计` : "每大类仅计最高一项") +
      s.candidates.map(r => line(button("edit", escaped(r.title), "quiet ac-name", r.id), fmt(r.points),
        [rules.groups[r.group], r.plan ? "模拟" : r.approved ? "已认定" : "待认定",
          s.winners.includes(r) ? "类别最高" : simulation || r.approved ? "同类取高" : "未计入"].join(" · "))).join(""),
      button("award", "＋ 成果"), "projects-panel");
    const academic = panel("智育成绩", "book", line("前三学年相关课程", fmt(intellect.score),
      `${intellect.list.length} 门 · ${fmt(intellect.credits)} 学分 · 正考及备案缓考`)
      + note("Σ（成绩 × 学分 × 系数）÷ Σ 学分。下方按学年汇总，分母不乘系数。")
      + [1, 2, 3].map(y => {
        const part = intellect.list.filter(r => r.year === y);
        const credits = part.reduce((n, r) => n + r.credit, 0);
        const total = part.reduce((n, r) => n + r.score * r.credit * r.factor, 0);
        return line(years[y], fmt(credits ? total / credits : null), `${part.length} 门 · ${fmt(credits)} 学分`);
      }).join(""), button("course", "＋ 课程"));
    const flag = v => v === "yes" ? "满足" : v === "no" ? "未满足" : "待确认";
    const goal = panel("目标与资格", "target",
      line("专业方向排名", target.rank == null ? "待填" : "前 " + target.rank + "%",
        target.rank == null ? "普通推免参考线为前 40%" : target.rank <= 40 ? "达到历史排名门槛，仍受名额限制" : "尚未达到历史排名门槛")
      + line("必修课程与学分", flag(target.eligible)) + line("学位英语要求", flag(target.language))
      + line("目标综合成绩", fmt(target.goal), `剩余 ${fmt(target.remaining)} 学分，假设系数为 1`)
      + line("剩余课程所需均分", s.required == null ? "待填目标" : fmt(Math.max(0, s.required)),
        s.required > 100 ? "超过百分制上限，可重新评估目标或加分。" : "按当前加分估算，仍须通过必修课程。")
      + note("还需核对品德、诚信、处分等基本条件及学院细则。竞赛与科创须通过审核答辩。"),
      button("target", "设置目标"), "growth-panel");
    return `<div class="ac-columns"><div class="column">${academic}${contributions}</div>${goal}</div>`;
  }

  function scholarship(s) {
    const r = s.review;
    return `<div class="column">${panel("评选范围内排名", "target", note(
      `学业前 ${fmt(r.study)}%　·　综合前 ${fmt(r.overall)}%　·　体测 ${fmt(r.fitness)} 分。使用填报排名，模拟成果不改变排名。`),
      button("review", "填写排名与条件"))}
      <div class="ac-schools">${rules.scholarships(r).map(([title, money, checks, hint]) => {
        const values = Object.values(checks);
        const status = values.includes(false) ? "有未满足项" : values.includes(null) ? "待补充" : "所列条件满足";
        return panel(title, "star", line(money + " 元", status)
          + Object.entries(checks).map(([k, v]) => line(k, v == null ? "待填" : v ? "满足" : "未满足")).join("")
          + note(hint), "", "growth-panel");
      }).join("")}</div>
      ${note("同学年，国奖与国家励志奖不可兼得，优秀学生与专项奖不可兼得。仅核对所列条件，实际结果以评审为准。")}</div>`;
  }

  function records(kind) {
    const list = rows().filter(r => ["course", "activity", "award"].includes(r.type) &&
      (r.year === year || (!kind && allYears)) && (kind ? r.type === kind : filter === "all" || r.type === filter));
    if (!list.length) return empty(kind ? "按活动类型登记次数或学时，避免重复填报。" : "当前范围没有记录。可从上方添加课程、活动或成果。");
    return list.map(r => {
      const detail = r.type === "course" ? `${r.credit} 学分 · ${exams[r.exam]} · ${r.exam === "retry" ? "不计入" : scopes[r.scope]} · 系数 ${r.factor}`
        : r.type === "activity" ? rules.activities[r.kind]
        : [rules.awards[r.kind], r.detail, r.points ? `推免 ${r.points} 分${r.approved ? "已认定" : "待认定"}` : ""].filter(Boolean).join(" · ");
      const value = r.type === "course" ? r.score + " 分" : r.type === "activity" ? r.count + (r.kind === "hours" ? " 学时" : " 次")
        : "发展 " + fmt(rules.development(r));
      return line(button("edit", escaped(r.title), "quiet ac-name", r.id), value,
        `${r.plan ? "【模拟】" : ""}${years[r.year].slice(0, 2)} · ${escaped(detail)}${r.note ? "<br>" + escaped(r.note) : ""}`);
    }).join("");
  }

  function page() {
    const original = rules.calculate(rows(), year);
    const summary = simulation ? rules.calculate(rows(), year, true) : original;
    const ledger = () => panel("个人明细", "pen", records(), segments({all: "全部", course: "课程", activity: "活动", award: "成果"}, filter, "filter")
      + button("batch", "批量粘贴课程")
      + button("range", allYears ? "仅看所选学年" : "查看全部学年"));
    const policy = tab === "recommend" ? "2025 届校级通知 · 仅供参考，按学院要求核对系数及成果。推免跨学年累计，年份选择仅影响年度数据和新增记录。"
      : "综测参考 AI+ 2026–27 细则（2026 级起，大一至大二），推免参考 2025 届通知。仅供试算。";
    return `<div class="column ac">
      <div class="ac-tools">${segments(tabs, tab, "tab")}<div>
        <select id="ac-year" aria-label="选择学年">${opt(years, year)}</select>
        <label><input id="ac-sim" type="checkbox" ${simulation ? "checked" : ""}> 含模拟与待认定加分</label></div></div>
      ${overview(summary, original)}
      <div class="ac-tools"><p>${simulation ? "<b>模拟中 · </b>" : ""}${policy}</p><div>
        ${["course", "activity", "award"].map(k => button(k, "＋ " + names[k], "button " + (k === "course" ? "primary" : "secondary"))).join("")}
      </div></div>
      ${{year: annual, recommend, scholarship, ledger}[tab](summary)}
    </div>`;
  }

  const field = (label, name, value = "", limit = 120, required = false) =>
    `<label>${label}<input name="${name}" maxlength="${limit}" value="${escaped(value)}" ${required ? "required" : ""}></label>`;
  const num = (label, name, value, min = 0, max = 100, required = false) =>
    `<label>${label}<input type="number" step="any" min="${min}" max="${max}" name="${name}" value="${escaped(value)}" ${required ? "required" : ""}></label>`;
  const select = (label, name, choices, value) => `<label>${label}<select name="${name}">${opt(choices, value)}</select></label>`;
  const check = (label, name, value) => `<label class="inline-check"><input name="${name}" type="checkbox" ${value ? "checked" : ""}>${label}</label>`;
  const tri = (label, name, r) => select(label, name, {"": "待确认", yes: "是", no: "否"}, r[name]);
  const grid = (...parts) => `<div class="ac-fields">${parts.join("")}</div>`;

  function reviewForm(r) {
    const grade = {"": "待定级", A: "A · 95", B: "B · 92", C: "C · 89", D: "D · 86"};
    const group = Object.entries(rules.dimensions).map(([k, label]) => grid(
      select(label, k, grade, r[k]), num("互评", k+"Peer", r[k+"Peer"]), num("辅导员", k+"Tutor", r[k+"Tutor"]))).join("");
    return note("评议成绩可留空。互评填去掉一个最高分和最低分后的均分，辅导员填两院平均分。等级按班级公示或自行假设填写。")
      + group + note("以下均填前百分之几，例如前 8% 填 8。基础排名用于分档，综合排名用于评奖。")
      + grid(num("基础排名 %", "band", r.band, .001), num("学业排名 %", "study", r.study, .001), num("综合排名 %", "overall", r.overall, .001))
      + grid(num("体测成绩", "fitness", r.fitness), tri("至少一次体测合格", "fitPass", r), tri("申请时已大二及以上", "eligible", r))
      + grid(tri("无挂科（含体测实践）", "passed", r), tri("两学年困难认定通过", "aid", r))
      + grid(tri("国奖特殊申请预审通过", "exception", r), tri("有突出单项表现", "specialty", r));
  }

  function awardForm(r) {
    const kind = r.kind || "mcm";
    return select("成果类型", "kind", rules.awards, kind)
      + `<div id="ac-presets"></div>`
      + grid(field("奖级、考核或作者顺位", "detail", r.detail), field("同项标识（选填）", "key", r.key, 100))
      + note("同学年同项取最高。不同选拔阶段填相同标识，默认按类型与名称区分。美赛、国赛数模、大英赛和体测默认各取一次。")
      + grid(num("综测参考分", "base", r.base ?? 0, 0, 100, true), num("综测权重", "weight", r.weight ?? 1, 0, 10, true),
        check("非主力或半学期减半", "half", r.half))
      + grid(select("推免类别", "group", {"": "不计入", ...rules.groups}, r.group),
        num("推免分值", "points", r.points ?? 0, 0, 5, true))
      + check("已核实推免认定条件并通过所需审核、答辩", "approved", r.approved)
      + note("待认定加分只在模拟中计入推免。综测按上方分值计算，无法确认的可填 0。");
  }

  function entryForm(type, r) {
    let body;
    if (type === "course") {
      body = grid(num("学分", "credit", r.credit, .01, 100, true), num("百分制成绩", "score", r.score, 0, 100, true),
        num("推免系数", "factor", r.factor ?? 1, 0, 10, true))
        + grid(select("考试类型", "exam", exams, r.exam), select("计入范围", "scope", scopes, r.scope))
        + note("综测按第一学位相关课程计算，推免按学院目录计算。补考与重修仅存档。同门课程请编辑原记录，避免重复。")
        + (r.id ? "" : note("多门课程可到「课程与成果」批量粘贴。"));
    } else if (type === "activity") {
      body = grid(select("活动类型", "kind", rules.activities, r.kind), num("次数 / 学时", "count", r.count ?? 1, .01, 10000, true))
        + note("体育活动请用运动项目作名称，如“羽毛球”，同名合计最多 15 分。劳育学时填本学年增量，其他活动填整数次数。");
    } else body = awardForm(r);
    return grid(select("所属学年", "year", years, r.year || year), check("模拟记录", "plan", r.plan))
      + field("名称", "title", r.title, 120, true) + body
      + `<label>证明材料位置或备注<textarea name="note" maxlength="800" rows="2">${escaped(r.note)}</textarea></label>`;
  }

  function targetForm(r) {
    return grid(num("推免综合排名 %", "rank", r.rank, .001), num("目标综合分", "goal", r.goal, 0, 200),
      num("剩余学分", "remaining", r.remaining, .01, 300))
      + grid(tri("必修课程与学分已满足", "eligible", r), tri("英语达到学位要求", "language", r))
      + note("排名填专业方向前百分之几。目标和剩余学分跨学年共用，推算时假定剩余课程系数为 1，模拟新增课程后请相应调整剩余学分。");
  }

  function awardPreset(form, initialize) {
    const f = form.elements, k = f.kind.value;
    const main = $("#ac-presets");
    const preset = (label, key, values) => select(label, key, values, "");
    const title = rules.awards[k];
    const presets = {
      mcm: ["美赛奖项", {"": "请选择", O: "O · Outstanding Winner", F: "F · Finalist", M: "M · Meritorious Winner", H: "H · Honorable Mention"}],
      cet6: ["六级成绩", {"": "请选择", 2: "通过", 4: "优秀"}],
      fitness: ["学年最高等级", {"": "请选择", 1: "优秀", "0.5": "良好"}],
      cadre: ["考核结果", {"": "请选择", 6: "优秀学生干部称号", 4: "优", 2: "良 / 无院级以上奖状", 1: "一般"}],
    };
    const hints = {
      mcm: "美赛 O / F / M / H 对应推免 3 / 2.5 / 1.5 / 1。综测奖级与权重需单独确认。",
      math: "按学科竞赛表。学科竞赛须由电子科技大学牵头。",
      english: "综测按语言类竞赛，推免按文体竞赛。奖级特殊时手动修正。",
      science: "推免仅限目录赛事且由电子科技大学牵头，请按实际认定奖级调整。",
      culture: "仅推免目录内赛事可加分，按认定名次调整。",
      paper: "综测作者顺位参考 6 / 4 / 2 / 1 分，刊会权重 2 / 1.5 / 1 / 0.5。推免要求第一作者、学校第一署名且刊物合规，最高 2 分。",
      patent: "按附件核对申请、授权及署名情况。推免须正式授权国家发明专利、学校名义且署名合规，最高 1 分。",
      cadre: "团支书参考权重 0.6–1.1，请按认定值填写。兼任以一项为主，半学期减半。",
      cet6: "仅在获认定当年计入综测。", fitness: "同学年取最高分。",
      other: "请按实际认定填写分值、权重和推免类别。"
    };
    const contest = ["science", "culture", "english", "math"].includes(k);
    const group = contest || k === "mcm" ? "contest" : ["patent", "paper"].includes(k) ? "innovation" : "";
    if (initialize) {
      if (!f.title.value || Object.values(rules.awards).includes(f.title.value)) f.title.value = title;
      f.base.value = f.points.value = 0;
      f.weight.value = k === "cadre" || k === "mcm" ? 0 : 1;
      f.group.value = group;
      f.detail.value = f.key.value = "";
      f.approved.checked = f.half.checked = false;
    }
    f.group.disabled = k !== "other";
    const choices = contest ? grid(preset("参考级别", "level", {"": "请选择", ...rules.levels}),
      preset("参考奖级", "prize", {"": "请选择", first: "一等奖", second: "二等奖", third: "三等奖", extra: "鼓励奖"}))
      : presets[k] ? preset(presets[k][0] + " · 快填", "result", presets[k][1]) : "";
    main.innerHTML = choices + note(hints[k]);
    main.onchange = () => {
      if (contest) {
        if (!f.level.value || !f.prize.value) return;
        const p = rules.preset(k, f.level.value, f.prize.selectedIndex - 1);
        f.base.value = p.base;
        f.weight.value = p.weight;
        f.points.value = p.points;
        f.detail.value = rules.levels[f.level.value] + f.prize.selectedOptions[0].text;
      } else if (f.result.value) {
        if (k === "mcm") f.points.value = rules.mcm[f.result.value];
        else f.base.value = f.result.value;
        f.detail.value = f.result.selectedOptions[0].text;
      }
      f.approved.checked = false;
    };
  }

  function batchCourses() {
    dialog.innerHTML = `<form class="dialog-content"><header class="dialog-header"><h2 id="academic-title">批量粘贴课程</h2>
      <button class="icon-button" type="button" data-action="close" aria-label="关闭">${icon("close")}</button></header>
      ${grid(select("学年", "year", years, year), select("统一计入范围", "scope", scopes, "both"))}
      ${note("从表格复制正考课程，每行按课程名、学分、百分制成绩、推免系数排列。用制表符或逗号分隔，省略系数时按 1 计算。")}
      <label>课程数据<textarea name="courses" rows="6" maxlength="50000" placeholder="数学分析,5,92,1&#10;大学物理,3,88" required></textarea></label>
      <div id="ac-preview"></div><p class="form-message" role="status"></p>
      <footer class="dialog-footer"><button type="button" class="button secondary" data-action="close">取消</button>
      <button class="button primary" type="submit" disabled>确认导入</button></footer></form>`;
    const form = dialog.querySelector("form");
    function preview() {
      const f = form.elements;
      const {items, errors} = rules.parseCourses(f.courses.value, Number(f.year.value), f.scope.value, rows());
      const blocked = !items.length || errors.length > 0;
      form.querySelector("[type=submit]").disabled = blocked;
      $("#ac-preview").innerHTML = items.length ? note(`共 ${items.length} 门，${fmt(items.reduce((sum, r) => sum + r.credit, 0))} 学分`)
        + items.map(r => line(escaped(r.title), `${r.score} 分 · 系数 ${r.factor}`, r.credit + " 学分")).join("") : "";
      form.querySelector(".form-message").textContent = errors.slice(0, 3).join(" ");
      return blocked ? [] : items;
    }
    form.oninput = preview;
    form.onsubmit = async event => {
      event.preventDefault();
      const items = preview().map(r => ({...r, id: crypto.randomUUID()}));
      if (!items.length) return;
      if (await persist([...items, ...rows()], form, `已导入 ${items.length} 门课程`)) {
        year = items[0].year;
        filter = "course";
        allYears = false;
        render();
      }
    };
    openDialog(dialog);
    form.elements.courses.focus();
  }

  function edit(type, id) {
    if (type === "review") id = "review-" + year;
    if (type === "target") id = "target";
    const r = rows().find(row => row.id === id) || {};
    const title = type === "review" ? years[year] + " · " : type === "target" ? "" : r.id ? "编辑" : "新增";
    dialog.innerHTML = `<form class="dialog-content"><header class="dialog-header">
      <h2 id="academic-title">${title + names[type]}</h2><button class="icon-button" type="button" data-action="close" aria-label="关闭">${icon("close")}</button></header>
      ${type === "review" ? reviewForm(r) : type === "target" ? targetForm(r) : entryForm(type, r)}
      <p class="form-message" role="status"></p><footer class="dialog-footer">
        ${r.id ? button("remove", "删除", "quiet danger", id) : ""}
        <button type="button" class="button secondary" data-action="close">取消</button>
        <button type="submit" class="button primary">保存</button></footer></form>`;
    const form = dialog.querySelector("form");
    const fields = form.elements;
    if (type === "award") {
      awardPreset(form, !r.id);
      fields.kind.onchange = () => awardPreset(form, true);
    }
    form.onsubmit = async event => {
      event.preventDefault();
      const row = {type, id: id || crypto.randomUUID(), year: type === "target" ? 1 : year};
      for (const el of form.elements) {
        if (!el.name || el.closest("#ac-presets")) continue;
        row[el.name] = el.type === "checkbox" ? el.checked : el.type === "number" || el.name === "year"
          ? el.value === "" ? null : Number(el.value) : el.value.trim();
      }
      if (type === "award") {
        const cap = rules.bonusCap(row.kind, row.group);
        if (row.points > cap) return announce("该类别推免分值上限为 " + cap + " 分。", form);
      }
      if (!rules.valid([row])) return announce("请核对名称、数值或活动次数（学时以外须填整数）。", form);
      if (await persist(replace(rows(), row), form, "已保存" + names[type])) {
        if (row.plan) simulation = true;
        if (fields.year) year = row.year;
        render();
      }
    };
    openDialog(dialog);
    dialog.scrollTop = 0;
  }

  function persist(academics, container, message) {
    return save({studio: {...state.studio, academics}}, message, container);
  }

  document.addEventListener("click", event => {
    const btn = event.target.closest("[data-ac]");
    if (!btn) return;
    const {ac, ref} = btn.dataset;
    if (ac === "batch") return batchCourses();
    if (ac === "tab") tab = ref;
    else if (ac === "filter") filter = ref;
    else if (ac === "range") allYears = !allYears;
    else if (ac === "remove") {
      if (!btn.dataset.confirm) {
        btn.dataset.confirm = "1";
        btn.textContent = "确认删除";
        return;
      }
      return void persist(rows().filter(r => r.id !== ref), dialog, "已删除记录");
    } else if (ac === "edit") return edit(rows().find(r => r.id === ref).type, ref);
    else return edit(ac);
    render();
    if (ac === "tab") workbenchPixels.switchContent($("#view-content"));
  });
  document.addEventListener("change", event => {
    if (event.target.id === "ac-year") year = Number(event.target.value);
    else if (event.target.id === "ac-sim") simulation = event.target.checked;
    else return;
    render();
  });
  return {page};
})();

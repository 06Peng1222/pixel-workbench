"use strict";

const $ = (selector) => document.querySelector(selector);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const areas = {
  campus: {name: "学生工作", icon: "people", description: "活动、班团事务与交接"},
  competition: {name: "竞赛", icon: "star", description: "赛事进度、作品与答辩"},
  study: {name: "专业课", icon: "book", description: "课程作业、知识整理与复习"},
  research: {name: "科研", icon: "flask", description: "课题、论文与实验"},
  life: {name: "生活", icon: "leaf", description: "每日打卡与月历"},
  notes: {name: "其他", icon: "pen", description: "随手记与其他事项"},
};
const ddlCategories = {study: "course", notes: "other"};
const kinds = {progress: "进展", result: "成果", reflection: "复盘"};
const commonStages = {planning: "计划中", active: "进行中", blocked: "待推进", done: "已完成"};
const areaStages = {
  campus: {preparing: "筹备中", running: "执行中", handoff: "待交接"},
  competition: {registration: "报名组队", building: "制作作品", submission: "准备提交", defense: "准备答辩"},
  research: {scoping: "确定课题", reading: "调研中", experiment: "实验中", writing: "整理成果"},
};
const recordFields = {
  mistake: ["正确思路", "错误原因", "下一步验证"],
  concept: ["我的解释", "容易混淆的地方", "应用场景"],
  weekly: ["本周收获", "卡住的事", "下周第一步"],
  paper: ["文献线索与页码", "要点与证据", "想继续追的问题"],
  "literature-review": ["我的理解", "证据、差异和局限", "下一步线索"],
  experiment: ["问题与条件", "结果与复现", "下一轮"],
  "learning-practice": ["初稿与解题证据", "订正、第一处分叉与合书复述", "下次先补的一步"],
  "learning-review": ["独立完成的题及结果", "错因、变式核对与三项自评", "科研迁移与下次先补的一步"],
  meeting: ["本次进展", "讨论的问题", "决议与会后动作"],
  "day-plan": ["主题与安排", "分工与通知", "待确认项"],
  "day-note": ["开展情况", "内容与成果", "材料与后续"],
  "day-archive": ["材料与位置", "上报状态", "待补与复盘"],
  "class-work": ["事项与来源", "经过与结果", "负责人、下一步与时间"],
  prep: ["目标与分工", "物料与场地", "下一项交付"],
  followup: ["沟通对象与事项", "已定与待确认", "跟进动作"],
  handoff: ["结果与材料", "经验与遗留问题", "接手事项"],
  moment: ["这一刻", "当时的感受", "想记住的事"],
  idea: ["想法", "来源", "可以先做的事"],
  good: ["一件好事", "对我的意义", "想记住的话"],
  "contest-brief": ["赛题、规则与评分", "队员分工", "最近一个里程碑"],
  "contest-delivery": ["要提交的材料", "文件版本、位置与验收结果", "待补内容与负责人"],
  "contest-defense": ["演示重点与讲稿", "彩排反馈与评委问题", "下一轮改进"],
};
const recordTemplates = {
  campus: {prep: "活动筹备", followup: "沟通跟进", handoff: "交接记录", "class-work": "班团事务",
    "day-plan": "团日方案", "day-note": "团日纪实", "day-archive": "团日归档"},
  study: {mistake: "错题复盘", concept: "知识梳理", weekly: "每周复习"},
  competition: {"contest-brief": "赛题与分工", "contest-delivery": "提交清单", "contest-defense": "答辩彩排"},
  research: {experiment: "实验日志", meeting: "组会纪要", paper: "文献笔记", "literature-review": "文献综述",
    "learning-practice": "学习短课", "learning-review": "学习周验收"},
  life: {moment: "生活日记", idea: "灵感", good: "一件好事"},
};
const projectCopy = {
  campus: ["活动", "活动名称", "负责人 / 分工", "活动目标与交付", "待跟进事项"],
  study: ["课程", "课程名称", "任课老师 / 学习搭档", "学习目标与考核要求", "下一复习主题"],
  competition: ["赛事", "赛事 / 作品名称", "队员与分工", "赛题与作品要求", "下一里程碑"],
  research: ["课题", "课题名称", "导师 / 合作者", "研究问题与预期成果", "下一项验证"],
  life: ["个人目标", "目标名称", "同行伙伴", "想达成的改变", "下一次行动"],
  notes: ["项目", "项目名称", "负责 / 协作", "目标或交付物", "下一步"],
};
const labels = ["做了什么", "学到了什么", "下一步"];
const pages = {overview: "总览", plans: "每日计划", desk: "DDL 清单", projects: "项目", growth: "历史记录", academics: "推免与综测"};
const filters = {active: "待完成", overdue: "已逾期", today: "今天到期", soon: "未来 7 天", done: "已完成", all: "全部"};
const defaultLead = [1440, 60, 0];
const longDate = new Intl.DateTimeFormat("zh-CN", {year: "numeric", month: "long", day: "numeric", weekday: "long"});
const weekdayFormat = new Intl.DateTimeFormat("zh-CN", {weekday: "short"});
const clockFormat = new Intl.DateTimeFormat("zh-CN", {hour: "2-digit", minute: "2-digit", hourCycle: "h23"});
const timerKey = "pixel-workbench-focus";
let state;
let view = "overview";
let projectId = "";
let filter = "active";
let areaFilter = "";
let kindFilter = "";
let radarDay = "";
let clockSignature = "";
let writing = false;
let desktopOnline = false;
let health;
let deadlineEdit;
let recordEdit;
let recordPlan;
let projectEdit;
let completing;
let timerDuration = 25;
let timer = readTimer();
let loggingFocus = false;
let focusRetryAt = 0;
let today = dateKey();
const deadlineForm = $("#deadline-form");
const recordForm = $("#record-form");
const projectForm = $("#project-form");

function escaped(value) {
  const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  return String(value ?? "").replace(/[&<>"']/g, (char) => entities[char]);
}

function dateKey(value = Date.now()) {
  const date = new Date(value);
  return new Date(+date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function dayAt(day) {
  return new Date(day + "T00:00:00");
}

function offsetDay(day, count) {
  const date = dayAt(day);
  date.setDate(date.getDate() + count);
  return dateKey(date);
}

function weekBounds() {
  const start = offsetDay(today, -((dayAt(today).getDay() + 6) % 7));
  return [start, offsetDay(start, 6)];
}

function shortDay(day) {
  return `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
}

function areaOf(category) {
  return ({course: "study", other: "notes"})[category] || category;
}

function recordKind(record) {
  if (record.kind) return record.kind;
  if (["mistake", "weekly", "literature-review", "handoff"].includes(record.template)) return "reflection";
  return ["good", "day-archive"].includes(record.template) ? "result" : "progress";
}

function projectStage(project) {
  return areaStages[project.category]?.[project.stage] || commonStages[project.stage];
}

function currentProject() {
  return state.studio.projects.find((project) => project.id === projectId);
}

function replace(rows, item) {
  return rows.some(({id}) => item.id === id) ? rows.map((row) => row.id === item.id ? item : row) : [item, ...rows];
}

function action(op, label, className = "quiet", id = "", symbol = "") {
  return `<button type="button" class="${className}" data-action="${op}" data-id="${escaped(id)}">${symbol ? icon(symbol) : ""}${escaped(label)}</button>`;
}

function viewLink(next, label, className = "quiet") {
  return `<button type="button" class="${className}" data-view="${next}">${label}</button>`;
}

function areaTag(category) {
  const area = areaOf(category);
  return `<span class="area-tag" data-area="${area}"><span class="color-dot"></span>${areas[area].name}</span>`;
}

function empty(message, control = "") {
  return `<div class="empty"><p>${message}</p>${control}</div>`;
}

function panel(title, symbol, content, controls = "", className = "") {
  return `<section class="panel ${className}"><header class="panel-header"><h2>${icon(symbol)}${title}</h2>${controls}</header>${content}</section>`;
}

function activeDeadlines(rows = state.deadlines) {
  return rows.filter((ddl) => !ddl.done).sort((a, b) => a.due - b.due);
}

function countDeadlines(rows, now) {
  const last = offsetDay(today, 6);
  let overdue = 0;
  let dueToday = 0;
  let soon = 0;
  for (const ddl of rows) {
    const day = dateKey(ddl.due);
    if (ddl.due <= now) overdue++;
    else {
      if (day === today) dueToday++;
      if (day <= last) soon++;
    }
  }
  return {overdue, dueToday, soon};
}

function timing(ddl, now) {
  const day = dateKey(ddl.due);
  if (ddl.done) return ["已完成", "complete"];
  if (ddl.due <= now) return ["已逾期", "overdue"];
  if (day === today) return ["今天", "today"];
  if (day === offsetDay(today, 1)) return ["明天", "soon"];
  return [day <= offsetDay(today, 6) ? "7天内" : "待完成", "later"];
}

const expandedDeadlines = new Set();

function subtaskList(ddl) {
  const tasks = ddl.subtasks || [];
  if (!tasks.length) return "";
  const done = tasks.filter((task) => task.done).length;
  return `<details class="subtasks" data-id="${escaped(ddl.id)}"${expandedDeadlines.has(ddl.id) ? " open" : ""}>
    <summary>子项目 <strong>${done}/${tasks.length}</strong>
      <progress value="${done}" max="${tasks.length}" aria-label="子项目完成进度"></progress></summary>
    ${tasks.map((task) => `<button type="button" class="subtask" data-action="toggle-subtask" data-id="${escaped(ddl.id)}"
      data-task="${escaped(task.id)}" aria-pressed="${task.done}">
      <span class="check-button${task.done ? " checked" : ""}">${icon("check")}</span><span>${escaped(task.title)}</span>
    </button>`).join("")}
    ${action("edit-ddl", "编辑子项目", "quiet", ddl.id, "pen")}
  </details>`;
}

document.addEventListener("toggle", ({target}) => {
  if (!target.matches(".subtasks")) return;
  if (target.open) expandedDeadlines.add(target.dataset.id);
  else expandedDeadlines.delete(target.dataset.id);
}, true);

// Read each count/checklist after the previous click has been persisted.
let progressWrites = Promise.resolve();
function queueProgress(change) {
  progressWrites = progressWrites.then(change, change);
  return progressWrites;
}

async function toggleSubtask(ddl, button) {
  const task = ddl?.subtasks?.find((item) => item.id === button.dataset.task);
  if (!task) return;
  const subtasks = replace(ddl.subtasks, {...task, done: !task.done});
  const message = subtasks.every((item) => item.done) && !ddl.done ? "子项目已全部完成，可以确认主项了" : "子项目进度已更新";
  expandedDeadlines.add(ddl.id);
  const feedback = task.done ? {} : {tone: subtasks.every((item) => item.done) ? "complete" : "step",
    point: button.querySelector(".check-button").getBoundingClientRect()};
  if (await save({deadlines: replace(state.deadlines, {...ddl, subtasks})}, message, null, false, feedback)) {
    $(`.subtasks[data-id="${CSS.escape(ddl.id)}"] [data-task="${CSS.escape(task.id)}"]`)?.focus({preventScroll: true});
  }
}

function deadlineRows(rows, now) {
  return rows.map((ddl) => {
    const [status, tone] = timing(ddl, now);
    const project = state.studio.projects.find((item) => item.id === ddl.project);
    const fullDate = longDate.format(ddl.due) + " " + clockFormat.format(ddl.due);
    return `<li class="ddl-row${ddl.done ? " is-done" : ""}">
      <button type="button" class="check-button ${ddl.done ? "checked" : ""}" data-action="toggle-ddl" data-id="${escaped(ddl.id)}" aria-pressed="${ddl.done}" aria-label="${ddl.done ? "恢复待办" : "标为完成"}：${escaped(ddl.title)}">${icon("check")}</button>
      <button type="button" class="row-title" data-action="edit-ddl" data-id="${escaped(ddl.id)}"><strong>${escaped(ddl.title)}</strong>${project ? `<small>${escaped(project.title)}</small>` : ""}</button>
      ${areaTag(ddl.category)}
      <time class="due-time" datetime="${new Date(ddl.due).toISOString()}" title="${escaped(fullDate)}"><span>${shortDay(dateKey(ddl.due))}</span> <span>${clockFormat.format(ddl.due)}</span></time>
      <span class="ddl-status ${tone}">${status}</span>
      <div class="row-actions">${ddl.done ? "" : `<details class="row-more">
        <summary aria-label="更多操作：${escaped(ddl.title)}" title="更多操作">···</summary>
        <div>${workbenchOrganizer.scheduleButton("deadline", ddl.id)}
          ${action("complete-with-record", "完成并记成果", "quiet", ddl.id, "pen")}</div>
      </details>`}</div>
      ${subtaskList(ddl)}
    </li>`;
  }).join("");
}

function deadlineList(rows, now, fallback) {
  return rows.length ? `<ul class="row-list">${deadlineRows(rows, now)}</ul>` : fallback;
}

function weekEntries() {
  const [start, end] = weekBounds();
  return sortedEntries().filter((entry) => entry.day >= start && entry.day <= end);
}

function weekCompletedDeadlines() {
  const [start, end] = weekBounds();
  return state.deadlines.filter((ddl) => {
    if (!ddl.done || !ddl.completedAt) return false;
    const day = dateKey(ddl.completedAt);
    return day >= start && day <= end;
  });
}

function sortedEntries() {
  return [...state.entries].sort((a, b) => b.day.localeCompare(a.day) || b.updated - a.updated);
}

function sortedProjects(rows = state.studio.projects) {
  return [...rows].sort((a, b) => Number(a.stage === "done") - Number(b.stage === "done") || b.updated - a.updated);
}

function radar(active, now) {
  const start = dayAt(today);
  const days = Array.from({length: 7}, (_, index) => {
    const day = offsetDay(today, index);
    const count = active.filter((item) => dateKey(item.due) === day).length;
    const weekday = ["日", "一", "二", "三", "四", "五", "六"][(start.getDay() + index) % 7];
    return `<button type="button" class="radar-day" data-action="radar" data-id="${day}" data-load="${Math.min(count, 4)}"${index ? "" : ' aria-current="date"'}
      aria-pressed="${radarDay === day}" aria-label="${shortDay(day)}，${count} 项待完成">
      <span>${index === 0 ? "今天" : "周" + weekday}</span><strong>${shortDay(day)}</strong><span class="load-count">${count}</span></button>`;
  }).join("");
  const {overdue, dueToday} = countDeadlines(active, now);
  const rows = radarDay ? active.filter((item) => dateKey(item.due) === radarDay) : active.slice(0, 6);
  const toolbar = `<div class="list-caption"><span>${radarDay ? shortDay(radarDay) + " · " + rows.length + " 项待完成" : [overdue && overdue + " 项逾期", dueToday && dueToday + " 项今天到期", active.length + " 项待完成"].filter(Boolean).join(" · ")}</span>
    ${radarDay ? action("radar", "查看最近") : '<span class="caption-end">截止时间</span>'}</div>`;
  return panel("截止雷达", "calendar", `<div class="radar">${days}</div>${toolbar}
    ${deadlineList(rows, now, empty(radarDay ? "这一天没有待完成的 DDL。" : "还没有待完成的 DDL。", action("new-ddl", "添加 DDL", "quiet", "", "plus")))}`,
    viewLink("desk", "全部 DDL " + icon("arrow")), "deadline-panel");
}

function projectRows(projects, showCategory = false) {
  return `<ul class="row-list">${projects.map((project) => {
    const note = project.stage !== "done" && project.next ? "下一步 · " + project.next : project.objective;
    return `<li class="project-row">
      <div class="project-copy"><button type="button" class="row-title" data-action="open-project" data-id="${escaped(project.id)}"><strong>${escaped(project.title)}</strong></button>
        ${note ? `<small>${escaped(note)}</small>` : ""}</div>
      ${showCategory ? areaTag(project.category) : ""}
      <span class="project-stage ${project.stage}">${projectStage(project)}${project.month ? " · " + escaped(project.month) : ""}</span>
    </li>`;
  }).join("")}</ul>`;
}

function weekCompletedPlans() {
  const [start, end] = weekBounds();
  return (state.studio.plans || []).filter((row) => row.done && row.day >= start && row.day <= end)
    .sort((a, b) => a.day.localeCompare(b.day));
}

function overview(active, now) {
  const [start, end] = weekBounds();
  const summary = `<div class="weekly-summary">
    <p>${shortDay(start)} – ${shortDay(end)} · 已完成</p>
    <div><span><strong>${weekCompletedPlans().length}</strong>项计划</span>
      <span><strong>${weekCompletedDeadlines().length}</strong>项 DDL</span></div>
    ${state.entries.length ? viewLink("growth", "历史记录 " + icon("arrow")) : ""}
  </div>`;
  return `<div class="dashboard overview-grid">
    <div class="column">${workbenchOrganizer.plans(true)}${radar(active, now)}</div>
    <div class="column">${workbenchOrganizer.todayHabits()}
      ${panel("本周回顾", "path", summary, action("week", "查看明细", "quiet", "", "arrow"), "week-panel")}</div>
  </div>`;
}

function selectOptions(values, selected) {
  return Object.entries(values).map(([key, value]) => `<option value="${escaped(key)}"${key === selected ? " selected" : ""}>${escaped(value)}</option>`).join("");
}

const areaNames = Object.fromEntries(Object.entries(areas).map(([key, area]) => [key, area.name]));

function ddlPage(now) {
  const active = activeDeadlines();
  const {overdue, dueToday, soon} = countDeadlines(active, now);
  const counts = {active: active.length, overdue, today: dueToday, soon, done: state.deadlines.length - active.length};
  const controls = `<div class="list-controls"><div class="segments">${Object.entries(filters).map(([key, label]) =>
    `<button type="button" data-action="ddl-filter" data-id="${key}" aria-pressed="${filter === key}">${label}${counts[key] ? ` <span>${counts[key]}</span>` : ""}</button>`).join("")}</div>
    <div class="search-tools"><select id="area-filter" aria-label="按方向筛选">${selectOptions({"": "全部方向", ...areaNames}, areaFilter)}</select>
    <label class="search">${icon("search")}<input type="search" id="ddl-search" aria-label="搜索 DDL" placeholder="搜索标题、子项目或备注"></label></div></div>`;
  return panel("截止事项", "calendar", controls + '<div id="filtered-ddls"></div>',
    action("reminders", "提醒设置", "quiet", "", "bell"), "ddl-page");
}

function renderFilteredDeadlines(now) {
  const query = $("#ddl-search").value.trim().toLowerCase();
  const sorted = [...state.deadlines].sort((a, b) => Number(a.done) - Number(b.done) || (a.done ? b.due - a.due : a.due - b.due));
  const rows = sorted.filter((ddl) => {
    const day = dateKey(ddl.due);
    const bucket = {
      all: true, done: ddl.done, active: !ddl.done, overdue: !ddl.done && ddl.due <= now,
      today: !ddl.done && ddl.due > now && day === today,
      soon: !ddl.done && ddl.due > now && day <= offsetDay(today, 6),
    };
    const project = state.studio.projects.find((item) => item.id === ddl.project);
    return bucket[filter] && (!areaFilter || areaFilter === areaOf(ddl.category))
      && [ddl.title, ddl.description, project?.title, ...(ddl.subtasks || []).map((task) => task.title)].some((text) => text?.toLowerCase().includes(query));
  });
  $("#filtered-ddls").innerHTML = deadlineList(rows, now, empty("当前筛选没有 DDL。", action("new-ddl", "新建 DDL", "quiet", "", "plus")));
}

function entryRows(entries, compact, fallback) {
  return entries.length ? `<ul class="row-list">${entries.map((entry) => {
    const snippet = entry.fields.find(Boolean);
    const type = compact && recordTemplates[entry.category]?.[entry.template] || kinds[recordKind(entry)];
    return `<li class="entry-row${compact ? " compact" : ""}">
      <time datetime="${entry.day}">${compact || entry.day.startsWith(today.slice(0, 4)) ? shortDay(entry.day) : entry.day}</time>
      <button type="button" class="row-title" data-action="edit-record" data-id="${escaped(entry.id)}">
        <strong>${escaped(entry.title)}</strong>${!compact && snippet ? `<small>${escaped(snippet)}</small>` : ""}</button>
      ${compact ? "" : areaTag(entry.category)}<span class="kind">${type}</span>
    </li>`;
  }).join("")}</ul>` : fallback;
}

function growthPage() {
  const controls = `<div class="list-controls"><div class="search-tools">
    <select id="area-filter" aria-label="按方向筛选">${selectOptions({"": "全部方向", ...areaNames}, areaFilter)}</select>
    <select id="kind-filter" aria-label="按类型筛选">${selectOptions({"": "全部类型", ...kinds}, kindFilter)}</select>
    <label class="search">${icon("search")}<input type="search" id="entry-search" aria-label="搜索成长记录" placeholder="搜索记录"></label>
    </div></div><div id="filtered-entries"></div>`;
  return panel("记录时间线", "path", controls, action("week", "本周回顾", "quiet", "", "arrow"));
}

function renderFilteredEntries() {
  const query = $("#entry-search").value.trim().toLowerCase();
  const entries = sortedEntries().filter((entry) => (!areaFilter || entry.category === areaFilter)
    && (!kindFilter || recordKind(entry) === kindFilter)
    && [entry.title, ...entry.fields].some((text) => text.toLowerCase().includes(query)));
  $("#filtered-entries").innerHTML = entryRows(entries, false, empty("当前筛选没有记录。"));
}

const projectTabs = {projects: "全部", campus: "学生工作", competition: "竞赛", notes: "其他"};

function projectsPage() {
  const all = view === "projects";
  const projects = sortedProjects().filter((p) => all ? p.category !== "research" : p.category === view);
  const active = projects.filter((p) => p.stage !== "done");
  const archives = projects.filter((p) => p.stage === "done");
  const tabs = Object.entries(projectTabs).map(([key, title]) =>
    `<button type="button" data-view="${key}" aria-pressed="${view === key}">${title}</button>`).join("");
  const monthly = view === "campus";
  if (monthly) archives.sort((a, b) => (b.month || "").localeCompare(a.month || ""));
  const tools = `<div class="project-tools"><div class="segments">${tabs}</div>
    ${monthly ? action("new-project", "建本月团日档案", "quiet", "monthly", "plus") : ""}</div>`;
  const label = all ? "项目" : projectCopy[view][0];
  const list = active.length ? projectRows(active, all) : empty("暂无进行中的" + label + "。");
  const archive = archives.length ? panel(monthly ? "活动与团日档案" : "已完成", "book", projectRows(archives, all)) : "";
  return `<div class="column">${panel("进行中", "target", tools + list,
    action("new-project", "新建" + label, "quiet", "", "plus"), "projects-panel")}${archive}</div>`;
}

function directionPage(now) {
  if (Object.hasOwn(projectTabs, view)) return projectsPage();
  const pending = activeDeadlines().filter((item) => areaOf(item.category) === view);
  const deadlines = pending.length ? panel(view === "life" ? "生活事务" : "科研节点", "calendar",
    deadlineList(pending, now, "")) : "";
  if (view === "life") return `<div class="column">${workbenchOrganizer.habits()}${deadlines}</div>`;
  const projects = sortedProjects().filter((item) => item.category === "research");
  return `<div class="column">${panel("科研项目", "flask", projects.length ? projectRows(projects) : empty("还没有科研项目。"),
    action("new-project", "新建课题", "quiet", "", "plus"), "projects-panel")}${deadlines}${workbenchOrganizer.knowledge()}</div>`;
}

function projectPage(project, now) {
  const deadlines = state.deadlines.filter((item) => item.project === project.id).sort((a, b) => Number(a.done) - Number(b.done) || a.due - b.due);
  const entries = sortedEntries().filter((item) => item.project === project.id);
  const [label, , lead, objective, next] = projectCopy[project.category];
  const step = project.next;
  const info = `<div class="project-info">
    ${project.objective ? `<div><strong>${objective}</strong><p>${escaped(project.objective)}</p></div>` : ""}
    ${project.lead ? `<div><strong>${lead}</strong><p>${escaped(project.lead)}</p></div>` : ""}
    ${project.month ? `<div><strong>团日归档月份</strong><p>${escaped(project.month)}</p></div>` : ""}
    ${step ? `<div><strong>${next}</strong><p>${escaped(step)}</p></div>` : ""}
    ${step && project.stage !== "done" ? `<div class="row-actions">${workbenchOrganizer.scheduleButton("project", project.id)}
      ${action("next-ddl", "设为 DDL", "quiet", project.id, "calendar")}</div>` : ""}
    ${!project.objective && !project.lead && !project.month && !step ? `<p>${projectStage(project)} · ${deadlines.length} 项关联 DDL</p>` : ""}
  </div>`;
  const archive = entries.length ? panel("历史记录", "pen", entryRows(entries, true, "")) : "";
  return `<div class="column">
    ${panel(label + "详情", "target", info, action("edit-project", "编辑" + label, "quiet", project.id, "pen"))}
    ${panel("关联 DDL", "calendar", deadlineList(deadlines, now, empty("暂无关联 DDL。")), action("new-ddl", "添加 DDL", "quiet", "", "plus"))}
    ${archive}</div>`;
}

function render(now = Date.now()) {
  const project = currentProject();
  const inProjects = Object.hasOwn(projectTabs, view) || (project && view !== "research");
  const heading = inProjects ? "项目" : pages[view] || areas[view].name;
  const showOverview = view === "overview";
  const deadlines = activeDeadlines();
  $("#page-title").textContent = showOverview ? "工作台总览" : project?.title || heading;
  $("#breadcrumb").textContent = heading;
  const phase = project ? projectStage(project) : "";
  $("#page-heading").classList.toggle("has-garden", showOverview);
  $("#garden").hidden = !showOverview;
  $("#overview-date").hidden = !showOverview;
  if (showOverview) {
    const date = $("#overview-day");
    date.dateTime = today;
    date.textContent = shortDay(today);
    date.title = longDate.format(now);
    $("#overview-weekday").textContent = weekdayFormat.format(now);
    const next = deadlines.find((ddl) => ddl.due > now);
    const sameDay = next && dateKey(next.due) === today;
    $("#page-subtitle").textContent = next
      ? `${sameDay ? "今天最早截止" : "下个截止"} · ${sameDay ? "" : shortDay(dateKey(next.due)) + " "}${clockFormat.format(next.due)}`
      : deadlines.length ? "有逾期事项待处理" : "暂无待完成的 DDL";
  } else {
    $("#page-subtitle").textContent = project ? `${areas[view].name} · ${phase}`
      : inProjects ? "学生工作、竞赛与其他项目" : areas[view]?.description || {plans: "", desk: "按截止时间推进各方向的交付。", growth: "留存进展、成果和复盘。",
        academics: "示例规则 · 综测按学年统计，推免跨学年累计。"}[view];
  }
  workbenchPixels.render(view, showOverview ? weekCompletedDeadlines().length : undefined);
  $("#page-actions").hidden = !project;
  $("#page-actions").innerHTML = project ? viewLink(inProjects && !Object.hasOwn(projectTabs, view) ? "projects" : view, "返回" + heading, "button secondary") : "";
  for (const item of document.querySelectorAll(".navigation [data-view]")) {
    if (item.dataset.view === (inProjects ? "projects" : view)) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  const profile = state.profile;
  $("#profile-name").textContent = profile.name || "我的工作台";
  $("#profile-stage").textContent = profile.stage || "个人设置";
  $("#avatar").textContent = Array.from(profile.name || "我")[0];
  const urgent = countDeadlines(deadlines, now);
  $("#nav-urgent").textContent = urgent.overdue + urgent.dueToday;
  $("#nav-urgent").hidden = !Number($("#nav-urgent").textContent);
  const page = $("#view-content");
  const search = page.querySelector("input[type=search]");
  const rememberedQuery = search?.value;
  const drafts = new Map([...page.querySelectorAll(".plan-add")].map((form) => [form.dataset.day, form.elements.title]));
  const activeField = document.activeElement;
  page.innerHTML = project ? projectPage(project, now) : showOverview ? overview(deadlines, now)
    : view === "plans" ? workbenchOrganizer.plans(false)
      : view === "academics" ? academics.page()
      : view === "desk" ? ddlPage(now) : view === "growth" ? growthPage() : directionPage(now);
  const newSearch = page.querySelector("input[type=search]");
  if (search?.id === newSearch?.id && newSearch) {
    newSearch.value = rememberedQuery;
    if (search === activeField) newSearch.focus({preventScroll: true});
  }
  for (const form of page.querySelectorAll(".plan-add")) {
    const draft = drafts.get(form.dataset.day);
    if (!draft) continue;
    form.elements.title.value = draft.value;
    if (draft === activeField) form.elements.title.focus({preventScroll: true});
  }
  if (view === "desk") renderFilteredDeadlines(now);
  if (view === "growth") renderFilteredEntries();
  if (view === "research" && !project) workbenchOrganizer.renderKnowledge();
  renderReminder();
  renderTimer();
}

function navigate(next, options = {}) {
  if (next !== "focus" && !Object.hasOwn(pages, next) && !Object.hasOwn(areas, next)) next = "overview";
  if (next === "focus") next = "overview";
  const previous = view + "/" + projectId;
  const courseShortcut = next === "study" && !options.project;
  view = courseShortcut ? "desk" : next;
  projectId = options.project || "";
  filter = options.filter || "active";
  areaFilter = courseShortcut ? "study" : "";
  kindFilter = "";
  radarDay = "";
  workbenchOrganizer.resetDays();
  expandedDeadlines.clear();
  $("#view-content").replaceChildren();
  if (options.history !== false) {
    const hash = projectId ? `#${view}/${encodeURIComponent(projectId)}` : "#" + view;
    if (location.hash !== hash) history.pushState(null, "", hash);
  }
  render();
  if (options.focus !== false) $("#page-title").focus();
  if (previous !== view + "/" + projectId) workbenchPixels.transition();
}

function fromHash() {
  const [page, encoded] = location.hash.slice(1).split("/");
  let project;
  if (encoded) {
    try {
      project = state.studio.projects.find((item) => item.id === decodeURIComponent(encoded));
    } catch {
      // Invalid fragments fall back to their direction.
    }
  }
  navigate(project?.category || page || (workbenchSync.phone ? "plans" : "overview"),
    {project: project?.id, history: false, focus: false});
}

function announce(message, container, tone = "notice") {
  const dialog = container?.closest("dialog");
  workbenchPixels.notify(message, dialog?.querySelector(".form-message"), tone);
}

function openDialog(dialog) {
  dialog.querySelector(".form-message").textContent = "";
  dialog.showModal();
}

async function api(path, data) {
  if (workbenchSync.phone) return workbenchSync.localApi(path, data);
  const request = {cache: "no-store", signal: AbortSignal.timeout(8000)};
  if (data !== undefined) {
    request.method = "POST";
    request.headers = {"Content-Type": "application/json"};
    request.body = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch("/api/" + path, request);
    desktopOnline = true;
  } catch {
    desktopOnline = false;
    renderReminder();
    throw new Error("本机服务连接失败，请重新打开工作台后再试。");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "保存失败，请重试。");
  return result;
}

async function save(change, message, container, keepOpen = false, feedback = {}) {
  if (writing) return false;
  writing = true;
  const buttons = [...(container?.querySelectorAll("button:not(:disabled)") || [])];
  for (const button of buttons) button.disabled = true;
  try {
    state = await api("state", {...state, ...change});
    if (!keepOpen) container?.closest("dialog")?.close();
    render();
    announce(message, keepOpen ? container : undefined, feedback.tone || "saved");
    if (feedback.point) workbenchPixels.burst(feedback.point, feedback.tone);
    workbenchSync.savedLocally();
    return true;
  } catch (error) {
    announce(error.message, container, "error");
    return false;
  } finally {
    writing = false;
    for (const button of buttons) button.disabled = false;
  }
}

function fillProjects(form, selected = "") {
  const area = form.elements.area.value;
  const projects = sortedProjects(state.studio.projects.filter((item) => item.category === area));
  const field = form.elements.project;
  const label = "关联" + projectCopy[area][0];
  form.querySelector("[data-project-label]").textContent = label;
  field.innerHTML = selectOptions({"": "不" + label, ...Object.fromEntries(projects.map((item) => [item.id, item.title]))}, selected);
  form.querySelector("[data-project-field]").hidden = !projects.length;
  if (form === recordForm) {
    $("#sync-next-field").hidden = !field.value;
    if (!field.value) form.elements.syncNext.checked = false;
  }
}

function activeArea() {
  return Object.hasOwn(areas, view) ? view : ((view === "growth" || view === "desk") && areaFilter) || "notes";
}

function subtaskField(task) {
  return `<div class="subtask-field" data-task="${escaped(task.id)}">
    <input type="checkbox" aria-label="子项目已完成"${task.done ? " checked" : ""}>
    <input type="text" aria-label="子项目名称" maxlength="160" required value="${escaped(task.title)}">
    <button type="button" class="icon-button" data-action="remove-subtask" aria-label="移除子项目">${icon("close")}</button>
  </div>`;
}

function addSubtask() {
  const draft = $("#subtask-draft");
  const title = draft.value.trim();
  if (title) {
    $("#subtask-list").insertAdjacentHTML("beforeend", subtaskField({id: crypto.randomUUID(), title, done: false}));
    draft.value = "";
    $("#subtask-list").scrollTop = $("#subtask-list").scrollHeight;
  }
  draft.focus();
}

$("#subtask-draft").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    addSubtask();
  }
});

function editDeadline(id, project, title = "") {
  deadlineEdit = state.deadlines.find((item) => item.id === id);
  const ddl = deadlineEdit;
  deadlineForm.reset();
  $("#subtask-list").innerHTML = (ddl?.subtasks || []).map(subtaskField).join("");
  $("#deadline-dialog-title").textContent = ddl ? "编辑 DDL" : "新建 DDL";
  deadlineForm.elements.title.value = ddl?.title || title;
  if (ddl) deadlineForm.elements.due.value = dateKey(ddl.due) + "T" + clockFormat.format(ddl.due);
  else if (radarDay) deadlineForm.elements.due.value = radarDay + "T23:59";
  deadlineForm.elements.description.value = ddl?.description ?? "";
  deadlineForm.elements.area.value = ddl ? areaOf(ddl.category) : project?.category || activeArea();
  for (const input of deadlineForm.querySelectorAll("[name=lead]")) input.checked = (ddl?.lead || defaultLead).includes(Number(input.value));
  fillProjects(deadlineForm, ddl?.project || project?.id);
  deadlineForm.querySelector("[data-action=delete-ddl]").hidden = !ddl;
  openDialog($("#deadline-dialog"));
  if (title) deadlineForm.elements.due.focus();
}

function recordHeadings() {
  const headings = recordFields[recordForm.elements.template.value] || labels;
  [...recordForm.querySelectorAll("[data-field-label]")].forEach((label, index) => { label.textContent = headings[index]; });
  [...recordForm.querySelectorAll("[name=field]")].forEach((field, index) => { field.placeholder = headings[index]; });
}

function fillRecordTemplates(selected = "") {
  const templates = selected ? recordTemplates[recordForm.elements.area.value] : null;
  $("#record-template-field").hidden = !templates;
  recordForm.elements.template.innerHTML = selectOptions({"": "通用记录", ...templates}, selected);
  recordHeadings();
}

function editRecord({id, project, ddl, draft, area, plan, planDeadline} = {}) {
  recordEdit = state.entries.find((item) => item.id === id);
  completing = ddl;
  recordPlan = plan ? {id: plan.id, deadline: planDeadline?.id} : undefined;
  const entry = recordEdit;
  recordForm.reset();
  const note = $("#record-completion");
  note.textContent = ddl ? "保存记录后，这条 DDL 会同时标为完成。" : "";
  if (plan && !plan.done) note.textContent += `${note.textContent ? " " : ""}保存后勾掉这条每日计划。`;
  note.hidden = !note.textContent;
  $("#plan-ddl-field").hidden = !planDeadline || planDeadline.done;
  $("#record-dialog-title").textContent = ddl ? "完成 DDL 并记成果" : entry ? "编辑记录" : "写记录";
  recordForm.elements.title.value = entry?.title || ddl?.title || draft?.title || "";
  recordForm.elements.day.value = entry?.day || today;
  recordForm.elements.area.value = entry?.category || (ddl && areaOf(ddl.category)) || project?.category || area || activeArea();
  recordForm.elements.area.disabled = Boolean(ddl || entry?.template || entry?.paper || entry?.sourceLink);
  recordForm.elements.kind.value = ddl ? "result" : entry ? recordKind(entry) : draft ? draft.kind || "reflection" : "progress";
  const fields = entry?.fields || draft?.fields || [];
  [...recordForm.querySelectorAll("[name=field]")].forEach((field, index) => { field.value = fields[index] || ""; });
  fillRecordTemplates(entry?.template);
  fillProjects(recordForm, entry?.project || ddl?.project || project?.id);
  recordForm.querySelector("[data-action=delete-record]").hidden = !entry;
  openDialog($("#record-dialog"));
  if (ddl || plan) recordForm.querySelector("[name=field]").focus();
}

function projectFields(stage = "", month = "") {
  const area = projectForm.elements.area.value;
  const [label, title, lead, objective, next] = projectCopy[area];
  $("#project-dialog-title").textContent = (projectEdit ? "编辑" : "新建") + label;
  for (const [field, text] of Object.entries({title, lead, objective, next})) {
    projectForm.querySelector(`[data-project-copy=${field}]`).textContent = text;
  }
  const stages = {...commonStages, ...areaStages[area]};
  projectForm.elements.stage.innerHTML = selectOptions(stages, Object.hasOwn(stages, stage) ? stage : "planning");
  const monthly = area === "campus";
  $("#project-month-field").hidden = !monthly;
  projectForm.elements.month.value = monthly ? month : "";
}

function editProject(id, monthly = false) {
  const month = monthly ? today.slice(0, 7) : "";
  if (month) {
    const existing = state.studio.projects.find((item) => item.month === month);
    if (existing) return navigate("campus", {project: existing.id});
  }
  projectEdit = state.studio.projects.find((item) => item.id === id);
  const project = projectEdit;
  projectForm.reset();
  const allowed = view === "research" ? {research: areas.research.name}
    : {campus: areas.campus.name, competition: areas.competition.name, notes: "其他"};
  if (project) allowed[project.category] = areaNames[project.category];
  projectForm.elements.area.innerHTML = selectOptions(allowed, project?.category || activeArea());
  projectForm.elements.area.disabled = Boolean(project && (project.month
    || [...state.deadlines, ...state.entries].some((row) => row.project === project.id)));
  projectForm.elements.month.readOnly = Boolean(project?.month);
  projectForm.querySelector(".optional-step").open = Boolean(project?.next);
  projectFields(project?.stage || (monthly ? "preparing" : ""), project?.month || month);
  for (const key of ["title", "objective", "lead", "next"]) projectForm.elements[key].value = project?.[key] || "";
  projectForm.querySelector("[data-action=delete-project]").hidden = !project;
  openDialog($("#project-dialog"));
}

function completed(ddl) {
  return {...ddl, done: true, completedAt: Date.now()};
}

async function setDone(ddl, button) {
  if (!ddl.done) {
    await save({deadlines: replace(state.deadlines, completed(ddl))}, "已标为完成", null, false,
      {tone: "complete", point: button.getBoundingClientRect()});
    return;
  }
  const {completedAt, ...item} = ddl;
  await save({deadlines: replace(state.deadlines, {...item, done: false})}, "已恢复待完成");
}

deadlineForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = deadlineForm.elements;
  const title = fields.title.value.trim();
  const due = new Date(fields.due.value).getTime();
  if (!title || !Number.isFinite(due)) return announce("请填写事项和有效的截止时间。", deadlineForm);
  const lead = new FormData(deadlineForm).getAll("lead").map(Number);
  const ddl = {id: deadlineEdit?.id || crypto.randomUUID(),
    title, due, lead, done: deadlineEdit?.done || false,
    description: fields.description.value.trim(), category: ddlCategories[fields.area.value] || fields.area.value};
  if ($("#subtask-draft").value.trim()) addSubtask();
  const subtasks = [...$("#subtask-list").children].map((row) => ({
    id: row.dataset.task, title: row.querySelector('[type=text]').value.trim(), done: row.querySelector('[type=checkbox]').checked,
  }));
  if (subtasks.some((task) => !task.title)) return announce("请填写子项目名称，或移除空白项。", deadlineForm);
  if (subtasks.length || deadlineEdit?.subtasks) ddl.subtasks = subtasks;
  if (fields.project.value) ddl.project = fields.project.value;
  if (deadlineEdit?.completedAt) ddl.completedAt = deadlineEdit.completedAt;
  void save({deadlines: replace(state.deadlines, ddl)}, "DDL 已保存", deadlineForm);
});

recordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = recordForm.elements;
  const title = fields.title.value.trim();
  if (!title) return announce("请填写记录标题。", recordForm);
  const record = {...recordEdit, id: recordEdit?.id || recordPlan?.id || crypto.randomUUID(),
    title, day: fields.day.value,
    fields: new FormData(recordForm).getAll("field").map((text) => text.trim()),
    category: fields.area.value, kind: fields.kind.value, updated: Date.now()};
  if (fields.template.value) record.template = fields.template.value;
  else delete record.template;
  if (fields.project.value) record.project = fields.project.value;
  else delete record.project;
  if (recordPlan && !record.fields.some(Boolean)) return announce("请留下一句进展或结果。", recordForm);
  const next = {entries: replace(state.entries, record)};
  const project = state.studio.projects.find((item) => item.id === record.project);
  if (project && fields.syncNext.checked) {
    const step = record.fields[2];
    if (!step || step.length > 500) return announce("同步到项目的下一步需要填写最后一栏，最多 500 字。", recordForm);
    next.studio = {...state.studio, projects: replace(state.studio.projects, {...project, next: step, updated: Date.now()})};
  }
  if (recordPlan) {
    const plan = state.studio.plans.find((item) => item.id === recordPlan.id);
    if (!plan) return announce("这条每日计划已移除，请关闭后重新打开。", recordForm);
    if (!plan.done) next.studio = {...(next.studio || state.studio), plans: replace(state.studio.plans, {...plan, done: true})};
  }
  const ddlId = completing?.id || (fields.completePlanDeadline.checked ? recordPlan?.deadline : "");
  const ddl = ddlId && state.deadlines.find((item) => item.id === ddlId);
  if (ddlId && !ddl) return announce("关联的 DDL 已经删除，请关闭后重新写记录。", recordForm);
  if (ddl && !ddl.done) next.deadlines = replace(state.deadlines, completed(ddl));
  void save(next, next.deadlines ? "DDL 已完成，成果已记录" : "记录已保存", recordForm, false,
    {tone: next.deadlines || recordPlan ? "complete" : "saved"});
});

projectForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const fields = projectForm.elements;
  const title = fields.title.value.trim();
  if (!title) return announce("请填写项目名称。", projectForm);
  const month = fields.month.value;
  if (month && state.studio.projects.some((item) => item.id !== projectEdit?.id && item.month === month)) {
    return announce("这个月已经有一份团日档案。", projectForm);
  }
  const project = {id: projectEdit?.id || (month ? "campus-month-" + month : crypto.randomUUID()),
    title, category: fields.area.value, stage: fields.stage.value, lead: fields.lead.value.trim(),
    objective: fields.objective.value.trim(), next: fields.next.value.trim(), updated: Date.now()};
  if (month) project.month = month;
  void save({studio: {...state.studio, projects: replace(state.studio.projects, project)}}, "项目已保存", projectForm)
    .then((saved) => {
      if (saved && view !== "projects" && view !== project.category) navigate(project.category, {project: projectId});
    });
});

for (const form of [deadlineForm, recordForm]) {
  form.elements.area.innerHTML = selectOptions(areaNames);
}
deadlineForm.elements.area.addEventListener("change", () => fillProjects(deadlineForm));
recordForm.elements.area.addEventListener("change", () => {
  fillRecordTemplates();
  fillProjects(recordForm);
});
recordForm.elements.template.addEventListener("change", recordHeadings);
recordForm.elements.project.addEventListener("change", (event) => fillProjects(recordForm, event.target.value));
projectForm.elements.area.addEventListener("change", () => projectFields());

function askDelete(button) {
  if (button.dataset.confirm === "yes") return true;
  button.dataset.confirm = "yes";
  button.textContent = "确认删除";
  return false;
}

function removeItem(button, key, item) {
  if (!item || !askDelete(button)) return;
  const form = button.closest("form");
  if (key === "projects") {
    const related = [...state.deadlines, ...state.entries].some((row) => row.project === item.id);
    if (related) {
      announce("请先解除关联的 DDL 和记录，或在进度里将项目标为已完成。", form);
      return;
    }
    const projects = state.studio.projects.filter((row) => row.id !== item.id);
    void save({studio: {...state.studio, projects}}, "项目已删除", form).then((saved) => {
      if (saved && item.id === projectId) navigate(item.category);
    });
  } else {
    void save({[key]: state[key].filter((row) => row.id !== item.id)}, "已删除", form);
  }
}

function weekTitle() {
  const [start, end] = weekBounds();
  return `本周回顾 · ${shortDay(start)}–${shortDay(end)}`;
}

function openWeek() {
  const [start, end] = weekBounds();
  const entries = weekEntries().filter((entry) => entry.title !== weekTitle());
  const done = weekCompletedDeadlines().sort((a, b) => a.completedAt - b.completedAt);
  const projects = sortedProjects().filter((project) => project.stage !== "done" && project.next);
  const plans = weekCompletedPlans();
  const lines = [`# 本周回顾 · ${start} ～ ${end}`, "",
    `完成计划 ${plans.length} 项 · 完成 DDL ${done.length} 项`, "", "## 完成的计划",
    ...(plans.length ? plans.map((row) => `- ${shortDay(row.day)} · ${row.title}`) : ["本周暂无已完成的计划。"]),
    "", "## 完成的 DDL",
    ...(done.length ? done.map((ddl) => `- [${areas[areaOf(ddl.category)].name}] ${ddl.title}`) : ["本周暂无已完成的 DDL。"]),
  ];
  if (entries.length) lines.push("", "## 进展、成果与复盘");
  for (const [area, config] of Object.entries(areas)) {
    const rows = entries.filter((record) => record.category === area);
    if (!rows.length) continue;
    lines.push("", "### " + config.name, ...rows.map((entry) => {
      const text = entry.fields.find(Boolean)?.replace(/\s+/g, " ") || "";
      const brief = text.length > 160 ? text.slice(0, 160) + "…" : text;
      return `- ${shortDay(entry.day)} · ${kinds[recordKind(entry)]} · ${entry.title}${brief ? "\n  " + brief : ""}`;
    }));
  }
  if (projects.length) lines.push("", "## 项目下一步", ...projects.map((project) =>
    `- [${areas[project.category].name}] ${project.title} · ${project.next.replace(/\s+/g, " ")}`));
  const next = activeDeadlines().find((ddl) => ddl.due > Date.now());
  if (next) lines.push("", "## 下个截止", `${dateKey(next.due)} ${clockFormat.format(next.due)} · ${next.title}`);
  $("#week-text").value = lines.join("\n");
  openDialog($("#week-dialog"));
}

async function copyWeek() {
  const field = $("#week-text");
  try {
    await navigator.clipboard.writeText(field.value);
    announce("已复制本周回顾。", field, "saved");
  } catch {
    field.focus();
    field.select();
    announce("已选中回顾正文，按 Ctrl+C 复制。", field);
  }
}

function saveWeek() {
  const field = $("#week-text");
  const raw = field.value.trim();
  if (!raw) return announce("回顾正文为空。", field);
  if (raw.length > 16000) return announce("回顾超过 16000 字，请在正文中精简后再存。", field);
  const title = weekTitle();
  const heading = raw.split("\n")[0];
  const body = heading.startsWith("# 本周回顾") ? raw.slice(heading.length).trim() || raw : raw;
  $("#week-dialog").close();
  editRecord({area: "notes", draft: {title, fields: [body]}});
}

function renderReminder() {
  const phone = workbenchSync.phone;
  const reminder = $("#reminder-health");
  $("#service-warning").hidden = phone || desktopOnline;
  $("#service-dot").hidden = phone;
  $("#service-dot").classList.toggle("offline", !desktopOnline);
  reminder.textContent = phone ? "手机端可查看到期状态、设置提醒时间。系统弹窗由运行中的 Windows 工作台发送。"
    : !desktopOnline ? "目前连接不到 Windows 工作台。"
    : health?.desktopPet ? "Windows 提醒服务运行中。关掉网页后，桌面仍会弹出提醒。" : "正在检查 Windows 提醒服务…";
  const next = state && activeDeadlines().find((item) => item.lead.length);
  $("#reminder-next").textContent = next ? `最近设置了提醒的 DDL · ${next.title} · ${shortDay(dateKey(next.due))} ${clockFormat.format(next.due)}`
    : "暂无已设置提醒的待办。可在新建或编辑 DDL 时设置。";
  $("#desktop-actions").hidden = phone || !desktopOnline || !health?.desktopPet;
  $("#startup-field").hidden = phone || !desktopOnline || !health?.startupAvailable;
}

async function checkHealth() {
  if (workbenchSync.phone) return;
  try {
    health = await api("health");
    if (health.workspace !== "growth" || !health.pixelAssets) throw new Error("请退出旧版桌宠服务，再重新打开工作台。");
    if (!$("#startup-toggle").disabled) $("#startup-toggle").checked = health.startup;
  } catch {
    desktopOnline = false;
  }
  renderReminder();
}

$("#startup-toggle").addEventListener("change", async (event) => {
  const toggle = event.currentTarget;
  toggle.disabled = true;
  try {
    const result = await api("startup", {enabled: toggle.checked});
    toggle.checked = result.startup;
    announce(result.startup ? "已启用登录时启动。" : "已关闭登录时启动。", toggle, "saved");
  } catch (error) {
    toggle.checked = !toggle.checked;
    announce(error.message, toggle);
  } finally {
    toggle.disabled = false;
  }
});

function downloadBackup() {
  const href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = href;
  link.download = `工作台备份-${today}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

$("#backup-input").addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  const dialog = $("#backup-dialog");
  function merge(current, incoming = []) {
    const ids = new Set(current.map((item) => item.id));
    return [...current, ...incoming.filter((item) => {
      if (ids.has(item.id)) return false;
      ids.add(item.id);
      return true;
    })];
  }
  try {
    const backup = JSON.parse(await file.text());
    if (backup.version === 1) {
      const entry = (item, category, fields, updated) => ({
        id: "v1-" + String(item.id || crypto.randomUUID()).replaceAll("|", "-").slice(0, 97),
        category, title: String(item.title || fields[0].split("\n")[0] || "旧版记录").slice(0, 160),
        fields, day: dateKey(updated), updated,
      });
      const records = [...backup.tasks.map((task) => entry(task, "notes", [task.completedOn ? "旧版已完成待办" : "旧版待办"], Date.now())),
        ...backup.notes.map((note) => entry(note, "life", [String(note.body || "").slice(0, 16000)], +new Date(note.createdAt) || Date.now()))];
      await save({entries: merge(state.entries, records)}, "旧版记录已导入。", dialog, true);
      return;
    }
    if (backup.version !== 2 || !backup.profile || !Array.isArray(backup.deadlines) || !Array.isArray(backup.entries)) throw new Error();
    const profile = {...state.profile};
    const blank = Object.values(profile).every((value) => !value);
    for (const key of Object.keys(profile)) {
      if ((blank || !profile[key]) && typeof backup.profile[key] === "string") profile[key] = backup.profile[key];
    }
    const studio = {...state.studio};
    const months = new Map(studio.projects.filter((item) => item.month).map((item) => [item.month, item.id]));
    const aliases = new Map();
    if (backup.studio) {
      studio.room ||= backup.studio.room || "";
      if (studio.theme === "dusk") studio.theme = backup.studio.theme || studio.theme;
      studio.goals = merge(studio.goals, backup.studio.goals);
      studio.sessions = merge(studio.sessions, backup.studio.sessions);
      studio.plans = merge(studio.plans || [], backup.studio.plans);
      studio.knowledge = merge(studio.knowledge || [], backup.studio.knowledge);
      studio.academics = merge(studio.academics || [], backup.studio.academics);
      const habits = new Map((backup.studio.habits || []).map((item) => [item.id, item]));
      studio.habits = merge(studio.habits || [], backup.studio.habits).map((item) => ({
        ...item, checks: {...habits.get(item.id)?.checks, ...item.checks},
        targets: {...habits.get(item.id)?.targets, ...item.targets},
      }));
      studio.projects = merge(studio.projects, (backup.studio.projects || []).filter((item) => {
        if (!item.month) return true;
        if (months.has(item.month)) {
          aliases.set(item.id, months.get(item.month));
          return false;
        }
        months.set(item.month, item.id);
        return true;
      }));
      studio.plans = studio.plans.map((plan) => plan.source?.type === "project" && aliases.has(plan.source.id)
        ? {...plan, source: {...plan.source, id: aliases.get(plan.source.id)}} : plan);
    }
    const align = (item) => aliases.has(item.project) ? {...item, project: aliases.get(item.project)} : item;
    const reader = {};
    for (const key of ["groups", "papers", "cards"]) reader[key] = merge(state.reader?.[key] || [], backup.reader?.[key]);
    const incoming = new Map(backup.deadlines.map((item) => [item.id, item]));
    const deadlines = merge(state.deadlines, backup.deadlines.map(align)).map((item) => {
      const tasks = incoming.get(item.id)?.subtasks;
      return tasks ? {...item, subtasks: merge(item.subtasks || [], tasks)} : item;
    });
    await save({profile, studio, reader, deadlines,
      entries: merge(state.entries, backup.entries.map(align))}, "备份已导入。", dialog, true);
  } catch {
    announce("无法读取备份，请选择工作台导出的 JSON 文件。", dialog);
  }
});

function readTimer() {
  try {
    const saved = JSON.parse(localStorage.getItem(timerKey));
    if (saved && [10, 25, 50].includes(saved.minutes) && Number.isFinite(saved.end)) return saved;
  } catch {
    // Start a fresh timer if the browser storage is unavailable.
  }
  return null;
}

function storeTimer(value) {
  timer = value;
  try {
    if (value) localStorage.setItem(timerKey, JSON.stringify(value));
    else localStorage.removeItem(timerKey);
  } catch {
    // The running timer still works in this tab.
  }
}

function renderTimer(now = Date.now()) {
  const remaining = timer ? Math.max(0, Math.ceil((timer.end - now) / 1000)) : timerDuration * 60;
  const display = [Math.floor(remaining / 60), remaining % 60].map((value) => String(value).padStart(2, "0")).join(":");
  $("#focus-time").textContent = display;
  $("#nav-timer").textContent = display;
  $("#nav-timer").closest("button").hidden = !timer;
  $("#nav-timer").hidden = !timer;
  $("#focus-toggle").textContent = timer ? remaining ? "结束计时" : "保存中…" : "开始";
  $("#focus-toggle").disabled = Boolean(timer && !remaining);
  $("#focus-form").elements.title.readOnly = Boolean(timer);
  for (const button of $("#focus-durations").querySelectorAll("button")) {
    button.disabled = Boolean(timer);
    button.setAttribute("aria-pressed", Number(button.dataset.id) === (timer?.minutes || timerDuration));
  }
  const sessions = state?.studio.sessions.filter((item) => item.day === today) || [];
  $("#focus-summary").textContent = `今天已完成 ${sessions.length} 次专注 · ${sessions.reduce((sum, item) => sum + item.minutes, 0)} 分钟`;
}

function openFocus() {
  $("#focus-form").elements.title.value = timer?.title || "";
  renderTimer();
  openDialog($("#focus-dialog"));
}

$("#focus-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (timer) {
    if (timer.end <= Date.now()) return;
    storeTimer(null);
  } else storeTimer({id: crypto.randomUUID(), end: Date.now() + timerDuration * 60_000, minutes: timerDuration,
    title: $("#focus-form").elements.title.value.trim()});
  renderTimer();
});

async function tickFocus(now) {
  if ($("#focus-dialog").open || timer) renderTimer(now);
  if (!timer || now < timer.end || now < focusRetryAt || writing || loggingFocus) return;
  loggingFocus = true;
  const finished = timer;
  try {
    state = await api("focus-session", {id: finished.id, title: finished.title, minutes: finished.minutes, day: dateKey(finished.end)});
    if (timer?.id === finished.id) storeTimer(null);
    render();
    announce(`已记录 ${finished.minutes} 分钟专注。`, null, "complete");
    workbenchSync.savedLocally();
  } catch (error) {
    focusRetryAt = now + 8000;
    announce(error.message, $("#focus-dialog").open ? $("#focus-dialog") : undefined);
  } finally {
    loggingFocus = false;
  }
}

function openPetTarget(url) {
  const command = url.searchParams.get("pet");
  if (command === "focus") openFocus();
  if (command === "note") editRecord({area: "notes"});
  if (command === "deadline") {
    const id = url.searchParams.get("id");
    const ddl = state.deadlines.find((item) => item.id === id);
    navigate("desk", {filter: ddl?.done ? "done" : "active", focus: false});
    if (ddl) editDeadline(id);
  }
  if (!command && ["#desk", "#plans", "#life"].includes(url.hash)) navigate(url.hash.slice(1));
}

function listenForPetLaunch() {
  const initial = new URL(location.href);
  const command = initial.searchParams.get("pet");
  let startupTarget = command ? initial.href : "";
  if (command) {
    const clean = new URL(initial);
    clean.searchParams.delete("pet");
    if (command === "deadline") clean.searchParams.delete("id");
    history.replaceState(null, "", clean);
    openPetTarget(initial);
  }

  let pendingTarget;
  function openPendingTarget() {
    if (pendingTarget && !document.querySelector("dialog[open]")) {
      const target = pendingTarget;
      pendingTarget = null;
      openPetTarget(target);
    }
  }
  window.launchQueue?.setConsumer(({targetURL}) => {
    if (!targetURL) return;
    const target = new URL(targetURL);
    const duplicate = target.href === startupTarget;
    startupTarget = "";
    if (duplicate || target.origin !== location.origin || target.pathname !== "/") return;
    if (!target.searchParams.has("pet") && !["#desk", "#plans", "#life"].includes(target.hash)) return;
    pendingTarget = target;
    openPendingTarget();
  });
  document.addEventListener("close", openPendingTarget, true);
}

function focusNextDeadline() {
  const now = Date.now();
  const active = activeDeadlines();
  const deadline = active.find((item) => item.due > now) || active.at(-1);
  navigate("desk", {focus: !deadline});
  if (!deadline) return;
  const row = [...document.querySelectorAll('#filtered-ddls [data-action="edit-ddl"]')]
    .find((button) => button.dataset.id === deadline.id);
  if (!row) return;
  row.closest(".ddl-row").classList.add("deadline-highlight");
  row.focus({preventScroll: true});
  row.scrollIntoView({block: "nearest"});
}

$("#settings-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const profile = {...state.profile};
  for (const [key, value] of new FormData(event.currentTarget)) profile[key] = value.trim();
  void save({profile}, "个人设置已保存", event.currentTarget);
});

document.addEventListener("input", (event) => {
  if (event.target.id === "ddl-search") renderFilteredDeadlines(Date.now());
  if (event.target.id === "entry-search") renderFilteredEntries();
  if (event.target.id === "knowledge-search") workbenchOrganizer.renderKnowledge();
});

document.addEventListener("submit", (event) => {
  if (event.target.matches(".plan-add")) {
    event.preventDefault();
    void workbenchOrganizer.addPlan(event.target);
  } else if (event.target.id === "organizer-form") {
    event.preventDefault();
    workbenchOrganizer.saveEdit(event.target);
  }
});

document.addEventListener("change", (event) => {
  if (event.target.id === "habit-filter") return workbenchOrganizer.filterHabits(event.target.value);
  if (event.target.id === "plan-history-day") return workbenchOrganizer.planHistory(event.target);
  if (event.target.id === "area-filter") areaFilter = event.target.value;
  else if (event.target.id === "kind-filter") kindFilter = event.target.value;
  else return;
  if (view === "desk") renderFilteredDeadlines(Date.now());
  if (view === "growth") renderFilteredEntries();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const menu = event.target.closest(".row-more[open]");
  if (menu) {
    menu.open = false;
    menu.querySelector("summary").focus();
  }
});

document.addEventListener("click", async (event) => {
  for (const menu of document.querySelectorAll(".row-more[open]")) {
    if (!menu.contains(event.target) || event.target.closest("button")) menu.open = false;
  }
  const button = event.target.closest("button");
  if (!button || !state) return;
  const {view: next, action: op, id} = button.dataset;
  if (next) return navigate(next);
  const ddl = () => state.deadlines.find((item) => item.id === id);
  switch (op) {
    case "close": button.closest("dialog").close(); break;
    case "plan-history": workbenchOrganizer.planHistory(); break;
    case "schedule-plan": workbenchOrganizer.schedule(button.dataset.source, id); break;
    case "save-scheduled-plan": await workbenchOrganizer.addScheduledPlan(button); break;
    case "open-plan-source": workbenchOrganizer.openPlanSource(id); break;
    case "record-plan": workbenchOrganizer.recordPlan(id); break;
    case "edit-plan": workbenchOrganizer.edit("plans", id); break;
    case "toggle-plan": await workbenchOrganizer.toggle(button, "plans"); break;
    case "new-habit": workbenchOrganizer.edit("habits"); break;
    case "edit-habit": workbenchOrganizer.edit("habits", id); break;
    case "habit-step": await queueProgress(() => workbenchOrganizer.toggle(button, "habits")); break;
    case "habit-day": workbenchOrganizer.selectDay(id); break;
    case "knowledge-tab": workbenchOrganizer.selectKnowledge(id, button); break;
    case "new-knowledge": workbenchOrganizer.edit("knowledge"); break;
    case "open-knowledge": workbenchOrganizer.openKnowledge(id); break;
    case "edit-knowledge":
      button.closest("dialog").close();
      workbenchOrganizer.edit("knowledge", id);
      break;
    case "delete-organizer": workbenchOrganizer.remove(button); break;
    case "radar": {
      radarDay = radarDay === id ? "" : id;
      render();
      const target = [...document.querySelectorAll(".radar-day")].find((day) => day.dataset.id === id);
      (target || $(".radar-day"))?.focus();
      break;
    }
    case "ddl-filter":
      filter = id;
      for (const item of document.querySelectorAll("[data-action=ddl-filter]")) item.setAttribute("aria-pressed", item.dataset.id === id);
      renderFilteredDeadlines(Date.now());
      workbenchPixels.switchContent($("#filtered-ddls"));
      break;
    case "new-ddl": editDeadline(undefined, currentProject()); break;
    case "edit-ddl": editDeadline(id); break;
    case "next-due": focusNextDeadline(); break;
    case "next-ddl": {
      const project = state.studio.projects.find((item) => item.id === id);
      if (project?.next) editDeadline(undefined, project, project.next.slice(0, 160));
      break;
    }
    case "add-subtask": addSubtask(); break;
    case "remove-subtask": button.closest(".subtask-field").remove(); break;
    case "toggle-subtask": await queueProgress(() => toggleSubtask(ddl(), button)); break;
    case "toggle-ddl": if (ddl()) await setDone(ddl(), button); break;
    case "complete-with-record": {
      if (ddl() && !ddl().done) editRecord({ddl: ddl()});
      break;
    }
    case "edit-record": editRecord({id}); break;
    case "new-project": editProject(undefined, id === "monthly"); break;
    case "edit-project": editProject(id); break;
    case "open-project": {
      const project = state.studio.projects.find((item) => item.id === id);
      if (project) navigate(project.category, {project: id});
      break;
    }
    case "delete-ddl": removeItem(button, "deadlines", deadlineEdit); break;
    case "delete-record": removeItem(button, "entries", recordEdit); break;
    case "delete-project": removeItem(button, "projects", projectEdit); break;
    case "week": openWeek(); break;
    case "copy-week": await copyWeek(); break;
    case "save-week": saveWeek(); break;
    case "settings":
      for (const key of ["name", "stage"]) $("#settings-form").elements[key].value = state.profile[key];
      openDialog($("#settings-dialog"));
      break;
    case "focus": openFocus(); break;
    case "duration": timerDuration = Number(id); renderTimer(); break;
    case "reset-timer":
      if (!timer || timer.end > Date.now()) storeTimer(null);
      renderTimer();
      break;
    case "backup": openDialog($("#backup-dialog")); break;
    case "import": $("#backup-input").click(); break;
    case "export": downloadBackup(); break;
    case "sync": workbenchSync.open(); break;
    case "reminders": openDialog($("#reminder-dialog")); void checkHealth(); break;
    case "test":
    case "pet-show":
      try {
        await api(op === "test" ? "test-reminder" : "pet-show", {});
        announce(op === "test" ? "已发送测试提醒。" : "已请求显示桌宠。", button, "reminder");
      } catch (error) { announce(error.message, button); }
      break;
  }
});

for (const dialog of document.querySelectorAll("dialog")) {
  const close = dialog.querySelector("[data-action=close]");
  if (close && !close.children.length) close.innerHTML = icon("close");
  dialog.addEventListener("close", () => {
    for (const button of dialog.querySelectorAll("[data-confirm]")) {
      delete button.dataset.confirm;
      button.textContent = "删除";
    }
  });
}

function tick() {
  const now = Date.now();
  const day = dateKey(now);
  if (day !== today && radarDay < day) radarDay = "";
  const passed = activeDeadlines().filter((ddl) => ddl.due <= now).length;
  const signature = day + "/" + passed;
  if (clockSignature !== signature) {
    today = day;
    clockSignature = signature;
    render(now);
  }
  void tickFocus(now);
}

async function start() {
  try {
    if (location.protocol === "file:") throw new Error("请在工作台文件夹里双击「打开工作台.cmd」。");
    if (!workbenchSync.phone) {
      health = await api("health");
      if (!health.academics || !health.subtasks || !health.habitCalendar) throw new Error("当前运行的是旧版服务。请从桌宠菜单退出服务，再双击「打开工作台.cmd」。");
      $("#startup-toggle").checked = health.startup;
    }
    state = await api("state");
  } catch (error) {
    $("#launch-message").textContent = error.message;
    return;
  }
  $("#launch-help").hidden = true;
  $("#application").hidden = false;
  if (workbenchSync.phone) $("#local-data-label").textContent = "数据存于这台设备";
  const legacyFocus = location.hash === "#focus";
  fromHash();
  if (legacyFocus && !new URLSearchParams(location.search).has("pet")) openFocus();
  listenForPetLaunch();
  window.addEventListener("popstate", fromHash);
  window.addEventListener("focus", checkHealth);
  if (!workbenchSync.phone) setInterval(checkHealth, 20000);
  await workbenchSync.boot({
    read: () => api("state"),
    write: (next) => api("state", next),
    busy: () => writing || loggingFocus || Boolean(document.querySelector("dialog[open]:not(#sync-dialog)")),
    changed: (next) => { state = next; render(); },
  });
  tick();
  setInterval(tick, 1000);
}

void start();

"use strict";

// Pure calculations. Missing marks remain null, including in the scenario view.
const academicRules = (() => {
  const dimensions = {ethics: "思想道德", health: "身心素质", arts: "审美与人文", labor: "劳动素养"};
  const weights = {ethics: .15, health: .1, arts: .05, labor: .05};
  const grades = {A: 95, B: 92, C: 89, D: 86};
  const activities = {ethics: "思政、团日或班会", sport: "体育活动", mental: "心理健康活动",
    arts: "文化或美育活动", represent: "代表学校参加校级以上文艺比赛", practice: "已认定暑期社会实践",
    service: "劳育活动或志愿服务", hours: "劳育学时", penalty: "特差寝室或违章电器"};
  const groups = {contest: "竞赛获奖", innovation: "科创成果", social: "社会活动", special: "其他审定加分"};
  const levels = {national: "国家级", province: "省部级", city: "市级", school: "校级", international: "国际级"};
  const awards = {mcm: "美国大学生数学建模竞赛", math: "全国大学生数学建模竞赛", english: "全国大学生英语竞赛",
    science: "其他科技学术或语言竞赛", culture: "体美劳竞赛", paper: "学术论文", patent: "发明专利",
    cadre: "学生干部", cet6: "英语六级", fitness: "体质健康测试", other: "其他成果或荣誉"};
  const mcm = {O: 3, F: 2.5, M: 1.5, H: 1};
  const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);
  const clean = n => Math.round(n * 1e8) / 1e8;
  const range = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
  const optional = (v, min, max) => v == null || range(v, min, max);
  const tri = v => ["", "yes", "no"].includes(v);
  const text = (s, n) => typeof s === "string" && s.length <= n;

  function validRow(r) {
    if (!r || !text(r.id, 100) || !/^[\w-]+$/.test(r.id) || !Number.isInteger(r.year) || !range(r.year, 1, 4)) return false;
    if (r.type === "review") {
      return r.id === "review-" + r.year && Object.keys(dimensions).every(k =>
        ["", "A", "B", "C", "D"].includes(r[k]) && ["Peer", "Tutor"].every(s => optional(r[k+s], 0, 100)))
        && ["band", "study", "overall"].every(k => optional(r[k], .001, 100))
        && optional(r.fitness, 0, 100) && ["passed", "fitPass", "aid", "exception", "specialty", "eligible"].every(k => tri(r[k]));
    }
    if (r.type === "target") return r.id === "target" && optional(r.rank, .001, 100)
      && optional(r.goal, 0, 200) && optional(r.remaining, .01, 300) && tri(r.eligible) && tri(r.language);
    if (!text(r.title, 120) || !r.title.trim() || !text(r.note, 800) || typeof r.plan !== "boolean"
        || /^(target|review-)/.test(r.id)) return false;
    if (r.type === "course") return range(r.credit, .01, 100) && range(r.score, 0, 100) && range(r.factor, 0, 10)
      && ["both", "year", "recommend", "none"].includes(r.scope) && ["exam", "delay", "retry"].includes(r.exam);
    if (r.type === "activity") return Object.hasOwn(activities, r.kind) && range(r.count, .01, 10000)
      && (r.kind === "hours" || Number.isInteger(r.count));
    if (r.type === "award") return Object.hasOwn(awards, r.kind) && text(r.key, 100) && text(r.detail, 120)
      && range(r.base, 0, 100) && range(r.weight, 0, 10) && typeof r.half === "boolean"
      && (r.group === "" || Object.hasOwn(groups, r.group)) && range(r.points, 0, bonusCap(r.kind, r.group))
      && typeof r.approved === "boolean";
    return false;
  }

  function valid(rows) {
    return Array.isArray(rows) && rows.every(validRow) && new Set(rows.map(r => r.id)).size === rows.length;
  }

  function bonusCap(kind, group) {
    if (!group || ["cadre", "cet6", "fitness"].includes(kind)) return 0;
    if (kind === "patent") return 1;
    if (["english", "culture", "paper"].includes(kind)) return 2;
    return {contest: 3, innovation: 2, social: 3, special: 5}[group] || 0;
  }

  function parseCourses(text, year, scope, existing) {
    const names = new Set(existing.filter(r => r.type === "course" && r.year === year && r.exam !== "retry")
      .map(r => r.title.trim().toLowerCase()));
    const items = [], errors = [];
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      const cells = line.split(line.includes("\t") ? "\t" : /[,，]/).map(s => s.trim());
      const [title, credits, score, factor] = cells;
      if (!items.length && ["课程", "课程名", "课程名称"].includes(title) && credits === "学分") continue;
      const key = title.toLowerCase();
      const item = {type: "course", year, title, plan: false, scope, exam: "exam", note: "",
        credit: Number(credits), score: Number(score), factor: factor ? Number(factor) : 1};
      if (cells.length > 4 || !score || !validRow({...item, id: "preview"})) {
        errors.push(`第 ${i+1} 行请检查课程名、学分、成绩和系数。`);
      } else if (names.has(key)) {
        errors.push(`第 ${i+1} 行「${title}」在本学年已存在，请移除重复行或区分名称。`);
      } else {
        names.add(key);
        items.push(item);
      }
    }
    return {items, errors};
  }

  function preset(kind, level, prize, result) {
    const academic = kind !== "culture" && kind !== "english";
    const weight = (kind === "culture"
      ? {national: 1.2, province: 1, city: .8, school: .5}
      : {international: 2, national: 1.5, province: 1, city: .8, school: .5})[level] || 0;
    const schedule = academic ? {national: [3, 2.5, 1.5], province: [1, .3, .1]}
      : {national: [2, 1.5, 1], province: [.7, .2, .1]};
    return {base: [6, 4, 2, 1][prize] || 0, weight,
      points: kind === "mcm" ? mcm[result] || 0 : schedule[level]?.[prize] || 0};
  }

  function average(rows, annual) {
    const list = rows.filter(r => r.type === "course" && r.exam !== "retry"
      && (r.scope === "both" || r.scope === (annual ? "year" : "recommend")));
    const credits = sum(list, r => r.credit);
    const total = sum(list, r => r.score * r.credit * (annual ? 1 : r.factor));
    return {list, credits, total, score: credits ? total / credits : null};
  }

  function objective(rows, year) {
    const activities = rows.filter(r => r.type === "activity");
    const count = kind => sum(activities.filter(r => r.kind === kind), r => r.count);
    const sports = new Map();
    for (const a of activities.filter(r => r.kind === "sport")) {
      const key = a.title.trim().toLowerCase();
      sports.set(key, Math.min(15, (sports.get(key) || 0) + a.count * 10));
    }
    const physical = Math.min(50, sum([...sports.values()], n => n));
    const mental = count("mental") >= 3 ? 50 : count("mental") * 15;
    const hours = count("hours"), required = [null, 8, 16][year];
    const labor = hours >= required ? 100 : Math.min(100, count("practice") * 20 + count("service") * 10);
    return {ethics: Math.min(100, count("ethics") * 10), health: physical + mental,
      arts: count("represent") ? 100 : Math.min(100, count("arts") * 20),
      labor: Math.max(0, labor - 10 * count("penalty")), physical, mental, hours, required};
  }

  function best(rows, key, score) {
    const winners = new Map();
    for (const r of rows) {
      const k = key(r);
      if (!winners.has(k) || score(r) > score(winners.get(k))) winners.set(k, r);
    }
    return [...winners.values()];
  }

  const development = r => clean(r.base * r.weight * (r.half ? .5 : 1));
  const eventKey = r => r.key.trim().toLowerCase() || (["mcm", "math", "english", "fitness"].includes(r.kind)
    ? r.kind : r.kind + ":" + r.title.trim().toLowerCase());

  function calculate(rows, year, simulation = false) {
    const included = rows.filter(r => simulation || !r.plan);
    const annual = included.filter(r => r.year === year);
    const review = annual.find(r => r.type === "review") || {};
    const target = included.find(r => r.type === "target") || {};
    const professional = average(annual, true);
    const objectiveScores = objective(annual, year);
    const marks = {};
    let basic = professional.score == null ? null : professional.score * .65;
    for (const k of Object.keys(dimensions)) {
      const peer = review[k+"Peer"], tutor = review[k+"Tutor"];
      marks[k] = peer == null || tutor == null ? null : .4 * objectiveScores[k] + .3 * peer + .3 * tutor;
      const grade = grades[review[k]];
      basic = basic == null || grade == null ? null : basic + weights[k] * grade;
    }
    const awards = annual.filter(r => r.type === "award");
    const counted = best(awards, eventKey, development);
    const dev = clean(sum(counted, development));
    const band = review.band == null ? null : [10, 30, 70, 100].findIndex(limit => review.band <= limit);
    const intellect = average(included.filter(r => r.year <= 3), false);
    const candidates = included.filter(r => r.type === "award" && r.group && r.points > 0);
    const winners = best(candidates.filter(r => r.approved || simulation), r => r.group, r => r.points);
    const raw = clean(sum(winners, r => r.points));
    const bonus = Math.min(5, raw);
    const total = intellect.score == null ? null : intellect.score + bonus;
    const required = target.goal == null || !target.remaining ? null
      : ((target.goal - bonus) * (intellect.credits + target.remaining) - intellect.total) / target.remaining;
    return {review, target, professional, objectiveScores, marks, basic, awards, counted, dev, band,
      intellect, candidates, winners, raw, bonus, total, required};
  }

  function scholarships(review) {
    const {study, overall, fitness} = review;
    const above = (n, cutoff) => n == null ? null : n <= cutoff;
    const dual = cutoff => study > cutoff || overall > cutoff ? false :
      study == null || overall == null ? null : true;
    const either = above(study, 28) || above(overall, 28) ? true : study == null || overall == null ? null : false;
    const yes = key => !review[key] ? null : review[key] === "yes";
    const rank = dual(10);
    const exception = rank === false && dual(30) === true;
    const national = {"申请时大二及以上": yes("eligible"), "体测 ≥ 70": fitness == null ? null : fitness >= 70,
      "双排名前 10%": rank};
    if (exception) {
      delete national["双排名前 10%"];
      national["前 30% 特殊申请已通过预审"] = yes("exception");
    } else if (dual(30) == null && !rank) national["双排名前 10%"] = null;
    return [
      ["国家奖学金", "10,000", national, exception ? "特殊通道须有突出表现及材料，提前通过审核。" : "双排名均在前 30% 内可核对突出表现通道。"],
      ["国家励志奖学金", "6,000", {"申请时大二及以上": yes("eligible"), "任一排名前 28%": either,
        "两学年困难认定": yes("aid"), "无不及格（含体测）": review.fitPass === "no" ? false : yes("passed")}, "认定学年为 2026–27 及 2027–28。"],
      ["优秀学生奖学金", "2,000 / 1,500", {"无不及格（含实践）": yes("passed"),
        "至少一次体测合格": yes("fitPass")}, "学业排名靠前，具体名额和综合表现由当年评审确定。"],
      ["专项奖学金", "1,000", {"单项表现突出": yes("specialty")}, "涵盖学业、创新创业、道德、文体、劳动、组织管理等方向。"]
    ];
  }
  return {dimensions, weights, grades, activities, groups, levels, awards, mcm, preset, valid, bonusCap, parseCourses,
    development, calculate, scholarships};
})();

if (typeof module !== "undefined") module.exports = academicRules;

"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../academic-rules");
const {calculate} = rules;

test("课程批量粘贴保留零分、跳过表头，拦截空成绩与重复项", () => {
  const raw = "课程名\t学分\t成绩\nA\t3\t0\nB,4,90,1.2\nA,3,72\nC,2,";
  const {items, errors} = rules.parseCourses(raw, 2, "both", []);
  assert.deepEqual(items.map(r => [r.score, r.factor]), [[0, 1], [90, 1.2]]);
  assert.equal(errors.length, 2);
  assert.equal(rules.parseCourses("B,2,80", 2, "both", items).errors.length, 1);
});

const course = (score, credit, year = 2, extra = {}) =>
  ({type: "course", score, credit, year, factor: 1, exam: "exam", scope: "both", ...extra});
const award = (title, base, points, extra = {}) =>
  ({type: "award", title, base, points, year: 2, weight: 1, kind: "science", group: "contest",
    key: "", approved: true, ...extra});
const activity = (kind, count, title = "") => ({type: "activity", kind, count, title, year: 2});

test("学年课程、备案缓考、重修排除、跨年推免，系数仅进分子", () => {
  const r = calculate([course(90, 2, 1, {factor: 1.2}), course(80, 2, 2, {exam: "delay"}),
    course(100, 6, 2, {exam: "retry"}), course(100, 2, 2, {scope: "year"}), course(20, 6, 4)], 2);
  assert.equal(r.professional.score, 90);
  assert.equal(r.intellect.score, 94);
  assert.equal(r.basic, null);
  assert.equal(calculate([], 1).total, null);
});

test("体育同类上限、心理第三次、劳育满分与扣分、互评与等级分别计算", () => {
  const result = calculate([course(90, 2), activity("sport", 3, "A"), activity("sport", 1, "A"),
    activity("sport", 1, "B"), activity("mental", 3), activity("hours", 16), activity("penalty", 1),
    {type: "review", year: 2, ethics: "A", health: "B", arts: "C", labor: "D", healthPeer: 90, healthTutor: 80, band: 30}], 2);
  assert.equal(result.objectiveScores.health, 75);
  assert.equal(result.objectiveScores.labor, 90);
  assert.equal(result.marks.health, 81);
  assert.ok(Math.abs(result.basic - 90.7) < 1e-7);
  assert.equal(result.band, 1);
  assert.deepEqual([10, 10.01, 30, 70, 70.01].map(band => calculate([{type: "review", year: 2, band}], 2).band), [0, 1, 1, 2, 3]);
});

test("同项取高、非主力减半，各大类最高、五分封顶、待认定与模拟分离", () => {
  const rows = [award("A", 4, 1), award("A", 6, 2), award("B", 6, 1, {half: true}),
    award("C", 2, 2, {group: "innovation", approved: false}),
    award("D", 2, 2, {group: "social", plan: true}), award("E", 1, 3, {year: 1})];
  assert.equal(calculate(rows, 2).dev, 11);
  assert.equal(calculate(rows, 2).bonus, 3);
  const s = calculate(rows, 2, true);
  assert.equal(s.dev, 13);
  assert.equal(s.raw, 7);
  assert.equal(s.bonus, 5);
});

test("美赛、语言类比赛、目标反推", () => {
  assert.deepEqual([..."OFMH"].map(k => rules.preset("mcm", "", 0, k).points), [3, 2.5, 1.5, 1]);
  assert.deepEqual(rules.preset("english", "national", 1), {base: 4, weight: 1.5, points: 1.5});
  assert.equal(calculate([course(90, 5), award("A", 1, 2), {type: "target", goal: 94, remaining: 5}], 2).required, 94);
});

test("国奖双前十、特殊预审与励志奖任选前 28%，未填不当作达标", () => {
  const checks = r => rules.scholarships({eligible: "yes", fitness: 70, passed: "yes", aid: "yes", ...r})
    .map(([, , c]) => Object.values(c).every(v => v === true));
  assert.deepEqual(checks({study: 10, overall: 10}).slice(0, 2), [true, true]);
  assert.deepEqual(checks({study: 31, overall: 28}).slice(0, 2), [false, true]);
  assert.deepEqual(checks({study: 30, overall: 30, exception: "yes"}).slice(0, 2), [true, false]);
  assert.deepEqual(checks({}).slice(0, 2), [false, false]);
});

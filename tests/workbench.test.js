"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");

function workbench(data) {
  const field = {addEventListener() {}};
  const form = {...field, elements: {area: field, template: field, project: field},
    querySelector: () => field, showModal() {}};
  const document = {...field, querySelector: () => form, querySelectorAll: () => []};
  const scripts = ["workbench-organizer", "app"]
    .map((name) => readFileSync(require.resolve("../" + name + ".js"), "utf8"));
  const context = {document, data};
  const code = scripts.join("\n").replace(/void start\(\);\s*$/, "");
  runInNewContext(code + '\nstate = data; today = "2027-01-03";', context);
  return (source) => runInNewContext(source, context);
}

test("跨年周回顾按计划日期和 DDL 完成时间统计，不重复嵌入已保存的回顾", () => {
  const run = workbench({
    studio: {projects: [], plans: [
      {day: "2026-12-27", title: "上周计划", done: true},
      {day: "2026-12-28", title: "周一计划", done: true},
      {day: "2027-01-03", title: "周日计划", done: true},
      {day: "2027-01-03", title: "未完成计划", done: false},
      {day: "2027-01-04", title: "下周计划", done: true},
    ]},
    deadlines: [
      {category: "course", title: "提前交卷", done: true, completedAt: +new Date(2027, 0, 1), due: +new Date(2027, 0, 7)},
      {category: "course", title: "上周提交", done: true, completedAt: +new Date(2026, 11, 27), due: +new Date(2027, 0, 2)},
    ],
    entries: [{category: "notes", title: "本周回顾 · 12/28–1/3", day: "2027-01-01", fields: ["旧回顾"]}],
  });
  const review = run('openWeek(); $("#week-text").value');
  assert.match(review, /完成计划 2 项 · 完成 DDL 1 项/);
  assert.match(review, /周一计划[\s\S]*周日计划[\s\S]*提前交卷/);
  assert.doesNotMatch(review, /上周计划|下周计划|未完成计划|上周提交|旧回顾/);
});

test("项目分类保留团日档案和赛事阶段，科研项目独立展示", () => {
  const run = workbench({studio: {projects: [
    {category: "campus", id: "1", title: "团日总结", stage: "done", month: "2026-12"},
    {category: "competition", id: "2", title: "建模比赛", stage: "defense"},
    {category: "research", id: "3", title: "论文复现", stage: "active"},
  ]}});
  const all = run('view = "projects"; projectsPage()');
  assert.match(all, /建模比赛[\s\S]*准备答辩[\s\S]*团日总结/);
  assert.doesNotMatch(all, /论文复现/);
  const campus = run('view = "campus"; projectsPage()');
  assert.match(campus, /建本月团日档案[\s\S]*团日总结[\s\S]*2026-12/);
  assert.doesNotMatch(campus, /建模比赛/);
});

"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");

function organizer(row) {
  const state = {studio: {plans: [], habits: [row], knowledge: []}};
  const script = readFileSync(require.resolve("../workbench-organizer.js"), "utf8");
  const app = runInNewContext(script + "\nworkbenchOrganizer", {
    state, dateKey: () => "2026-12-26", shortDay: String, $: () => null, CSS: {escape: String},
    replace: (rows, next) => rows.map((item) => item.id === next.id ? next : item),
    save: ({studio}) => { state.studio = studio; return true; },
  });
  const step = (day, delta) => app.toggle({dataset: {id: row.id, day, step: String(delta)}}, "habits");
  return {app, step, state};
}

test("旧打卡、历史目标、补记与撤销按日期独立计算", async () => {
  const first = "2026-12-24", yesterday = "2026-12-25", today = "2026-12-26";
  const {state, step, app} = organizer({id: "water", title: "喝水", day: first,
    checks: {[first]: true}, targets: {[yesterday]: 2, [today]: 5}});
  const checks = () => state.studio.habits[0].checks;
  await step(first, 1);
  assert.equal(checks()[first], true);
  for (let i = 0; i < 6; i++) {
    await step(yesterday, 1);
    await step(today, 1);
    assert.equal(checks()[today], Math.min(5, i + 1));
  }
  assert.equal(checks()[yesterday], 2);
  for (let i = 0; i < 3; i++) await step(yesterday, -1);
  await step("2026-12-23", 1);
  await step("2026-12-27", 1);
  assert.deepEqual(Object.keys(checks()), [first, today]);
  assert.ok(app.validCollections(state.studio));
  checks()[today] = 0.5;
  assert.equal(app.validCollections(state.studio), false);
});

test("手机端允许旧 DDL，拒绝重复子项目和无效状态", () => {
  const {app} = organizer({});
  const sub = {id: "1", title: "完成初稿", done: false};
  assert.ok(app.validSubtasks([{}, {subtasks: [sub]}, {subtasks: [sub]}]));
  assert.equal(app.validSubtasks([{subtasks: [sub, sub]}]), false);
  assert.equal(app.validSubtasks([{subtasks: [{...sub, done: 1}]}]), false);
});

import tempfile
import unittest
from pathlib import Path

from workbench import Store, clean_state, empty_state


class DailyProgressTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "data.json"
        self.store = Store(self.path)
        self.task = dict(id="outline", title="整理提纲", done=True)
        self.deadline = dict(id="report", title="提交报告", due=1900000000000, lead=[60],
                             description="", category="course", done=False)
        self.habit = dict(id="water", title="喝水", day="2026-12-01", checks={"2026-12-01": True})

    def test_old_data_and_count_history_round_trip(self):
        state = empty_state()
        state["deadlines"] = [self.deadline]
        state["studio"]["habits"] = [self.habit]
        old = self.store.replace(state)
        self.assertEqual(old["studio"]["habits"], [self.habit])
        old["studio"]["habits"][0].update(targets={"2026-12-02": 5, "2026-12-03": 8})
        old["studio"]["habits"][0]["checks"].update({"2026-12-02": 5, "2026-12-03": 2})
        saved = self.store.replace(old)
        self.assertEqual(Store(self.path).get(), saved)

    def test_children_survive_parent_edit_and_explicit_clear(self):
        state = self.store.get()
        state["deadlines"] = [self.deadline | {"subtasks": [self.task, dict(self.task, id="draft", done=False)]}]
        saved = self.store.replace(state)
        self.assertEqual(Store(self.path).get()["deadlines"], state["deadlines"])
        saved["deadlines"] = [self.deadline | {"title": "修改报告"}]
        updated = self.store.replace(saved)
        self.assertEqual(updated["deadlines"][0]["subtasks"], state["deadlines"][0]["subtasks"])
        updated["deadlines"][0]["subtasks"] = []
        self.assertEqual(self.store.replace(updated)["deadlines"][0]["subtasks"], [])

    def test_reject_invalid_data(self):
        for tasks in [[self.task, self.task], [dict(self.task, title=" ")], [dict(self.task, done=1)], {}]:
            with self.subTest(tasks=tasks), self.assertRaises(ValueError):
                clean_state(empty_state() | {"deadlines": [self.deadline | {"subtasks": tasks}]})
        for key in ("checks", "targets"):
            for value in [False, 0, -1, 1000, "5", 1.5] + ([True] if key == "targets" else []):
                state = self.store.get()
                state["studio"]["habits"] = [self.habit | {key: {"2026-12-02": value}}]
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    self.store.replace(state)
        self.assertFalse(self.path.exists())

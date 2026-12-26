"""Exercise the real store without touching the user's workbench-data.json."""
import tempfile
import unittest
from pathlib import Path

from workbench import Store, clean_state, empty_state


class AcademicStoreTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "data.json"
        self.store = Store(self.path)
        self.course = dict(id="example", type="course", year=2, title="数学分析", note="", plan=False,
                           scope="both", exam="exam", score=92, credit=5, factor=1)

    def test_round_trip_and_old_clients(self):
        old = empty_state()
        del old["studio"]["academics"]
        self.assertEqual(clean_state(old)["studio"]["academics"], [])
        updated = self.store.get()
        updated["studio"]["academics"] = [self.course]
        saved = self.store.replace(updated)
        self.assertIsNone(self.store.replace(updated))
        old["revision"] = saved["revision"]
        self.store.replace(old)
        self.assertEqual(Store(self.path).get()["studio"]["academics"], [self.course])

    def test_bad_rows_leave_store_unchanged(self):
        for change in [dict(year=0), dict(credit=0), dict(score=101), dict(factor=True),
                       dict(plan="yes"), dict(exam="other"), dict(id="review-2")]:
            candidate = self.store.get()
            candidate["studio"]["academics"] = [self.course | change]
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.store.replace(candidate)
        self.assertFalse(self.path.exists())


if __name__ == "__main__":
    unittest.main()

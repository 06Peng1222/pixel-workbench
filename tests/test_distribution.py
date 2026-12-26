"""Checks for a fresh download on Windows, using only the standard library."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from desktop_pet import launch_workbench
from workbench import ASSETS, ROOT, Store


class DistributionTests(unittest.TestCase):
    def test_assets_and_data_boundary(self):
        for route, (filename, _) in ASSETS.items():
            with self.subTest(route=route):
                self.assertTrue((ROOT / filename).is_file(), filename)
        for private in ("/workbench-data.json", "/mobile/pairing.local.json", "/pet-weather.json"):
            self.assertNotIn(private, ASSETS)

    def test_new_workspace(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "workbench-data.json"
            store = Store(path)
            snapshot = store.get()
            self.assertFalse(any(snapshot["profile"].values()))
            for key in ("plans", "habits", "projects", "academics"):
                self.assertEqual(snapshot["studio"][key], [])
            snapshot["profile"]["name"] = "Example"
            store.replace(snapshot)
            self.assertEqual(Store(path).get()["profile"]["name"], "Example")

    @patch("desktop_pet.webbrowser.open", return_value=True)
    def test_default_browser_handles_custom_port(self, browser):
        origin = "http://127.0.0.1:17854/"
        launch_workbench(origin, page="life")
        browser.assert_called_once_with(origin + "#life", new=2)
        launch_workbench(origin, deadline={"id": "sample"})
        browser.assert_called_with(origin + "?pet=deadline&id=sample#desk", new=2)

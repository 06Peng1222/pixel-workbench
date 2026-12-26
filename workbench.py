"""Local data store and Windows desktop reminders for the student workbench."""

import argparse
import copy
import json
import os
import queue
import re
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener, getproxies_registry, urlopen

import tkinter as tk
import winreg
from tkinter import messagebox
from desktop_pet import DesktopPet, launch_workbench
from desktop_surface import enable_dpi_awareness


ROOT = Path(__file__).resolve().parent
APP_ID = "pixel-workbench"
STARTUP_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
STARTUP_NAME = "PixelWorkbench"
REMINDER_MINUTES = {4320, 1440, 60, 10, 0}
ENTRY_CATEGORIES = {"notes", "study", "research", "campus", "life", "competition"}
DDL_CATEGORIES = {"course", "research", "campus", "life", "other", "competition"}
COMMON_STAGES = {"planning", "active", "blocked", "done"}
PROJECT_STAGES = {
    "study": COMMON_STAGES,
    "competition": COMMON_STAGES | {"registration", "building", "submission", "defense"},
    "life": COMMON_STAGES,
    "notes": COMMON_STAGES,
    "research": COMMON_STAGES | {"scoping", "reading", "experiment", "writing"},
    "campus": COMMON_STAGES | {"preparing", "running", "handoff"},
}
ENTRY_TEMPLATES = {
    "competition": {"contest-brief", "contest-delivery", "contest-defense"},
    "study": {"mistake", "concept", "weekly"},
    "research": {"paper", "literature-review", "experiment", "meeting", "learning-practice", "learning-review"},
    "campus": {"prep", "followup", "handoff", "day-plan", "day-note", "day-archive", "class-work"},
    "life": {"moment", "idea", "good"},
}
PROFILE_FIELDS = ("name", "stage", "intro", "achievements", "journey", "ideas")
ROOM_THEMES = {"dusk", "grove", "midnight"}
FOCUS_MINUTES = {10, 25, 50}
KNOWLEDGE_TYPES = {"concept", "paper", "reproduction"}
ORGANIZER_COLLECTIONS = ("plans", "habits", "knowledge", "academics")
PLAN_SOURCES = {"deadline", "project", "learning"}
ASSETS = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/pixel-workbench.js": ("pixel-workbench.js", "text/javascript; charset=utf-8"),
    "/workbench-organizer.js": ("workbench-organizer.js", "text/javascript; charset=utf-8"),
    "/academic-rules.js": ("academic-rules.js", "text/javascript; charset=utf-8"),
    "/academics.js": ("academics.js", "text/javascript; charset=utf-8"),
    "/mobile-sync.js": ("mobile-sync.js", "text/javascript; charset=utf-8"),
    "/refresh-mobile.html": ("refresh-mobile.html", "text/html; charset=utf-8"),
    "/refresh-mobile.js": ("refresh-mobile.js", "text/javascript; charset=utf-8"),
    "/vendor/qr/qrcode.js": ("vendor/qr/qrcode.js", "text/javascript; charset=utf-8"),
    "/service-worker.js": ("service-worker.js", "text/javascript; charset=utf-8"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json; charset=utf-8"),
    "/workbench-192.png": ("workbench-192.png", "image/png"),
    "/workbench-512.png": ("workbench-512.png", "image/png"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
}
PIXEL_ASSETS = {
    "image/png": ("desktop-pet.png", "plus-sprites.png", "plus-desk.png", "plus-desk-happy.png",
                  "tile_0001.png", "tile_0002.png", "tile_0005.png", "tile_0015.png", "tile_0016.png"),
    "font/ttf": ("PixelifySans.ttf",),
    "text/plain; charset=utf-8": ("PixelifySans-OFL.txt", "Kenney-LICENSE.txt", "Pixelarticons-LICENSE.txt"),
}
for content_type, names in PIXEL_ASSETS.items():
    for name in names:
        filename = f"assets/pixel/{name}"
        ASSETS[f"/{filename}"] = (filename, content_type)

def empty_state():
    return {
        "version": 2,
        "revision": 0,
        "profile": dict.fromkeys(PROFILE_FIELDS, ""),
        "deadlines": [],
        "entries": [],
        "reader": {"groups": [], "papers": [], "cards": []},
        "studio": {"room": "", "theme": "dusk", "goals": [], "sessions": [], "projects": [],
                   **{key: [] for key in ORGANIZER_COLLECTIONS}},
    }


def require(condition):
    if not condition:
        raise ValueError("数据格式有误，请检查填写内容。")


def valid_text(value, limit, required=False):
    return isinstance(value, str) and len(value) <= limit and (not required or bool(value.strip()))


def valid_due(value):
    if type(value) is not int:
        return False
    return 0 < value < 4_102_444_800_000


class NoRelayRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_sync_config(data_dir):
    pairing = data_dir / "mobile" / "pairing.local.json"
    config = json.loads(pairing.read_text(encoding="utf-8"))
    origin = urlsplit(config["origin"])
    require(origin.scheme == "https" and origin.hostname and not origin.username and not origin.password
            and not origin.path and not origin.query and not origin.fragment)
    require(isinstance(config["key"], str) and re.fullmatch(r"[A-Za-z0-9_-]{43}", config["key"]))
    return {"origin": config["origin"], "key": config["key"]}


def zotero_key(value):
    return isinstance(value, str) and bool(re.fullmatch(r"[A-Z0-9]{8}", value))


def valid_source_link(value):
    if not valid_text(value, 1200, True) or any(char.isspace() or char == "\\" for char in value):
        return False
    try:
        parsed = urlsplit(value)
        if parsed.scheme in {"http", "https"}:
            return bool(parsed.hostname) and parsed.username is None and parsed.password is None
        return (parsed.scheme == "zotero" and parsed.netloc in {"select", "open", "open-pdf"}
                and bool(re.fullmatch(r"/library/items/[A-Z0-9]{8}", parsed.path)))
    except ValueError:
        return False


def clean_annotations(rows):
    require(isinstance(rows, list) and len(rows) <= 50)
    result = []
    keys = set()
    for row in rows:
        require(isinstance(row, dict))
        key, attachment, page = row.get("key"), row.get("attachment"), row.get("page")
        label, text, comment = row.get("label"), row.get("text"), row.get("comment")
        require(zotero_key(key) and zotero_key(attachment) and key not in keys)
        require(page is None or (type(page) is int and 1 <= page <= 100_000))
        require(valid_text(label, 30) and valid_text(text, 3000) and valid_text(comment, 1500) and bool(text or comment))
        result.append({"key": key, "attachment": attachment, "page": page, "label": label,
                       "text": text, "comment": comment})
        keys.add(key)
    return result


def clean_academic(row):
    """Validate the flat, independently mergeable records used by academic-rules.js."""
    kind, year = row.get("type"), row.get("year")
    require(type(year) is int and 1 <= year <= 4 and re.fullmatch(r"[A-Za-z0-9_-]+", row["id"]))
    result = {"type": kind, "year": year}

    def number(key, minimum=0, maximum=100, optional=False):
        value = row.get(key)
        require((optional and value is None) or (type(value) in (int, float) and minimum <= value <= maximum))
        result[key] = value

    def choice(key, values=("", "yes", "no")):
        value = row.get(key)
        require(isinstance(value, str) and value in values)
        result[key] = value

    def boolean(key):
        require(type(row.get(key)) is bool)
        result[key] = row[key]

    if kind == "review":
        require(row["id"] == f"review-{year}")
        for field in ("ethics", "health", "arts", "labor"):
            choice(field, ("", "A", "B", "C", "D"))
            number(field + "Peer", optional=True)
            number(field + "Tutor", optional=True)
        for field in ("band", "study", "overall"):
            number(field, .001, optional=True)
        number("fitness", optional=True)
        for field in ("passed", "fitPass", "aid", "exception", "specialty", "eligible"):
            choice(field)
        return result
    if kind == "target":
        require(row["id"] == "target")
        number("rank", .001, optional=True)
        number("goal", 0, 200, True)
        number("remaining", .01, 300, True)
        choice("eligible")
        choice("language")
        return result

    require(kind in ("course", "award", "activity") and not row["id"].startswith(("target", "review-")))
    require(valid_text(row.get("title"), 120, True) and valid_text(row.get("note"), 800))
    result.update(title=row["title"], note=row["note"])
    boolean("plan")
    if kind == "course":
        number("credit", .01)
        number("score")
        number("factor", 0, 10)
        choice("scope", ("both", "year", "recommend", "none"))
        choice("exam", ("exam", "delay", "retry"))
    elif kind == "activity":
        choice("kind", ("ethics", "sport", "mental", "arts", "represent", "practice", "service", "hours", "penalty"))
        number("count", .01, 10000)
        require(row["kind"] == "hours" or type(row["count"]) is int)
    else:
        choice("kind", ("mcm", "math", "english", "science", "culture", "paper", "patent", "cadre", "cet6", "fitness", "other"))
        caps = {"": 0, "contest": 3, "innovation": 2, "social": 3, "special": 5}
        choice("group", caps)
        require(valid_text(row.get("key"), 100) and valid_text(row.get("detail"), 120))
        result.update(key=row["key"], detail=row["detail"])
        number("base")
        number("weight", 0, 10)
        boolean("half")
        boolean("approved")
        limit = {"patent": 1, "english": 2, "culture": 2, "cadre": 0, "cet6": 0, "fitness": 0}
        number("points", 0, min(caps[row["group"]], limit.get(row["kind"], 5)))
    return result


def clean_state(candidate):
    require(isinstance(candidate, dict) and candidate.get("version") == 2)
    profile = candidate.get("profile")
    require(isinstance(profile, dict))
    clean_profile = {}
    for field in PROFILE_FIELDS:
        value = profile.get(field)
        require(valid_text(value, 120 if field in {"name", "stage"} else 8000))
        clean_profile[field] = value

    def clean_rows(rows, clean_row):
        require(isinstance(rows, list))
        result = []
        ids = set()
        for row in rows:
            require(isinstance(row, dict))
            row_id = row.get("id")
            require(valid_text(row_id, 100, True) and "|" not in row_id and row_id not in ids)
            ids.add(row_id)
            result.append({"id": row_id, **clean_row(row)})
        return result

    def clean_group(row):
        require(valid_text(row.get("title"), 60, True))
        return {"title": row["title"]}

    def clean_paper(row):
        require(re.fullmatch(r"[a-f0-9]{64}", row["id"]) is not None)
        require(valid_text(row.get("title"), 250, True) and valid_text(row.get("group"), 100))
        require(type(row.get("page")) is int and 1 <= row["page"] <= 100_000)
        require(valid_text(row.get("note"), 50_000))
        return {field: row[field] for field in ("title", "group", "page", "note")}

    def clean_card(row):
        require(valid_text(row.get("title"), 250, True) and valid_text(row.get("text"), 50_000, True))
        require(valid_text(row.get("paper"), 64, True) and re.fullmatch(r"[a-f0-9]{64}", row["paper"]))
        require(type(row.get("page")) is int and 1 <= row["page"] <= 100_000)
        return {field: row[field] for field in ("title", "text", "paper", "page")}

    def clean_project(row):
        category, stage, title = row.get("category"), row.get("stage"), row.get("title")
        objective, next_step, lead = row.get("objective"), row.get("next"), row.get("lead")
        updated = row.get("updated")
        require(isinstance(category, str) and category in PROJECT_STAGES)
        require(isinstance(stage, str) and stage in PROJECT_STAGES[category])
        require(valid_text(title, 120, True) and valid_text(objective, 1000) and valid_text(next_step, 500))
        require(valid_text(lead, 120) and valid_due(updated))
        result = {"category": category, "stage": stage, "title": title, "objective": objective,
                  "next": next_step, "lead": lead, "updated": updated}
        month = row.get("month", "")
        if month != "":
            require(category == "campus" and isinstance(month, str) and len(month) == 7
                    and datetime.strptime(month, "%Y-%m").strftime("%Y-%m") == month)
            result["month"] = month
        return result

    def project_link(row, category):
        project = row.get("project", "")
        require(valid_text(project, 100))
        if not project:
            return {}
        require(project_categories.get(project) == category)
        return {"project": project}

    def clean_subtask(row):
        require(valid_text(row.get("title"), 160, True) and type(row.get("done")) is bool)
        return {"title": row["title"], "done": row["done"]}

    def clean_deadline(row):
        title, category, due = row.get("title"), row.get("category"), row.get("due")
        lead, done = row.get("lead"), row.get("done")
        description = row.get("description")
        require(valid_text(title, 160, True) and isinstance(category, str) and category in DDL_CATEGORIES)
        require(valid_due(due) and type(done) is bool and valid_text(description, 4000))
        require(isinstance(lead, list) and all(type(m) is int and m in REMINDER_MINUTES for m in lead))
        project_category = {"course": "study", "other": "notes"}.get(category, category)
        result = {"title": title, "category": category, "due": due, "lead": sorted(set(lead), reverse=True),
                  "done": done, "description": description, **project_link(row, project_category)}
        if "subtasks" in row:
            result["subtasks"] = clean_rows(row["subtasks"], clean_subtask)
        if done and "completedAt" in row:
            require(valid_due(row["completedAt"]))
            result["completedAt"] = row["completedAt"]
        return result

    def valid_day(day):
        return isinstance(day, str) and len(day) == 10 and datetime.strptime(day, "%Y-%m-%d").date().isoformat() == day

    def clean_entry(row):
        title, category, day = row.get("title"), row.get("category"), row.get("day")
        fields, updated = row.get("fields"), row.get("updated")
        require(valid_text(title, 160, True) and isinstance(category, str) and category in ENTRY_CATEGORIES)
        require(isinstance(fields, list) and 1 <= len(fields) <= 3 and all(valid_text(item, 16000) for item in fields))
        require(valid_day(day))
        require(valid_due(updated))
        template = row.get("template", "")
        require(isinstance(template, str) and (not template or template in ENTRY_TEMPLATES.get(category, ())))
        result = {"title": title, "category": category, "day": day, "fields": fields, "updated": updated,
                  **project_link(row, category)}
        if template:
            result["template"] = template
        if "kind" in row:
            require(row["kind"] in ("progress", "result", "reflection"))
            result["kind"] = row["kind"]
        if "paper" in row:
            paper = row["paper"]
            require(category == "research" and isinstance(paper, dict) and zotero_key(paper.get("key")))
            require(valid_text(paper.get("title"), 500, True) and valid_text(paper.get("citation"), 1000))
            result["paper"] = {key: paper[key] for key in ("key", "title", "citation")}
        if "sourceLink" in row:
            require(category == "research" and valid_source_link(row["sourceLink"]))
            result["sourceLink"] = row["sourceLink"]
        if "annotations" in row:
            require("paper" in result)
            result["annotations"] = clean_annotations(row["annotations"])
        return result

    def clean_goal(row):
        title, done = row.get("title"), row.get("done")
        require(valid_day(row["id"]) and valid_text(title, 120, True) and type(done) is bool)
        return {"title": title, "done": done}

    def clean_session(row):
        day, minutes, title = row.get("day"), row.get("minutes"), row.get("title")
        require(valid_day(day) and type(minutes) is int and minutes in FOCUS_MINUTES and valid_text(title, 120))
        return {"day": day, "minutes": minutes, "title": title}

    def organizer_item(row):
        title, day = row.get("title"), row.get("day")
        require(valid_text(title, 160, True) and valid_day(day))
        return {"title": title, "day": day}

    def clean_plan(row):
        require(type(row.get("done")) is bool)
        result = {**organizer_item(row), "done": row["done"]}
        if "source" in row:
            source = row["source"]
            require(isinstance(source, dict))
            kind, source_id = source.get("type"), source.get("id")
            require(isinstance(kind, str) and kind in PLAN_SOURCES and valid_text(source_id, 100, True) and "|" not in source_id)
            result["source"] = {"type": kind, "id": source_id}
        return result

    def clean_habit(row):
        checks = row.get("checks")

        def valid_count(value):
            return type(value) is int and 1 <= value <= 999

        # Original single check-ins used true for one completed repetition.
        require(isinstance(checks, dict) and all(valid_day(day) and (value is True or valid_count(value))
                                                 for day, value in checks.items()))
        result = {**organizer_item(row), "checks": checks.copy()}
        if "targets" in row:
            targets = row["targets"]
            require(isinstance(targets, dict) and all(valid_day(day) and valid_count(value)
                                                      for day, value in targets.items()))
            result["targets"] = targets.copy()
        return result

    def clean_knowledge(row):
        kind, body, source = row.get("type"), row.get("body"), row.get("source")
        require(isinstance(kind, str) and kind in KNOWLEDGE_TYPES and valid_text(body, 16000, kind == "concept"))
        require(source == "" or (valid_source_link(source) and urlsplit(source).scheme in {"http", "https"}))
        return {**organizer_item(row), "type": kind, "body": body, "source": source}

    studio = candidate.get("studio", empty_state()["studio"])
    require(isinstance(studio, dict))
    room, theme = studio.get("room"), studio.get("theme")
    require(valid_text(room, 30) and isinstance(theme, str) and theme in ROOM_THEMES)
    projects = clean_rows(studio.get("projects", []), clean_project)
    months = [item["month"] for item in projects if "month" in item]
    require(len(set(months)) == len(months))
    project_categories = {project["id"]: project["category"] for project in projects}
    reader = candidate.get("reader", {})
    require(isinstance(reader, dict))
    return {"version": 2, "profile": clean_profile,
            "deadlines": clean_rows(candidate.get("deadlines"), clean_deadline),
            "entries": clean_rows(candidate.get("entries"), clean_entry),
            "reader": {"groups": clean_rows(reader.get("groups", []), clean_group),
                       "papers": clean_rows(reader.get("papers", []), clean_paper),
                       "cards": clean_rows(reader.get("cards", []), clean_card)},
            "studio": {"room": room, "theme": theme, "goals": clean_rows(studio.get("goals"), clean_goal),
                       "sessions": clean_rows(studio.get("sessions"), clean_session), "projects": projects,
                       "plans": clean_rows(studio.get("plans", []), clean_plan),
                       "habits": clean_rows(studio.get("habits", []), clean_habit),
                       "knowledge": clean_rows(studio.get("knowledge", []), clean_knowledge),
                       "academics": clean_rows(studio.get("academics", []), clean_academic)}}


class Store:
    def __init__(self, path):
        self.path = path
        self.lock = threading.RLock()
        self.state = empty_state()
        self.receipts = set()
        self.snoozed = {}
        if path.exists():
            disk = json.loads(path.read_text(encoding="utf-8"))
            self.state = clean_state(disk) | {"revision": disk["revision"]}
            self.receipts = set(disk.get("receipts", []))
            snoozes = disk.get("reminderSnoozes", {})
            if isinstance(snoozes, dict):
                self.snoozed = {key: until for key, until in snoozes.items() if type(until) is int}

    def get(self):
        with self.lock:
            return copy.deepcopy(self.state)

    def write(self, state, receipts, snoozed=None):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        snoozed = self.snoozed if snoozed is None else snoozed
        data = json.dumps(state | {"receipts": sorted(receipts), "reminderSnoozes": snoozed},
                          ensure_ascii=False, indent=2)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.path.parent,
                                             prefix=".workbench-", delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(data)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        finally:
            if temporary is not None and temporary.exists():
                temporary.unlink()
        self.state, self.receipts, self.snoozed = state, receipts, snoozed

    @staticmethod
    def key(deadline, minutes):
        return f'{deadline["id"]}|{deadline["due"]}|{minutes}'

    def replace(self, candidate):
        state = clean_state(candidate)
        with self.lock:
            if self.state["revision"] != candidate.get("revision"):
                return None
            if "studio" not in candidate:
                state["studio"] = self.state["studio"]
            else:
                for key in ORGANIZER_COLLECTIONS:
                    if key not in candidate["studio"]:
                        state["studio"][key] = self.state["studio"][key]
            # Older editors rebuild a deadline without the optional checklist.
            # An explicit empty list is how the new editor removes all children.
            prior = {row["id"]: row for row in self.state["deadlines"]}
            for row in state["deadlines"]:
                previous = prior.get(row["id"], {})
                if "subtasks" not in row and "subtasks" in previous:
                    row["subtasks"] = previous["subtasks"]
            state["revision"] = self.state["revision"] + 1
            previous_keys = {self.key(deadline, minute) for deadline in self.state["deadlines"] for minute in deadline["lead"]}
            current_keys = {self.key(deadline, minute) for deadline in state["deadlines"] for minute in deadline["lead"]}
            now = int(time.time() * 1000)
            elapsed_at_creation = {
                self.key(deadline, minute) for deadline in state["deadlines"] for minute in deadline["lead"]
                if minute > 0 and deadline["due"] - minute * 60_000 < now
                and self.key(deadline, minute) not in previous_keys
            }
            self.write(state, (self.receipts & current_keys) | elapsed_at_creation,
                       {key: until for key, until in self.snoozed.items() if key in current_keys})
            return copy.deepcopy(state)

    def pending(self, now):
        with self.lock:
            result = []
            for deadline in self.state["deadlines"]:
                if deadline["done"]:
                    continue
                due = deadline["due"]
                scheduled = (self.key(deadline, minute) for minute in deadline["lead"] if now >= due - minute * 60_000)
                keys = [key for key in scheduled if key not in self.receipts and self.snoozed.get(key, 0) <= now]
                if keys:
                    result.append((copy.deepcopy(deadline), keys))
            return sorted(result, key=lambda item: item[0]["due"])

    def acknowledge(self, keys):
        with self.lock:
            if keys:
                handled = set(keys)
                self.write(self.state, self.receipts | handled,
                           {key: until for key, until in self.snoozed.items() if key not in handled})

    def snooze(self, keys, until):
        with self.lock:
            presented = set(keys)
            deferred = {}
            for deadline in self.state["deadlines"]:
                if deadline["done"]:
                    continue
                scheduled = {self.key(deadline, minute) for minute in deadline["lead"]} - self.receipts
                if presented.intersection(scheduled):
                    deferred.update(dict.fromkeys(scheduled, until))
            if deferred:
                self.write(self.state, self.receipts, self.snoozed | deferred)

    def todo_preview(self):
        with self.lock:
            active = sorted((ddl for ddl in self.state["deadlines"] if not ddl["done"]),
                            key=lambda ddl: ddl["due"])
            return len(active), copy.deepcopy(active[:3])

    def log_focus(self, session):
        with self.lock:
            state = copy.deepcopy(self.state)
            sessions = state["studio"]["sessions"]
            require(isinstance(session, dict))
            if any(item["id"] == session.get("id") for item in sessions):
                return state
            sessions.append(session)
            clean = clean_state(state) | {"revision": state["revision"] + 1}
            self.write(clean, self.receipts)
            return copy.deepcopy(clean)


def startup_command(port):
    executable = Path(sys.executable).with_name("pythonw.exe")
    return subprocess.list2cmdline([str(executable), str(ROOT / "workbench.py"), "--background", "--port", str(port)])


def startup_enabled(port):
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_KEY) as key:
            return winreg.QueryValueEx(key, STARTUP_NAME)[0] == startup_command(port)
    except FileNotFoundError:
        return False


def set_startup(enabled, port):
    if enabled:
        with winreg.CreateKey(winreg.HKEY_CURRENT_USER, STARTUP_KEY) as key:
            winreg.SetValueEx(key, STARTUP_NAME, 0, winreg.REG_SZ, startup_command(port))
    elif startup_enabled(port):
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, STARTUP_KEY, 0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, STARTUP_NAME)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def allowed(self):
        return self.headers.get("Host") == self.server.host

    def send_payload(self, status, content_type, payload):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; script-src 'self'; style-src 'self'; "
                         "img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' https:; "
                         "base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(payload)

    def respond(self, status, payload):
        self.send_payload(status, "application/json; charset=utf-8", json.dumps(payload, ensure_ascii=False).encode("utf-8"))

    def forward_encrypted_sync(self):
        origin = self.headers.get("Origin")
        if self.headers.get("Sec-Fetch-Site") not in {None, "same-origin"} or origin not in {None, "http://" + self.server.host}:
            self.respond(403, {"error": "请从这台电脑的工作台访问同步服务。"})
            return
        auth = self.headers.get("Authorization", "")
        if not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", auth):
            self.respond(401, {"error": "同步密钥格式有误。"})
            return
        try:
            config = read_sync_config(self.server.store.path.parent)
            data = None
            if self.command == "PUT":
                size = int(self.headers.get("Content-Length", 0))
                require(0 < size <= 6 * 1024 * 1024 and self.headers.get_content_type() == "application/json")
                data = self.rfile.read(size)
            request = Request(config["origin"] + "/sync/snapshot", data=data, method=self.command,
                              headers={"Authorization": auth, "Content-Type": "application/json",
                                       "User-Agent": "StudyWorkbench/1.0"})
            opener = build_opener(ProxyHandler(getproxies_registry()), NoRelayRedirect())
            with opener.open(request, timeout=8) as response:
                self.send_payload(response.status, "application/json", response.read(6 * 1024 * 1024 + 1))
        except HTTPError as error:
            with error:
                if error.headers.get_content_type() == "application/json":
                    self.send_payload(error.code, "application/json", error.read(16_384))
                else:
                    self.respond(502, {"error": "中转服务返回了意外的响应。当前设备的修改已保存。"})
        except (ValueError, KeyError, TypeError, OSError, URLError):
            self.respond(503, {"error": "电脑暂时无法连接加密中转，资料已保存在这台设备。"})

    def do_GET(self):
        if not self.allowed():
            self.respond(403, {"error": "仅支持本机访问。"})
            return
        request = urlsplit(self.path)
        if request.path in ASSETS:
            filename, content_type = ASSETS[request.path]
            self.send_payload(200, content_type, (ROOT / filename).read_bytes())
        elif self.path == "/api/health":
            self.respond(200, {"app": APP_ID, "source": str(ROOT), "workspace": "growth", "pixelAssets": True,
                              "desktopPet": True, "dailyTools": True, "moduleWorkflows": True,
                              "linkedDailyPlans": True, "academics": True,
                              "subtasks": True, "habitCalendar": True,
                              "startupAvailable": self.server.allow_startup,
                              "mobileSync": True, "relayBridge": True, "startup": self.server.allow_startup
                              and startup_enabled(self.server.server_port)})
        elif self.path == "/api/state":
            self.respond(200, self.server.store.get())
        elif self.path == "/api/sync-config":
            if self.headers.get("Sec-Fetch-Site") not in {None, "same-origin"}:
                self.respond(403, {"error": "请从本机工作台发起配对。"})
                return
            try:
                self.respond(200, read_sync_config(self.server.store.path.parent))
            except (OSError, ValueError, KeyError, TypeError):
                self.respond(404, {"error": "尚未配置同步服务。"})
        elif self.path == "/api/sync-relay":
            self.forward_encrypted_sync()
        else:
            self.respond(404, {"error": "页面不存在。"})

    def do_PUT(self):
        if self.allowed() and self.path == "/api/sync-relay":
            self.forward_encrypted_sync()
        else:
            self.respond(404, {"error": "操作不存在。"})

    def do_POST(self):
        origin = self.headers.get("Origin")
        if not self.allowed() or origin not in {None, "http://" + self.server.host}:
            self.respond(403, {"error": "仅支持本机访问。"})
            return
        if self.headers.get_content_type() != "application/json":
            self.respond(415, {"error": "请求格式有误。"})
            return
        try:
            size = int(self.headers.get("Content-Length", 0))
            require(0 < size <= 32 * 1024 * 1024)
            data = json.loads(self.rfile.read(size))
            if self.path == "/api/state":
                result = self.server.store.replace(data)
                if result is None:
                    self.respond(409, {"error": "另一个窗口刚保存了修改。请刷新后再试，本次内容仍在编辑框里。"})
                else:
                    self.respond(200, result)
            elif self.path == "/api/focus-session":
                self.respond(200, self.server.store.log_focus(data))
            elif self.path == "/api/test-reminder":
                self.server.commands.put_nowait("test")
                self.respond(200, {"ok": True})
            elif self.path == "/api/pet-show":
                self.server.commands.put_nowait("show")
                self.respond(200, {"ok": True})
            elif self.path == "/api/startup" and self.server.allow_startup:
                require(isinstance(data, dict) and type(data.get("enabled")) is bool)
                set_startup(data["enabled"], self.server.server_port)
                self.respond(200, {"startup": startup_enabled(self.server.server_port)})
            else:
                self.respond(404, {"error": "操作不存在。"})
        except (ValueError, TypeError, AttributeError):
            self.respond(400, {"error": "数据格式有误，请检查填写内容。"})
        except (OSError, queue.Full):
            self.respond(503, {"error": "操作未完成，请稍后再试。"})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=17853)
    parser.add_argument("--data-dir", type=Path, default=ROOT)
    parser.add_argument("--background", action="store_true")
    parser.add_argument("--no-app", "--no-browser", action="store_true")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    enable_dpi_awareness()
    root = tk.Tk()
    root.withdraw()
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    except OSError:
        try:
            with urlopen(url + "api/health", timeout=2) as response:
                existing = json.load(response)
            if existing.get("app") != APP_ID or existing.get("source") != str(ROOT):
                raise ValueError("Port occupied")
        except (OSError, URLError, ValueError, AttributeError):
            messagebox.showerror("工作台无法启动", f"本机端口 {args.port} 正被占用。", parent=root)
        else:
            if not args.background and not args.no_app and not (existing.get("subtasks") and existing.get("habitCalendar")):
                messagebox.showinfo("工作台更新", "请从桌宠菜单退出服务，再双击「打开工作台.cmd」加载更新。", parent=root)
            elif not args.background and not args.no_app:
                if existing.get("desktopPet"):
                    try:
                        request = Request(url + "api/pet-show", data=b"{}",
                                          headers={"Content-Type": "application/json"})
                        with urlopen(request, timeout=2):
                            pass
                    except (OSError, URLError):
                        pass
                try:
                    launch_workbench(url)
                except OSError as error:
                    messagebox.showerror("无法打开工作台应用", error.strerror or str(error), parent=root)
        root.destroy()
        return
    try:
        server.store = Store(args.data_dir / "workbench-data.json")
    except (OSError, ValueError, TypeError, KeyError):
        messagebox.showerror("工作台无法读取数据", "请保留工作台数据文件，检查 workbench-data.json 的内容与权限。", parent=root)
        server.server_close()
        root.destroy()
        return
    server.host = f"127.0.0.1:{server.server_port}"
    server.allow_startup = args.port == 17853 and args.data_dir.resolve() == ROOT
    server.commands = queue.Queue(maxsize=4)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        desktop = DesktopPet(root, server.store, server.commands, url, ROOT / "assets/pixel/desktop-pet.png")
        if not args.background and not args.no_app:
            root.after(150, desktop.open_workbench)
        root.mainloop()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()

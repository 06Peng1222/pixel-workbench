"""Floating Windows companion for the Workbench reminder service."""

import ctypes
import queue
import random
import time
import tkinter as tk
import webbrowser
import winsound
from ctypes import wintypes
from datetime import datetime
from tkinter import messagebox
from urllib.parse import urlencode

from desktop_pet_panel import PetPanel
from desktop_surface import CELL, FRAMES, SpriteSurface, window_dpi
from desktop_weather import DesktopWeather


SNOOZE_MINUTES = 10
# Atlas rows, in order, and seconds per frame.
ANIMATIONS = {
    "idle": .24,
    "blink": .035,
    "look": .17,
    "wave": .11,
    "hop": .08,
    "typing": .13,
    "sip": .21,
    "nap": .38,
    "cheer": .11,
    "alert": .14,
    "drag": .11,
}
ROWS = {name: row for row, name in enumerate(ANIMATIONS)}
IDLE_ACTIONS = ("blink", "look", "hop", "typing", "sip", "nap")


def work_area():
    area = wintypes.RECT()
    ctypes.windll.user32.SystemParametersInfoW(0x0030, 0, ctypes.byref(area), 0)  # SPI_GETWORKAREA
    return area.left, area.top, area.right, area.bottom


def animations_enabled():
    enabled = wintypes.BOOL()
    result = ctypes.windll.user32.SystemParametersInfoW(0x1042, 0, ctypes.byref(enabled), 0)
    return not result or bool(enabled.value)  # SPI_GETCLIENTAREAANIMATION


def launch_workbench(url, *, page="", action="", deadline=None):
    query = {"pet": action} if action else {}
    if deadline:
        page = "desk"
        query = {"pet": "deadline", "id": deadline["id"]}
    target = url + ("?" + urlencode(query) if query else "") + ("#" + page if page else "")
    if not webbrowser.open(target, new=2):
        raise OSError(f"请在浏览器中打开 {url}")


class DesktopPet:
    def __init__(self, root, store, commands, url, asset):
        self.root = root
        self.store = store
        self.commands = commands
        self.url = url
        self.weather = DesktopWeather(store.path.with_name("pet-weather.json"))
        self.pending = []
        self.test_pending = False
        self.menu_open = False
        self.hidden_manually = False
        self.motion = animations_enabled()
        self.drag = None
        self.dragging = False
        self.look_frame = None
        self.next_greeting = 0
        self.idle_actions = []
        self.gesture = "idle"
        self.gesture_start = time.monotonic()
        self.gesture_until = 0
        self.idle_at = self.gesture_start + 2.1

        dpi = window_dpi(root)
        root.tk.call("tk", "scaling", dpi / 72)
        self.scale = dpi / 96
        self.size = CELL * max(2, round(3 * self.scale))
        self.left, self.top, self.right, self.bottom = work_area()
        if self.right <= self.left or self.bottom <= self.top:
            self.left, self.top, self.right, self.bottom = 0, 0, root.winfo_screenwidth(), root.winfo_screenheight()

        self.pet = self.window("工作台桌宠")
        self.canvas = tk.Canvas(self.pet, width=self.size, height=self.size, highlightthickness=0, cursor="hand2")
        self.canvas.pack()
        self.pet.update_idletasks()
        self.surface = SpriteSurface(self.pet, asset, self.size, len(ANIMATIONS))
        self.pet.bind("<Destroy>", self.dispose)
        self.canvas.bind("<Enter>", self.greet)
        self.canvas.bind("<Leave>", self.stop_looking)
        self.canvas.bind("<Motion>", self.look)
        self.canvas.bind("<ButtonPress-1>", self.grab)
        self.canvas.bind("<B1-Motion>", self.drag_pet)
        self.canvas.bind("<ButtonRelease-1>", self.release)
        self.canvas.bind("<Button-3>", lambda _: self.toggle_menu())
        self.canvas.bind("<Return>", lambda _: self.toggle_menu())

        self.panel = self.window("桌宠 · Workbench")
        self.panel.bind("<Escape>", lambda _: self.close_menu())
        self.panel.protocol("WM_DELETE_WINDOW", self.close_menu)
        self.dashboard = PetPanel(self, asset)
        self.place(self.right - self.size - self.px(18), self.bottom - self.size - self.px(10))
        self.pet.deiconify()
        self.draw_pet(force=True)
        self.root.after(350, self.check)
        self.root.after(40, self.animate)

    def px(self, dip):
        return round(dip * self.scale)

    def dispose(self, event):
        if event.widget is self.pet:
            self.surface.close()

    def window(self, title):
        window = tk.Toplevel(self.root)
        window.withdraw()
        window.title(title)
        window.overrideredirect(True)
        window.attributes("-topmost", True)
        window.resizable(False, False)
        return window

    def place(self, x, y):
        self.x = max(self.left, min(x, self.right - self.size))
        self.y = max(self.top, min(y, self.bottom - self.size))
        self.draw_pet()
        if self.panel.state() != "withdrawn":
            self.place_panel()

    def place_panel(self):
        width = self.panel.winfo_reqwidth()
        height = self.panel.winfo_reqheight()
        gap = self.px(8)
        x = max(self.left + gap, min(self.x + self.size - width, self.right - width - gap))
        if self.y - height >= self.top + gap:
            y = self.y - height + gap
        elif self.y + self.size + height <= self.bottom - gap:
            y = self.y + self.size
        else:
            x = max(self.left + gap, min(self.x - width, self.right - width - gap))
            y = min(self.y, self.bottom - height - gap)
        self.panel.geometry(f"+{x}+{max(self.top + gap, y)}")

    def greet(self, event):
        self.look(event)
        now = time.monotonic()
        if not self.drag and now >= self.next_greeting:
            self.next_greeting = now + 12
            self.play("wave")

    def look(self, event):
        self.look_frame = 0 if event.x < self.size * .4 else 7 if event.x > self.size * .6 else 4

    def stop_looking(self, _event):
        self.look_frame = None

    def grab(self, event):
        self.drag = (event.x_root, event.y_root, self.x, self.y)

    def drag_pet(self, event):
        if self.drag:
            start_x, start_y, x, y = self.drag
            dx, dy = event.x_root - start_x, event.y_root - start_y
            if self.dragging or abs(dx) + abs(dy) >= self.px(6):
                self.dragging = True
                self.place(x + dx, y + dy)

    def release(self, event):
        if self.drag:
            distance = abs(event.x_root - self.drag[0]) + abs(event.y_root - self.drag[1])
            clicked = not self.dragging and distance < self.px(6)
            self.drag = None
            self.dragging = False
            if clicked:
                self.toggle_menu()
            else:
                self.play("hop")

    def play(self, action, repeats=1):
        self.gesture = action
        self.gesture_start = time.monotonic()
        self.gesture_until = self.gesture_start + ANIMATIONS[action] * FRAMES * repeats
        self.idle_at = self.gesture_until + random.uniform(3, 6)

    def animate(self):
        if self.pet.state() != "withdrawn":
            self.draw_pet()
        self.root.after(40, self.animate)

    def draw_pet(self, *, force=False):
        now = time.monotonic()
        if self.dragging:
            action, elapsed = "drag", now
        elif self.pending or self.test_pending:
            action, elapsed = "alert", now
        else:
            if self.motion and self.look_frame is None and now >= self.idle_at:
                if not self.idle_actions:
                    self.idle_actions = list(IDLE_ACTIONS)
                    random.shuffle(self.idle_actions)
                self.play(self.idle_actions.pop())
            if now < self.gesture_until:
                action, elapsed = self.gesture, now - self.gesture_start
            elif self.motion and self.look_frame is not None:
                self.surface.draw(ROWS["look"], self.look_frame, self.x, self.y, force=force)
                return
            else:
                action, elapsed = "idle", now
        frame = int(elapsed / ANIMATIONS[action]) % FRAMES if self.motion else 0
        self.surface.draw(ROWS[action], frame, self.x, self.y, force=force)

    def show(self, *, reminder=False):
        if not reminder:
            self.hidden_manually = False
        self.pet.deiconify()
        self.pet.lift()
        self.play("wave")
        self.draw_pet(force=True)

    def hide(self):
        self.menu_open = False
        self.hidden_manually = True
        self.panel.withdraw()
        self.pet.withdraw()

    def toggle_menu(self):
        if self.pending or self.test_pending:
            self.panel.lift()
            self.panel.focus_set()
        elif self.menu_open:
            self.close_menu()
        else:
            self.menu_open = True
            self.play("wave")
            self.show_panel("home")
            self.panel.focus_set()

    def close_menu(self):
        if not (self.pending or self.test_pending):
            self.menu_open = False
            self.panel.withdraw()
            self.canvas.focus_set()
        return "break"

    def show_panel(self, view):
        self.dashboard.render(view)
        self.panel.update_idletasks()
        self.place_panel()
        self.panel.deiconify()
        self.panel.lift()

    def open_workbench(self, page="", action="", deadline=None):
        try:
            launch_workbench(self.url, page=page, action=action, deadline=deadline)
        except OSError as error:
            messagebox.showerror("无法打开工作台应用", error.strerror or str(error), parent=self.root)
            return False
        return True

    def open_from_menu(self, page="", action="", deadline=None):
        self.play("typing" if action else "cheer")
        self.close_menu()
        self.open_workbench(page, action, deadline)

    def check(self):
        self.motion = animations_enabled()
        previous_test = self.test_pending
        while True:
            try:
                command = self.commands.get_nowait()
            except queue.Empty:
                break
            if command == "test":
                self.test_pending = True
            elif command == "show":
                self.show()

        now = datetime.now()
        pending = self.store.pending(int(now.timestamp() * 1000))
        if pending != self.pending or self.test_pending != previous_test:
            self.pending = pending
            if pending or self.test_pending:
                self.show(reminder=True)
                self.show_panel("reminders")
                try:
                    winsound.MessageBeep(winsound.MB_ICONEXCLAMATION)
                except RuntimeError:
                    pass
            elif self.menu_open:
                self.show_panel("home")
            else:
                self.panel.withdraw()
                if self.hidden_manually:
                    self.pet.withdraw()

        home_visible = self.menu_open and self.dashboard.view == "home"
        self.weather.poll(home_visible)
        if home_visible:
            self.dashboard.refresh_home(now)
        self.root.after(1000, self.check)

    def dismiss(self, *, snooze=False):
        keys = [key for _, group in self.pending for key in group]
        try:
            if snooze:
                self.store.snooze(keys, int(time.time() * 1000) + SNOOZE_MINUTES * 60_000)
            else:
                self.store.acknowledge(keys)
        except OSError:
            messagebox.showerror("无法保存提醒状态", "请检查工作台文件夹的写入权限，再试一次。", parent=self.panel)
            return False
        self.test_pending = False
        self.pending = []
        self.menu_open = False
        self.panel.withdraw()
        self.play("sip" if snooze else "cheer")
        if self.hidden_manually:
            self.pet.withdraw()
        return True

    def dismiss_and_open(self):
        deadline = self.pending[0][0] if len(self.pending) == 1 else None
        page = "desk" if self.pending else ""
        if self.open_workbench(page, deadline=deadline):
            self.dismiss()

    def quit(self):
        if messagebox.askokcancel("退出提醒服务", "退出后，直到再次打开工作台才会收到桌面提醒。", parent=self.panel):
            self.root.destroy()

"""Pixel-styled Tk views for the desktop pet."""

import tkinter as tk
import webbrowser
from datetime import datetime, timedelta
from tkinter import font, messagebox


INK = "#35234d"
TITLE = "#462e64"
PAPER = "#fbf5ff"
PANEL = "#eee4fb"
MUTED = "#60516e"
LINE = "#d6c0e8"
ACCENT = "#7953a6"
LAVENDER = "#eadbf9"
MINT = "#dcf3e7"
GREEN = "#24594b"
HONEY = "#fff0d8"
AMBER = "#7d4525"
ROSE = "#9a3757"
FONT = "Microsoft YaHei UI"
WEEKDAYS = "一二三四五六日"

# One character per pixel. Conditions share a palette so they read at a glance.
WEATHER_ICONS = {
    "sun": (".....Y.....", ".Y.......Y.", "..Y.YYY.Y..", "...YYYYY...", "...YYYYY...",
              "YY.YYYYY.YY", "...YYYYY...", "...YYYYY...", "..Y.YYY.Y..", ".Y.......Y.", ".....Y....."),
    "moon":  ("....LL.....", "...LL....Y.", "..LLL......", ".LLLL......", ".LLLLL.....",
              ".LLLLLL...L", ".LLLLLLLLLL", "..LLLLLLLL.", "...LLLLLL..", "....LLLL...", "..........."),
    "cloud": ("...........", "....CCC....", "...CCCCC...", "...CCCCC...", ".CCCCCCCC..",
              "CCCCCCCCCC.", "CCCCCCCCCCC", ".CCCCCCCCC.", "...........", "...........", "..........."),
    "fog":   ("...........", "....CCC....", "...CCCCC...", ".CCCCCCCC..", "..CCCCCC...",
              "...........", ".LLLLLLLLL.", "...........", "..LLLLLLL..", "...........", ".LLLLLLLLL."),
    "rain":  ("....CCC....", "...CCCCC...", ".CCCCCCCC..", "CCCCCCCCCCC", ".CCCCCCCCC.",
              "...........", "...B...B...", "..B...B....", ".....B.....", "...B...B...", "..B...B...."),
    "snow":  ("....CCC....", "...CCCCC...", ".CCCCCCCC..", "CCCCCCCCCCC", ".CCCCCCCCC.",
              "...........", "..B.....B..", ".BBB...BBB.", "..B..B..B..", "....BBB....", ".....B....."),
}

DIGITS = {
    "0": ("01110", "11011", "11011", "11011", "11011", "11011", "01110"),
    "1": ("01100", "11100", "01100", "01100", "01100", "01100", "11110"),
    "2": ("01110", "11011", "00011", "00110", "01100", "11000", "11111"),
    "3": ("11110", "00011", "00011", "01110", "00011", "00011", "11110"),
    "4": ("00110", "01110", "11010", "11010", "11111", "00010", "00010"),
    "5": ("11111", "11000", "11110", "00011", "00011", "11011", "01110"),
    "6": ("01111", "11000", "11000", "11110", "11011", "11011", "01110"),
    "7": ("11111", "00011", "00110", "00110", "01100", "01100", "01100"),
    "8": ("01110", "11011", "11011", "01110", "11011", "11011", "01110"),
    "9": ("01110", "11011", "11011", "01111", "00011", "00011", "11110"),
    ".": ("00", "00", "00", "00", "00", "11", "11"),
    "–": ("000", "000", "000", "111", "000", "000", "000"),
    "-": ("000", "000", "000", "111", "000", "000", "000"),
    "°": ("010", "101", "010", "000", "000", "000", "000"),
}


def deadline_text(deadline, now):
    due = datetime.fromtimestamp(deadline["due"] / 1000)
    day = due.strftime("%m/%d" if due.year == now.year else "%Y/%m/%d")
    clock = due.strftime("%H:%M")
    if due <= now:
        return f"已逾期 · {day} {clock}", ROSE
    if due.date() == now.date():
        return f"今天 · {clock}", AMBER
    if due.date() == now.date() + timedelta(days=1):
        return f"明天 · {clock}", MUTED
    return f"{day} · {clock}", MUTED


class PetPanel:
    def __init__(self, pet, asset):
        self.pet = pet
        self.window = pet.panel
        room = pet.bottom - pet.top - pet.px(16)
        density = min(1, room / pet.px(510))
        self.px = lambda dip: max(1, round(dip * pet.scale * density)) if dip else 0
        self.width = min(self.px(346), pet.right - pet.left - self.px(16))
        self.body_width = self.width - 2 * (self.px(3) + self.px(12))
        self.view = None
        self.bell_timer = None
        self.last_clock = self.last_weather = self.last_todos = None
        self.title_font = font.Font(root=self.window, family=FONT, size=round(12 * density), weight="bold")
        self.task_font = font.Font(root=self.window, family=FONT, size=round(10 * density), weight="bold")
        self.small_font = font.Font(root=self.window, family=FONT, size=round(9 * density))
        sheet = tk.PhotoImage(master=self.window, file=asset)
        self.avatar = tk.PhotoImage(master=self.window)
        scale = self.px(1)
        self.window.tk.call(str(self.avatar), "copy", str(sheet), "-from", 5, 4, 43, 41,
                            "-subsample", 2, 2, "-zoom", scale, scale)
        self.weather_icons = {name: self.pixel_icon(pattern) for name, pattern in WEATHER_ICONS.items()}

    def pixel_icon(self, pattern, *, colors=None, size=2):
        if colors is None:
            colors = {"Y": "#bc761c", "L": "#8261ad", "C": "#607b9c", "B": "#478eaa"}
        icon = tk.PhotoImage(master=self.window, width=len(pattern[0]), height=len(pattern))
        for y, row in enumerate(pattern):
            for x, pixel in enumerate(row):
                if pixel in colors:
                    icon.put(colors[pixel], (x, y))
        return icon.zoom(self.px(size), self.px(size))

    def pixel_number(self, label, value, color):
        if label.cget("text") != value:
            pattern = ["0".join(DIGITS[character][row] for character in value) for row in range(7)]
            label.bitmap = self.pixel_icon(pattern, colors={"1": color}, size=3)
            label.configure(image=label.bitmap, text=value)

    def fit(self, text, face, width):
        text = " ".join(text.split())
        if face.measure(text) <= width:
            return text
        low, high = 0, len(text)
        while low < high:
            mid = (low + high + 1) // 2
            if face.measure(text[:mid] + "…") <= width:
                low = mid
            else:
                high = mid - 1
        return text[:low].rstrip() + "…"

    def label(self, parent, text="", *, fg=INK, face=None, **options):
        return tk.Label(parent, text=text, fg=fg, bg=parent.cget("bg"), font=face or self.small_font,
                        anchor="w", justify="left", padx=0, pady=0, **options)

    def button(self, parent, title, command, *, style="normal", face=None, flat=False, anchor="center"):
        bg, fg, hover, edge = {
            "normal": (LAVENDER, INK, LINE, LINE),
            "primary": ("#b6e7ce", "#193f34", "#9cdbbb", "#5c9b83"),
            "quiet": (parent.cget("bg"), MUTED, LAVENDER, parent.cget("bg")),
            "dark": (TITLE, "#fff4ff", ACCENT, TITLE),
            "weather": (MINT, GREEN, "#c3e4d4", MINT),
        }[style]
        button = tk.Button(parent, text=title, command=command, anchor=anchor, font=face or self.small_font,
                           bg=bg, fg=fg, activebackground=hover, activeforeground=fg, cursor="hand2",
                           relief="flat", bd=0, highlightthickness=self.px(1), highlightbackground=edge,
                           highlightcolor="#aa78d2" if style == "dark" else ACCENT,
                           padx=self.px(2 if flat else 8), pady=self.px(0 if flat else 4))
        button.bind("<Enter>", lambda _: button.configure(bg=hover))
        button.bind("<Leave>", lambda _: button.configure(bg=bg))

        def activate(_event):
            button.invoke()
            return "break"

        button.bind("<Return>", activate)
        return button

    def stop_bell(self, _event=None):
        if self.bell_timer is not None:
            self.window.after_cancel(self.bell_timer)
            self.bell_timer = None

    def reminder_bell(self, header):
        # The icon moves inside a fixed canvas so the title and dismissal buttons stay put.
        unit = self.px(2)
        icon = tk.Canvas(header, width=26 * unit, height=16 * unit, highlightthickness=0, bg=TITLE)
        icon.pack(side="right")
        icon.bind("<Unmap>", self.stop_bell)

        def block(x, y, width, height, color):
            icon.create_rectangle(x * unit, y * unit, (x + width) * unit, (y + height) * unit,
                                  outline="", fill=color)

        def ring(frame):
            self.bell_timer = None
            moving = self.pet.motion and frame < 24
            swing = (0, 1, 2, 1, 0, -1, -2, -1)[frame % 8] if moving else 0
            icon.delete("all")
            block(12, 1, 2, 2, "#fff5c1")
            for y, width in enumerate((4, 6, 8, 8, 8, 8, 10, 12, 12), 3):
                left = 13 - width // 2 + round(swing * (y - 2) / 9)
                block(left, y, width, 1, "#ffce62" if y < 11 else "#ed9048")
                if 4 <= y <= 8:
                    block(left + 1, y, 1, 1, "#fff2b4")
            block(12 + 2 * swing, 12, 2, 2, "#ffe7a1")
            for x, y in ((3, 6), (22, 4 + abs(swing))):
                block(x, y - 2, 1, 5, "#ffb5ce")
                block(x - 2, y, 5, 1, "#fff5c1")
            if moving:
                self.bell_timer = self.window.after(95, ring, frame + 1)

        ring(0)

    def render(self, view):
        self.stop_bell()
        self.view = view
        self.city_request = None
        for widget in self.window.winfo_children():
            widget.destroy()
        shell = tk.Frame(self.window, bg=INK, padx=self.px(3), pady=self.px(3))
        shell.pack(fill="both", expand=True)
        header = tk.Frame(shell, bg=TITLE, padx=self.px(9), pady=self.px(5))
        header.pack(fill="x")
        tk.Frame(shell, bg=ACCENT, width=self.width - 2 * self.px(3), height=self.px(3)).pack(fill="x")
        self.label(header, image=self.avatar).pack(side="left", padx=(0, self.px(7)))
        title = {"home": "工作台桌宠", "city": "天气城市",
                 "reminders": "DDL 提醒" if self.pet.pending else "桌面提醒测试成功"}[view]
        self.label(header, title, fg="#fff3ff", face=self.title_font).pack(side="left")
        if view == "home":
            self.button(header, "关闭", self.pet.close_menu, style="dark").pack(side="right")
        elif view == "city":
            self.button(header, "返回", lambda: self.pet.show_panel("home"), style="dark").pack(side="right")

        self.body = tk.Frame(shell, bg=PAPER, padx=self.px(12), pady=self.px(11))
        self.body.pack(fill="both", expand=True)
        if view == "home":
            self.home()
        elif view == "city":
            self.city_picker()
        else:
            self.reminder_bell(header)
            self.reminders()

    def home(self):
        tiles = tk.Frame(self.body, bg=PAPER)
        tiles.pack(fill="x")
        gutter = self.px(8)
        tile_width = self.body_width // 2
        tiles.columnconfigure((0, 1), weight=1, minsize=tile_width, uniform="tile")
        date_tile = tk.Frame(tiles, bg=LAVENDER, highlightthickness=self.px(2), highlightbackground=LINE,
                             padx=self.px(8), pady=self.px(5))
        date_tile.grid(row=0, column=0, sticky="nsew", padx=(0, gutter // 2))
        weather_tile = tk.Frame(tiles, bg=MINT, highlightthickness=self.px(2), highlightbackground="#add5c3",
                                padx=self.px(8), pady=self.px(5))
        weather_tile.grid(row=0, column=1, sticky="nsew", padx=(gutter - gutter // 2, 0))
        self.date_header = self.label(date_tile, face=self.small_font, fg=TITLE)
        self.date_header.pack(fill="x")
        self.date_value = self.label(date_tile, fg=TITLE)
        self.date_value.configure(pady=self.px(6))
        self.date_value.pack(fill="x")
        self.date_detail = self.label(date_tile, fg=MUTED)
        self.date_detail.pack(fill="x")

        self.city_button = self.button(weather_tile, "设置城市 ›", lambda: self.pet.show_panel("city"),
                                       style="weather", anchor="w", flat=True)
        self.city_button.pack(fill="x")
        weather_row = tk.Frame(weather_tile, bg=MINT)
        weather_row.pack(fill="x")
        self.weather_icon = self.label(weather_row, image=self.weather_icons["cloud"])
        self.weather_icon.pack(side="left", padx=(0, self.px(6)))
        self.temperature = self.label(weather_row, fg=GREEN)
        self.temperature.configure(pady=self.px(6))
        self.temperature.pack(side="left")
        self.weather_detail = self.label(weather_tile, fg=GREEN)
        self.weather_detail.pack(fill="x")

        list_head = tk.Frame(self.body, bg=PAPER)
        list_head.pack(fill="x", pady=(self.px(10), self.px(4)))
        self.label(list_head, "待办", face=self.title_font).pack(side="left")
        self.todo_count = self.label(list_head, fg=MUTED)
        self.todo_count.pack(side="left", padx=self.px(8))
        self.button(list_head, "查看全部 ›", lambda: self.pet.open_from_menu("desk"), style="quiet", flat=True).pack(side="right")
        self.tasks = tk.Frame(self.body, bg=LINE, padx=self.px(1), pady=self.px(1))
        self.tasks.pack(fill="x")

        self.button(self.body, "今日计划  ›", lambda: self.pet.open_from_menu("plans"), style="primary",
                    face=self.task_font).pack(fill="x", pady=(self.px(11), self.px(5)))
        self.button(self.body, "生活打卡  ›", lambda: self.pet.open_from_menu("life")).pack(fill="x")
        footer = tk.Frame(self.body, bg=PAPER)
        footer.pack(fill="x", pady=(self.px(6), 0))
        self.button(footer, "工作台总览", self.pet.open_from_menu, style="quiet", flat=True).pack(side="left")
        self.button(footer, "隐藏桌宠", self.pet.hide, style="quiet", flat=True).pack(side="left")
        self.button(footer, "退出服务", self.pet.quit, style="quiet", flat=True).pack(side="right")
        self.last_clock = self.last_weather = self.last_todos = None
        self.refresh_home(datetime.now())

    def refresh_home(self, now):
        minute = now.replace(second=0, microsecond=0)
        if self.last_clock != minute:
            self.last_clock = minute
            self.date_header.configure(text=f"日期 · 周{WEEKDAYS[now.weekday()]}")
            self.pixel_number(self.date_value, now.strftime("%m.%d"), TITLE)
            self.date_detail.configure(text=now.strftime("%Y年 · %H:%M"))

        weather = self.pet.weather
        snapshot = (weather.city, weather.forecast, weather.failed)
        if snapshot != self.last_weather:
            self.last_weather = snapshot
            self.refresh_weather(*snapshot)

        count, tasks = self.pet.store.todo_preview()
        timings = [deadline_text(task, now) for task in tasks]
        if self.last_todos != (count, tasks, timings):
            self.last_todos = (count, tasks, timings)
            self.refresh_tasks(count, tasks, timings)
            if self.window.state() != "withdrawn":
                self.window.update_idletasks()
                self.pet.place_panel()

    def refresh_weather(self, city, forecast, failed):
        available_width = self.body_width // 2 - self.px(32)
        city_label = self.fit(city.name + " ›", self.small_font, available_width) if city else "设置城市 ›"
        self.city_button.configure(text=city_label)
        icon, temperature = "cloud", "–"
        if forecast:
            condition, icon = forecast.condition
            temperature = f"{forecast.temperature}°"
            detail = (forecast.fetched.strftime("上次更新 %H:%M") if failed
                      else f"{condition} · {forecast.low}° / {forecast.high}°")
        elif city:
            detail = "天气暂不可用" if failed else "更新天气中…"
        else:
            detail = "选择城市看天气"
        self.weather_icon.configure(image=self.weather_icons[icon])
        self.pixel_number(self.temperature, temperature, GREEN)
        self.weather_detail.configure(text=self.fit(detail, self.small_font, available_width))

    def refresh_tasks(self, count, tasks, timings):
        self.todo_count.configure(text=f"{count} 项")
        for widget in self.tasks.winfo_children():
            widget.destroy()
        if not tasks:
            empty = tk.Frame(self.tasks, bg="#fffaff", padx=self.px(10), pady=self.px(13))
            empty.pack(fill="x")
            self.label(empty, "暂无待办", fg=MUTED).pack(anchor="w")
            return
        for index, (task, (timing, color)) in enumerate(zip(tasks, timings)):
            bg = "#fffaff" if index % 2 == 0 else "#f6edfc"
            row = tk.Frame(self.tasks, bg=bg, padx=self.px(8), pady=self.px(3))
            row.pack(fill="x", pady=(0, self.px(1) if index < len(tasks) - 1 else 0))
            mark = tk.Frame(row, bg=color if color != MUTED else ACCENT, width=self.px(6), height=self.px(6))
            mark.pack(side="left", padx=(0, self.px(6)))
            labels = tk.Frame(row, bg=bg)
            labels.pack(side="left", fill="x", expand=True)
            title = self.fit(task["title"], self.task_font, self.body_width - self.px(42))
            button = self.button(labels, title, lambda deadline=task: self.pet.open_from_menu(deadline=deadline),
                                 style="quiet", flat=True, face=self.task_font, anchor="w")
            button.configure(fg=INK, activeforeground=INK)
            button.pack(fill="x")
            self.label(labels, timing, fg=color).pack(fill="x", padx=self.px(3))

    def city_picker(self):
        self.label(self.body, "输入城市名称或拼音", face=self.task_font).pack(fill="x", pady=(0, self.px(8)))
        row = tk.Frame(self.body, bg=PAPER)
        row.pack(fill="x")
        self.entry = tk.Entry(row, font=self.task_font, fg=INK, bg="white", insertbackground=INK, relief="flat",
                              highlightthickness=self.px(2), highlightbackground=LINE, highlightcolor=ACCENT)
        self.entry.pack(side="left", fill="both", expand=True, padx=(0, self.px(7)))
        self.entry.bind("<Return>", self.search_city)
        self.search_button = self.button(row, "搜索", self.search_city, style="primary")
        self.search_button.pack(side="right")
        self.city_results = tk.Frame(self.body, bg=PAPER)
        self.city_results.pack(fill="x", pady=(self.px(9), self.px(6)))
        if self.pet.weather.city:
            text = self.fit("当前城市 · " + self.pet.weather.city.name, self.small_font, self.body_width)
            self.label(self.city_results, text, fg=MUTED).pack(fill="x")
        self.button(self.body, "天气数据 · Open-Meteo", lambda: webbrowser.open("https://open-meteo.com/"),
                    style="quiet", flat=True).pack(anchor="w")
        self.entry.after_idle(self.entry.focus_set)

    def search_city(self, _event=None):
        if self.city_request is not None:
            return "break"
        query = self.entry.get().strip()
        for widget in self.city_results.winfo_children():
            widget.destroy()
        if not 2 <= len(query) <= 80:
            self.label(self.city_results, "请输入 2 到 80 个字符。", fg=AMBER).pack(fill="x")
            return "break"

        request = self.city_request = object()
        self.search_button.configure(state="disabled")
        self.label(self.city_results, "正在搜索城市…", fg=MUTED).pack(fill="x")

        def show_results(cities):
            if self.city_request is not request or not self.pet.menu_open or self.window.state() == "withdrawn":
                return
            self.city_request = None
            self.search_button.configure(state="normal")
            for widget in self.city_results.winfo_children():
                widget.destroy()
            if not cities:
                message = "天气服务暂不可用，请重试。" if cities is None else "没有找到城市，试试全名或拼音。"
                self.label(self.city_results, message, fg=MUTED).pack(fill="x")
            else:
                for city in cities:
                    description = f"{city.name} · {city.detail}" if city.detail else city.name
                    name = self.fit(description, self.small_font, self.body_width - self.px(18))
                    self.button(self.city_results, name, lambda city=city: self.select_city(city),
                                anchor="w").pack(fill="x", pady=(0, self.px(4)))
            self.window.update_idletasks()
            self.pet.place_panel()

        self.pet.weather.search(query, show_results)
        return "break"

    def select_city(self, city):
        try:
            self.pet.weather.select(city)
        except OSError:
            messagebox.showerror("无法保存天气城市", "请检查工作台文件夹的写入权限，再试一次。", parent=self.window)
            return
        self.pet.show_panel("home")

    def reminders(self):
        pending = self.pet.pending
        now = datetime.now()
        if self.pet.test_pending:
            self.label(self.body, "关闭网页后，桌宠也会在这里提醒。", fg=MUTED).pack(fill="x")
        if pending:
            card = tk.Frame(self.body, bg=HONEY, padx=self.px(10), pady=self.px(6),
                            highlightthickness=self.px(1), highlightbackground="#e2b985")
            card.pack(fill="x", pady=(self.px(6), 0))
            for deadline, _ in pending[:3]:
                title = self.fit(deadline["title"], self.task_font, self.body_width - self.px(24))
                self.label(card, title, face=self.task_font).pack(fill="x")
                due = datetime.fromtimestamp(deadline["due"] / 1000)
                timing = "已到截止时间" if due <= now else "即将截止"
                self.label(card, f"{timing} · {due:%m月%d日 %H:%M}", fg=AMBER).pack(fill="x", pady=(0, self.px(5)))
            if len(pending) > 3:
                self.label(card, f"还有 {len(pending) - 3} 项", fg=MUTED).pack(fill="x")
        row = tk.Frame(self.body, bg=PAPER)
        row.pack(fill="x", pady=(self.px(11), 0))
        self.button(row, "查看 DDL" if pending else "打开工作台", self.pet.dismiss_and_open,
                    style="primary").pack(side="left")
        if pending:
            self.button(row, "10 分钟后", lambda: self.pet.dismiss(snooze=True)).pack(side="left", padx=self.px(6))
        self.button(row, "知道了", self.pet.dismiss).pack(side="right")

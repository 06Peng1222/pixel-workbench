"""Asynchronous Open-Meteo weather for the desktop pet."""

import json
import math
import os
import queue
import tempfile
import threading
import time
from dataclasses import asdict, dataclass
from datetime import datetime
from urllib.parse import urlencode
from urllib.request import urlopen


GEOCODING = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
REFRESH_INTERVAL = 20 * 60
RETRY_INTERVAL = 5 * 60


@dataclass(frozen=True)
class City:
    name: str
    detail: str
    latitude: float
    longitude: float

    def __post_init__(self):
        if (not isinstance(self.name, str) or not self.name or not isinstance(self.detail, str)
                or not -90 <= self.latitude <= 90 or not -180 <= self.longitude <= 180):
            raise ValueError("Invalid weather location")


@dataclass(frozen=True)
class Forecast:
    temperature: int
    low: int
    high: int
    code: int
    daylight: bool
    fetched: datetime

    @property
    def condition(self):
        if self.code == 0:
            return ("晴", "sun") if self.daylight else ("晴", "moon")
        if self.code in (1, 2):
            return "多云", "cloud"
        if self.code == 3:
            return "阴", "cloud"
        if self.code in (45, 48):
            return "有雾", "fog"
        if self.code in (71, 73, 75, 77, 85, 86):
            return "有雪", "snow"
        if self.code in (95, 96, 99):
            return "雷雨", "rain"
        if self.code in (51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82):
            return "有雨", "rain"
        return "天气未知", "cloud"


def request_json(endpoint, parameters):
    with urlopen(f"{endpoint}?{urlencode(parameters)}", timeout=8) as response:
        return json.load(response)


def find_cities(query):
    data = request_json(GEOCODING, {"name": query, "count": 6, "language": "zh"})
    cities = []
    for row in data.get("results", []):
        name = row["name"]
        detail = " · ".join(dict.fromkeys(
            value for value in (row.get("admin2"), row.get("admin1"), row.get("country"))
            if value and value != name
        ))
        city = City(name, detail, row["latitude"], row["longitude"])
        if city not in cities:
            cities.append(city)
    return cities


def forecast_for(city):
    data = request_json(FORECAST, {
        "latitude": city.latitude, "longitude": city.longitude,
        "current": "temperature_2m,weather_code,is_day",
        "daily": "temperature_2m_min,temperature_2m_max",
        "timezone": "auto", "forecast_days": 1,
    })
    current, daily = data["current"], data["daily"]
    temperature = (current["temperature_2m"], daily["temperature_2m_min"][0], daily["temperature_2m_max"][0])
    if not all(math.isfinite(value) for value in temperature):
        raise ValueError("Invalid forecast")
    return Forecast(*(round(value) for value in temperature), int(current["weather_code"]),
                    bool(current["is_day"]), datetime.now())


class DesktopWeather:
    def __init__(self, path):
        self.path = path
        try:
            self.city = City(**json.loads(path.read_text(encoding="utf-8")))
        except (OSError, ValueError, TypeError):
            self.city = None
        self.forecast = None
        self.failed = False
        self.refresh_at = 0
        self.results = queue.SimpleQueue()

    def request(self, operation, argument, on_result):
        def run():
            try:
                result = operation(argument)
            except (OSError, ValueError, TypeError, KeyError, IndexError, AttributeError):
                result = None
            self.results.put((on_result, result))

        threading.Thread(target=run, daemon=True).start()

    def search(self, query, on_result):
        self.request(find_cities, query, on_result)

    def select(self, city):
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.path.parent,
                                             prefix=".pet-weather-", delete=False) as stream:
                temporary = stream.name
                json.dump(asdict(city), stream, ensure_ascii=False)
            os.replace(temporary, self.path)
        finally:
            if temporary is not None and os.path.exists(temporary):
                os.unlink(temporary)
        self.city, self.forecast, self.failed = city, None, False
        self.refresh_at = 0

    def poll(self, visible):
        while True:
            try:
                callback, result = self.results.get_nowait()
            except queue.Empty:
                break
            callback(result)
        if visible and self.city and time.monotonic() >= self.refresh_at:
            city = self.city
            self.refresh_at = math.inf

            def finish(result):
                if city is not self.city:
                    return
                if result is not None:
                    self.forecast = result
                self.failed = result is None
                self.refresh_at = time.monotonic() + (RETRY_INTERVAL if self.failed else REFRESH_INTERVAL)

            self.request(forecast_for, city, finish)

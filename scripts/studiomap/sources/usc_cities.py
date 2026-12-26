"""Urban Sports Club – Städteliste und Auswahl nach Bundesland.

Die Seite ``/de/venues`` enthält die Auswahl aller USC-Städte
(``<select name="city_id">`` mit ``<optgroup label="<Land>">``) und
``data-city-centers`` (Stadt-ID → Mittelpunkt). USC nennt kein Bundesland.
Es wird aus Geodaten bestimmt: Bundesland des nächstgelegenen Wellpass-Studios
aus dem offiziellen Gym-Finder (dort steht ``region``, z. B. ``BB``), sofern es
höchstens ``MAX_REGION_DISTANCE_KM`` entfernt ist. Sonst bleibt das Bundesland leer
und die Stadt wird nicht geladen.

Zwischenspeicher: ``data/raw/usc_cities.json``. Neu geladen wird die Seite erst,
wenn der Stand älter als ``MAX_AGE_DAYS`` ist.
"""

from __future__ import annotations

import html
import json
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Iterable

from ..http import FetchError

COUNTRY = "Deutschland"
MAX_REGION_DISTANCE_KM = 25.0
MAX_AGE_DAYS = 90
# Grobes Rechteck je Bundesland, nur zur Vorauswahl (spart Nachbarsuchen; ohne Eintrag entfällt die Vorauswahl)
REGION_BOUNDS = {
    "BE": (52.3, 52.7, 13.05, 13.8),
    "BB": (51.3, 53.6, 11.2, 14.8),
}


def parse_cities(page: str) -> dict[str, dict]:
    """Stadt-ID → {name, country, lat, lng} aus der Seite /de/venues."""
    start = page.find('<select id="city_id"')
    if start < 0:
        raise FetchError("USC: Städteauswahl nicht gefunden (Seite geändert?)")
    select = page[start : page.find("</select>", start)]
    cities: dict[str, dict] = {}
    for group in re.finditer(r'<optgroup label="([^"]+)">(.*?)</optgroup>', select, re.S):
        country = html.unescape(group.group(1)).strip()
        for opt in re.finditer(r'<option value="(\d+)"[^>]*>([^<]*)', group.group(2)):
            cities.setdefault(opt.group(1), {"name": html.unescape(opt.group(2)).strip(), "country": country})
    centers = re.search(r'data-city-centers="([^"]+)"', page)
    if not cities or not centers:
        raise FetchError("USC: Städteliste oder Mittelpunkte fehlen (Seite geändert?)")
    try:
        center_map = json.loads(html.unescape(centers.group(1)))
    except json.JSONDecodeError as e:
        raise FetchError(f"USC: Mittelpunkte der Städte nicht lesbar ({e})") from e
    for cid, c in cities.items():
        pos = center_map.get(cid) or {}
        if isinstance(pos.get("lat"), (int, float)) and isinstance(pos.get("lng"), (int, float)):
            c["lat"], c["lng"] = round(pos["lat"], 6), round(pos["lng"], 6)
    return cities


def _km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    dx = (lng2 - lng1) * math.cos(math.radians((lat1 + lat2) / 2))
    return math.hypot(lat2 - lat1, dx) * 111.2


def _in_any(lat: float, lng: float, regions: Iterable[str]) -> bool:
    for r in regions:
        b = REGION_BOUNDS.get(r)
        if b is None or b[0] <= lat <= b[1] and b[2] <= lng <= b[3]:
            return True
    return False


def assign_regions(cities: dict[str, dict], points: list[tuple[float, float, str]], regions: Iterable[str]) -> None:
    """Setzt ``region`` für deutsche Städte im Rechteck der gewünschten Länder
    (nächstes Wellpass-Studio mit Bundesland, höchstens MAX_REGION_DISTANCE_KM)."""
    regions = list(regions)
    for c in cities.values():
        if c.get("region") or c.get("country") != COUNTRY or "lat" not in c:
            continue
        if not _in_any(c["lat"], c["lng"], regions):
            continue
        best: tuple[float, str] | None = None
        for lat, lng, reg in points:
            if abs(lat - c["lat"]) > 0.5:
                continue
            d = _km(c["lat"], c["lng"], lat, lng)
            if best is None or d < best[0]:
                best = (d, reg)
        if best and best[0] <= MAX_REGION_DISTANCE_KM:
            c["region"] = best[1]


def select(cities: dict[str, dict], regions: Iterable[str]) -> dict[str, dict]:
    """Städte, deren Bundesland in ``regions`` liegt."""
    wanted = set(regions)
    return {cid: c for cid, c in cities.items() if c.get("country") == COUNTRY and c.get("region") in wanted}


def is_fresh(cache: dict | None, max_age_days: int = MAX_AGE_DAYS) -> bool:
    if not cache or not cache.get("cities") or not cache.get("fetchedAt"):
        return False
    try:
        at = datetime.fromisoformat(cache["fetchedAt"].replace("Z", "+00:00"))
    except ValueError:
        return False
    return datetime.now(timezone.utc) - at < timedelta(days=max_age_days)

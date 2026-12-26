"""Urban Sports Club – Standorte in Berlin und weiteren Städten von der öffentlichen Website.

Es gibt keine dokumentierte öffentliche API. Die öffentlich zugängliche
Seite https://urbansportsclub.com/de/venues lädt ihre Daten selbst über
zwei Anfragen nach, die hier in gleicher Form (ohne Login) gestellt werden:

* ``/de/studios-map?city_id=1&plan_type=N`` – JSON mit Name, Slug,
  Adress-ID und Koordinaten aller Standorte, die in Tarifstufe N nutzbar sind.
* ``/de/venues?city_id=1&plan_type=6&page=N`` – paginierte Ergebnisliste
  (HTML-Fragment) mit Straße, Bezirk und Sportarten.

Die Kartendaten gelten immer für den Großraum Berlin, egal welche ``city_id``.
Für jede weitere Stadt (Auswahl nach Bundesland, siehe ``usc_cities``) wird
deshalb die Ergebnisliste dieser Stadt abgefragt. Position, PLZ und Stufen
dieser Studios kommen dann von der Studioseite (``enrich-usc``).

robots.txt von urbansportsclub.com sperrt diese Pfade nicht (gesperrt sind
nur /membership, /reservations, /account). Der Import arbeitet mit
Pausen zwischen den Anfragen und ist für seltene, manuelle Aktualisierung
gedacht. Ändert USC die Seite, schlägt der Import mit klarer Meldung fehl
und der bisherige Datenbestand bleibt erhalten.
"""

from __future__ import annotations

import html
import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable

from ..http import FetchError, PoliteClient
from ..io import now_iso
from ..records import SOURCE_OFFICIAL, SourceRecord

BASE = "https://urbansportsclub.com"
BERLIN_CITY_ID = 1
BERLIN = {str(BERLIN_CITY_ID): {"name": "Berlin", "country": "Deutschland", "region": "BE"}}
# Bundesländer, deren USC-Städte geladen werden (Kürzel wie im Wellpass-Gym-Finder; alle: activities.REGION_DE)
USC_REGIONS = ["BE", "BB"]
PLAN_TYPES = {1: "Essential", 2: "Classic", 3: "Premium", 6: "Max"}
XHR = {"X-Requested-With": "XMLHttpRequest", "Accept": "application/json"}
MAX_PAGES = 250

_SNIPPET = re.compile(r'<div\s+class="smm-studio-snippet b-studio-item"\s+data-address-id="(\d+)"(.*?)(?=<div\s+class="smm-studio-snippet b-studio-item"|\Z)', re.S)


def _clean(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def parse_list_fragment(fragment: str) -> dict[str, dict]:
    """Parst ein HTML-Fragment der Ergebnisliste. Schlüssel: Adress-ID."""
    out: dict[str, dict] = {}
    for m in _SNIPPET.finditer(fragment):
        address_id, body = m.group(1), m.group(2)
        slug = re.search(r'href="/de/venues/([^"]+)"', body)
        title = re.search(r'smm-studio-snippet__studio-link[^>]*>(.*?)</a>', body, re.S)
        disc = re.search(r'<div class="disciplines">(.*?)</div>', body, re.S)
        addr = re.search(r'<p class="smm-studio-snippet__address">\s*(.*?)<span class="smm-studio-snippet__address-street">(.*?)</span>', body, re.S)
        district = street = None
        if addr:
            district = _clean(addr.group(1)).rstrip(",").strip() or None
            street = _clean(addr.group(2)) or None
        categories = [c.strip() for c in _clean(disc.group(1)).split("·")] if disc else []
        out[address_id] = {
            "slug": slug.group(1) if slug else None,
            "name": _clean(title.group(1)) if title else None,
            "district": district,
            "street": street,
            "categories": [c for c in categories if c],
        }
    return out


class ListCache:
    """Fertig geladene Ergebnislisten je Stadt, damit ein abgebrochener Abruf
    dort weitermacht, wo er aufgehört hat. Je Stadt eine Zeile JSON, die sofort
    angehängt wird; eine halb geschriebene letzte Zeile zählt nicht."""

    MAX_AGE = timedelta(days=3)

    def __init__(self, path: Path):
        self.path = path
        self.lists: dict[str, dict[str, dict]] = {}
        if not path.exists():
            return
        oldest = datetime.now(timezone.utc) - self.MAX_AGE
        for line in path.read_text(encoding="utf-8", errors="replace").split("\n"):
            try:
                row = json.loads(line)
                if datetime.fromisoformat(row["at"].replace("Z", "+00:00")) >= oldest:
                    self.lists[row["city"]] = row["list"]
            except (ValueError, KeyError, TypeError):
                continue

    def add(self, city_id: str, parsed: dict[str, dict]) -> None:
        self.lists[city_id] = parsed
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.path.open("a", encoding="utf-8") as f:
            # führender Umbruch trennt von einer halben Zeile aus einem Abbruch
            f.write("\n" + json.dumps({"city": city_id, "at": now_iso(), "list": parsed}, ensure_ascii=False))

    def clear(self) -> None:
        self.lists = {}
        self.path.unlink(missing_ok=True)


def _list_pages(client: PoliteClient, city_id: str, label: str, progress: Callable[[str], None],
                should_stop: Callable[[], bool]) -> dict[str, dict]:
    details: dict[str, dict] = {}
    for page in range(1, MAX_PAGES + 1):
        if should_stop():
            raise InterruptedError
        data = client.get_json(f"{BASE}/de/venues?city_id={city_id}&plan_type=6&page={page}", XHR)
        if not isinstance(data, dict) or not isinstance(data.get("data"), dict):
            raise FetchError(f"USC: unerwartetes Format der Ergebnisliste ({label})")
        parsed = parse_list_fragment(data["data"].get("content", "") or "")
        details.update(parsed)
        progress(f"USC: Ergebnisliste {label} Seite {page} ({len(details)} Adressen)")
        if not parsed or not data["data"].get("showMore"):
            break
    return details


def fetch(client: PoliteClient, progress: Callable[[str], None], should_stop: Callable[[], bool],
          cities: dict[str, dict] | None = None, lists: ListCache | None = None) -> list[SourceRecord]:
    """``cities``: Stadt-ID → {name, region} der zu ladenden Städte (Standard: nur Berlin).
    ``lists``: Zwischenspeicher, aus dem schon geladene Städte übernommen werden."""
    fetched_at = now_iso()
    cities = {**BERLIN, **(cities or {})}

    # 1) Koordinaten + Tarifstufen (Großraum Berlin, auch Umland-Städte)
    plan_sets: dict[str, set[str]] = {}
    venues: dict[str, dict] = {}
    for plan_id, plan_name in PLAN_TYPES.items():
        if should_stop():
            raise InterruptedError
        progress(f"USC: Kartendaten für Tarifstufe {plan_name} …")
        data = client.get_json(f"{BASE}/de/studios-map?city_id={BERLIN_CITY_ID}&plan_type={plan_id}", XHR)
        if not isinstance(data, dict) or not data.get("success") or "venues" not in data.get("data", {}):
            raise FetchError("USC: unerwartetes Format der Kartendaten (Seite geändert?)")
        ids: set[str] = set()
        for v in data["data"]["venues"]:
            if str(v.get("cityId")) not in cities:
                continue
            aid = str(v["addressId"])
            ids.add(aid)
            venues[aid] = v
        plan_sets[plan_name] = ids
    if not venues:
        raise FetchError("USC: keine Standorte erhalten")

    # 2) Adressen + Sportarten aus der Ergebnisliste je Stadt
    if lists and lists.lists:
        progress(f"USC: {len(lists.lists)} Städte aus dem abgebrochenen Abruf übernommen")
    details: dict[str, dict] = {}
    city_of: dict[str, str] = {}
    for cid in sorted(cities, key=lambda c: (c != str(BERLIN_CITY_ID), cities[c].get("name") or "")):
        parsed = lists.lists.get(cid) if lists else None
        if parsed is None:
            parsed = _list_pages(client, cid, cities[cid].get("name") or cid, progress, should_stop)
            if lists:
                lists.add(cid, parsed)
        for aid, d in parsed.items():
            details.setdefault(aid, d)
            city_of.setdefault(aid, cid)

    records: list[SourceRecord] = []
    all_ids = set(venues) | set(details)
    for aid in sorted(all_ids, key=int):
        v = venues.get(aid, {})
        d = details.get(aid, {})
        cid = str(v.get("cityId") or city_of.get(aid) or BERLIN_CITY_ID)
        city = cities.get(cid) or BERLIN[str(BERLIN_CITY_ID)]
        in_berlin = cid == str(BERLIN_CITY_ID)
        loc = v.get("location") or {}
        lat, lng = loc.get("lat"), loc.get("lng")
        slug = v.get("slug") or d.get("slug")
        records.append(
            SourceRecord(
                provider="urbanSportsClub",
                source=SOURCE_OFFICIAL,
                sourceId=aid,
                name=(v.get("name") or d.get("name") or "").strip(),
                street=d.get("street"),
                postalCode=None,  # nicht in den öffentlichen Listen enthalten
                city=city.get("name") or "Berlin",
                # Außerhalb Berlins steht in der Liste nur der Ort, kein Bezirk
                district=d.get("district") if in_berlin else None,
                region=None if in_berlin else city.get("region"),
                latitude=round(lat, 7) if isinstance(lat, (int, float)) else None,
                longitude=round(lng, 7) if isinstance(lng, (int, float)) else None,
                coordinatePrecision="source" if lat is not None else None,
                providerUrl=f"{BASE}/de/venues/{slug}" if slug else None,
                categories=d.get("categories", []),
                plans=[p for p in PLAN_TYPES.values() if aid in plan_sets.get(p, set())],
                fetchedAt=fetched_at,
            )
        )
    return records

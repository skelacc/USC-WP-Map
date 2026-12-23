"""Entfernte Einträge merken, damit Zusammenführungen einen Wiederbeitritt überstehen.

Verschwindet ein Studio bei einem Anbieter, fehlt es in ``data/raw/<quelle>.json`` und
damit auf der Karte. Seine Kurzdaten bleiben in ``data/raw/removed.json``:
  * Kommt es mit derselben ID zurück, gelten Zusammenführungen, Bewertungen und Notizen
    von selbst wieder, weil sie am Eintragsschlüssel hängen.
  * Kommt es mit neuer ID zurück (gleicher Name, gleicher Ort), wird der alte Schlüssel
    als Alias des neuen geführt (``keyAliases``, wie bei den Fair-for-Fitness-Daten).
    Zusammenführungen gelten dann weiter, Bewertungen und Notizen nicht.
"""

from __future__ import annotations

from typing import Any

from .normalize import haversine_m, normalize_name
from .records import SourceRecord

MAX_DISTANCE_M = 150


def update_removed(archive: list[dict], old: list[SourceRecord], new: list[SourceRecord], removed_at: str) -> list[dict]:
    """Archiv nach einem Abruf: neu Verschwundenes dazu, Zurückgekehrtes (gleiche ID) heraus."""
    present = {r.key for r in new}
    kept: dict[str, dict[str, Any]] = {e["key"]: e for e in archive if e["key"] not in present}
    for r in old:
        if r.key not in present:
            kept[r.key] = {"key": r.key, "name": r.name, "street": r.street, "city": r.city, "latitude": r.latitude, "longitude": r.longitude,
                           "providerUrl": r.providerUrl, "removedAt": removed_at}
    return [kept[k] for k in sorted(kept)]


def rejoin_aliases(archive: list[dict], records: list[SourceRecord]) -> dict[str, str]:
    """{alter Schlüssel: neuer Schlüssel} für Studios, die mit neuer ID zurück sind.
    Nur bei gleichem Namen, geringem Abstand und eindeutigem Treffer."""
    present = {r.key for r in records}
    by_name: dict[tuple[str, str], list[SourceRecord]] = {}
    for r in records:
        by_name.setdefault((r.provider, normalize_name(r.name)), []).append(r)
    aliases: dict[str, str] = {}
    for e in archive:
        name = normalize_name(e["name"])
        if e["key"] in present or not name or e.get("latitude") is None:
            continue
        hits = [r for r in by_name.get((e["key"].split(":", 1)[0], name), []) if r.latitude is not None
                and haversine_m(e["latitude"], e["longitude"], r.latitude, r.longitude) <= MAX_DISTANCE_M]  # type: ignore[arg-type]
        if len(hits) == 1:
            aliases[e["key"]] = hits[0].key
    return aliases

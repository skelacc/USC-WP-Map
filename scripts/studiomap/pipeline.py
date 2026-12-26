"""Ablaufsteuerung: Abrufen → Zusammenführen → Prüfen → Übernehmen.

Datenfluss (nichts wird ungeprüft überschrieben):

    Quellen ──fetch──▶ data/staging/raw/*.json ─┐
                                               ├─merge─▶ data/staging/studios.json + report.json
    data/raw/*.json (Stand der Veröffentlichung)┘                │
                                                                 ▼ apply (nach Prüfung)
                         public/data/studios.json  ◀── Sicherung in data/backups/

Schlägt eine Quelle fehl, wird für sie der zuletzt veröffentlichte Stand
weiterverwendet und der Fehler im Bericht vermerkt.
"""

from __future__ import annotations

import json
import shutil
import signal
from datetime import datetime
from pathlib import Path
from typing import Any, Callable

from . import addresses, paths, publish
from .diff import diff, plausibility_warnings
from .geocode import geocode_missing
from .http import FetchError, PoliteClient
from .io import emit, now_iso, read_json, read_shards, write_json_atomic, write_shards
from .merge import merge
from .records import SourceRecord, validate_record
from .removed import rejoin_aliases, update_removed
from .sources import manual, usc, usc_cities, usc_details, wellpass_egym, wellpass_fff
from .supplement import link_fair_for_fitness

STAGING_RAW = paths.STAGING / "raw"
USC_DETAILS = paths.RAW / "usc_details"  # Details je Studio, auf Teildateien verteilt (GitHub: höchstens 100 MB je Datei)
USC_DETAIL_SHARDS = 64
USC_LISTS = paths.STAGING / "usc_lists.jsonl"  # Ergebnislisten je Stadt eines noch laufenden Abrufs
USC_CITIES = paths.RAW / "usc_cities.json"  # USC-Städte mit Mittelpunkt und Bundesland, Zwischenspeicher
WELLPASS_FFF = paths.RAW / "wellpass_fff.json"  # frühere Fair-for-Fitness-Daten: Adressen + alte Schlüssel
OSM_ADDRESSES = paths.RAW / "osm_addresses.json"  # fehlende Adressangaben per Rückwärtssuche (OSM), Zwischenspeicher
REMOVED = "removed.json"  # nicht mehr gelistete Einträge (in data/raw, beim Import zuerst im Staging)
WELLPASS_EXPORTS = paths.DATA / "WP-network"  # Browser-Exporte des Gym-Finders (HAR/JSON, nicht versioniert)

SOURCES: dict[str, dict[str, Any]] = {
    "usc": {
        "provider": "urbanSportsClub",
        "label": "Urban Sports Club – urbansportsclub.com (offizielle Website)",
        "url": "https://urbansportsclub.com/de/venues",
        "kind": "official",
        "note": "Öffentliche Standortsuche der Anbieter-Website; keine dokumentierte API.",
    },
    "wellpass": {
        "provider": "wellpass",
        "label": "EGYM Wellpass – über Fair for Fitness (Drittquelle)",
        "url": "https://fair-for-fitness.de/firmenfitness",
        "kind": "fair-for-fitness",
        "note": "Dokumentierte öffentliche API von Fair for Fitness. Quelle: Fair for Fitness (https://fair-for-fitness.de), Angaben ohne Gewähr.",
    },
    "manual": {
        "provider": None,
        "label": "Manuelle Importdateien (data/manual/import)",
        "url": None,
        "kind": "manual",
        "note": "CSV/JSON-Dateien, selbst gepflegt.",
    },
}
MANUAL_IMPORT_DIR = paths.MANUAL / "import"


class Cancelled(Exception):
    pass


class KeepPrevious(Exception):
    """Quelle bewusst nicht neu geladen – bisheriger Stand bleibt (kein Fehler)."""


_stop = False


def _install_signal_handlers() -> None:
    def handler(signum, frame):  # noqa: ARG001
        global _stop
        _stop = True

    signal.signal(signal.SIGTERM, handler)
    signal.signal(signal.SIGINT, handler)


def should_stop() -> bool:
    return _stop


def _load_raw(path: Path) -> tuple[list[SourceRecord], dict]:
    data = read_json(path, None)
    if not data:
        return [], {}
    return [SourceRecord.from_dict(r) for r in data.get("records", [])], data.get("meta", {})


def _without_defaults(r: SourceRecord) -> dict:
    """Nur Felder, die vom Standardwert abweichen (city=None bleibt erhalten, weil der Standard „Berlin“ ist)."""
    import dataclasses
    defaults = {f.name: (f.default if f.default is not dataclasses.MISSING else f.default_factory())  # type: ignore[misc]
                for f in dataclasses.fields(SourceRecord) if f.default is not dataclasses.MISSING or f.default_factory is not dataclasses.MISSING}
    return {k: v for k, v in r.to_dict().items() if k not in defaults or v != defaults[k]}


def _save_raw(path: Path, records: list[SourceRecord], meta: dict) -> None:
    # leere Felder weglassen (beim Einlesen gelten die Standardwerte) – hält die Dateien im Repo klein
    big = len(records) > 5000
    rows = [_without_defaults(r) for r in records]
    if big:  # eine Zeile je Datensatz: kompakt und trotzdem zeilenweise vergleichbar
        import json
        body = ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in rows)
        tmp = path.with_suffix(".tmp")
        tmp.write_text('{"meta":' + json.dumps(meta, ensure_ascii=False) + ',"records":[\n' + body + "\n]}\n", encoding="utf-8")
        tmp.replace(path)
    else:
        write_json_atomic(path, {"meta": meta, "records": rows})


WELLPASS_OFFICIAL_META = {
    "label": "EGYM Wellpass – offizieller Gym-Finder (Export aus dem Browser)",
    "url": "https://de.egym-wellpass.com/de-de/gym-finder",
    "kind": "official",
    "note": "Alle Wellpass-Partner in Deutschland aus dem offiziellen Gym-Finder, im eigenen Browser gespeichert (privater Gebrauch). "
            "Der Gym-Finder liefert keine Adressen; Adressen stammen, soweit vorhanden, von Fair for Fitness oder Urban Sports Club.",
}


def _published_meta(name: str) -> dict:
    return (read_json(paths.RAW / f"{name}.json", None) or {}).get("meta", {})


def fetch_source(name: str, client: PoliteClient, progress: Callable[[str], None], geocode: bool, wellpass_official: bool = False,
                 wellpass_file: str | None = None) -> tuple[list[SourceRecord], list[str]]:
    if name == "usc":
        lists = usc.ListCache(USC_LISTS)
        records = usc.fetch(client, progress, should_stop, _usc_cities(client, progress), lists)
        lists.clear()
        return records, []
    if name == "wellpass":
        if wellpass_file:
            return wellpass_egym.import_file(Path(wellpass_file), progress), []
        if wellpass_official:
            return wellpass_egym.fetch(client, progress, should_stop), []
        export = wellpass_egym.newest_export(WELLPASS_EXPORTS)
        if export:
            return wellpass_egym.import_file(export, progress), []
        if _published_meta("wellpass").get("kind") == "official":
            raise KeepPrevious(
                f"kein Gym-Finder-Export in {WELLPASS_EXPORTS.relative_to(paths.ROOT)} – der offizielle Stand bleibt erhalten "
                "(Fair for Fitness wäre unvollständiger)"
            )
        return wellpass_fff.fetch(client, progress, should_stop), []
    if name == "manual":
        records, errors = manual.import_dir(MANUAL_IMPORT_DIR)
        if geocode:
            errors += geocode_missing(records, progress)
        progress(f"Manuell: {len(records)} Einträge aus {MANUAL_IMPORT_DIR.relative_to(paths.ROOT)}")
        return records, errors
    raise ValueError(f"Unbekannte Quelle: {name}")


def _usc_cities(client: PoliteClient, progress: Callable[[str], None]) -> dict[str, dict]:
    """USC-Städte in den Bundesländern ``usc.USC_REGIONS``. Die Städteliste wird
    nur neu geladen, wenn der Zwischenspeicher fehlt oder veraltet ist."""
    cache = read_json(USC_CITIES, None)
    if usc_cities.is_fresh(cache):
        cities = cache["cities"]
    else:
        progress("USC: Städteliste …")
        cities = usc_cities.parse_cities(client.get(f"{usc.BASE}/de/venues"))
        cache = {"fetchedAt": now_iso(), "cities": cities}
    wp, _ = _load_raw(paths.RAW / "wellpass.json")
    points = [(r.latitude, r.longitude, r.region) for r in wp if r.latitude is not None and r.longitude is not None and r.region]
    usc_cities.assign_regions(cities, points, usc.USC_REGIONS)
    cache["regionsFrom"] = "nächstes Wellpass-Studio (offizieller Gym-Finder) mit Bundesland"
    write_json_atomic(USC_CITIES, cache)
    selected = usc_cities.select(cities, usc.USC_REGIONS)
    progress(f"USC: {len(selected)} Städte in {', '.join(usc.USC_REGIONS)}")
    return selected


def _fff_supplement() -> list[SourceRecord]:
    """Frühere Fair-for-Fitness-Daten (für Adressen und alte Schlüssel)."""
    if WELLPASS_FFF.exists():
        return _load_raw(WELLPASS_FFF)[0]
    recs, _ = _load_raw(paths.RAW / "wellpass.json")
    return [r for r in recs if r.source == wellpass_fff.SOURCE_THIRD_PARTY]


def _attach_usc_details(records: list[SourceRecord]) -> None:
    """USC-Detailangaben (Plus, Limits je Stufe/Aktivität, PLZ …) anhängen."""
    details = read_shards(USC_DETAILS)
    for r in records:
        if r.provider == "urbanSportsClub" and r.providerUrl:
            det = details.get(r.providerUrl.rsplit("/", 1)[1])
            if det:
                r.extra["details"] = det
                apply_usc_details(r, det)


def apply_usc_details(r: SourceRecord, det: dict) -> None:
    """Fehlende Angaben aus der Studioseite übernehmen: Position (Studios
    außerhalb der Berliner Kartendaten) und Stufen (Besuchslimit > 0)."""
    lat, lng = det.get("lat"), det.get("lng")
    if r.latitude is None and isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
        r.latitude, r.longitude, r.coordinatePrecision = round(lat, 7), round(lng, 7), "source"
    if not r.plans and det.get("limits"):
        r.plans = [p for p in usc.PLAN_TYPES.values() if any(l.get("plan") == p and l.get("included") for l in det["limits"])]


def _published_dataset(records_by_source: dict[str, tuple[list[SourceRecord], dict]], removed: list[dict] | None = None) -> dict:
    all_records: list[SourceRecord] = []
    for recs, _ in records_by_source.values():
        all_records.extend(recs)
    official_wp = [r for r in all_records if r.provider == "wellpass" and r.source == "official"]
    aliases = link_fair_for_fitness(official_wp, _fff_supplement()) if official_wp else {}
    if removed is None:
        removed = read_json(paths.RAW / REMOVED, [])
    aliases |= rejoin_aliases(removed, all_records)
    _attach_usc_details(all_records)
    decisions = read_json(paths.DECISIONS, [])
    osm = addresses.load_cache(OSM_ADDRESSES)
    addresses.apply_geocodes(all_records, osm)  # Positionen für Einträge ohne Koordinaten
    # ermittelte Adressen: im Abgleich nur als positiver Beleg, angezeigt erst danach
    addresses.annotate_records(all_records, osm)
    dataset = merge(all_records, decisions, aliases)
    dataset["keyAliases"] = aliases
    addresses.apply_addresses(dataset, osm)
    dataset["sources"] = [
        {"id": k, **{kk: vv for kk, vv in SOURCES[k].items()}, **meta}
        for k, (recs, meta) in records_by_source.items()
        if meta
    ]
    return dataset


def cmd_fetch(source_names: list[str], geocode: bool = False, wellpass_official: bool = False, wellpass_file: str | None = None) -> int:
    _install_signal_handlers()
    paths.ensure_dirs()
    STAGING_RAW.mkdir(parents=True, exist_ok=True)
    client = PoliteClient()
    report: dict[str, Any] = {"startedAt": now_iso(), "sources": {}, "errors": []}
    records_by_source: dict[str, tuple[list[SourceRecord], dict]] = {}
    emit("start", f"Import gestartet: {', '.join(source_names)}")

    for name in SOURCES:
        published_path = paths.RAW / f"{name}.json"
        if name not in source_names:
            # nicht angefordert → veröffentlichten Stand unverändert übernehmen
            records_by_source[name] = _load_raw(published_path)
            continue
        try:
            recs, row_errors = fetch_source(name, client, lambda m: emit("progress", m), geocode, wellpass_official, wellpass_file)
            if should_stop():
                raise InterruptedError
            invalid = []
            valid = []
            for r in recs:
                problems = validate_record(r)
                (invalid if problems else valid).append((r, problems))
            errors = row_errors + [f"{r.name or r.sourceId}: {'; '.join(p)}" for r, p in invalid]
            meta = {"fetchedAt": now_iso(), "count": len(valid), "status": "ok", "skipped": len(invalid)}
            records = [r for r, _ in valid]
            if name == "wellpass" and records and all(r.source == "official" for r in records):
                meta.update(WELLPASS_OFFICIAL_META)
                meta["fetchedAt"] = max(r.fetchedAt or "" for r in records) or meta["fetchedAt"]
            _save_raw(STAGING_RAW / f"{name}.json", records, meta)
            records_by_source[name] = (records, meta)
            report["sources"][name] = {**meta, "errors": errors[:200]}
            emit("source-done", f"{name}: {len(records)} Datensätze", source=name, count=len(records), errors=len(errors))
        except (InterruptedError, KeyboardInterrupt):
            emit("cancelled", "Import abgebrochen – bestehender Datenbestand bleibt unverändert.")
            return 130
        except KeepPrevious as e:
            old, old_meta = _load_raw(published_path)
            records_by_source[name] = (old, old_meta)
            report["sources"][name] = {**old_meta, "status": "unchanged", "note": str(e)}
            emit("source-done", f"{name}: {e}", source=name, count=len(old), errors=0)
        except (FetchError, ValueError, KeyError, OSError) as e:
            old, old_meta = _load_raw(published_path)
            records_by_source[name] = (old, old_meta)
            msg = f"{name}: {e}"
            report["errors"].append(msg)
            report["sources"][name] = {"status": "failed", "error": str(e), "keptPrevious": len(old)}
            emit("error", f"{msg} – bisheriger Stand ({len(old)} Datensätze) bleibt erhalten", source=name)

    if should_stop():
        emit("cancelled", "Import abgebrochen – bestehender Datenbestand bleibt unverändert.")
        return 130

    emit("progress", "Führe Anbieterlisten zusammen und erkenne Dubletten …")
    removed = read_json(paths.RAW / REMOVED, [])
    for name, (records, _) in records_by_source.items():
        if report["sources"].get(name, {}).get("status") == "ok" and name != "manual":
            old, _ = _load_raw(paths.RAW / f"{name}.json")
            # Wechselt die Quelle (Fair for Fitness → offiziell), sind die alten Einträge nicht entfernt
            kinds = {r.source for r in records}
            removed = update_removed(removed, [r for r in old if r.source in kinds], records, now_iso()[:10])
    write_json_atomic(STAGING_RAW / REMOVED, removed)
    dataset = _published_dataset(records_by_source, removed)
    published = publish.read_published()
    d = diff(published, dataset)
    report.update({
        "finishedAt": now_iso(),
        "diff": d,
        "warnings": plausibility_warnings(d),
        "matchCandidates": len(dataset["matchCandidates"]),
        "requested": source_names,
    })
    write_json_atomic(paths.STAGING_STUDIOS, dataset)
    write_json_atomic(paths.STAGING_REPORT, report)
    emit("done", f"Import fertig: {d['after']['total']} Studios, {len(d['added'])} neu, {len(d['removed'])} entfernt. Bitte prüfen und übernehmen.", report=report)
    return 0 if not report["errors"] else 2


def _backup_published() -> Path | None:
    if not paths.PUBLISHED.exists():
        return None
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    target = paths.BACKUPS / f"studios-{stamp}.json"
    shutil.copy2(paths.PUBLISHED, target)
    if publish.TILES.exists():
        shutil.copytree(publish.TILES, paths.BACKUPS / f"tiles-{stamp}")
    # nur die letzten 10 Sicherungen behalten
    for pattern in ("studios-*.json", "tiles-*"):
        for old in sorted(paths.BACKUPS.glob(pattern))[:-10]:
            shutil.rmtree(old) if old.is_dir() else old.unlink()
    return target


def _keep_fair_for_fitness() -> None:
    """Wird Fair for Fitness durch den offiziellen Gym-Finder ersetzt, bleiben
    dessen Daten als Ergänzung (Adressen, alte Schlüssel) erhalten."""
    new = read_json(STAGING_RAW / "wellpass.json", None)
    if not new or new.get("meta", {}).get("kind") != "official" or WELLPASS_FFF.exists():
        return
    old = read_json(paths.RAW / "wellpass.json", None)
    if old and old.get("meta", {}).get("kind") != "official" and old.get("records"):
        shutil.copy2(paths.RAW / "wellpass.json", WELLPASS_FFF)


def cmd_apply(force: bool = False) -> int:
    report = read_json(paths.STAGING_REPORT, None)
    dataset = read_json(paths.STAGING_STUDIOS, None)
    if not report or not dataset:
        emit("error", "Kein geprüfter Import vorhanden. Bitte zuerst 'fetch' ausführen.")
        return 1
    if report.get("warnings") and not force:
        emit("error", "Übernahme blockiert wegen Auffälligkeiten: " + " | ".join(report["warnings"]) + " (mit --force trotzdem übernehmen)")
        return 3
    backup = _backup_published()
    _keep_fair_for_fitness()
    for f in STAGING_RAW.glob("*.json"):
        shutil.move(str(f), paths.RAW / f.name)
    info = publish.write_published(dataset)
    paths.STAGING_STUDIOS.unlink(missing_ok=True)
    paths.STAGING_REPORT.unlink(missing_ok=True)
    emit("done", f"Datenbestand übernommen ({len(dataset['studios'])} Studios: {info['core']} Berlin, {info['tiles']} übriges Deutschland in {info['cells']} Kacheln)."
         + (f" Sicherung: {backup.relative_to(paths.ROOT)}" if backup else ""))
    return 0


def cmd_discard() -> int:
    shutil.rmtree(paths.STAGING, ignore_errors=True)
    paths.STAGING.mkdir(parents=True, exist_ok=True)
    emit("done", "Import verworfen. Veröffentlichter Datenbestand unverändert.")
    return 0


def cmd_rebuild() -> int:
    """Erzeugt den veröffentlichten Datenbestand neu aus data/raw (offline),
    z. B. nach geänderten Match-Entscheidungen oder Algorithmus-Anpassungen."""
    paths.ensure_dirs()
    records_by_source = {name: _load_raw(paths.RAW / f"{name}.json") for name in SOURCES}
    if not any(recs for recs, _ in records_by_source.values()):
        emit("error", "Keine Rohdaten in data/raw – bitte zuerst importieren.")
        return 1
    dataset = _published_dataset(records_by_source)
    _backup_published()
    publish.write_published(dataset)
    emit("done", f"Datenbestand neu erzeugt: {len(dataset['studios'])} Studios, {len(dataset['matchCandidates'])} offene Zuordnungsvorschläge.")
    return 0


def cmd_decide(pair: str, decision: str, fields: str | None = None, keys: str | None = None) -> int:
    if decision not in ("confirm", "reject", "reset"):
        emit("error", f"Ungültige Entscheidung: {decision}")
        return 1
    if "~" not in pair:
        emit("error", f"Ungültige Paar-ID: {pair}")
        return 1
    key_list = pair.split("~")
    if keys:
        try:
            key_list = [k for k in json.loads(keys) if isinstance(k, str)]
        except json.JSONDecodeError as e:
            emit("error", f"--keys ist kein gültiges JSON: {e}")
            return 1
    ks = set(key_list)
    decisions = [
        d for d in read_json(paths.DECISIONS, [])
        if d.get("pair") != pair and not (decision == "confirm" and set(d.get("keys") or d.get("pair", "").split("~")) <= ks)
    ]
    if decision != "reset":
        entry: dict[str, Any] = {"pair": pair, "decision": decision, "decidedAt": now_iso()}
        if keys:
            entry["keys"] = key_list
        if fields:
            try:
                parsed = json.loads(fields)
            except json.JSONDecodeError as e:
                emit("error", f"--fields ist kein gültiges JSON: {e}")
                return 1
            if isinstance(parsed, dict):
                entry["fields"] = parsed
        decisions.append(entry)
    write_json_atomic(paths.DECISIONS, decisions)
    emit("progress", f"Entscheidung gespeichert: {decision}")
    return cmd_rebuild()


def cmd_validate(file: str) -> int:
    """Prüft eine Importdatei. Exit 0 = gültig (ggf. mit übersprungenen Zeilen),
    1 = Datei unbrauchbar."""
    path = Path(file)
    if not path.exists():
        emit("error", f"Datei nicht gefunden: {file}")
        return 1
    try:
        records, errors = manual.parse_file(path)
    except (manual.ImportFileError, UnicodeDecodeError) as e:
        emit("error", f"Datei unbrauchbar: {e}")
        return 1
    without = sum(1 for r in records if r.latitude is None)
    emit("done", f"{len(records)} gültige Einträge, {len(errors)} Fehler, {without} ohne Koordinaten",
         valid=len(records), errors=errors[:200], withoutCoordinates=without,
         providers={p: sum(1 for r in records if r.provider == p) for p in ("urbanSportsClub", "wellpass")})
    return 0 if records else 1



def cmd_enrich_addresses(everywhere: bool = False, limit: int | None = None) -> int:
    """Ergänzt fehlende Straße, PLZ und Bezirk per Rückwärtssuche (Nominatim/OpenStreetMap)
    für alle Studios mit Koordinaten. Standard: Großraum Berlin. Danach automatisch rebuild."""
    _install_signal_handlers()
    records_by_source = {name: _load_raw(paths.RAW / f"{name}.json") for name in SOURCES}
    cache = addresses.load_cache(OSM_ADDRESSES)
    client = PoliteClient(delay=1.1)
    # 1. Einträge ohne Koordinaten: Position aus der Adresse
    all_records = [r for recs, _ in records_by_source.values() for r in recs]
    _attach_usc_details(all_records)
    geo_errors = addresses.geocode_records(all_records, cache, client, lambda m: emit("progress", m),
                                           lambda c: write_json_atomic(OSM_ADDRESSES, c))
    # 2. Studios mit Lücken: Adresse aus der Position
    records_by_source = {name: _load_raw(paths.RAW / f"{name}.json") for name in SOURCES}
    dataset = _published_dataset(records_by_source)
    targets = []
    for s in dataset["studios"]:
        c = s.get("coordinates")
        key = addresses.lookup_key(s)
        if not c or not key or not addresses.missing_fields(s["address"]):
            continue
        if not everywhere and not publish.in_core(c["latitude"], c["longitude"]):
            continue
        if key in cache and abs(cache[key]["lat"] - c["latitude"]) <= 1e-4 and abs(cache[key]["lng"] - c["longitude"]) <= 1e-4:
            continue  # schon abgefragt (OSM kennt nicht mehr)
        cache.pop(key, None)  # Position geändert → neu abfragen
        targets.append((key, c["latitude"], c["longitude"], s["name"]))
    targets.sort(key=lambda t: t[3].lower())
    if limit:
        targets = targets[:limit]
    try:
        cache, errors = addresses.fetch_addresses(
            targets, cache, client, lambda m: emit("progress", m), should_stop,
            lambda c: write_json_atomic(OSM_ADDRESSES, c),
        )
    except InterruptedError:
        emit("cancelled", "Abgebrochen – bisher gefundene Adressen sind gespeichert.")
        return 130
    errors = geo_errors + errors
    for e in errors[:50]:
        emit("error", e)
    found = sum(1 for t in targets if (cache.get(t[0]) or {}).get("street"))
    emit("progress", f"Adressen: {found} von {len(targets)} gefunden, {len(errors)} Fehler.")
    return cmd_rebuild() or (2 if errors else 0)


def cmd_enrich_usc(max_age_days: int = 30, limit: int | None = None) -> int:
    """Lädt Detailangaben (Plus, Limits je Stufe/Aktivität, PLZ, Bewertung) für
    alle USC-Studios des veröffentlichten Stands. Zwischenspeicher:
    data/raw/usc_details/ – abgebrochene Läufe setzen dort fort."""
    _install_signal_handlers()
    records, _ = _load_raw(paths.RAW / "usc.json")
    slugs = sorted({r.providerUrl.rsplit("/", 1)[1] for r in records if r.providerUrl})
    if limit:
        slugs = slugs[:limit]
    cache = read_shards(USC_DETAILS)
    client = PoliteClient(delay=1.0)
    try:
        cache, errors = usc_details.fetch_details(
            slugs, cache, client, lambda m: emit("progress", m), should_stop,
            lambda c: write_shards(USC_DETAILS, c, USC_DETAIL_SHARDS), max_age_days,
        )
    except InterruptedError:
        emit("cancelled", "Abgebrochen – bisher geladene Details sind gespeichert.")
        return 130
    for e in errors[:50]:
        emit("error", e)
    emit("done", f"USC-Details: {len(cache)} Studios im Zwischenspeicher, {len(errors)} Fehler. Jetzt 'rebuild' ausführen.")
    return 0 if not errors else 2

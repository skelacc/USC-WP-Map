"""Gehören zwei unterschiedlich benannte Einträge zum selben Studio?

``normalize.name_similarity`` vergleicht ganze Namen und unterschätzt Paare, bei
denen nur der Eigenname übereinstimmt („EWTO: Home of WingTsun Berlin-Treptow“ /
„EWTO-Schule 12435 Berlin-Treptow“). Hier zählt deshalb nur der Kern: Von jedem
Namen bleiben die unterscheidungskräftigen Wörter, ohne Gattungswörter („Yoga“,
„Schule“), ohne Orte und ohne die eigene Straße. Stecken alle Kernwörter der einen
Seite in der anderen, gilt der Name als gleich.

Verglichen werden mehrere Bezeichnungen je Eintrag, weil sich Namen ändern, die
übrigen aber oft den alten behalten: Name, Name aus dem Link (Slug, z. B.
„ladies-pur“ für „Just You Frauenfitness“) und Domain der Website.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from urllib.parse import urlsplit

from .activities import usc_activity
from .normalize import GENERIC, PLACE_WORDS, STOPWORDS, base_text
from .records import SourceRecord

# Zusätzliche Gattungswörter, nur für den Kernvergleich
_GENERIC = GENERIC | set("""
    home of at to mit with bei fuer for zum zur von nach auf an by from standort filiale outdoor indoor outdoorkurse online mobil
    kurs course class classes schwimmen sauna hallen sommerbad hallenbad massagen sportstudio tanzstudio yogastudio pilatesstudio
    yogaschule sportverein verein gesundheit gesundheits gesundheitsstudio gesundheitsclub praxis lounge premium only women ladies
    frauen frauenfitness damen men open new workout bewegung trainings trainer meditation ballett kampfkunst kampfkunstschule kampfkuenste akademie
    haus park platz strasse str allee ufer ii iii area room space raum hotel
    bachata salsa kizomba forro tango zouk kundalini hatha vinyasa
""".split())

# Berliner Ortsteile und Kurzformen, die in ``normalize.BERLIN_DISTRICTS`` fehlen, und Orte im nahen Umland
ORTSTEILE = set("""
    alexanderplatz altglienicke babelsberg baumschulenweg biesdorf blankenburg bohnsdorf buch buckow charlottenburg eichwalde
    falkensee friedrichsfelde friedrichshagen frohnau gatow gropiusstadt gruenau grunewald hakenfelde halensee haselhorst
    heinersdorf hermsdorf hohenschoenhausen johannisthal karlshorst karow kaulsdorf kladow lichterfelde lichtenrade mahlsdorf
    marienfelde niederschoenhausen nikolassee oberschoeneweide niederschoeneweide plaenterwald potsdam rummelsburg schmargendorf
    schoeneiche schoeneweide siemensstadt staaken stralau tegel waidmannslust wannsee wartenberg westend wittenau zehlendorf
""".split())
_PLACES = PLACE_WORDS | ORTSTEILE | set("""
    bln bbg brandenburg havel ost west sued nord kurfuerstendamm kudamm ku damm hauptbahnhof hbf ostkreuz suedkreuz gendarmenmarkt
    potsdamer alexa bergmannkiez schlachtensee mauerpark hasenheide gleisdreieck gleisdreieckpark treptower jungfernheide
    prenzlauerberg prenzlberg pberg monbijoupark
""".split())

# Grobe Gruppen; mehrere je Aktivität möglich. Kein gemeinsames Angebot ist ein Hinweis auf verschiedene Einrichtungen im selben Haus.
_GROUPS = {
    "fitness": {"Fitness", "Funktionelles Training", "Crosstraining", "Zirkeltraining", "EMS", "EMS Kraft", "EMS Cardio", "Personal Training",
                "Hyrox", "Vibrationstraining", "Bootcamp", "Outdoortraining", "Medizinische Trainingstherapie", "Beweglichkeitstraining",
                "Lauftreff", "Boxsport", "Indoorcycling", "Barre", "Gesundheit", "Gesundheitskurse", "Trampolin"},
    "mind": {"Yoga", "Meditation", "Entspannung", "Pilates", "Pilates Reformer", "Barre", "Beweglichkeitstraining", "Qi Gong und Tai Chi", "Aerial"},
    "wellness": {"Massage", "Sauna", "Wellness", "Spa", "Entspannung", "Kryotherapie"},
    "combat": {"Kampfsport", "Mixed Martial Arts", "Moderne Selbstverteidigung", "Traditionell-Asiatische Kampfkünste", "Boxsport", "Free Fight",
               "Kickboxen", "Capoeira", "Qi Gong und Tai Chi"},
    "water": {"Schwimmen", "Aqua"},
    "boat": {"Wassersport", "Stand Up Paddling", "Kanu und Kajak", "Surfen", "Segeln", "Rudern", "Wasserski und Wakeboard"},
    "climb": {"Bouldern", "Klettern"},
    "dance": {"Tanzen", "Pole Dance", "Aerial"},
}


def _slug(r: SourceRecord) -> str:
    return r.extra.get("slug") or (r.providerUrl.rsplit("/", 1)[-1] if r.providerUrl and r.source == "official" else "")


def _domain(r: SourceRecord) -> str:
    url = r.website or (r.extra.get("details") or {}).get("website") or ""
    host = urlsplit(url if "//" in url else f"//{url}").hostname or ""
    parts = host.removeprefix("www.").split(".")
    return parts[-2] if len(parts) >= 2 else ""


def _own_places(*records: SourceRecord) -> set[str]:
    """Wörter aus Ort, Bezirk und Straße beider Einträge."""
    out: set[str] = set()
    for r in records:
        # „Vor dem Kombibad“ (OSM-Wegname) ist keine Straße, deren Name man streichen dürfte
        streets = (t for t in (r.street, r.extra.get("osmStreet")) if t and re.search(r"\d|str|platz|allee|damm|ufer|weg", t, re.I))
        for text in (r.city, r.district, *streets):
            for w in base_text(text).split():
                out.add(w)
                # „Friedrichstraße“ → auch „Friedrich“, „Kantstr“ → „Kantstrasse“
                stem = re.sub(r"(strasse|str)$", "", w)
                if stem != w and len(stem) >= 4:
                    out |= {stem, stem + "str", stem + "strasse"}
    return out


def _words(text: str | None) -> list[str]:
    # „Fittiche.de @Sarasvati“: nach dem @ steht der Veranstaltungsort, nicht das Studio
    return base_text(re.sub(r"@.*$", "", text or "") or text).split()


def core_tokens(text: str | None, places: set[str]) -> list[str]:
    skip = STOPWORDS | _GENERIC | _PLACES | places
    return [w for w in _words(text) if w not in skip and len(w) > 1 and not re.fullmatch(r"\d{1,5}", w)]


def _joined(words: list[str]) -> dict[str, set[str]]:
    """Zusammengeschriebene Wortfolgen: „yogic escape“ → {"yogicescape": {"yogic", "escape"}}."""
    return {"".join(words[i:i + n]): set(words[i:i + n]) for n in (2, 3, 4) for i in range(len(words) - n + 1)}


def _covered(tokens: list[str], words: list[str], other_tokens: list[str], other_words: list[str]) -> list[str]:
    """Kernwörter, die auch auf der anderen Seite vorkommen (auch getrennt/zusammen geschrieben oder mit Tippfehler)."""
    joined_other = _joined(other_words)
    via_joined = set().union(*[parts for j, parts in _joined(words).items() if j in other_words and len(j) >= 5] or [set()])
    out = []
    for t in tokens:
        if t in other_tokens or t in via_joined or (len(t) >= 5 and t in joined_other):
            out.append(t)
        elif len(t) >= 6 and any(SequenceMatcher(None, t, o).ratio() >= 0.88 for o in other_tokens if len(o) >= 6):
            out.append(t)
    return out


@dataclass
class CoreMatch:
    kind: str  # equal | contained | partial | none
    shared: list[str]
    via: str = "Name"  # Name | Link | Website
    leading: bool = False  # Beide beginnen mit dem gemeinsamen Kern (Marke steht vorn, der Veranstaltungsort hinten)
    comparable: bool = True  # Beide Seiten haben überhaupt Kernwörter


_RANK = {"none": 0, "partial": 1, "contained": 2, "equal": 3}


def _compare_text(a: str, b: str, places: set[str], via: str) -> CoreMatch:
    ta, tb = core_tokens(a, places), core_tokens(b, places)
    if not ta or not tb:
        return CoreMatch("none", [], via, comparable=False)
    wa, wb = _words(a), _words(b)
    in_b, in_a = _covered(ta, wa, tb, wb), _covered(tb, wb, ta, wa)
    shared = in_b or in_a
    if len("".join(shared)) < 2:
        return CoreMatch("none", [], via)
    all_a, all_b = len(in_b) == len(ta), len(in_a) == len(tb)
    kind = "equal" if all_a and all_b else "contained" if all_a or all_b else "partial"
    return CoreMatch(kind, shared, via, leading=ta[0] in in_b and tb[0] in in_a)


def compare_names(u: SourceRecord, w: SourceRecord) -> CoreMatch:
    return _compare_text(u.name, w.name, _own_places(u, w), "Name")


def compare_aliases(u: SourceRecord, w: SourceRecord) -> CoreMatch:
    """Bester Vergleich über Link und Website. Beides kann veraltet sein oder den
    Veranstaltungsort nennen und reicht deshalb nur für einen Vorschlag."""
    places = _own_places(u, w)
    su, sw = _slug(u).replace("-", " "), _slug(w).replace("-", " ")
    options = [_compare_text(a, b, places, "Link") for a, b in ((su, w.name), (u.name, sw), (su, sw)) if a and b]
    du, dw = _domain(u), _domain(w)
    if du and du == dw:
        options.append(CoreMatch("contained", [du], "Website", leading=True))
    flat = base_text(du).replace(" ", "")
    tokens = core_tokens(w.name, places)
    if flat and len("".join(tokens)) >= 5 and all(t in flat for t in tokens):
        options.append(CoreMatch("contained", tokens, "Website", leading=True))
    return max(options, key=lambda m: (_RANK[m.kind], m.leading), default=CoreMatch("none", []))


def places_conflict(a: str | None, b: str | None) -> bool:
    """Beide Namen nennen Ortsteile, aber keinen gemeinsamen („… Schöneweide“ / „… Schöneiche“)."""
    known = ORTSTEILE | PLACE_WORDS
    short = {"xberg": "kreuzberg", "fhain": "friedrichshain"}
    pa, pb = ({short.get(w, w) for w in base_text(x).split() if w in known} for x in (a, b))
    return bool(pa and pb and not pa & pb)


def activity_groups(r: SourceRecord) -> set[str]:
    names = {usc_activity(c) for c in r.categories} if r.provider == "urbanSportsClub" else set(r.extra.get("activities") or [])
    # Aktivitäten ohne Gruppe (Padel, Tennis, Eislaufen …) stehen für sich selbst
    return {g for n in names for g in ([g for g, members in _GROUPS.items() if n in members] or [n])}


def activities_conflict(u: SourceRecord, w: SourceRecord) -> bool:
    a, b = activity_groups(u), activity_groups(w)
    return bool(a and b and not a & b)


def mentioned_in_description(u: SourceRecord, w: SourceRecord) -> str | None:
    """Kernname des Wellpass-Eintrags, wenn ihn die USC-Beschreibung nennt
    („in den Räumlichkeiten der fitbox Friedrichshain“)."""
    text = f" {base_text((u.extra.get('details') or {}).get('description'))} "
    tokens = core_tokens(w.name, _own_places(u, w))
    phrase = " ".join(tokens)
    return phrase if len(phrase) >= 5 and f" {phrase} " in text else None

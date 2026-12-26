"""Tests für Normalisierung, Dublettenerkennung und Importdateien.
Ausführen: npm run test:py  (oder: cd scripts && python3 -m unittest discover -s tests)"""

from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from studiomap.diff import diff, plausibility_warnings  # noqa: E402
from studiomap.merge import compare, merge  # noqa: E402
from studiomap.normalize import address_key, name_similarity  # noqa: E402
from studiomap.records import SourceRecord  # noqa: E402
from studiomap.removed import rejoin_aliases, update_removed  # noqa: E402
from studiomap.sources import manual, usc, usc_cities, wellpass_egym, wellpass_fff  # noqa: E402
from studiomap import addresses, publish  # noqa: E402
from studiomap.io import read_shards, shard_of, write_shards  # noqa: E402
from studiomap.supplement import link_fair_for_fitness  # noqa: E402


def usc_rec(sid, name, street=None, lat=None, lng=None, **kw):
    return SourceRecord("urbanSportsClub", "official", sid, name, street=street, latitude=lat, longitude=lng,
                        coordinatePrecision="source" if lat else None, fetchedAt="2026-11-03T10:00:00Z", **kw)


def wp_rec(sid, name, street=None, lat=None, lng=None, **kw):
    return SourceRecord("wellpass", "fair-for-fitness", sid, name, street=street, latitude=lat, longitude=lng,
                        coordinatePrecision="source" if lat else None, fetchedAt="2026-11-03T10:00:00Z", **kw)


SHARD_KEYS = ["urbanSportsClub:official:30104", "wellpass:official:2113", "manual:wellpass:Müller"]
SHARD_NAMES = ["47", "6a", "73"]


class NormalizeTests(unittest.TestCase):
    def test_address_variants(self):
        self.assertEqual(address_key("Musterstraße 12"), address_key("Musterstr. 12a"))
        self.assertEqual(address_key("Rheinstraße 45/46"), address_key("Rheinstraße 45-46"))
        self.assertEqual(address_key("Gabriele-Tergit-Promenade 17 a-d"), address_key("Gabriele-Tergit-Promenade 17A"))
        self.assertEqual(address_key("Prinz-Regentenstr. 42"), address_key("Prinzregentenstraße 42"))
        self.assertEqual(address_key("Straße des 17. Juni 100"), "strdes17juni|100")
        self.assertEqual(address_key("Leuschnerdamm 13, Aufgang 2"), address_key("Leuschnerdamm 13/Aufgang 2 Etage 2"))
        self.assertNotEqual(address_key("Siemensdamm 43"), address_key("Siemensdamm 44"))
        self.assertEqual(address_key("Gartenhaus"), "")

    def test_name_similarity(self):
        self.assertEqual(name_similarity("Fitness First Berlin Mitte", "Fitness First – Berlin Mitte"), 1.0)
        self.assertGreaterEqual(name_similarity("SUNYOGA Friedrichshain", "SunYoga"), 0.85)
        # Gattungsbegriffe allein reichen nicht
        self.assertLess(name_similarity("Just a lil' break Yoga", "O-Yoga"), 0.6)
        self.assertLess(name_similarity("Pilatesengel-Reformer", "Pilates Studio"), 0.6)


class MatchTests(unittest.TestCase):
    def test_same_studio_different_spelling_is_merged(self):
        u = usc_rec("1", "Fitness First Berlin Mitte", "Musterstraße 12", 52.5200, 13.4000)
        w = wp_rec("a", "Fitness First – Berlin Mitte", "Musterstr. 12", 52.5201, 13.4001)
        out = merge([u, w])
        self.assertEqual(len(out["studios"]), 1)
        s = out["studios"][0]
        self.assertEqual(s["providers"], {"urbanSportsClub": True, "wellpass": True})
        self.assertEqual(s["matchConfidence"], "high")
        self.assertTrue(any("Adresse identisch" in r for r in s["match"]["reasons"]))

    def test_chain_branches_are_not_merged(self):
        u = usc_rec("1", "McFIT Berlin-Mitte", "Torstraße 1", 52.5290, 13.4010)
        w = wp_rec("a", "McFIT Berlin-Spandau", "Carl-Schurz-Straße 5", 52.5360, 13.2000)
        w2 = wp_rec("b", "McFIT Berlin-Mitte", "Rosenthaler Straße 40", 52.5295, 13.4015)  # andere Adresse, nah
        out = merge([u, w, w2])
        self.assertEqual(len(out["studios"]), 3)
        self.assertTrue(all(s["matchConfidence"] == "single" for s in out["studios"]))
        # unterschiedliche Hausnummer/Straße → höchstens Prüfvorschlag
        res = compare(u, w2)
        self.assertNotEqual(res.level, "auto")

    def test_district_conflict_blocks_match(self):
        u = usc_rec("1", "Bodystreet Mitte", None, 52.5200, 13.4000)
        w = wp_rec("a", "Bodystreet Spandau", None, 52.5201, 13.4001)
        self.assertEqual(compare(u, w).level, "none")

    def test_uncertain_match_needs_review(self):
        u = usc_rec("1", "Rocycle Berlin Kudamm", "Kurfürstendamm 64", 52.4800, 13.4300)
        w = wp_rec("a", "Rostudios - Rocycle Berlin", None, 52.48005, 13.43005)
        out = merge([u, w])
        self.assertEqual(len(out["studios"]), 2, "unsichere Treffer dürfen nicht zusammengeführt werden")
        self.assertEqual(len(out["matchCandidates"]), 1)

    def test_manual_decisions(self):
        u = usc_rec("1", "authentic body berlin - neukölln", "Boddinstr 4", 52.4800, 13.4300)
        w = wp_rec("a", "authentic body control", None, 52.48005, 13.43005)
        pair = f"{u.key}~{w.key}"
        out = merge([u, w], [{"pair": pair, "decision": "confirm"}])
        self.assertEqual(len(out["studios"]), 1)
        self.assertEqual(out["studios"][0]["matchConfidence"], "verified")
        a = usc_rec("2", "Same Gym", "Weg 1", 52.5, 13.4)
        b = wp_rec("b", "Same Gym", "Weg 1", 52.5, 13.4)
        out = merge([a, b], [{"pair": f"{a.key}~{b.key}", "decision": "reject"}])
        self.assertEqual(len(out["studios"]), 2)

    def test_missing_coordinates_kept_without_guessing(self):
        u = usc_rec("1", "Ohne Ort Studio", "Weg 1")
        out = merge([u])
        self.assertIsNone(out["studios"][0]["coordinates"])

    def test_one_to_one(self):
        w = wp_rec("a", "Gezer Spa & Fitness", "Behrenstraße 10", 52.5159, 13.3885)
        u1 = usc_rec("1", "Gezer Spa & Fitness im Westin Grand", "Behrenstraße 10", 52.5159, 13.3885)
        u2 = usc_rec("2", "Gezer Spa & Fitness im Westin Grand - Massage", "Behrenstraße 10", 52.5159, 13.3885)
        out = merge([w, u1, u2])
        self.assertEqual(sum(1 for s in out["studios"] if s["providers"]["wellpass"]), 1)
        self.assertEqual(len(out["studios"]), 2)


class IdentityTests(unittest.TestCase):
    """Beispiele aus Martins Zusammenführungen und Ablehnungen (Sync-Issue #1)."""

    def level(self, uname, wname, street="Musterstr. 1", wstreet="Musterstr. 1", uslug="", wslug="", dist=0.0, website=None, **kw):
        u = usc_rec("1", uname, street, 52.5, 13.4, providerUrl=f"https://urbansportsclub.com/de/venues/{uslug}", categories=kw.get("ucat", []))
        u.website = website
        u.extra["details"] = {"description": kw.get("desc")}
        w = wp_rec("a", wname, wstreet, 52.5 + dist / 111200, 13.4)
        w.extra = {"slug": wslug, "activities": kw.get("wact", [])}
        return compare(u, w).level

    def test_same_brand_different_wording_is_merged(self):
        for a, b in [("EWTO: Home of WingTsun Berlin-Treptow", "EWTO-Schule 12435 Berlin-Treptow"),
                     ("Yogic Escape Yoga & Wellness Studio", "Yogicescape Berlin"),
                     ("Top-in-Form Massagen", "TOPinFORM Berlin"),
                     ("Gezer Spa & Fitness im Parkinn Hotel", "Gezer Spa Berlin Alexanderplatz")]:
            self.assertEqual(self.level(a, b), "auto", a)
        self.assertEqual(self.level("Aurè Pilates Neue Kantstr. (Reformer & Red Light)", "Aurè Berlin (Neue Kantstraße)",
                                    "Neue Kantstraße 2", "Neue Kantstraße 2"), "auto")
        self.assertEqual(self.level("Kombibad Seestraße", "Kombibad Seestraße (Hallen- und Sommerbad)", "Seestraße 80", None, dist=30), "auto")

    def test_only_place_or_genre_in_common_is_dropped(self):
        for a, b in [("Eisbahn Lankwitz", "Padel Lankwitz Berlin"), ("Backstagetourism Funkhaus Berlin", "HEIUKI Berlin Funkhaus"),
                     ("On Store Mitte", "EWTO-Schule 10178 Berlin-Mitte"), ("Nanairo Yoga - Personal Yoga", "Scimmia Yoga Berlin Wilmersdorf"),
                     ("MyPelvi Berlin Weißensee", "Mrs.Sporty Weißensee")]:
            self.assertEqual(self.level(a, b), "none", a)

    def test_link_website_and_description_only_suggest(self):
        self.assertEqual(self.level("Just You Frauenfitness", "Frauenfitness Ladies Pur Berlin", uslug="ladies-pur"), "review")
        self.assertEqual(self.level("Bürgerverein Finkenkrug e.V.", "Surya Yoga Havelland Falkensee", website="https://surya-yoga-havelland.de/"), "review")
        self.assertEqual(self.level("SCALE bln Mitte", "fitbox Berlin Mitte", desc="In den Räumlichkeiten der fitbox Mitte."), "review")

    def test_venue_name_is_not_a_brand(self):
        self.assertNotEqual(self.level("Triathlon Crew Berlin - Stadtbad Tiergarten", "Stadtbad Tiergarten", None, None, dist=49), "auto")
        self.assertNotEqual(self.level("Klangmassage @studio Yogicescape", "Yogicescape Berlin", None, None, dist=20), "auto")

    def test_different_offer_blocks_automatic_merge(self):
        self.assertNotEqual(self.level("Pilates Factory", "Padel Factory Berlin", None, None, dist=50, ucat=["Pilates"], wact=["Padel"]), "auto")

    def test_second_entry_of_same_brand_is_suggested(self):
        w = wp_rec("a", "Gezer Spa", "Behrenstraße 10", 52.5159, 13.3885)
        u1 = usc_rec("1", "Gezer Spa & Fitness", "Behrenstraße 10", 52.5159, 13.3885)
        u2 = usc_rec("2", "Gezer Spa Massage", "Behrenstraße 10", 52.5159, 13.3885)
        online = usc_rec("3", "Online - Gezer Spa", "Behrenstraße 10", 52.5159, 13.3885)
        out = merge([w, u1, u2, online])
        self.assertEqual(len(out["studios"]), 3)
        self.assertEqual([c["urbanSportsClub"]["key"] for c in out["matchCandidates"]], [u2.key])


class RemovedTests(unittest.TestCase):
    def test_archive_and_return_with_same_id(self):
        a, b = usc_rec("1", "Alpha", "Weg 1", 52.5, 13.4), usc_rec("2", "Beta", "Weg 2", 52.5, 13.4)
        arch = update_removed([], [a, b], [b], "2026-12-23")
        self.assertEqual([(e["key"], e["removedAt"]) for e in arch], [(a.key, "2026-12-23")])
        self.assertEqual(update_removed(arch, [b], [b], "2027-01-23"), arch)  # Datum bleibt
        self.assertEqual(update_removed(arch, [b], [a, b], "2027-01-23"), [])

    def test_return_with_new_id_keeps_decision(self):
        w = wp_rec("a", "Ganz anderer Name", "Weg 9", 52.5, 13.4)
        old, new = usc_rec("1", "Alpha Studio", "Weg 1", 52.5, 13.4), usc_rec("77", "Alpha Studio", "Weg 1", 52.5005, 13.4)
        arch = update_removed([], [old], [], "2026-12-23")
        d = [{"pair": f"{old.key}~{w.key}", "decision": "confirm"}]
        self.assertEqual(len(merge([w], d)["studios"]), 1)  # entfernt: Entscheidung ruht
        aliases = rejoin_aliases(arch, [new, w])
        self.assertEqual(aliases, {old.key: new.key})
        self.assertEqual(merge([new, w], d, aliases)["studios"][0]["matchConfidence"], "verified")
        # andere Filiale oder mehrdeutig: kein Alias
        far = usc_rec("78", "Alpha Studio", "Weg 1", 52.6, 13.4)
        self.assertEqual(rejoin_aliases(arch, [far]), {})
        self.assertEqual(rejoin_aliases(arch, [new, usc_rec("79", "Alpha Studio", None, 52.5, 13.4)]), {})


class ManualImportTests(unittest.TestCase):
    def write(self, name, content):
        d = Path(tempfile.mkdtemp())
        p = d / name
        p.write_text(content, encoding="utf-8")
        return p

    def test_valid_csv_with_semicolon_and_missing_coords(self):
        p = self.write("x.csv", "provider;name;street;latitude;longitude\nwp;Studio A;Weg 1;;\nusc;Studio B;Weg 2;52,52;13,40\n")
        recs, errs = manual.parse_file(p)
        self.assertEqual(errs, [])
        self.assertEqual([r.provider for r in recs], ["wellpass", "urbanSportsClub"])
        self.assertIsNone(recs[0].latitude)
        self.assertAlmostEqual(recs[1].latitude, 52.52)

    def test_invalid_rows_are_reported_and_skipped(self):
        p = self.write("x.csv", "provider,name,latitude,longitude\nfoo,Studio,,\nwellpass,,,\nwellpass,X,abc,13\nwellpass,Y,40.4,-3.7\nwellpass,Z,52.5,\nwellpass,OK,,\n")
        recs, errs = manual.parse_file(p)
        self.assertEqual([r.name for r in recs], ["OK"])
        self.assertEqual(len(errs), 5)
        self.assertTrue(any("Zeile 2" in e and "Anbieter" in e for e in errs))
        self.assertTrue(any("außerhalb Deutschlands" in e for e in errs))

    def test_broken_files(self):
        with self.assertRaises(manual.ImportFileError):
            manual.parse_file(self.write("x.csv", "name,street\nA,B\n"))
        with self.assertRaises(manual.ImportFileError):
            manual.parse_file(self.write("x.json", "{kaputt"))
        with self.assertRaises(manual.ImportFileError):
            manual.parse_file(self.write("x.json", '{"a": 1}'))

    def test_import_dir_skips_template_and_broken(self):
        d = Path(tempfile.mkdtemp())
        (d / "_vorlage.csv").write_text("provider,name\nwellpass,Vorlage\n")
        (d / "kaputt.json").write_text("[")
        (d / "gut.json").write_text(json.dumps([{"provider": "wellpass", "name": "Gut"}]))
        recs, errs = manual.import_dir(d)
        self.assertEqual([r.name for r in recs], ["Gut"])
        self.assertEqual(len(errs), 1)


class SourceParserTests(unittest.TestCase):
    def test_usc_list_fragment(self):
        html = '''<div class="smm-studio-snippet b-studio-item" data-address-id="23555" data-position="1">
          <p class="smm-studio-snippet__title"><a class="smm-studio-snippet__studio-link" href="/de/venues/kniger">Kniger &amp; Co</a></p>
          <div class="disciplines">Crosstraining &middot; Fitness</div>
          <p class="smm-studio-snippet__address">Friedrichshain-Kreuzberg, <span class="smm-studio-snippet__address-street">Alexandrinenstraße 2-3</span></p>
        </div>'''
        out = usc.parse_list_fragment(html)
        self.assertEqual(out["23555"]["name"], "Kniger & Co")
        self.assertEqual(out["23555"]["street"], "Alexandrinenstraße 2-3")
        self.assertEqual(out["23555"]["district"], "Friedrichshain-Kreuzberg")
        self.assertEqual(out["23555"]["categories"], ["Crosstraining", "Fitness"])

    def test_fff_response(self):
        data = {
            "results": [
                {"gym": {"id": "g1", "name": "Gym 1", "street": "Weg 1", "postalCode": "10115", "city": "Berlin", "lat": 52.5, "lng": 13.4, "partnerNetworks": ["wellpass"]}},
                {"gym": {"id": "g2", "name": "Potsdam Gym", "street": "Weg 1", "postalCode": "14467", "city": "Potsdam", "lat": 52.4, "lng": 13.06, "partnerNetworks": ["wellpass"]}},
                {"gym": {"id": "g3", "name": "Andere", "street": "Weg 2", "postalCode": "10115", "city": "Berlin", "lat": 52.5, "lng": 13.4, "partnerNetworks": ["hansefit"]}},
            ],
            "unpriced": [
                {"id": "u1", "name": "Pin", "city": "Berlin", "lat": 52.5, "lng": 13.4,
                 "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=Pin%2C%20Wilhelmstra%C3%9Fe%2014%2C%2010963%2C%20Berlin"},
            ],
        }
        recs = wellpass_fff.parse_response(data, "2026-11-03T00:00:00Z")
        self.assertEqual(sorted(r.sourceId for r in recs), ["g1", "u1"])
        pin = next(r for r in recs if r.sourceId == "u1")
        self.assertEqual((pin.street, pin.postalCode), ("Wilhelmstraße 14", "10963"))
        with self.assertRaises(Exception):
            wellpass_fff.parse_response({"foo": 1}, "x")


class WellpassOfficialTests(unittest.TestCase):
    GYMS = {"gyms": [
        {"egi": "1", "a": "Yoga Rebellion Berlin Neukölln", "lat": 52.48, "lng": 13.43, "slug": "berlin-yoga-rebellion",
         "sp": "BE", "st": "YOGA_STUDIO", "ac": [{"a": "YOGA"}, {"a": "PILATES", "c": True}], "mt": ["UNLIMITED", "PLUS_1"],
         "tz": "Europe/Berlin", "lc": "de_DE"},
        {"egi": "2", "a": "Lorenz Hill Yoga Bad Tölz", "lat": 47.76, "lng": 11.56, "slug": "badtoelz-lorenz-hill", "sp": "BY",
         "st": "GYM", "ac": [{"a": "FITNESS"}, {"a": "MUSCULATION"}, {"a": "BOULDERING_CLIMBING"}], "mt": ["UNLIMITED"]},
        {"egi": "3", "a": "Fit Wien", "lat": 48.2, "lng": 16.37, "slug": "wien-fit", "sp": "Wien", "st": "GYM", "ac": [], "mt": []},
        {"egi": "4", "a": "Ohne Land Hamburg", "lat": 53.55, "lng": 9.99, "slug": "hamburg-ohne-land", "st": "GYM", "ac": [], "mt": [],
         "tz": "Europe/Berlin", "lc": "de_DE"},
        {"egi": "5", "a": "Ohne Land Salzburg", "lat": 47.8, "lng": 13.04, "slug": "salzburg-x", "st": "GYM", "ac": [], "mt": [],
         "tz": "Europe/Vienna"},
    ]}

    def test_parse(self):
        recs = {r.sourceId: r for r in wellpass_egym.parse_response(self.GYMS, "2026-11-09T00:00:00Z")}
        self.assertEqual(sorted(recs), ["1", "2", "4"])  # Österreich ausgeschlossen
        a = recs["1"]
        self.assertEqual((a.source, a.city, a.region, a.latitude), ("official", "Berlin", "BE", 52.48))
        self.assertEqual(a.categories, ["Yogastudio"])
        self.assertEqual(a.extra["activities"], ["Pilates", "Yoga"])
        self.assertTrue(a.extra["plus1"])
        self.assertEqual(a.providerUrl, "https://de.egym-wellpass.com/de-de/gym-finder/berlin-yoga-rebellion")
        b = recs["2"]
        self.assertEqual((b.city, b.region), ("Bad Tölz", "BY"))
        self.assertEqual(b.extra["activities"], ["Bouldern", "Fitness", "Klettern"])
        self.assertFalse(b.extra["plus1"])
        self.assertEqual(recs["4"].city, "Hamburg")
        with self.assertRaises(Exception):
            wellpass_egym.parse_response({"foo": []}, "x")

    def test_city_from_slug(self):
        f = wellpass_egym.city_from_slug
        self.assertEqual(f("kiel-kieler-naturheilpraxis", "Kieler Naturheilpraxis Kiel"), "Kiel")
        self.assertEqual(f("steinbach-hallenberg-fit", "fit+ Steinbach-Hallenberg"), "Steinbach-Hallenberg")
        self.assertEqual(f("muenchen-pasing-osho", "OSHO Leela München Pasing"), "München")
        self.assertIsNone(f("muenchen-munichpoledance", "Munich Poledance"))

    def test_load_har_and_concatenated_json(self):
        body = json.dumps(self.GYMS)
        har = {"log": {"entries": [
            {"request": {"url": "https://gymfinder.int.api.egym.com/v1/search-filter/wellpass"}, "response": {"content": {"text": "[]"}}},
            {"request": {"url": "https://gymfinder.int.api.egym.com/v1/gym/overview?searchFilter=wellpass&limit=20000"},
             "response": {"content": {"text": body}}, "startedDateTime": "2026-11-09T19:38:53.123Z"},
        ]}}
        with tempfile.TemporaryDirectory() as d:
            h = Path(d) / "x.har"
            h.write_text(json.dumps(har), encoding="utf-8")
            data, stamp = wellpass_egym.load_file(h)
            self.assertEqual(len(data["gyms"]), 5)
            self.assertEqual(stamp, "2026-11-09T19:38:53Z")
            j = Path(d) / "x.json"
            j.write_text(body + body, encoding="utf-8")  # doppelt eingefügt
            self.assertEqual(len(wellpass_egym.load_file(j)[0]["gyms"]), 5)
            empty = Path(d) / "leer.har"
            empty.write_text(json.dumps({"log": {"entries": []}}), encoding="utf-8")
            with self.assertRaises(wellpass_egym.ExportFileError):
                wellpass_egym.load_file(empty)


class OfficialWellpassMergeTests(unittest.TestCase):
    def off(self, sid, name, lat, lng, region="BE", city="Berlin"):
        return SourceRecord("wellpass", "official", sid, name, city=city, region=region, latitude=lat, longitude=lng,
                            coordinatePrecision="source", providerUrl=f"{publish.GYM_FINDER_BASE}{sid}-slug",
                            fetchedAt="2026-11-09T00:00:00Z", extra={"activities": ["Yoga"], "plus1": True})

    def test_link_fair_for_fitness_and_aliases(self):
        o = [self.off("1", "Holmes Place Berlin Schloßstraße", 52.4560, 13.3200), self.off("2", "Move & Meet Berlin Mitte", 52.5321, 13.3967)]
        f = [wp_rec("ffa", "Holmes Place Berlin Schlossstrasse", "Schloßstraße 1", 52.4575, 13.3200, postalCode="12163"),
             wp_rec("ffb", "YOU GLOW Yoga & Womanhood Mitte", "Ackerstraße 23", 52.5321, 13.3964)]
        aliases = link_fair_for_fitness(o, f)
        self.assertEqual(aliases, {"wellpass:fair-for-fitness:ffa": "wellpass:official:1"})  # ~170 m, gleicher Name
        self.assertEqual((o[0].street, o[0].postalCode), ("Schloßstraße 1", "12163"))
        self.assertIsNone(o[1].street)  # nur „Mitte“ gemeinsam → keine Verknüpfung

    def test_old_decision_follows_alias(self):
        u = usc_rec("9", "Holmes Place Schlossstrasse", "Schloßstraße 1", 52.4560, 13.3201)
        o = self.off("1", "Ganz anderer Name", 52.4600, 13.3300)
        d = [{"pair": "urbanSportsClub:official:9~wellpass:fair-for-fitness:ffa", "decision": "confirm", "decidedAt": "x"}]
        out = merge([u, o], d, {"wellpass:fair-for-fitness:ffa": "wellpass:official:1"})
        self.assertEqual(len(out["studios"]), 1)
        self.assertEqual(out["studios"][0]["matchConfidence"], "verified")

    def test_same_name_without_address_merges_up_to_250m(self):
        u = usc_rec("9", "Sommerbad Pankow", "Wolfshagener Str. 91", 52.5800, 13.4000)
        o = self.off("1", "Sommerbad Pankow", 52.5815, 13.4000)  # ~167 m
        out = merge([u, o])
        self.assertEqual(len(out["studios"]), 1)
        self.assertEqual(out["studios"][0]["providerDetails"]["wellpass"]["plus1"], True)

    def test_reverse_geocoding_parse_and_apply(self):
        res = {"lat": "52.46278", "lon": "13.34087", "name": "MO.VE",
               "address": {"road": "Kissinger Straße", "house_number": "9", "postcode": "12157", "borough": "Steglitz-Zehlendorf", "city": "Berlin"}}
        hit = addresses.parse_reverse(res, 52.462781, 13.340874)
        self.assertEqual((hit["street"], hit["postalCode"], hit["district"], hit["place"]), ("Kissinger Straße 9", "12157", "Steglitz-Zehlendorf", "MO.VE"))
        far = addresses.parse_reverse({**res, "lat": "52.4640"}, 52.462781, 13.340874)  # ~135 m daneben
        self.assertEqual(far["street"], "Kissinger Straße")  # ohne Hausnummer
        self.assertIsNone(addresses.parse_reverse({"error": "Unable to geocode"}, 0, 0))
        ds = merge([self.off("1", "MO.VE Berlin", 52.462781, 13.340874), usc_rec("9", "Anderes", "Weg 1", 52.5, 13.4)])
        cache = {"wellpass:official:1": {**hit, "lat": 52.462781, "lng": 13.340874}}
        self.assertEqual(addresses.apply_addresses(ds, cache), 1)
        s = next(x for x in ds["studios"] if x["name"] == "MO.VE Berlin")
        self.assertEqual((s["address"]["street"], s["address"]["approximate"]), ("Kissinger Straße 9", True))
        moved = merge([self.off("1", "MO.VE Berlin", 52.47, 13.34)])
        self.assertEqual(addresses.apply_addresses(moved, cache), 0)  # Position geändert → nicht übernehmen

    def test_fill_only_missing_fields_for_usc(self):
        u = usc_rec("9", "Studio X", "Kissinger Str. 9", 52.462781, 13.340874)  # ohne PLZ und Bezirk
        ds = merge([u])
        cache = {u.key: {"street": "Kissinger Straße 11", "postalCode": "12157", "district": "Steglitz-Zehlendorf",
                         "city": "Berlin", "lat": 52.462781, "lng": 13.340874}}
        self.assertEqual(addresses.missing_fields(ds["studios"][0]["address"]), ["postalCode", "district"])
        self.assertEqual(addresses.apply_addresses(ds, cache), 1)
        a = ds["studios"][0]["address"]
        self.assertEqual((a["street"], a["postalCode"], a["district"], a.get("approximate")), ("Kissinger Str. 9", "12157", "Steglitz-Zehlendorf", None))
        self.assertEqual(addresses.load_cache(Path("/nonexistent")), {})

    def test_osm_address_only_counts_when_equal(self):
        u = usc_rec("9", "Yogic Escape Yoga & Wellness Studio", "Kissinger Str. 9", 52.4628, 13.3409)
        w = self.off("1", "Yogic Escape & Friends", 52.4644, 13.3409)  # ~180 m (Pin auf dem Hof)
        self.assertEqual(compare(u, w).level, "review")  # ohne Adresse: zu weit für eine automatische Zuordnung
        w.extra["osmStreet"] = "Kissinger Straße 9"
        r = compare(u, w)
        self.assertEqual((r.address_match, r.level), ("exact", "auto"))
        w.extra["osmStreet"] = "Kissinger Straße 11"  # Nachbarhaus: zählt nicht dagegen
        self.assertEqual(compare(u, w).address_match, "unknown")
        lw = self.off("3", "Padel Lankwitz Berlin", 52.43, 13.35)
        lw.extra["osmStreet"] = "Leonorenstraße 37"
        r = compare(usc_rec("7", "Eisbahn Lankwitz", "Leonorenstraße 37", 52.43, 13.35), lw)
        self.assertEqual((r.address_match, r.level), ("exact", "none"))  # gleiche Anlage, anderer Eigenname
        same = self.off("2", "Sommerbad Pankow", 52.5815, 13.4000)
        same.extra["osmStreet"] = "Andere Straße 3"
        self.assertEqual(compare(usc_rec("8", "Sommerbad Pankow", "Wolfshagener Str. 91", 52.58, 13.40), same).level, "auto")

    def test_split_core_and_tiles(self):
        recs = [usc_rec("9", "USC Berlin", "Weg 1", 52.5, 13.4), self.off("1", "Yoga Berlin", 52.51, 13.41),
                self.off("2", "Yoga Bad Tölz", 47.76, 11.56, region="BY", city="Bad Tölz")]
        core, tiles, index = publish.split(merge(recs))
        self.assertEqual(sorted(s["name"] for s in core["studios"]), ["USC Berlin", "Yoga Berlin"])
        self.assertEqual(list(tiles), ["47_11"])
        t = tiles["47_11"][0]
        self.assertEqual((t["i"], t["n"], t["o"], t["r"], t["s"], t["p"]), ("2", "Yoga Bad Tölz", "Bad Tölz", "BY", "2-slug", 1))
        self.assertEqual([index["activities"][i] for i in t["a"]], ["Yoga"])
        self.assertEqual(index["total"], 1)
        self.assertEqual(core["tiles"]["total"], 1)

    def test_split_puts_usc_studios_elsewhere_into_tiles(self):
        far = usc_rec("20", "USC München", "Weg 1", 48.14, 11.58)
        far.region = "Bayern"
        near = usc_rec("21", "USC Cottbus", "Weg 2", 51.76, 14.33)
        near.region = "Brandenburg"
        dataset = merge([usc_rec("9", "USC Berlin", "Weg 1", 52.5, 13.4), far, near, self.off("2", "Yoga Bad Tölz", 47.76, 11.56, region="BY")])
        side = lambda i: {"key": f"x:{i}", "studioId": i}  # noqa: E731
        dataset["matchCandidates"] = [{"id": "a~b", "urbanSportsClub": side("usc-20"), "wellpass": side("usc-9")}]
        before = {s["id"]: s for s in dataset["studios"]}
        core, tiles, index = publish.split(dataset)
        self.assertEqual({s["id"] for s in core["studios"]}, {"usc-9", "usc-21"})
        self.assertEqual(tiles["48_11"], [{"studio": before["usc-20"]}])
        self.assertEqual(index["total"], 2)
        self.assertEqual(index["uscBounds"], [48.14, 52.5, 11.58, 14.33])
        c = core["matchCandidates"][0]
        self.assertEqual(c["urbanSportsClub"]["cell"], "48_11")
        self.assertNotIn("cell", c["wellpass"])

    def test_shards(self):
        # dieselben Werte prüft src/lib/texts.test.ts
        self.assertEqual([shard_of(k, 256) for k in SHARD_KEYS], SHARD_NAMES)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "x"
            data = {f"studio-{i}": {"n": i} for i in range(50)}
            self.assertGreater(write_shards(folder, data, 8), 1)
            self.assertEqual(read_shards(folder), data)
            self.assertEqual(write_shards(folder, data, 8), 0)
            data["studio-3"] = {"n": 99}
            self.assertEqual(write_shards(folder, data, 8), 1)
            write_shards(folder, {"studio-3": {"n": 99}}, 8)
            self.assertEqual(len(list(folder.glob("*.json"))), 1)


class ActivityAndOverrideTests(unittest.TestCase):
    def test_usc_activities_from_limits(self):
        from studiomap.activities import usc_activities, usc_plan_included
        det = {"limits": [
            {"size": "S", "included": False, "categories": []},
            {"size": "M", "included": True, "categories": [{"name": "Massage", "perMonth": 0}, {"name": "Yoga", "perMonth": 4}]},
            {"size": "L", "included": True, "categories": [{"name": "Massage", "perMonth": 1}, {"name": "Yoga", "perMonth": None}]},
            {"size": "XL", "included": True, "categories": [{"name": "Massage", "perMonth": 2}, {"name": "Yoga", "perMonth": -1}]},
        ]}
        acts = {a["name"]: a["limits"] for a in usc_activities(["Massage", "Yoga"], det)}
        self.assertEqual(acts["Massage"], {"S": 0, "M": 0, "L": 1, "XL": 2})
        self.assertEqual(acts["Yoga"], {"S": 0, "M": 4, "L": -1, "XL": -1})
        self.assertEqual(usc_plan_included(det, []), {"S": False, "M": True, "L": True, "XL": True})
        self.assertEqual(usc_plan_included(None, ["Premium", "Max"]), {"S": False, "M": False, "L": True, "XL": True})

    def test_confirm_with_field_overrides(self):
        u = usc_rec("1", "Studio Eins", "Torstraße 1", 52.5, 13.4)
        w = wp_rec("a", "Ganz anders GmbH", "Torstr. 1", 52.5001, 13.4001, postalCode="10119", website="https://wp.example")
        fields = {"name": {"custom": "Mein Studio"}, "address": "wellpass", "website": "wellpass"}
        out = merge([u, w], [{"pair": f"{u.key}~{w.key}", "decision": "confirm", "fields": fields}])
        self.assertEqual(len(out["studios"]), 1)
        s = out["studios"][0]
        self.assertEqual(s["name"], "Mein Studio")
        self.assertEqual(s["address"]["postalCode"], "10119")
        self.assertEqual(s["website"], "https://wp.example")
        self.assertEqual(s["providerDetails"]["wellpass"]["address"]["street"], "Torstr. 1")

    def test_group_of_three_including_same_provider(self):
        u1 = usc_rec("1", "Motions Tanzen", "Tempelhofer Ufer 36", 52.4990, 13.3770)
        u2 = usc_rec("2", "Motions Fitness", "Tempelhofer Ufer 36", 52.4990, 13.3770)
        u3 = usc_rec("3", "Booty Therapy", "Tempelhofer Ufer 36", 52.4991, 13.3771)
        w = wp_rec("a", "Motions Gleisdreieck", "Tempelhofer Ufer 36", 52.4990, 13.3770, postalCode="10963")
        keys = [u1.key, u2.key, u3.key, w.key]
        dec = {"pair": "~".join(keys), "keys": keys, "decision": "confirm",
               "fields": {"name": w.key, "address": w.key}}
        out = merge([u1, u2, u3, w], [dec])
        self.assertEqual(len(out["studios"]), 1)
        s = out["studios"][0]
        self.assertEqual(s["name"], "Motions Gleisdreieck")
        self.assertEqual(s["address"]["postalCode"], "10963")
        self.assertEqual(len(s["extraMembers"]), 2)
        # nur USC untereinander
        out2 = merge([u1, u2, w], [{"pair": f"{u1.key}~{u2.key}", "keys": [u1.key, u2.key], "decision": "confirm"}])
        grouped = [x for x in out2["studios"] if x.get("extraMembers")]
        self.assertEqual(len(grouped), 1)
        self.assertFalse(grouped[0]["providers"]["wellpass"])
        # Trennen der Gruppe: wieder einzeln, keine automatische Zusammenführung
        out3 = merge([u1, u2, u3, w], [dec, {"pair": "~".join(keys), "keys": keys, "decision": "reject"}])
        self.assertEqual(len(out3["studios"]), 4)

    def test_usc_details_long_text_is_resolved(self):
        from studiomap.sources.usc_details import _stale, parse_venue_page
        from studiomap.io import now_iso
        text = "Bitte pünktlich kommen.\n\nZweiter Absatz: 3 Räume."
        block = '{"children":"Wichtige Infos"}}],{"className":"mt-2 whitespace-pre-line","children":"$65"}'
        row = f"65:T{len(text.encode()):x},{text}66:[]\n"
        self.assertEqual(parse_venue_page(f"1:{block}\n{row}")["importantInfo"], text)
        self.assertNotIn("importantInfo", parse_venue_page(f"1:{block}\n"))
        fresh = {"schema": 2, "fetchedAt": now_iso(), "importantInfo": "Ab 5 $"}
        self.assertFalse(_stale(fresh, 90))
        self.assertTrue(_stale({**fresh, "importantInfo": "$65"}, 90))

    def test_usc_details_parser(self):
        from studiomap.sources.usc_details import parse_venue_page
        page = ('<script type="application/ld+json">{"@context":"https://schema.org","@type":"SportsActivityLocation","name":"X",'
                '"address":{"@type":"PostalAddress","postalCode":"12045","streetAddress":"Weichselstraße 53"},"telephone":"+49 1",'
                '"aggregateRating":{"ratingValue":4.9,"reviewCount":81}}</script>'
                '{\\"data-testid\\":\\"plus-badge\\"}'
                '\\"venueLimits\\":{\\"b2c\\":[{\\"id\\":2,\\"name\\":\\"M\\",\\"planName\\":\\"Classic\\",\\"isProvidedByVenue\\":false,'
                '\\"monthlyLimitVenue\\":null,\\"categoryLimits\\":[]}]}')
        info = parse_venue_page(page.replace("\\\\", "\\"))
        self.assertTrue(info["plus"])
        self.assertEqual(info["postalCode"], "12045")
        self.assertEqual(info["rating"], 4.9)
        self.assertEqual(info["limits"][0]["size"], "M")
        self.assertFalse(info["limits"][0]["included"])


class UscRegionTests(unittest.TestCase):
    PAGE = (
        '<select id="city_id" name="city_id">'
        '<optgroup label="Deutschland"><option value="1">Berlin</option><option value="5079">Wildau</option>'
        '<option value="69">Cottbus</option><option value="2">München</option><option value="9">Magdeburg</option></optgroup>'
        '<optgroup label="Polen"><option value="77">Słubice</option></optgroup></select>'
        '<div data-city-centers="{&quot;1&quot;:{&quot;lat&quot;:52.52,&quot;lng&quot;:13.40},'
        '&quot;5079&quot;:{&quot;lat&quot;:52.32,&quot;lng&quot;:13.63},&quot;69&quot;:{&quot;lat&quot;:51.76,&quot;lng&quot;:14.33},'
        '&quot;2&quot;:{&quot;lat&quot;:48.14,&quot;lng&quot;:11.58},&quot;9&quot;:{&quot;lat&quot;:52.13,&quot;lng&quot;:11.63},'
        '&quot;77&quot;:{&quot;lat&quot;:52.35,&quot;lng&quot;:14.56}}"></div>'
    )
    POINTS = [(52.51, 13.39, "BE"), (52.33, 13.64, "BB"), (51.75, 14.34, "BB"), (52.12, 11.62, "SA"), (48.13, 11.57, "BY")]

    def test_parse_and_select_by_region(self):
        cities = usc_cities.parse_cities(self.PAGE)
        self.assertEqual(cities["5079"], {"name": "Wildau", "country": "Deutschland", "lat": 52.32, "lng": 13.63})
        self.assertEqual(cities["77"]["country"], "Polen")
        usc_cities.assign_regions(cities, self.POINTS, ["BE", "BB"])
        self.assertEqual(set(usc_cities.select(cities, ["BE", "BB"])), {"1", "5079", "69"})
        self.assertNotIn("region", cities["2"])  # außerhalb des Rechtecks: keine Suche
        self.assertEqual(cities["9"]["region"], "SA")  # im Rechteck, aber Sachsen-Anhalt: nicht ausgewählt
        self.assertNotIn("region", cities["77"])  # nur deutsche Städte

    def test_far_from_any_gym_gets_no_region(self):
        cities = {"5": {"name": "Irgendwo", "country": "Deutschland", "lat": 53.0, "lng": 13.0}}
        usc_cities.assign_regions(cities, [(52.0, 14.0, "BB")], ["BB"])
        self.assertNotIn("region", cities["5"])

    def test_changed_page_fails_clearly(self):
        with self.assertRaises(Exception):
            usc_cities.parse_cities("<html>kein Formular</html>")

    def test_fetch_keeps_other_cities_and_sets_city_region(self):
        class FakeClient:
            def get_json(self, url, headers=None):
                if "studios-map" in url:
                    return {"success": True, "data": {"venues": [
                        {"addressId": 1, "cityId": 1, "name": "Berlin Gym", "slug": "berlin-gym", "location": {"lat": 52.5, "lng": 13.4}},
                        {"addressId": 2, "cityId": 10, "name": "Potsdam Gym", "slug": "potsdam-gym", "location": {"lat": 52.4, "lng": 13.06}},
                        {"addressId": 3, "cityId": 999, "name": "Fremd", "slug": "fremd", "location": {"lat": 52.4, "lng": 13.06}},
                    ]}}
                if "city_id=5079" in url:
                    frag = ('<div class="smm-studio-snippet b-studio-item" data-address-id="36804">'
                            '<a class="smm-studio-snippet__studio-link" href="/de/venues/die-gmse">Die Gämse</a>'
                            '<div class="disciplines">Bouldering</div>'
                            '<p class="smm-studio-snippet__address">Wildau, <span class="smm-studio-snippet__address-street">Schwartzkopffstraße 6</span></p></div>')
                    return {"data": {"content": frag, "showMore": False}}
                return {"data": {"content": "", "showMore": False}}

        cities = {"10": {"name": "Potsdam", "region": "BB"}, "5079": {"name": "Wildau", "region": "BB"}}
        recs = {r.sourceId: r for r in usc.fetch(FakeClient(), lambda m: None, lambda: False, cities)}
        self.assertEqual(set(recs), {"1", "2", "36804"})
        self.assertEqual((recs["1"].city, recs["1"].region), ("Berlin", None))
        self.assertEqual((recs["2"].city, recs["2"].region, recs["2"].district), ("Potsdam", "BB", None))
        g = recs["36804"]
        self.assertEqual((g.city, g.region, g.district, g.street), ("Wildau", "BB", None, "Schwartzkopffstraße 6"))
        self.assertIsNone(g.latitude)
        self.assertEqual(g.plans, [])

    def test_interrupted_lists_continue(self):
        calls: list[str] = []

        class FakeClient:
            def get_json(self, url, headers=None):
                if "studios-map" in url:
                    return {"success": True, "data": {"venues": [{"addressId": 1, "cityId": 1, "name": "G", "slug": "g", "location": {"lat": 52.5, "lng": 13.4}}]}}
                city = url.split("city_id=")[1].split("&")[0]
                calls.append(city)
                frag = (f'<div class="smm-studio-snippet b-studio-item" data-address-id="{city}00">'
                        f'<a class="smm-studio-snippet__studio-link" href="/de/venues/s{city}">Studio\u2028{city}</a></div>')
                return {"data": {"content": frag, "showMore": False}}

        cities = {"10": {"name": "A", "region": "BB"}, "11": {"name": "B", "region": "BB"}}
        run = lambda stop, lists: usc.fetch(FakeClient(), lambda m: None, stop, cities, lists)  # noqa: E731
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "lists.jsonl"
            with self.assertRaises(InterruptedError):
                run(lambda: len(calls) >= 2, usc.ListCache(path))
            with path.open("a", encoding="utf-8") as f:
                f.write('\n{"city": "11", "at": "20')  # Abbruch mitten im Schreiben
            lists = usc.ListCache(path)
            recs = run(lambda: False, lists)
            self.assertEqual(calls, ["1", "10", "11"])
            self.assertEqual({r.sourceId for r in recs}, {"1", "100", "1000", "1100"})
            self.assertEqual(set(usc.ListCache(path).lists), {"1", "10", "11"})
            path.write_text(path.read_text(encoding="utf-8").replace('"at": "20', '"at": "19'), encoding="utf-8")
            self.assertEqual(usc.ListCache(path).lists, {})  # zu alt
            lists.clear()
            self.assertFalse(path.exists())

    def test_region_without_bounds_needs_no_preselection(self):
        cities = usc_cities.parse_cities(self.PAGE)
        usc_cities.assign_regions(cities, self.POINTS, ["BE", "BY"])
        self.assertIn("2", usc_cities.select(cities, ["BY"]))

    def test_usc_bounds_cover_usc_studios_only(self):
        studios = [
            {"coordinates": {"latitude": 52.5, "longitude": 13.4}, "providers": {"urbanSportsClub": True}},
            {"coordinates": {"latitude": 51.76, "longitude": 14.33}, "providers": {"urbanSportsClub": True, "wellpass": True}},
            {"coordinates": {"latitude": 48.1, "longitude": 11.5}, "providers": {"wellpass": True}},
        ]
        self.assertEqual(publish.usc_bounds(studios), [51.76, 52.5, 13.4, 14.33])
        self.assertEqual(publish.usc_bounds([]), list(publish.CORE_BOUNDS))

    def test_details_fill_position_and_plans(self):
        from studiomap.pipeline import apply_usc_details
        r = SourceRecord(provider="urbanSportsClub", source="official", sourceId="36804", name="Die Gämse", city="Wildau", region="BB")
        apply_usc_details(r, {"lat": 52.3247, "lng": 13.6339, "limits": [
            {"plan": "Essential", "size": "S", "included": False}, {"plan": "Classic", "size": "M", "included": True},
            {"plan": "Premium", "size": "L", "included": True}, {"plan": "Max", "size": "XL", "included": True}]})
        self.assertEqual((r.latitude, r.longitude, r.coordinatePrecision), (52.3247, 13.6339, "source"))
        self.assertEqual(r.plans, ["Classic", "Premium", "Max"])
        # vorhandene Werte aus den Kartendaten bleiben
        b = SourceRecord(provider="urbanSportsClub", source="official", sourceId="1", name="B", latitude=52.5, longitude=13.4, plans=["Max"])
        apply_usc_details(b, {"lat": 1.0, "lng": 2.0, "limits": [{"plan": "Classic", "included": True}]})
        self.assertEqual((b.latitude, b.plans), (52.5, ["Max"]))


class DiffTests(unittest.TestCase):
    def test_diff_and_warning(self):
        old = merge([usc_rec(str(i), f"S{i}", None, 52.5, 13.4) for i in range(30)])
        new = merge([usc_rec(str(i), f"S{i}", None, 52.5, 13.4) for i in range(5, 15)])
        d = diff(old, new)
        self.assertEqual(len(d["removed"]), 20)
        self.assertEqual(len(d["added"]), 0)
        self.assertTrue(plausibility_warnings(d))


if __name__ == "__main__":
    unittest.main()

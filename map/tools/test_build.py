import json
import math
import sys
import re
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import geo  # noqa: E402
ROOT = Path(__file__).resolve().parents[2]
import build  # noqa: E402


class GeoTest(unittest.TestCase):
    def test_origin_is_zero(self):
        self.assertEqual(geo.to_local(geo.LON0, geo.LAT0), (0.0, 0.0))

    def test_round_trip(self):
        for lon, lat in [(28.6334, 43.9585), (28.6487, 43.9732), (28.64, 43.96)]:
            x, y = geo.to_local(lon, lat)
            lon2, lat2 = geo.to_wgs(x, y)
            self.assertLess(abs(lon - lon2) * geo.M_PER_DEG_LON, 1e-6)
            self.assertLess(abs(lat - lat2) * geo.M_PER_DEG_LAT, 1e-6)

    def test_centroid_of_square(self):
        self.assertEqual(geo.ring_centroid([(0, 0), (2, 0), (2, 2), (0, 2)]), (1.0, 1.0))


def assert_fan_places(t, ed):
    """No staff place a fan can reach, and no two fan-visible places with the same name (audit P1-3, P1-4)."""
    t.assertFalse([p["id"] for p in ed["places"] if p["cat"] == "staff"])
    t.assertEqual(len(ed["staffPlaces"]), 18)
    t.assertTrue(all(p["staff"] and p["cat"] == "staff" for p in ed["staffPlaces"]))
    seen = {}
    for p in ed["places"]:
        t.assertNotIn(p["name"], seen, (p["id"], seen.get(p["name"])))
        seen[p["name"]] = p["id"]


class NibiruBuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ed = build.build_nibiru()

    def test_feature_counts(self):
        self.assertEqual(len(self.ed["buildings"]), 221 + 2)  # + the two bundle-only models (train, planet museum)
        self.assertEqual(len(self.ed["ground"]), 159)
        self.assertEqual(len(self.ed["props"]), 369)

    def test_every_official_label_is_a_place(self):
        L = json.loads((ROOT / "map/data/src/nibiru-bundle-labels.json").read_text(encoding="utf8"))
        names = {p["name"] for p in self.ed["places"]}
        on_building = {p.get("building") for p in self.ed["places"]}
        for bid, lab in L["labels"].items():
            self.assertTrue(bid in on_building or lab["name"] in names, (bid, lab["name"]))
        self.assertEqual(len(L["labels"]) + len(L["facilities"]), 182)  # "182 standuri" on nibiru.net/harta

    def test_official_names_win_and_omnis_name_is_searchable(self):
        p = next(p for p in self.ed["places"] if p.get("building") == "nib-144")
        self.assertEqual(p["name"], "BAR 06")
        self.assertIn("Ursus Sports Bar", p["aka"])
        self.assertTrue(any(p["name"] == "Modish" and p.get("building") == "nib-233" for p in self.ed["places"]))

    def test_two_stands_of_one_brand_are_told_apart(self):
        # Two pins both labelled "Cartofisserie" confused viewers (orchestrator review). Ids stay as they were.
        P = {p["id"]: p for p in self.ed["places"]}
        self.assertEqual(P["cartofisserie-2"]["name"], "Cartofisserie · Beer Garden")
        self.assertEqual(P["cartofisserie"]["name"], "Cartofisserie · East")
        self.assertEqual(P["cartofisserie"]["brand"], "Cartofisserie")
        assert_fan_places(self, self.ed)

    def test_clustered_poster_icons_are_one_place(self):
        # Audit P1-4: the poster draws one check-in area with 6 lanes, one long Ursus bar in 5 counters.
        P = {p["id"]: p for p in self.ed["places"]}
        checkin = [p for p in self.ed["places"] if p["cat"] == "checkin"]
        self.assertEqual(len(checkin), 1)
        self.assertEqual(checkin[0]["count"], 6)
        ursus = [p for p in self.ed["places"] if p["name"].startswith("Ursus Beer Garden Bar")]
        self.assertEqual(len(ursus), 1)
        self.assertEqual(len(ursus[0]["parts"]), 4)
        self.assertEqual(P["padel-court"]["name"], "Padel Court 1")

    def test_fan_names_and_english_text(self):
        P = {p["id"]: p for p in self.ed["places"]}
        self.assertTrue(P["nib-mai"]["name"].startswith("Police (MAI)"))  # audit P2-2: the official pass undid it
        self.assertIn("MAI", P["nib-mai"]["aka"])
        self.assertEqual(P["bg-5"]["name"], "Coffee · Beer Garden")
        self.assertNotIn("poster-promotors", P)
        self.assertNotIn("desc", P["nuba-2"])  # OMNIS gave it Nuba's text
        ro = re.compile(r"\b(si|cu|pentru|langa|intre|traseul|servite|preparate)\b")
        for p in self.ed["places"]:
            self.assertIsNone(ro.search(p.get("desc", "")), (p["id"], p.get("desc")))

    def test_separate_points_of_one_kind_share_a_base_name(self):
        # Directions, 13 Dec: "Medical", "Medical tent" and "First aid" were three names for one kind;
        # "B10 · Redbull" stood apart from two "Red Bull". Separate places, so each gets an area.
        names = lambda cat: sorted(p["name"] for p in self.ed["places"] if p["cat"] == cat)
        self.assertEqual(len(names("medical")), 5)
        self.assertTrue(all(n.startswith("First aid · ") for n in names("medical")), names("medical"))
        self.assertTrue(all(n.startswith("Toilets · ") for n in names("toilet")), names("toilet"))
        rb = [p["name"] for p in self.ed["places"] if p["id"] in ("red-bull", "redbull", "nib-b10-redbull")]
        self.assertTrue(all(n.startswith("Red Bull · ") for n in rb), rb)
        self.assertNotIn("water", {p["cat"] for p in self.ed["places"]})  # no source places one
        self.assertTrue(any("water" in u for u in self.ed["ops"]["unknown"]))

    def test_area_suffix_spells_the_landmark_as_its_pin(self):
        # Orchestrator, 13 Dec: "First aid · Nibiru Central Stage" sat next to the pin "NIBIRU Central Stage".
        names = {p["name"] for p in self.ed["places"]}
        self.assertIn("NIBIRU Central Stage", names)
        for n in names:
            self.assertNotIn("Nibiru ", n)
            if " · " in n and n.split(" · ", 1)[1].startswith("NIBIRU"):
                self.assertIn(n.split(" · ", 1)[1].split(",")[0], names, n)

    def test_arena_is_one_stage_pin(self):
        # The Arena and its stage (Scena 02) were two overlapping stage pins (MapRework, 13 Dec).
        P = {p["id"]: p for p in self.ed["places"]}
        self.assertNotIn("scena", P)
        self.assertEqual(P["nibiru-arena"]["merged"], ["scena"])
        self.assertIn("Scena 02", P["nibiru-arena"]["aka"])
        self.assertIn("crowdX", P["nibiru-arena"])
        self.assertEqual(sorted(p["id"] for p in self.ed["places"] if p["cat"] == "stage"),
                         ["center-stage", "nibiru-arena", "scena-2", "the-fool"])

    def test_unpublished_vendors_are_listed_not_placed(self):
        # Audit P2-13: real OMNIS vendors on a placeholder grid. Searchable by name, never drawn.
        un = {u["id"] for u in self.ed["unplaced"]}
        self.assertEqual(len(un), 10)
        self.assertIn("ent-little-new-york", un)
        self.assertFalse(un & {p["id"] for p in self.ed["places"]})

    def test_every_named_building_is_labelled(self):
        ps = self.ed["places"] + self.ed["staffPlaces"]
        on_building = {p.get("building") for p in ps} | {b for p in ps for b in p.get("parts", [])}
        for b in self.ed["buildings"]:
            if not b.get("sketch"):
                self.assertIn(b["id"], on_building, b["name"])

    def test_no_dummy_entities(self):
        ids = {p["id"] for p in self.ed["places"]}
        self.assertNotIn("ent-kfc-nibiru", ids)  # is_dummy duplicate of "kfc"
        self.assertIn("kfc", ids)

    def test_places_inside_bounds(self):
        x0, y0, x1, y1 = self.ed["bounds"]
        for p in self.ed["places"]:
            if p["src"] == "osm":
                continue  # the festival car parks are 0.6-1.1 km out, on real OSM lots
            self.assertTrue(x0 <= p["x"] <= x1 and y0 <= p["y"] <= y1, p["id"])

    def test_place_ids_unique(self):
        ids = [p["id"] for p in self.ed["places"]]
        self.assertEqual(len(ids), len(set(ids)))

    def test_linked_places_sit_on_their_building(self):
        cent = {b["id"]: geo.ring_centroid(b["poly"]) for b in self.ed["buildings"]}
        for p in self.ed["places"]:
            if p.get("building"):
                cx, cy = cent[p["building"]]
                self.assertLess(math.hypot(p["x"] - cx, p["y"] - cy), 0.01, p["id"])

    def test_key_places_and_categories(self):
        by = {p["id"]: p for p in self.ed["places"]}
        for pid, cat in [("center-stage", "stage"), ("nibiru-arena", "stage"), ("the-fool", "stage"),
                         ("ferris-wheel", "ride"), ("kfc", "food"), ("nib-wc", "toilet"),
                         ("nib-cort-medical", "medical"), ("nib-poarta-acces-1", "gate")]:
            self.assertIn(pid, by)
            self.assertEqual(by[pid]["cat"], cat, pid)

    def test_only_open_air_grounds_are_walk_through(self):
        # Rinks, courts, the car track, Hype Play, the VIP Zone and Mina Square are destinations, not floors
        # to cut across (orchestrator review: a BP route crossed the roller rink).
        opened = {b["id"] for b in self.ed["buildings"] if b.get("open")}
        self.assertEqual(opened, {"nib-351", "nib-155", "nib-162", "nib-401", "nib-402", "nib-403"})

    def test_walkable_ground_and_open_floors(self):
        rail = [g for g in self.ed["ground"] if g["type"] == "sine"]
        self.assertEqual(len(rail), 1)
        self.assertFalse(rail[0]["walk"])
        arena = next(b for b in self.ed["buildings"] if b["id"] == "nib-155")
        self.assertTrue(arena["open"])

    def test_every_position_has_a_source(self):
        for p in self.ed["places"]:
            self.assertIn(p["src"], {"nibiru-geojson", "nibiru-entity", "poster-fit", "osm", "nibiru-sketch", "inferred"}, p["id"])
            if p["src"] not in ("nibiru-geojson", "osm"):  # OSM lots are surveyed footprints
                self.assertGreater(p["err_m"], 0, p["id"])

    def test_legend_fixes(self):
        by = {p["id"]: p for p in self.ed["places"]}
        self.assertEqual(by["secret-fashion-society"]["building"], "nib-232")
        self.assertEqual(by["secret-fashion-society-2"]["building"], "nib-030")
        self.assertEqual(by["center-stage"]["legend"]["key"], "B")

    def test_sketch_parking_flagged_and_unused(self):
        sketch = {b["id"] for b in self.ed["buildings"] if b.get("sketch")}
        self.assertEqual(sketch, {"nib-401", "nib-402", "nib-403"})  # hand-drawn, 200-650 m off (OSM)
        self.assertFalse(any(p.get("building") in sketch for p in self.ed["places"]))


class GeorefTest(unittest.TestCase):
    def test_affine_recovers_known_transform(self):
        import georef
        A = (0.5, -0.2, 10.0, 0.25, 0.4, -7.0)
        pts = [(0, 0), (100, 0), (0, 100), (130, 70), (40, 200)]
        pairs = [(p, georef.apply(A, *p)) for p in pts]
        for u, v in zip(georef.fit_affine(pairs), A):
            self.assertAlmostEqual(u, v, places=9)

    def test_err_grows_outside_hull(self):
        import georef
        pairs = [((x, y), (x * 0.5, -y * 0.5)) for x in (0, 100, 200) for y in (0, 100, 200)]
        loo = [1.0] * len(pairs)
        self.assertGreater(georef.err_at(pairs, loo, 900, 900, 0.5), georef.err_at(pairs, loo, 100, 100, 0.5) + 10)


class BeachPleaseBuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ed = build.build_bp()

    def test_fan_places(self):
        assert_fan_places(self, self.ed)

    def test_no_nibiru_tenants(self):
        # Audit P1-6: NIBIRU's food, shops and sponsor stands opened after Beach, Please!; no BP source lists vendors.
        cats = {p["cat"] for p in self.ed["places"]}
        self.assertFalse(cats & {"food", "coffee", "shop", "service", "info"}, cats)
        kept = {p["id"] for p in self.ed["places"] if p["cat"] in ("ride", "activity")}
        self.assertEqual(kept, {"ferris-wheel", "pista-cu-masinute", "basketball-court", "padel-court", "padel-court-2",
                                "space-theater", "hype-play", "poster-tiroliana-lidl"})
        self.assertFalse([p["id"] for p in self.ed["places"] if p.get("desc") and p["id"] in kept])  # no NIBIRU texts
        self.assertEqual(self.ed["unplaced"], [])

    def test_bus_station_from_the_bp_poster(self):
        # Audit P2-7: not NIBIRU's hand-drawn sketch.
        ids = {p["id"]: p for p in self.ed["places"]}
        self.assertNotIn("nib-bus-stop", ids)
        self.assertEqual(ids["bp-bus-station"]["src"], "poster-fit")
        self.assertEqual(ids["bp-checkin"]["count"], 6)

    def test_three_stages(self):
        stages = sorted(p["id"] for p in self.ed["places"] if p["cat"] == "stage")
        self.assertEqual(stages, ["bp-arena-stage", "bp-essence-stage", "bp-main-stage"])

    def test_main_stage_on_the_planets_lawn(self):
        lawn = next(g for g in self.ed["ground"] if g["id"] == "surf-125")
        main = next(p for p in self.ed["places"] if p["id"] == "bp-main-stage")
        self.assertTrue(geo.point_in_ring(main["crowdX"], main["crowdY"], lawn["poly"]))

    def test_nibiru_only_objects_hidden(self):
        self.assertFalse(any(p["kind"] == "sphere" for p in self.ed["props"]))
        self.assertFalse(any(b["id"] == "nib-162" for b in self.ed["buildings"]))
        # The Museum of Planets box stands on the Main Stage lawn; the BP poster draws lawn there.
        self.assertFalse(any(b["id"] == "nib-planet" for b in self.ed["buildings"]))

    def test_vip_platform_confirmed_by_geometry(self):
        vip = next(z for z in self.ed["zones"] if z["id"] == "bp-vip-platform")
        self.assertLess(vip["poster_check_m"], 10)

    def test_fit_quality_reported(self):
        self.assertLess(self.ed["accuracy"]["loo_rms_m"], 12)
        for p in self.ed["places"]:
            if p["src"] == "poster-fit":
                self.assertTrue(3 <= p["err_m"] <= 40, p["id"])


if __name__ == "__main__":
    unittest.main()

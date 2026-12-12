import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import geo  # noqa: E402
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


class NibiruBuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ed = build.build_nibiru()

    def test_feature_counts(self):
        self.assertEqual(len(self.ed["buildings"]), 221)
        self.assertEqual(len(self.ed["ground"]), 159)
        self.assertEqual(len(self.ed["props"]), 369)

    def test_no_dummy_entities(self):
        ids = {p["id"] for p in self.ed["places"]}
        self.assertNotIn("ent-kfc-nibiru", ids)  # is_dummy duplicate of "kfc"
        self.assertIn("kfc", ids)

    def test_places_inside_bounds(self):
        x0, y0, x1, y1 = self.ed["bounds"]
        for p in self.ed["places"]:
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

    def test_walkable_ground_and_open_floors(self):
        rail = [g for g in self.ed["ground"] if g["type"] == "sine"]
        self.assertEqual(len(rail), 1)
        self.assertFalse(rail[0]["walk"])
        arena = next(b for b in self.ed["buildings"] if b["id"] == "nib-155")
        self.assertTrue(arena["open"])

    def test_every_position_has_a_source(self):
        for p in self.ed["places"]:
            self.assertIn(p["src"], {"nibiru-geojson", "nibiru-entity"}, p["id"])


if __name__ == "__main__":
    unittest.main()

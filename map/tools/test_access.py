"""Access layer: fence, gates, entries, reachability, ops. Run: python -I -X utf8 map/tools/test_access.py"""
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import access  # noqa: E402
import build  # noqa: E402
import geo  # noqa: E402
import walkgrid  # noqa: E402


def inside(pt, ring):
    x, y = pt
    hit = False
    for i in range(len(ring)):
        (xa, ya), (xb, yb) = ring[i - 1], ring[i]
        if (ya > y) != (yb > y) and x < xa + (y - ya) * (xb - xa) / (yb - ya):
            hit = not hit
    return hit


class AccessMixin:
    def test_grid_matches_gridcheck(self):
        gc = self.ed["gridCheck"]
        self.assertEqual((self.g.w, self.g.h), (gc["w"], gc["h"]))
        self.assertEqual(self.g.cells.count(walkgrid.WALK), gc["walk"])
        self.assertEqual(self.g.cells.count(walkgrid.BLOCK), gc["block"])

    def test_fence_gates_point_to_one_fan_entrance(self):
        P = {p["id"]: p for p in self.ed["places"]}
        fans = set()
        for gid in self.ed["site"]["gates"]:
            other = P[P[gid]["same_as"]]
            self.assertEqual(other["cat"], "gate")
            self.assertEqual(other["fence_gate"], gid)
            self.assertLess(P[gid]["same_as_m"], 150)
            fans.add(other["id"])
        self.assertEqual(len(fans), 2)  # two distinct entrances, not one entrance claimed twice

    def test_routes_do_not_cut_through_enclosures(self):
        # Outside -> outside routes never enter the Arena / Beer Garden; routes into them may.
        P = {p["id"]: p for p in self.ed["places"]}
        gates = [P[g] for g in self.ed["site"]["gates"]]
        pts = [(p.get("entry") or [p["x"], p["y"]]) for p in self.ed["places"][::7]]
        for a in pts[:12]:
            for b in (gates[0], gates[1]):
                _, path = walkgrid.astar(self.g, a, (b["x"], b["y"]))
                s, t = self.g.enclosure[path[0]], self.g.enclosure[path[-1]]
                self.assertFalse([i for i in path if self.g.enclosure[i] not in (0, s, t)])

    def test_unverified_approach_is_closed_by_default(self):
        c = next(a for a in self.ed["approach"] if a["id"] == "connector-camping-parcare")
        self.assertEqual(c["status"], "unverified")
        # It must join the street OUTSIDE the fence without crossing it (it once ended 3 m inside).
        self.assertFalse(geo.point_in_ring(*c["line"][-1], self.ed["site"]["perimeter"]))
        self.assertFalse(access.crossings(c["line"], self.ed["site"]["perimeter"]))
        g2 = walkgrid.build(self.ed, include_unverified=True)
        self.assertGreater(g2.cells.count(walkgrid.WALK), self.g.cells.count(walkgrid.WALK))

    def test_stages_face_a_known_crowd(self):
        # No stage relies on a camera angle: it has a crowd point, or a front from a survey or source drawing.
        for p in self.ed["places"]:
            if p["cat"] != "stage" or not p.get("entry_src"):
                continue
            self.assertNotIn("camera", p["entry_src"], p["id"])
            if "crowdX" in p:
                self.assertEqual(self.g.at(p["crowdX"], p["crowdY"]), walkgrid.WALK, p["id"])

    def test_descriptions_are_fan_copy(self):
        # desc is shown to fans; provenance belongs in note / src / err_m.
        dev = ("Entitate de confirmat", "OpenStreetMap", "poster", "fitted", "inferred", "catwalk", "Kanal",
               "official 2025", "geometry", "OMNIS")
        bad = [(p["id"], w) for p in self.ed["places"] for w in dev if w.lower() in (p.get("desc") or "").lower()]
        self.assertEqual(bad, [])

    def test_two_surveyed_gates_open(self):
        gates = [o for o in self.ed["openings"] if o["kind"] == "gate"]
        self.assertEqual(len(gates), 2)
        self.assertTrue(all(o["status"] == "open" for o in gates))
        self.assertEqual(set(self.ed["site"]["gates"]),
                         {"gate-general-access-parcare", "gate-general-access-faleza"})

    def test_unverified_openings_are_closed(self):
        for o in self.ed["openings"]:
            if o["status"] != "open":
                mid = o["line"][len(o["line"]) // 2] if "line" in o else (o["x"], o["y"])
                self.assertNotEqual(self.g.at(*mid), walkgrid.WALK, o["id"])

    def test_every_place_reachable_from_the_gates(self):
        seen = access.reachable_from(self.g, [(p["x"], p["y"]) for p in self.ed["places"]
                                              if p["id"] in self.ed["site"]["gates"]])
        bad = []
        for p in self.ed["places"]:
            x, y = p.get("entry") or (p["x"], p["y"])
            i = walkgrid.nearest_walkable(self.g, x, y, max_r=2)
            if i < 0 or not seen[i]:
                bad.append(p["id"])
        self.assertEqual(bad, [])

    def test_entries_walkable_and_outside_their_building(self):
        polys = {b["id"]: b["poly"] for b in self.ed["buildings"]}
        n = 0
        for p in self.ed["places"]:
            if "entry" not in p:
                continue
            self.assertTrue(self.g.walkable(*p["entry"]) or walkgrid.nearest_walkable(self.g, *p["entry"], max_r=1) >= 0,
                            p["id"])
            b = polys.get(p.get("building"))
            if b and not p["entry_src"].startswith("open-floor"):
                n += 1
                self.assertFalse(inside(p["entry"], b), p["id"])
        self.assertGreater(n, 25)  # BP shows no NIBIRU tenants (P1-6), so far fewer stands than NIBIRU

    def test_entry_moves_are_small(self):
        P = self.ed["places"]
        moved = [p["entry_moved_m"] for p in P if p.get("entry_src", "").endswith("+nearest-reachable")]
        self.assertLessEqual(len(moved), 5)
        self.assertTrue(all(m < 20 for m in moved), moved)
        # Free-standing icons snap to the path next to them; only the hand-drawn bus stop is far off.
        snapped = {p["id"]: p.get("entry_moved_m", 0) for p in P if p.get("entry_src", "").endswith("+snapped")}
        err = {p["id"]: p.get("err_m", 0) for p in P}
        self.assertTrue(all(m < max(15, 2 * err[k]) for k, m in snapped.items() if k not in ("nib-bus-stop", "bp-vip-platform")), snapped)
        # (the VIP platform is a raised block zone: its entry is the nearest lawn cell)

    def test_every_place_has_a_walkable_entry_or_position(self):
        for p in self.ed["places"]:
            self.assertTrue(self.g.walkable(*(p.get("entry") or (p["x"], p["y"]))), p["id"])


class NibiruAccessTest(AccessMixin, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ed = build.build_nibiru()
        cls.g = walkgrid.build(cls.ed)

    def test_station_to_gate_route(self):
        P = {p["id"]: p for p in self.ed["places"]}
        a, b = P["costinesti-station"], P["gate-general-access-parcare"]
        d, _ = walkgrid.astar(self.g, (a["x"], a["y"]), (b["x"], b["y"]))
        straight = math.hypot(a["x"] - b["x"], a["y"] - b["y"])
        self.assertTrue(straight < d < straight * 1.25, (d, straight))

    def test_rail_is_a_barrier_with_crossings(self):
        self.assertTrue(any(b["kind"] == "railway" for b in self.ed["barriers"]))
        self.assertGreaterEqual(sum(o["kind"] == "rail-crossing" for o in self.ed["openings"]), 2)

    def test_enclosures_have_access_rules(self):
        enc = {b["id"]: b for b in self.ed["barriers"] if b["kind"] == "enclosure"}
        self.assertGreaterEqual(len(enc), 2)
        for b in enc.values():
            self.assertIn("access", b)

    def test_ops(self):
        ops = self.ed["ops"]
        self.assertEqual(ops["season"]["open"], "2026-07-16")
        self.assertEqual(ops["season"]["close"], "2026-09-06")
        ids = {p["id"] for p in self.ed["places"]}
        for a in ops.get("areas", []):
            if a.get("place"):
                self.assertIn(a["place"], ids)


class BeachPleaseAccessTest(AccessMixin, unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ed = build.build_bp()
        cls.g = walkgrid.build(cls.ed)

    def test_main_audience_is_the_lawn(self):
        z = next(z for z in self.ed["zones"] if z["kind"] == "audience")
        self.assertEqual(z["geo"], "surf-125")
        self.assertTrue(12000 < z["area_free_m2"] < 20000, z["area_free_m2"])
        m = next(p for p in self.ed["places"] if p["id"] == "bp-main-stage")
        self.assertEqual(self.g.at(m["crowdX"], m["crowdY"]), walkgrid.WALK)

    def test_golden_circle(self):
        z = next(z for z in self.ed["zones"] if z["id"] == "bp-golden-circle")
        self.assertTrue(z["inferred"] and z["block"] and z["err_m"] >= 15)
        self.assertTrue(1000 < z["size_m"]["area_m2"] < 4000, z["size_m"])
        # General admission cannot walk through it.
        cx, cy = geo.ring_centroid(z["poly"])
        self.assertEqual(self.g.at(cx, cy), walkgrid.BLOCK)
        # It lies on the VIP side of the catwalk, and its gate is near the VIP platform's stage end.
        vip = next(v for v in self.ed["zones"] if v["kind"] == "vip")
        P = {p["id"]: p for p in self.ed["places"]}
        gate = P["bp-golden-circle-gate"]
        self.assertLess(min(math.hypot(gate["x"] - x, gate["y"] - y) for x, y in vip["poly"]), 12)

    def test_schedule_stages_are_places(self):
        ids = {p["id"] for p in self.ed["places"]}
        sets = [s for day in self.ed["ops"]["schedule"] for s in day["sets"]]
        self.assertGreater(len(sets), 100)
        for s in sets:
            if s["stage"].startswith("other:"):  # stage not published; place stays None on purpose
                self.assertIsNone(s["place"])
            else:
                self.assertIn(s["place"], ids)


if __name__ == "__main__":
    unittest.main()

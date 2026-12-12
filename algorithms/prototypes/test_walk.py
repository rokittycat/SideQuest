"""Correctness and speed checks for the walk graph on the rebuilt map.

Run from the repo root:  python -I -X utf8 algorithms/prototypes/test_walk.py
(walkgraph.py must have been run; it is cached, so that is ~0 s when nothing changed.)
"""
import gzip
import json
import math
import sys
import time
import unittest
from array import array
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fields as F  # noqa: E402
import walkgrid  # noqa: E402

DATA = F.ROOT / "algorithms" / "data"
ZW = json.loads((DATA / "entity-walk.json").read_text(encoding="utf8"))["editions"]
ED = {}


def edition(ed):
    if ed not in ED:
        d = F.load(ed)
        g = F.grid_for(d)  # exits unless the raster matches gridCheck
        gc = F.closed_copy(d, g)
        shut = walkgrid.Grid.__new__(walkgrid.Grid)  # every opening shut: what the barriers alone allow
        shut.__dict__.update(g.__dict__)
        shut.cells = bytearray(g.cells)
        for o in d.get("openings", []):
            shut.stroke(o["line"], walkgrid.BLOCK, pad=1)
        ED[ed] = (d, g, gc, shut)
    return ED[ed]


def seg_dist(p, a, b):
    (px, py), (ax, ay), (bx, by) = p, a, b
    L = (bx - ax) ** 2 + (by - ay) ** 2
    u = max(0.0, min(1.0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)) if L else 0.0
    return math.dist(p, (ax + u * (bx - ax), ay + u * (by - ay)))


def near_line(p, line, r):
    return any(seg_dist(p, line[k - 1], line[k]) <= r for k in range(1, len(line))) if len(line) > 1 else math.dist(p, line[0]) <= r


class WalkGraph(unittest.TestCase):
    def test_grid_matches_gridcheck(self):
        for ed in ("nibiru", "beach-please"):
            d, g, _gc, _s = edition(ed)
            c = d["gridCheck"]
            self.assertEqual((g.w, g.h, g.cells.count(1), g.cells.count(2)), (c["w"], c["h"], c["walk"], c["block"]))

    def test_every_place_reachable_from_the_gates(self):
        for ed in ("nibiru", "beach-please"):
            d, g, _gc, _s = edition(ed)
            P = {p["id"]: p for p in d["places"]}
            fs = [F.field(g, F.point(g, P[gid])[0]) for gid in d["site"]["gates"]]
            bad = []
            for p in d["places"]:
                i, how, snap = F.point(g, p)
                self.assertEqual(snap, 0.0, f"{ed} {p['id']}: {how} point not walkable")
                if all(math.isinf(f[i]) for f in fs):
                    bad.append(p["id"])
            self.assertEqual(bad, [], f"{ed}: unreachable from the gates")

    def test_station_to_parcare_gate(self):
        d, g, _gc, _s = edition("nibiru")
        P = {p["id"]: p for p in d["places"]}
        a, b = F.point(g, P["costinesti-station"])[0], F.point(g, P["gate-general-access-parcare"])[0]
        self.assertAlmostEqual(F.field(g, a, [b])[b], 1008, delta=10)

    def test_planner_routes_respect_barriers_block_entities_and_enclosures(self):
        for ed in ("nibiru", "beach-please"):
            d, g, gc, shut = edition(ed)
            Z = ZW[ed]["entities"]
            blocks = [z["poly"] for z in d.get("entities", []) if z.get("block")]
            opens = [o["line"] for o in d.get("openings", []) if o["status"] == "open"]
            closed = [o["line"] for o in d.get("openings", []) if o["status"] != "open"]
            encl = F.enclosures(d)
            cell_of = {z: g.idx(*v["point"]) for z, v in Z.items()}
            for b, ib in cell_of.items():
                for use_g, grid in ((True, g), (False, gc)):
                    f = F.field(grid, ib)
                    for a, ia in cell_of.items():
                        if a == b or (Z[a]["in_enclosure"] or Z[b]["in_enclosure"]) != use_g:
                            continue  # the pair is routed on the other grid
                        path = F.path_down(grid, f, ia)
                        self.assertEqual(path[-1], ib, f"{ed} {a}->{b}: descent did not arrive")
                        L = sum(math.dist(grid.xy(p), grid.xy(q)) for p, q in zip(path, path[1:]))
                        self.assertAlmostEqual(L, ZW[ed]["metres"][a][b], delta=1.5, msg=f"{ed} {a}->{b}")
                        for i in path:
                            xy = grid.xy(i)
                            self.assertEqual(grid.cells[i], walkgrid.WALK)
                            self.assertFalse(any(F.inside(xy, poly) for poly in blocks), f"{ed} {a}->{b} enters a block entity at {xy}")
                            if shut.cells[i] != walkgrid.WALK and g.cells[i] == walkgrid.WALK and not any(F.inside(xy, z["poly"]) for z in d.get("entities", []) if z.get("walk")):
                                self.assertTrue(any(near_line(xy, ln, 4.5) for ln in opens),
                                                f"{ed} {a}->{b} crosses a barrier away from an open opening at {xy}")
                            self.assertFalse(any(near_line(xy, ln, 1.0) for ln in closed), f"{ed} {a}->{b} uses an unverified opening at {xy}")
                            if not use_g:
                                self.assertFalse(any(F.inside(xy, poly) for _, poly in encl), f"{ed} {a}->{b} cuts through an enclosure at {xy}")

    def test_app_fields_decode(self):
        for ed in ("nibiru", "beach-please"):
            d, g, gc, _s = edition(ed)
            meta = json.loads((DATA / "fields" / f"{ed}.json").read_text(encoding="utf8"))
            self.assertEqual(meta["gridCheck"], d["gridCheck"])
            raw = gzip.decompress((DATA / "fields" / f"{ed}.bin.gz").read_bytes())
            walk = [i for i, v in enumerate(g.cells) if v == walkgrid.WALK]
            self.assertEqual(len(raw), meta["mask_bytes"] + 2 * len(walk) * len(meta["fields"]))
            mask = raw[:meta["mask_bytes"]]
            self.assertEqual([i for i in range(g.w * g.h) if mask[i >> 3] >> (i & 7) & 1], walk)
            fm = meta["fields"][0]
            u = array("H")
            u.frombytes(raw[fm["offset_bytes"]: fm["offset_bytes"] + 2 * len(walk)])
            fa = F.field(g, g.idx(*fm["point"]))
            fo = fa if fm["in_enclosure"] else F.field(gc, g.idx(*fm["point"]))
            for k in range(0, len(walk), 997):
                v = fo[walk[k]] if not math.isinf(fo[walk[k]]) else fa[walk[k]]
                self.assertEqual(u[k], 65535 if math.isinf(v) else min(65534, int(v * 10 + 0.5)))
            # every walkable cell reachable from the site gates has a value (nobody stranded in the Arena)
            gates = [F.field(g, F.point(g, p)[0]) for p in d["places"] if p["id"] in d["site"]["gates"]]
            strand = sum(1 for k, i in enumerate(walk) if u[k] == 65535 and any(not math.isinf(G[i]) for G in gates))
            self.assertEqual(strand, 0, f"{ed}: {strand} reachable cells have no value in {fm['id']}")

    def test_speed(self):
        d, g, _gc, _s = edition("beach-please")
        P = {p["id"]: p for p in d["places"]}
        i = F.point(g, P["bp-main-stage"])[0]
        t = time.perf_counter(); f = F.field(g, i); t_field = time.perf_counter() - t
        j = F.point(g, P["nib-camping"])[0]
        t = time.perf_counter(); F.path_down(g, f, j); t_desc = time.perf_counter() - t
        t = time.perf_counter()
        for _ in range(10_000):
            F.descend(g, f, j)
        t_step = (time.perf_counter() - t) / 10_000
        print(f"\n  speed: full field {t_field*1000:.0f} ms, downhill path to camping {t_desc*1000:.1f} ms, one agent step {t_step*1e6:.1f} us")
        self.assertLess(t_field, 2.0)    # measured ~0.6 s
        self.assertLess(t_desc, 0.05)    # measured ~5 ms
        self.assertLess(t_step, 50e-6)   # measured ~5 us


if __name__ == "__main__":
    unittest.main(verbosity=2)

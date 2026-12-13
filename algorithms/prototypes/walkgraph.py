"""Walk times on the rebuilt map (map/data/built/<edition>.json): matrices for the planner, and
distance fields for the phone app.

Grid: map/tools/walkgrid.py (the map's reference rasteriser), checked against each file's gridCheck.
It has the fence, the gates, the Arena/Beer Garden walls, the rail and the Beach, Please! block
entities (VIP platform, Golden Circle). Only `open` openings are passable.

Points (map/docs/data-format.md): stages at crowdX/Y, everything else at `entry || [x, y]`.
The map guarantees they are walkable; no snapping here, except a reported fallback
(fields.point) if one is not.

Enclosures are not shortcuts: a route may use the Arena/Beer Garden openings only if it starts or
ends inside (fields.closed_copy). Search is fields.field: typed arrays, early stop once a row's
targets are settled.

Cache: each edition's results carry `key` = gridCheck + code version + the points used. An
edition is recomputed only when its key changes. `--force` recomputes anyway.

Outputs (algorithms/data/):
  entity-walk.json     planner entities per edition (roles: stage / bar / activation / gate). Read by sim/ and engine/.
  walk-matrix.json   every stage, gate, bar, toilet and first aid place, plus the planner entities, per edition.
                     map/web/test/index.html checks the JS A* against it.
  fields/<ed>.json + fields/<ed>.bin.gz   distance fields for the app (see export_fields).

Run from the repo root:  python -I -X utf8 algorithms/prototypes/walkgraph.py [--force]
"""
import gzip
import json
import math
import sys
import time
from array import array
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fields as F  # noqa: E402

ROOT = F.ROOT
DATA = ROOT / "algorithms" / "data"
OUT_ENTITIES, OUT_ALL, OUT_FIELDS = DATA / "entity-walk.json", DATA / "walk-matrix.json", DATA / "fields"
EDITIONS = ["nibiru", "beach-please"]
WALK_SPEED_MS = 1.0  # festival crowd, not free-flow 1.34 m/s; see 03-routing.md

ACTIVATIONS = ["aryo-gaming", "hype-play", "energy-games-roller-rink", "ferris-wheel"]  # NIBIRU
# Beach, Please!: the map no longer has NIBIRU tenants there (87a05b8); its rides and activities are these
BP_ACTIVATIONS = ["hype-play", "ferris-wheel", "pista-cu-masinute", "space-theater", "poster-tiroliana-lidl", "basketball-court"]
NIBIRU_ENTITIES = {"stage": ["center-stage", "nibiru-arena", "the-fool"],
                "bar": ["ursus-beer-station", "ursus-remix", "ursus-cooler", "beer-garden"],
                "activation": ACTIVATIONS}
BP_STAGES = ["bp-main-stage", "bp-arena-stage", "bp-essence-stage"]
BP_BARS_NEAR_MAIN, BP_BARS_NEAR_ARENA = 4, 2
# Fields shipped to the app: the main destinations (the app looks these up; no search on the phone).
FIELD_PLACES = {"nibiru": ["center-stage", "nibiru-arena", "the-fool"],
                "beach-please": ["bp-main-stage", "bp-arena-stage", "bp-essence-stage", "bp-golden-circle"]}
FIELD_COMMON = ["gate-general-access-faleza", "gate-general-access-parcare", "nib-camping",
                "costinesti-station", "nib-parking-1", "nib-parking-2"]
T = {}  # step timings (s)


def tick(name, t0):
    T[name] = T.get(name, 0) + time.time() - t0


class Edition:
    def __init__(self, ed):
        self.ed = ed
        self.d = F.load(ed)
        self.P = {p["id"]: p for p in self.d["places"]}

    def build(self):
        t0 = time.time()
        self.g = F.grid_for(self.d)
        self.gc = F.closed_copy(self.d, self.g)
        tick(f"{self.ed}: grid build + gridCheck + closed copy", t0)
        self.log = []
        self._pts = {}

    def pt(self, pid):
        if pid not in self._pts:
            i, how, snap = F.point(self.g, self.P[pid], self.log)
            self._pts[pid] = (i, how, snap, F.in_enclosure(self.d, self.g.xy(i)))
        return self._pts[pid]

    def rows(self, sources, targets):
        """metres[a][b] for a in sources, b in targets, with the enclosure rule. One early-stopped field
        per source and grid variant."""
        out = {}
        tin = [b for b in targets if self.pt(b)[3]]
        tout = [b for b in targets if not self.pt(b)[3]]
        for a in sources:
            ia, _h, _s, ina = self.pt(a)
            fo = F.field(self.g, ia, [self.pt(b)[0] for b in (targets if ina else tin)]) if (ina or tin) else None
            fc = F.field(self.gc, ia, [self.pt(b)[0] for b in tout]) if (not ina and tout) else None
            out[a] = {}
            for b in targets:
                f = fo if (ina or self.pt(b)[3]) else fc
                v = f[self.pt(b)[0]]
                out[a][b] = None if math.isinf(v) else round(v)
        return out


def sym_matrix(E, ids):
    """Symmetric matrix: the grid is undirected and the enclosure rule is symmetric, so source k only
    searches for the targets after it (smaller early-stop sets; the last row is free)."""
    m = {a: {a: 0} for a in ids}
    for k, a in enumerate(ids):
        rest = ids[k + 1:]
        if not rest:
            break
        row = E.rows([a], rest)[a]
        for b, v in row.items():
            m[a][b] = m[b][a] = v
    return {a: {b: m[a][b] for b in ids} for a in ids}


def bp_bars(E):
    bars = [pid for pid, p in E.P.items() if p["cat"] == "bar"]
    chosen = []
    for stage, n in (("bp-main-stage", BP_BARS_NEAR_MAIN), ("bp-arena-stage", BP_BARS_NEAR_ARENA)):
        row = E.rows([stage], bars)[stage]
        ranked = sorted((v, b) for b, v in row.items() if v is not None)
        chosen += [b for _, b in ranked if b not in chosen][:n]
    return chosen


def minutes(m):
    return {a: {b: (None if v is None else round(v / WALK_SPEED_MS / 60, 2)) for b, v in row.items()} for a, row in m.items()}


def merged_field(E, pid):
    """Same rule as the matrix: a pair uses the full grid iff one end is inside an enclosure. So cells
    whose no-shortcut distance is finite keep it (outside cells), and the rest (inside an enclosure) take
    the full-grid distance. For a destination inside an enclosure, the full grid is used everywhere."""
    i, _h, _s, ins = E.pt(pid)
    fa = F.field(E.g, i)
    if ins:
        return fa
    fo = F.field(E.gc, i)
    return array("f", (o if o != F.INF else a for o, a in zip(fo, fa)))


def export_fields(E):
    """Distance fields for the app, one per main destination (enclosure rule applied, from outside).
    fields/<ed>.bin.gz = [walkable mask: ceil(w*h/8) bytes, bit k of byte i>>3 = cell i (k = i & 7)]
    followed by, per field in order, a Uint16 little-endian array over the walkable cells (row-major,
    row 0 = south) in decimetres; 65535 = unreachable. The mask ships with the fields so the app indexes
    them with exactly this grid (the JS rasteriser matches Python only to 0.2%).
    fields/<ed>.json = grid meta, field ids and byte offsets, key."""
    OUT_FIELDS.mkdir(exist_ok=True)
    walk_idx = [i for i, v in enumerate(E.g.cells) if v == F.WALK]
    ids = [p for p in FIELD_PLACES[E.ed] + FIELD_COMMON if p in E.P]
    n = E.g.w * E.g.h
    mask = bytearray((n + 7) // 8)
    for i in walk_idx:
        mask[i >> 3] |= 1 << (i & 7)
    blob = bytearray(mask)
    for pid in ids:
        f = merged_field(E, pid)
        u = array("H", (65535 if math.isinf(f[j]) else min(65534, int(f[j] * 10 + 0.5)) for j in walk_idx))
        if sys.byteorder != "little":
            u.byteswap()
        blob += u.tobytes()
    (OUT_FIELDS / f"{E.ed}.bin.gz").write_bytes(gzip.compress(bytes(blob), 9))
    g = E.g
    meta = {"generated_by": "algorithms/prototypes/walkgraph.py", "edition": E.ed, "key": E.key,
            "gridCheck": E.d["gridCheck"], "grid": {"x0": g.x0, "y0": g.y0, "w": g.w, "h": g.h, "cell": g.cell},
            "cells": "walkable cells of the walk grid, row-major (row 0 = south)", "n_walk": len(walk_idx),
            "mask_bytes": len(mask),
            "encoding": "Uint16 little-endian, decimetres to the destination; 65535 = unreachable",
            "fields": [{"id": p, "name": E.P[p]["name"], "offset_bytes": len(mask) + k * len(walk_idx) * 2,
                        "in_enclosure": E.pt(p)[3], "point": [round(v, 1) for v in g.xy(E.pt(p)[0])]}
                       for k, p in enumerate(ids)]}
    (OUT_FIELDS / f"{E.ed}.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf8")
    return len(ids), (OUT_FIELDS / f"{E.ed}.bin.gz").stat().st_size


def main(force=False):
    t_all = time.time()
    old_z = json.loads(OUT_ENTITIES.read_text(encoding="utf8")) if OUT_ENTITIES.exists() else {}
    old_a = json.loads(OUT_ALL.read_text(encoding="utf8")) if OUT_ALL.exists() else {}
    entities_out, all_out = {}, {}
    for ed in EDITIONS:
        E = Edition(ed)
        d, P = E.d, E.P
        roles_ids = NIBIRU_ENTITIES if ed == "nibiru" else {"stage": BP_STAGES, "activation": BP_ACTIVATIONS}
        ref = sorted({p["id"] for p in d["places"] if p["cat"] in ("stage", "gate", "bar", "toilet", "medical")}
                     | {z for r in roles_ids.values() for z in r} | set(d["site"]["gates"]))
        sig = {p["id"]: [p.get("entry"), p.get("crowdX"), p.get("crowdY"), p["x"], p["y"]]
               for p in d["places"] if p["id"] in ref or p["cat"] == "bar" or p["id"] in FIELD_COMMON + FIELD_PLACES[ed]}
        E.key = F.grid_key(d, json.dumps(sig, sort_keys=True))
        fmeta = OUT_FIELDS / f"{ed}.json"
        cached = (old_z.get("editions", {}).get(ed, {}).get("key") == E.key
                  and old_a.get("editions", {}).get(ed, {}).get("key") == E.key
                  and fmeta.exists() and json.loads(fmeta.read_text(encoding="utf8")).get("key") == E.key)
        if cached and not force:
            entities_out[ed], all_out[ed] = old_z["editions"][ed], old_a["editions"][ed]
            print(f"{ed}: cache hit (key {E.key}); nothing recomputed")
            continue
        E.build()
        print(f"{ed}: grid {E.g.w}x{E.g.h} @ {E.g.cell} m matches gridCheck {d['gridCheck']}")

        t0 = time.time()
        roles = dict(roles_ids)
        if ed == "beach-please":
            roles["bar"] = bp_bars(E)
        roles["gate"] = list(d["site"]["gates"])
        ids = [z for r in ("stage", "bar", "activation", "gate") for z in roles[r]]
        missing = [z for z in ids if z not in P]
        if missing:
            sys.exit(f"{ed}: entities missing from the map: {missing}")
        m = sym_matrix(E, ids)
        tick(f"{ed}: planner entities (bar choice + {len(ids)}x{len(ids)} matrix)", t0)
        entities_out[ed] = {
            "key": E.key, "roles": roles,
            "entities": {z: {"name": P[z]["name"], "point": [round(v, 1) for v in E.g.xy(E.pt(z)[0])],
                          "point_src": E.pt(z)[1], "in_enclosure": E.pt(z)[3],
                          **({"err_m": P[z]["err_m"]} if P[z].get("err_m") else {})} for z in ids},
            "metres": m, "minutes": minutes(m)}
        bad = [(a, b) for a in m for b in m[a] if m[a][b] is None]
        print(f"  planner entities {len(ids)}, unreachable pairs: {bad or 'none'}")

        t0 = time.time()
        rm = sym_matrix(E, ref)
        tick(f"{ed}: reference matrix ({len(ref)}x{len(ref)})", t0)
        all_out[ed] = {"key": E.key,
                       "places": {k: {"name": P[k]["name"], "cat": P[k]["cat"],
                                      "point": [round(v, 1) for v in E.g.xy(E.pt(k)[0])], "point_src": E.pt(k)[1]}
                                  for k in ref},
                       "metres": rm}
        ratio = sorted(rm[a][b] / s for a in rm for b in rm if a < b and rm[a][b]
                       for s in [math.dist(E.g.xy(E.pt(a)[0]), E.g.xy(E.pt(b)[0]))] if s > 50)
        print(f"  reference places {len(ref)}; detour median {ratio[len(ratio)//2]:.2f}, p90 {ratio[int(len(ratio)*.9)]:.2f}")

        t0 = time.time()
        nf, size = export_fields(E)
        tick(f"{ed}: app distance fields ({nf} full fields)", t0)
        print(f"  app fields: {nf}, {size/1e6:.2f} MB gzipped")
        for line in E.log:
            print("  NOTE", line)

    meta = {"generated_by": "algorithms/prototypes/walkgraph.py",
            "source": "map/data/built/{nibiru,beach-please}.json via map/tools/walkgrid.py (2 m grid, open openings only, "
                      "block entities blocked, no shortcuts through enclosures)",
            "walk_speed_m_s": WALK_SPEED_MS}
    OUT_ENTITIES.write_text(json.dumps({**meta, "editions": entities_out}, indent=1, ensure_ascii=False), encoding="utf8")
    OUT_ALL.write_text(json.dumps({**meta, "editions": all_out}, ensure_ascii=False), encoding="utf8")
    for k, v in T.items():
        print(f"  time  {v:6.2f} s  {k}")
    print(f"  time  {time.time() - t_all:6.2f} s  total")


if __name__ == "__main__":
    main(force="--force" in sys.argv)

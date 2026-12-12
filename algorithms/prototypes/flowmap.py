"""End-of-night egress on the rebuilt map: where the walking routes squeeze, and how long they take to clear.

The map supplies the walk grid (map/tools/walkgrid.py, checked against gridCheck): fence, gates,
Arena walls, rail with its 2 crossings, and only `open` openings.

Model (deliberately simple; every assumption is named in ASSUMPTIONS and in the output):
- Crowd sources are the stage crowds (crowdX/Y, else entry) with an assumed split of the people
  still on site.
- Destinations: camping, the train station, the two car parks, and Costinești town (the
  Faleza gate). Assumed shares.
- Each source -> destination flow follows the shortest walking route: one Dijkstra tree per
  destination.
- Corridor width at a cell = 2 x the largest distance-to-obstacle within 15 m (a local
  half-width), capped at 30 m. Openings are as wide as the map draws them.
- Openings (gates, rail crossings, Arena wall gaps) are where the routes are forced through. The
  map draws each one as a short stroke around an OSM node: its width is NOT measured. So per
  opening we report people through it and the minutes to pass them per 10 m of real opening
  width at 72 p/m/min (Green Guide level flow derated for alcohol, [D] in 10-parameters.md).
  Corridor widths elsewhere come from the geometry.
- Variants: only `open` features (the map's default), only the unverified connector, only the Lidl gap, and all unverified features
  (connector-camping-parcare, 167 m from the camping to the street outside the Parcare gate; the Lidl gap).

Outputs (algorithms/data/):
  flow-<edition>.png    heat of people per metre of width along the routes, over the walk grid
  flow-<edition>.json   the bottleneck table (location, nearest named feature, width, share, minutes to clear)

Run from the repo root:  python -I -X utf8 algorithms/prototypes/flowmap.py
"""
import json
import math
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "map" / "tools"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import walkgrid  # noqa: E402
import time  # noqa: E402
from fields import closed_copy, field, grid_for, in_enclosure, load, path_down, point  # noqa: E402

OUT = ROOT / "algorithms" / "data"
FLOW_PMM = 72.0          # p/m/min, level, derated for alcohol ([D] 10-parameters.md)
HALF_R = 15.0            # metres searched for the local half-width
MAX_W = 30.0

# [EST] who is still on site at the end of the night and where they go. No source publishes these.
ASSUMPTIONS = {
    "nibiru": {
        "people": 30_000,  # ops: ~42k/day average, 50k peak; most of the evening crowd leaves at close
        "sources": {"center-stage": 0.45, "nibiru-arena": 0.40, "the-fool": 0.15},
        "dests": {"town (Faleza gate)": ("gate-general-access-faleza", 0.45), "camping": ("nib-camping", 0.10),
                  "train station": ("costinesti-station", 0.15), "Parking 1": ("nib-parking-1", 0.20),
                  "Parking 2": ("nib-parking-2", 0.10)},
    },
    "beach-please": {
        "people": 120_000,  # ops: 155k on site Sat 11 Jul (record); not all leave in the same hour
        # [ASSUMPTION] Main Stage = mapped area x assumed density (no 2026 capacity is published):
        # lawn surf-125 15,436 m2 x 3 + overflow surf-069/070 12,184 m2 x 2 p/m2 = ~70,700 (59%).
        # Golden Circle ~3,609 m2 x 3 p/m2 = ~10,800 (9%), leaving by bp-golden-circle-gate (its entry).
        # Arena and Essence take the rest, split evenly.
        "sources": {"bp-main-stage": 0.59, "bp-golden-circle": 0.09, "bp-arena-stage": 0.16, "bp-essence-stage": 0.16},
        "dests": {"town (Faleza gate)": ("gate-general-access-faleza", 0.35), "camping": ("nib-camping", 0.30),
                  "train station": ("costinesti-station", 0.10), "Parking 1": ("nib-parking-1", 0.15),
                  "Parking 2": ("nib-parking-2", 0.10)},
    },
}


def clearance(g):
    """Chamfer distance (m) from each walkable cell to the nearest non-walkable cell."""
    W, H, c = g.w, g.h, g.cell
    INF = 1e9
    d = [0.0 if v != walkgrid.WALK else INF for v in g.cells]
    a, b = c, c * math.sqrt(2)
    for r in range(H):
        for col in range(W):
            i = r * W + col
            if d[i] == 0.0:
                continue
            best = d[i]
            if col > 0: best = min(best, d[i - 1] + a)
            if r > 0:
                best = min(best, d[i - W] + a)
                if col > 0: best = min(best, d[i - W - 1] + b)
                if col < W - 1: best = min(best, d[i - W + 1] + b)
            d[i] = best
    for r in range(H - 1, -1, -1):
        for col in range(W - 1, -1, -1):
            i = r * W + col
            if d[i] == 0.0:
                continue
            best = d[i]
            if col < W - 1: best = min(best, d[i + 1] + a)
            if r < H - 1:
                best = min(best, d[i + W] + a)
                if col < W - 1: best = min(best, d[i + W + 1] + b)
                if col > 0: best = min(best, d[i + W - 1] + b)
            d[i] = best
    return d


def local_width(g, dt, i):
    rc = int(HALF_R / g.cell)
    c0, r0 = i % g.w, i // g.w
    best = 0.0
    for dr in range(-rc, rc + 1):
        r = r0 + dr
        if not 0 <= r < g.h:
            continue
        for dc in range(-rc, rc + 1):
            c = c0 + dc
            if 0 <= c < g.w and dc * dc + dr * dr <= rc * rc:
                v = dt[r * g.w + c]
                if v > best:
                    best = v
    return min(MAX_W, 2 * best)


def png(path, w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb[(h - 1 - r) * w * 3:(h - r) * w * 3]) for r in range(h))  # north up
    def chunk(t, data):
        return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data) & 0xFFFFFFFF)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def ramp(t):
    """0..1 -> yellow..red..magenta (readable over grey)."""
    t = max(0.0, min(1.0, t))
    stops = [(0.0, (255, 230, 80)), (0.5, (240, 60, 30)), (1.0, (170, 0, 170))]
    for (ta, ca), (tb, cb) in zip(stops, stops[1:]):
        if t <= tb:
            u = (t - ta) / (tb - ta)
            return tuple(round(ca[k] + u * (cb[k] - ca[k])) for k in range(3))
    return stops[-1][1]


def nearest_feature(d, x, y):
    best = (1e18, "")
    for o in d.get("openings", []):
        if o["status"] != "open":
            continue
        for px, py in o["line"]:
            best = min(best, (math.dist((x, y), (px, py)), f"opening {o['id']} ({o['kind']})"))
    if best[0] > 25:
        for p in d["places"]:
            if p["cat"] in ("staff",):
                continue
            best = min(best, (math.dist((x, y), (p["x"], p["y"])), f"{p['name']} ({p['id']})"))
    return best[1], round(best[0])


def line_cells(g, line):
    """Grid cells within one cell of a polyline."""
    cells = set()
    for (xa, ya), (xb, yb) in zip(line, line[1:] or line):
        n = max(1, int(math.dist((xa, ya), (xb, yb)) / g.cell) * 2)
        for k in range(n + 1):
            x, y = xa + (xb - xa) * k / n, ya + (yb - ya) * k / n
            for dx in (-g.cell, 0, g.cell):
                for dy in (-g.cell, 0, g.cell):
                    i = g.idx(x + dx, y + dy)
                    if i >= 0:
                        cells.add(i)
    return cells


def opening_flows(d, g, routes, people):
    """People on every route that passes through each opening (summed over routes, not max per cell).
    An enclosure gap only counts for routes that actually enter the enclosure (a route walking along the
    outside of the Arena wall touches the gap's cells without going through it)."""
    out = []
    for r in routes:
        r["enters_enclosure"] = any(g.enclosure[j] for j in r["path"])
    for o in d.get("openings", []):
        cells = line_cells(g, o["line"])
        f = sum(r["people"] for r in routes if not cells.isdisjoint(r["path"])
                and (o["kind"] != "enclosure-gap" or r["enters_enclosure"]))
        if f > 0:
            out.append({"opening": o["id"], "kind": o["kind"], "status": o["status"], "people": round(f),
                        "share": round(f / people, 2), "minutes_per_10m_width": round(f / (10 * FLOW_PMM), 1)})
    return sorted(out, key=lambda r: -r["people"])


def connector_flows(d, g, routes, people, ids=None):
    """People on routes using an unverified approach feature (e.g. connector-camping-parcare)."""
    out = []
    for a in d.get("approach", []):
        if (a["id"] not in ids if ids is not None else a.get("status") != "unverified") or not a.get("line"):
            continue
        cells = line_cells(g, a["line"])
        on = [r for r in routes if len(cells.intersection(r["path"])) >= 3]
        f = sum(r["people"] for r in on)
        out.append({"feature": a["id"], "width_m": a.get("width"), "people": round(f), "share": round(f / people, 2),
                    "minutes_per_10m_width": round(f / (10 * FLOW_PMM), 1),
                    "minutes_at_its_width": round(f / (max(a.get("width") or 1, 1) * FLOW_PMM), 1),
                    "routes": sorted({f"{r['from']}->{r['to']}" for r in on})})
    return out


LIDL_GAP = "open-unverified-osm-1539057623-6"  # the east service-road gap by the Lidl store; no source says if it is public

VARIANTS = {  # tag -> (label, which unverified features are opened)
    "": ("open features only (map default)", set()),
    "-connectors-open": ("only connector-camping-parcare open", {"connectors"}),
    "-lidl-gap-open": ("only the Lidl gap (osm-1539057623-6) open", {"lidl"}),
    "-unverified-open": ("all unverified gaps and connectors open", {"all"}),
}


def run(ed, tag_variant=""):
    """Variants: the map default, only the unverified approach connectors, only the Lidl gap, or everything unverified."""
    vlabel, opened = VARIANTS[tag_variant]
    d = load(ed)
    unv_ids = {a['id'] for a in d.get('approach', []) if a.get('status') == 'unverified'}
    unverified = "all" in opened
    connectors_only = "connectors" in opened
    if connectors_only:
        if not any(a.get("status") == "unverified" for a in d.get("approach", [])):
            return
        d["approach"] = [dict(a, status="open") if a.get("status") == "unverified" else a for a in d["approach"]]
        g = walkgrid.build(d, d["gridCheck"]["cell"])
    elif "lidl" in opened:
        if not any(o["id"] == LIDL_GAP for o in d.get("openings", [])):
            return
        d["openings"] = [dict(o, status="open") if o["id"] == LIDL_GAP else o for o in d["openings"]]
        g = walkgrid.build(d, d["gridCheck"]["cell"])
    elif unverified:
        g = walkgrid.build(d, d["gridCheck"]["cell"], include_unverified=True)
    else:
        g = grid_for(d)
    gc = closed_copy(d, g)  # no through-routes across the Arena / Beer Garden (see walkgraph.py)
    P = {p["id"]: p for p in d["places"]}
    A = ASSUMPTIONS[ed]
    t0 = time.time()
    src_cells = {s: point(g, P[s])[0] for s in A["sources"]}
    flow = [0.0] * (g.w * g.h)  # people passing each cell
    routes = []
    for label, (pid, share) in A["dests"].items():
        t = point(g, P[pid])[0]
        fs = {}  # one distance field per destination (and grid variant); sources walk downhill on it
        for s, ss in A["sources"].items():
            ins = in_enclosure(d, g.xy(src_cells[s]))
            if ins not in fs:
                fs[ins] = field(g if ins else gc, t)
            f = fs[ins]
            n = A["people"] * ss * share
            i = src_cells[s]
            if math.isinf(f[i]):
                print(f"  {ed}: {s} cannot reach {label}")
                continue
            path = path_down(g if ins else gc, f, i)
            for j in path:
                flow[j] += n
            routes.append({"from": s, "to": label, "people": round(n), "metres": round(f[i]), "path": path})
    T_ROUTES = time.time() - t0
    print(f"{ed} [{vlabel}]: {len(routes)} routes; "
          + ", ".join(f"{r['from']}->{r['to']} {r['metres']} m" for r in routes if r['from'] == next(iter(A['sources']))))
    dt = clearance(g)
    on_route = [i for i, f in enumerate(flow) if f > 0]
    width = {i: local_width(g, dt, i) for i in on_route}
    load_pm = {i: flow[i] / max(g.cell, width[i]) for i in on_route}  # people per metre of width

    # bottlenecks: per route, the narrowest stretch; merged across routes by location
    spots = {}
    for r in routes:
        i = min(r["path"], key=lambda j: (width[j], -flow[j]))
        key = (round(g.xy(i)[0] / 20), round(g.xy(i)[1] / 20))
        spots.setdefault(key, i)
    table = []
    for i in spots.values():
        x, y = g.xy(i)
        name, off = nearest_feature(d, x, y)
        people = flow[i]
        table.append({"x": round(x), "y": round(y), "near": name, "near_m": off,
                      "width_m": round(width[i], 1), "width_src": "opening stroke (not measured)" if off <= 8 and name.startswith("opening") else "geometry",
                      "people": round(people), "share": round(people / A["people"], 2)})
    table.sort(key=lambda r: -r["people"])
    openings = opening_flows(d, g, routes, A["people"])
    connectors = connector_flows(d, g, routes, A["people"], unv_ids)

    # image: the venue + 120 m, north up, 2x; line width and colour scale with people on the route
    per = d["site"]["perimeter"]
    m = 120
    x0, x1 = min(p[0] for p in per) - m, max(p[0] for p in per) + m
    y0, y1 = min(p[1] for p in per) - m, max(p[1] for p in per) + m
    c0, c1 = max(0, int((x0 - g.x0) / g.cell)), min(g.w - 1, int((x1 - g.x0) / g.cell))
    r0, r1 = max(0, int((y0 - g.y0) / g.cell)), min(g.h - 1, int((y1 - g.y0) / g.cell))
    cw, ch = c1 - c0 + 1, r1 - r0 + 1
    base = {walkgrid.WALK: (232, 232, 236), walkgrid.BLOCK: (55, 55, 66), walkgrid.UNKNOWN: (250, 250, 250)}
    img = [[base[g.cells[r * g.w + c]] for c in range(c0, c1 + 1)] for r in range(r0, r1 + 1)]
    fmax = max(flow) or 1.0
    for i in sorted(on_route, key=lambda j: flow[j]):  # biggest flows drawn last, on top
        c, r = i % g.w - c0, i // g.w - r0
        if not (0 <= c < cw and 0 <= r < ch):
            continue
        u = flow[i] / fmax
        rad = 1 + round(3 * math.sqrt(u))
        col = ramp(math.sqrt(u))
        for dr in range(-rad, rad + 1):
            for dc in range(-rad, rad + 1):
                if dr * dr + dc * dc <= rad * rad and 0 <= r + dr < ch and 0 <= c + dc < cw:
                    img[r + dr][c + dc] = col
    for o in d.get("openings", []):  # openings: open = green dot, closed (unverified) = hollow grey
        ox, oy = o["line"][len(o["line"]) // 2]
        c, r = int((ox - g.x0) / g.cell) - c0, int((oy - g.y0) / g.cell) - r0
        ok = o["status"] == "open" or unverified
        for dr in range(-4, 5):
            for dc in range(-4, 5):
                q = dr * dr + dc * dc
                if (q <= 16 if ok else 9 <= q <= 16) and 0 <= r + dr < ch and 0 <= c + dc < cw:
                    img[r + dr][c + dc] = (20, 150, 60) if ok else (120, 120, 120)
    S = 2
    crop = bytearray()
    for row in img:
        line = b"".join(bytes(px) * S for px in row)
        crop += line * S
    crop = bytes(crop)
    cw, ch = cw * S, ch * S
    # png() flips rows (row 0 = south); our img rows are already south-first
    tag = f"{ed}{tag_variant}"
    png(OUT / f"flow-{tag}.png", cw, ch, crop)
    out = {"generated_by": "algorithms/prototypes/flowmap.py", "edition": ed,
           "assumptions": {k: v for k, v in A.items()}, "flow_p_per_m_per_min": FLOW_PMM,
           "variant": vlabel,
           "image": f"flow-{tag}.png", "image_bounds_m": [g.x0 + c0 * g.cell, g.y0 + r0 * g.cell,
                                                          g.x0 + (c1 + 1) * g.cell, g.y0 + (r1 + 1) * g.cell],
           "image_legend": "grey = walkable, dark = blocked/walls; route width and colour (yellow -> red -> purple) scale with people on it; green dot = open opening, grey ring = closed (unverified) opening; north up",
           "routes": [{k: v for k, v in r.items() if k != "path"} for r in routes],
           "openings": openings, "unverified_connectors": connectors, "narrowest_per_route": table}
    (OUT / f"flow-{tag}.json").write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding="utf8")
    print(f"  time: {T_ROUTES:.1f} s fields + downhill routes, {time.time() - t0:.1f} s total")
    print(f"  wrote flow-{tag}.png ({cw}x{ch}) and flow-{tag}.json")
    for r in openings:
        print(f"   {r['people']:7d} people ({r['share']:.0%})  {r['minutes_per_10m_width']:5.1f} min per 10 m  {r['opening']} [{r['status']}]")
    for r in connectors:
        print(f"   connector {r['feature']} ({r['width_m']} m wide): {r['people']} people ({r['share']:.0%}), "
              f"{r['minutes_at_its_width']} min at its width")
    for r in table[:6]:
        print(f"   narrowest: {r['width_m']:5.1f} m ({r['width_src']})  {r['people']:7d} people  {r['near']} (+{r['near_m']} m)")


if __name__ == "__main__":
    for ed in sys.argv[1:] or ["beach-please", "nibiru"]:
        for v in VARIANTS:
            run(ed, v)

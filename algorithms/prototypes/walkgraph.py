"""Walking-distance spike over the real NIBIRU / Beach, Please! venue geometry.

Pure stdlib (no numpy). Rasterises nibiru-data/venue-geometry.geojson (same ground for both
editions; the Beach, Please! Main Stage crowd is a fixed SW-lawn anchor) onto a
metre grid, marks what a pedestrian can stand on, and runs 8-connected Dijkstra
from each point of interest. Output: algorithms/data/walk-matrix.json
(metres + minutes between POIs) plus a coverage report on stdout.

Run from the repo root:
    python -I -X utf8 algorithms/prototypes/walkgraph.py [cell_m]

Assumptions (see algorithms/03-routing.md):
- Surfaces alee, piațetă, beton, terasă, nisip, iarbă are walkable. 'sine' (rail) is not.
- Buildings block, except large open-floor venues (arena, camping, parking...)
  which are walkable floor.
- A POI is reached at the walkable cell nearest to its polygon centroid
  (a stand-in for the real entrance, which the data does not have).
- Cells covered by no feature are NOT walkable unless --fill-gaps is given,
  in which case they cost GAP_PENALTY x (unmapped ground: maybe walkable).
"""
import heapq
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
GEO = ROOT / "nibiru-data" / "venue-geometry.geojson"  # partner-owned copy of the official geometry
OUT = ROOT / "algorithms" / "data" / "walk-matrix.json"
APP_ENTITIES = ROOT / "src" / "data" / "entities.json"          # the 11 entities the demo app uses
OUT_APP = ROOT / "algorithms" / "data" / "entity-walk.json"

LAT0, LON0 = 43.964672, 28.643956  # same origin as map/web/core/project.js
MY = 111_320.0
MX = 111_320.0 * math.cos(math.radians(LAT0))

WALKABLE_SURFACES = {"alee", "piațetă", "beton", "terasă", "nisip", "iarbă"}
OPEN_FLOOR = {"Nibiru Arena", "Camping", "Parking 1", "Parking 2", "Bus Stop",
              "Beer Garden", "Hype Play", "Parc de distracții", "Mina Square",
              "Ultra VIP", "Energy Games Roller Rink", "Basketball Court"}
GAP_PENALTY = 2.0
MAIN_STAGE_CROWD_XY = (-179.0, 15.0)  # see app_entity_matrix
WALK_SPEED_MS = 1.0  # festival crowd, not free-flow 1.34 m/s; see 03-routing.md

POIS = ["Poarta Acces 1", "Poarta Acces 2", "Nibiru Arena", "Center Stage", "Scena 01",
        "Scena 02", "Beer Garden", "The Fool", "Hype Play", "Ferris Wheel",
        "Nibiru Space Theater", "Energy Games Roller Rink", "Basketball Court", "LIDL",
        "Cort Medical", "Medical", "WC", "WC 1", "BAR 01", "BAR 05", "BAR 09", "BAR 12",
        "BAR 16 · VIP", "Ursus Beer Station", "Camping", "Bus Stop", "Parking 1"]


def proj(lon, lat):
    return (lon - LON0) * MX, (lat - LAT0) * MY


def ring_xy(geom):
    return [proj(c[0], c[1]) for c in geom["coordinates"][0]]


def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2


def centroid(pts):
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


class Grid:
    def __init__(self, x0, y0, x1, y1, cell):
        self.cell, self.x0, self.y0 = cell, x0, y0
        self.w = int((x1 - x0) / cell) + 1
        self.h = int((y1 - y0) / cell) + 1
        # 0 unknown, 1 walkable, 2 blocked, 3 open floor
        self.v = bytearray(self.w * self.h)

    def fill_polygon(self, pts, value, only_if=None):
        """Scanline fill at cell centres."""
        ys = [p[1] for p in pts]
        r0 = max(0, int((min(ys) - self.y0) / self.cell))
        r1 = min(self.h - 1, int((max(ys) - self.y0) / self.cell) + 1)
        n = len(pts)
        for r in range(r0, r1 + 1):
            yc = self.y0 + (r + 0.5) * self.cell
            xs = []
            for i in range(n):
                (xa, ya), (xb, yb) = pts[i - 1], pts[i]
                if (ya <= yc < yb) or (yb <= yc < ya):
                    xs.append(xa + (yc - ya) * (xb - xa) / (yb - ya))
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                c0 = max(0, int((xs[k] - self.x0) / self.cell - 0.5) + 1)
                c1 = min(self.w - 1, int((xs[k + 1] - self.x0) / self.cell - 0.5))
                base = r * self.w
                for c in range(c0, c1 + 1):
                    if only_if is None or self.v[base + c] in only_if:
                        self.v[base + c] = value

    def idx(self, x, y):
        c = int((x - self.x0) / self.cell)
        r = int((y - self.y0) / self.cell)
        return r * self.w + c if 0 <= c < self.w and 0 <= r < self.h else None

    def xy(self, i):
        r, c = divmod(i, self.w)
        return self.x0 + (c + 0.5) * self.cell, self.y0 + (r + 0.5) * self.cell


def cost_of(v, fill_gaps):
    if v in (1, 3):
        return 1.0
    if v == 0 and fill_gaps:
        return GAP_PENALTY
    return None


MAIN = None  # cells of the largest connected walkable component (set in main)


def nearest_walkable(grid, i, fill_gaps, max_r=60):
    ok = (lambda j: j in MAIN) if MAIN is not None else (lambda j: grid.v[j] in (1, 3))
    if ok(i):
        return i
    r0, c0 = divmod(i, grid.w)
    for rad in range(1, max_r):
        best = None
        for dr in range(-rad, rad + 1):
            for dc in (-rad, rad) if abs(dr) != rad else range(-rad, rad + 1):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < grid.h and 0 <= c < grid.w:
                    j = r * grid.w + c
                    if ok(j):
                        d = dr * dr + dc * dc
                        if best is None or d < best[0]:
                            best = (d, j)
        if best:
            return best[1]
    return None


def dijkstra(grid, src, fill_gaps):
    w, h, cell = grid.w, grid.h, grid.cell
    dist = {src: 0.0}
    pq = [(0.0, src)]
    steps = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1),
             (-1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (1, 1, math.sqrt(2))]
    while pq:
        d, i = heapq.heappop(pq)
        if d > dist.get(i, math.inf):
            continue
        r, c = divmod(i, w)
        ci = cost_of(grid.v[i], fill_gaps)
        for dr, dc, ln in steps:
            rr, cc = r + dr, c + dc
            if not (0 <= rr < h and 0 <= cc < w):
                continue
            j = rr * w + cc
            cj = cost_of(grid.v[j], fill_gaps)
            if cj is None:
                continue
            if dr and dc:  # no corner cutting through blocked cells
                if cost_of(grid.v[r * w + cc], fill_gaps) is None or cost_of(grid.v[rr * w + c], fill_gaps) is None:
                    continue
            nd = d + ln * cell * (ci + cj) / 2
            if nd < dist.get(j, math.inf):
                dist[j] = nd
                heapq.heappush(pq, (nd, j))
    return dist


def main():
    cell = float(sys.argv[1]) if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else 3.0
    fill_gaps = "--fill-gaps" in sys.argv
    feats = json.loads(GEO.read_text(encoding="utf8"))["features"]
    polys = [(f, ring_xy(f["geometry"])) for f in feats if f["geometry"]["type"] == "Polygon"]
    xs = [p[0] for _, pts in polys for p in pts]
    ys = [p[1] for _, pts in polys for p in pts]
    grid = Grid(min(xs) - 10, min(ys) - 10, max(xs) + 10, max(ys) + 10, cell)

    # surfaces first, then buildings on top
    for f, pts in polys:
        p = f["properties"]
        if p["kind"] == "surface":
            grid.fill_polygon(pts, 1 if p["type"] in WALKABLE_SURFACES else 2)
    buildings = {}
    for f, pts in polys:
        p = f["properties"]
        if p["kind"] != "building":
            continue
        is_floor = p["name"] in OPEN_FLOOR
        grid.fill_polygon(pts, 3 if is_floor else 2)
        buildings.setdefault(p["name"], (pts, area(pts)))

    counts = [grid.v.count(k) for k in range(4)]
    m2 = cell * cell
    print(f"grid {grid.w}x{grid.h} @ {cell} m, fill_gaps={fill_gaps}")
    print(f"  unknown {counts[0]*m2/1e4:.1f} ha | walkable {counts[1]*m2/1e4:.1f} ha | "
          f"blocked {counts[2]*m2/1e4:.1f} ha | open floor {counts[3]*m2/1e4:.1f} ha")

    # largest connected component: snap POIs onto it so none lands in an isolated pocket
    global MAIN
    seen, best = set(), set()
    for start in range(len(grid.v)):
        if grid.v[start] not in (1, 3) or start in seen:
            continue
        comp = dijkstra(grid, start, False).keys()
        seen.update(comp)
        if len(comp) > len(best):
            best = set(comp)
    MAIN = best
    print(f"  main walkable component {len(best)*m2/1e4:.1f} ha")

    nodes = {}
    for name in POIS:
        if name not in buildings:
            print("  missing POI", name)
            continue
        pts, a = buildings[name]
        cx, cy = centroid(pts)
        i = grid.idx(cx, cy)
        j = nearest_walkable(grid, i, fill_gaps) if i is not None else None
        if j is None:
            print("  POI not reachable from any walkable cell:", name)
            continue
        nodes[name] = {"cell": j, "x": round(cx, 1), "y": round(cy, 1), "area_m2": round(a)}

    names = list(nodes)
    matrix = {}
    unreachable = 0
    for a in names:
        dist = dijkstra(grid, nodes[a]["cell"], fill_gaps)
        row = {}
        for b in names:
            d = dist.get(nodes[b]["cell"])
            row[b] = None if d is None else round(d)
            unreachable += d is None
        matrix[a] = row
    print(f"  {len(names)} POIs, {unreachable} unreachable ordered pairs of {len(names)**2}")
    comps = []
    for a in names:
        for comp in comps:
            if matrix[a][comp[0]] is not None:
                comp.append(a)
                break
        else:
            comps.append([a])
    if len(comps) > 1:
        for comp in comps:
            print("   component:", ", ".join(comp))

    # straight-line vs walked ratio = detour factor; sanity check of the graph
    ratios = []
    for a in names:
        for b in names:
            d = matrix[a][b]
            e = math.dist((nodes[a]["x"], nodes[a]["y"]), (nodes[b]["x"], nodes[b]["y"]))
            if d and e > 50:
                ratios.append(d / e)
    if ratios:
        ratios.sort()
        print(f"  detour factor walked/straight: median {ratios[len(ratios)//2]:.2f}, "
              f"p90 {ratios[int(len(ratios)*0.9)]:.2f}, max {ratios[-1]:.2f}")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "generated_by": "algorithms/prototypes/walkgraph.py",
        "cell_m": cell, "fill_gaps": fill_gaps, "walk_speed_m_s": WALK_SPEED_MS,
        "origin": {"lat": LAT0, "lon": LON0},
        "nodes": {k: {kk: vv for kk, vv in v.items() if kk != "cell"} for k, v in nodes.items()},
        "metres": matrix,
        "minutes": {a: {b: (None if d is None else round(d / WALK_SPEED_MS / 60, 1)) for b, d in row.items()}
                    for a, row in matrix.items()},
    }, ensure_ascii=False, indent=1), encoding="utf8")
    print("  wrote", OUT.relative_to(ROOT))
    app_entity_matrix(grid, fill_gaps)


def app_entity_matrix(grid, fill_gaps):
    """Walk minutes between the app's entities (src/data/entities.json), keyed by entity id.
    Each entity is snapped from its lat/lng to the nearest walkable cell."""
    entities = json.loads(APP_ENTITIES.read_text(encoding="utf8"))["entities"]
    pts = [(z["id"], proj(z["lng"], z["lat"])) for z in entities]
    # Beach, Please! Main Stage is not an app entity. The old 2026 layout file (since replaced by
    # map/data/built/beach-please.json, place bp-main-stage)
    # puts the stage on the SW lawn at map (x=-232, z=86) facing NNE; its crowd fills the
    # Golden Circle (-202, 11) and GA lawn (-156, -42). Leavers start from the crowd, so
    # anchor midway: map (-179, -15). Map +z is south; this file's y is north -> y = -z.
    pts.append(("main-stage", MAIN_STAGE_CROWD_XY))
    cells = {}
    for zid, (x, y) in pts:
        i = grid.idx(x, y)
        j = nearest_walkable(grid, i, fill_gaps) if i is not None else None
        if j is None:
            print("  app entity not on the walkable grid:", zid)
            continue
        if i != j:
            print(f"  {zid}: snapped {math.dist(grid.xy(i), grid.xy(j)):.0f} m to the walkable network")
        cells[zid] = j
    out = {}
    for a, ca in cells.items():
        dist = dijkstra(grid, ca, fill_gaps)
        out[a] = {b: (None if dist.get(cb) is None else round(dist[cb])) for b, cb in cells.items()}
    OUT_APP.write_text(json.dumps({
        "generated_by": "algorithms/prototypes/walkgraph.py",
        "source": "nibiru-data/venue-geometry.geojson + src/data/entities.json",
        "walk_speed_m_s": WALK_SPEED_MS,
        "metres": out,
        "minutes": {a: {b: (None if d is None else round(d / WALK_SPEED_MS / 60, 2)) for b, d in row.items()}
                    for a, row in out.items()},
    }, indent=1), encoding="utf8")
    print("  wrote", OUT_APP.relative_to(ROOT), f"({len(cells)} app entities)")


if __name__ == "__main__":
    main()

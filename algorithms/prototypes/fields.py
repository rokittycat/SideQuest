"""Distance fields on the map's walk grid (map/tools/walkgrid.py), shared by walkgraph, flowmap and tests.

- `field(g, src, targets)`: Dijkstra from one cell into an array('f') of metres (inf =
  unreachable). Neighbours follow walkgrid.astar: 8-connected, no corner cutting. With
  `targets`, it stops as soon as all of them are settled (matrix rows).
- `descend(g, f, i)`: the downhill neighbour. An agent at cell i heading for the field's
  source steps to it: O(1) per agent per tick, no per-agent searches. Following it from any
  reachable cell traces a shortest path.
- `closed_copy(d, g)`: the grid with every enclosure cell blocked, from the map's own mask
  (walkgrid `g.enclosure`, the rule core/astar.js uses). A route may use the Arena or Beer Garden
  only if it starts or ends inside.
- `grid_key(d)`: the cache key, which is the edition's gridCheck plus the code version.
"""
import hashlib
import heapq
import json
import math
import sys
from array import array
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "map" / "tools"))
import walkgrid  # noqa: E402

VERSION = 6  # bump when routing rules change, to invalidate caches
WALK = walkgrid.WALK
SQ2 = math.sqrt(2)
INF = float("inf")


def load(ed):
    return json.loads((ROOT / "map" / "data" / "built" / f"{ed}.json").read_text(encoding="utf8"))


def grid_for(d):
    g = walkgrid.build(d, d["gridCheck"]["cell"])
    c = d["gridCheck"]
    got = (g.w, g.h, g.cells.count(WALK), g.cells.count(walkgrid.BLOCK))
    want = (c["w"], c["h"], c["walk"], c["block"])
    if got != want:
        sys.exit(f"{d['edition']}: raster {got} != gridCheck {want}; map/tools/walkgrid.py changed?")
    return g


def grid_key(d, extra=""):
    return hashlib.sha1(json.dumps([VERSION, d["gridCheck"], extra], sort_keys=True).encode()).hexdigest()[:16]


# ------------------------------------------------------------------ enclosures

def enclosures(d):
    B = {b["id"]: b for b in d["buildings"]}
    return [(br["id"], B[br["building"]]["poly"]) for br in d.get("barriers", [])
            if br["kind"] == "enclosure" and br.get("building") in B]


def inside(pt, poly):
    x, y = pt
    c = False
    for i in range(len(poly)):
        (xa, ya), (xb, yb) = poly[i - 1], poly[i]
        if (ya > y) != (yb > y) and x < xa + (y - ya) * (xb - xa) / (yb - ya):
            c = not c
    return c


def in_enclosure(d, pt):
    return any(inside(pt, poly) for _, poly in enclosures(d))


def closed_copy(d, g):
    h = walkgrid.Grid.__new__(walkgrid.Grid)
    h.__dict__.update(g.__dict__)
    h.cells = bytearray(g.cells)
    for i, k in enumerate(g.enclosure):
        if k:
            h.cells[i] = walkgrid.BLOCK
    return h


# ------------------------------------------------------------------ points

def point(g, p, log=None):
    """Where a walker reaches place p: stages at crowdX/Y, else entry, else x, y (map/docs/data-format.md).
    The map guarantees these are walkable; a stage crowd point that is not is snapped to the nearest
    walkable cell and reported (it happened once: bp-main-stage, 1.7 m inside the Golden Circle)."""
    if p.get("crowdX") is not None:
        xy, how = (p["crowdX"], p["crowdY"]), "crowd"
    elif p.get("entry"):
        xy, how = tuple(p["entry"]), "entry"
    else:
        xy, how = (p["x"], p["y"]), "xy"
    i = g.idx(*xy)
    if i >= 0 and g.cells[i] == WALK:
        return i, how, 0.0
    j = walkgrid.nearest_walkable(g, *xy, max_r=10)
    snap = math.dist(xy, g.xy(j)) if j >= 0 else INF
    if log is not None:
        log.append(f"{p['id']}: {how} point {tuple(round(v, 1) for v in xy)} is not walkable; snapped {snap:.1f} m")
    return j, how + "+snapped", snap


# ------------------------------------------------------------------ search

def field(g, src, targets=None):
    """Metres from cell src to every cell (array('f'), inf = unreachable). Stops early when all
    `targets` (iterable of cells) are settled."""
    W, H, cells, cell = g.w, g.h, g.cells, g.cell
    dist = array("f", [INF]) * (W * H)
    done = bytearray(W * H)
    left = set(targets) if targets is not None else None
    dist[src] = 0.0
    pq = [(0.0, src)]
    pop, push = heapq.heappop, heapq.heappush
    a, b = cell, cell * SQ2
    while pq:
        d, i = pop(pq)
        if done[i]:
            continue
        done[i] = 1
        if left is not None:
            left.discard(i)
            if not left:
                break
        r, c = divmod(i, W)
        n_ok, s_ok, w_ok, e_ok = r + 1 < H, r > 0, c > 0, c + 1 < W
        # orthogonal
        E = i + 1 if e_ok and cells[i + 1] == WALK else -1
        Wc = i - 1 if w_ok and cells[i - 1] == WALK else -1
        N = i + W if n_ok and cells[i + W] == WALK else -1
        S = i - W if s_ok and cells[i - W] == WALK else -1
        for j in (E, Wc, N, S):
            if j >= 0 and not done[j]:
                nd = d + a
                if nd < dist[j]:
                    dist[j] = nd
                    push(pq, (nd, j))
        # diagonals: both orthogonal neighbours must be walkable (no corner cutting)
        for j, p1, p2 in ((i + W + 1, N, E), (i + W - 1, N, Wc), (i - W + 1, S, E), (i - W - 1, S, Wc)):
            if p1 >= 0 and p2 >= 0 and cells[j] == WALK and not done[j]:
                nd = d + b
                if nd < dist[j]:
                    dist[j] = nd
                    push(pq, (nd, j))
    return dist


def neighbours(g, i):
    W, H, cells = g.w, g.h, g.cells
    r, c = divmod(i, W)
    E = i + 1 if c + 1 < W and cells[i + 1] == WALK else -1
    Wc = i - 1 if c > 0 and cells[i - 1] == WALK else -1
    N = i + W if r + 1 < H and cells[i + W] == WALK else -1
    S = i - W if r > 0 and cells[i - W] == WALK else -1
    out = [(j, g.cell) for j in (E, Wc, N, S) if j >= 0]
    for j, p1, p2 in ((i + W + 1, N, E), (i + W - 1, N, Wc), (i - W + 1, S, E), (i - W - 1, S, Wc)):
        if p1 >= 0 and p2 >= 0 and cells[j] == WALK:
            out.append((j, g.cell * SQ2))
    return out


def descend(g, f, i):
    """Next cell downhill on field f (the neighbour j minimising f[j] + step). -1 at the source or if stuck."""
    best, bv, fi = -1, INF, f[i]
    for j, step in neighbours(g, i):
        if f[j] < fi:
            v = f[j] + step
            if v < bv:
                best, bv = j, v
    return best


def path_down(g, f, i, limit=100_000):
    out = [i]
    while f[i] > 0 and len(out) < limit:
        i = descend(g, f, i)
        if i < 0:
            break
        out.append(i)
    return out

"""Walk grid: the reference implementation of map/web/core/walkgrid.js (same rules, same order).

Cell values: 0 unknown (not walkable), 1 walkable, 2 blocked.
Fill order, later wins:
  1. approach corridors (OSM streets/paths outside and between NIBIRU features), each `width` metres wide
  2. ground surfaces (walkable by type)            3. walk zones (e.g. BP audience)
  4. buildings: open floors walkable first, then closed buildings blocked 5. block zones (e.g. BP VIP platform)
  6. barriers (perimeter fence, enclosure walls, railway), stroked so diagonals cannot slip through
  7. openings with status "open" (gates, gaps, level crossings), stroked walkable with one cell of padding

`surface` keeps the ground type per cell ('' if none) so callers can tell paved paths from lawn.
"""
import heapq
import math

UNKNOWN, WALK, BLOCK = 0, 1, 2
PAVED = {"alee", "piațetă", "beton", "terasă"}


class Grid:
    def __init__(self, bounds, cell):
        bx0, by0, bx1, by1 = bounds
        self.cell = cell
        self.x0, self.y0 = math.floor(bx0), math.floor(by0)
        self.w = math.ceil((bx1 - self.x0) / cell) + 1
        self.h = math.ceil((by1 - self.y0) / cell) + 1
        self.cells = bytearray(self.w * self.h)
        self.surface = [""] * (self.w * self.h)

    def idx(self, x, y):
        c, r = math.floor((x - self.x0) / self.cell), math.floor((y - self.y0) / self.cell)
        return r * self.w + c if 0 <= c < self.w and 0 <= r < self.h else -1

    def xy(self, i):
        return self.x0 + (i % self.w + 0.5) * self.cell, self.y0 + (i // self.w + 0.5) * self.cell

    def at(self, x, y):
        i = self.idx(x, y)
        return self.cells[i] if i >= 0 else UNKNOWN

    def walkable(self, x, y):
        return self.at(x, y) == WALK

    def surface_at(self, x, y):
        i = self.idx(x, y)
        return self.surface[i] if i >= 0 else ""

    # ------------------------------------------------------------ raster ops
    def fill_poly(self, pts, v, surface=None):
        ys = [p[1] for p in pts]
        r0 = max(0, math.floor((min(ys) - self.y0) / self.cell))
        r1 = min(self.h - 1, math.ceil((max(ys) - self.y0) / self.cell))
        n = len(pts)
        for r in range(r0, r1 + 1):
            yc = self.y0 + (r + 0.5) * self.cell
            xs = []
            for i in range(n):
                xa, ya = pts[i - 1]
                xb, yb = pts[i]
                if (ya <= yc < yb) or (yb <= yc < ya):
                    xs.append(xa + (yc - ya) * (xb - xa) / (yb - ya))
            xs.sort()
            for k in range(0, len(xs) - 1, 2):
                c0 = max(0, math.ceil((xs[k] - self.x0) / self.cell - 0.5))
                c1 = min(self.w - 1, math.floor((xs[k + 1] - self.x0) / self.cell - 0.5))
                if c1 < c0:
                    continue
                a, b = r * self.w + c0, r * self.w + c1 + 1
                self.cells[a:b] = bytes([v]) * (b - a)
                if surface is not None:
                    self.surface[a:b] = [surface] * (b - a)

    def stroke(self, line, v, pad=0, width=0.0):
        """Mark cells along a polyline. width > 0 paints a corridor of that many metres."""
        rad = width / 2
        for i in range(1, len(line)):
            (xa, ya), (xb, yb) = line[i - 1], line[i]
            L = math.hypot(xb - xa, yb - ya)
            n = math.ceil(L / (self.cell / 3)) + 1
            nx, ny = ((-(yb - ya) / L, (xb - xa) / L) if L else (0.0, 0.0))
            offs = [0.0] if rad <= 0 else [k * self.cell / 2 for k in range(-math.ceil(2 * rad / self.cell), math.ceil(2 * rad / self.cell) + 1)]
            for s in range(n + 1):
                x, y = xa + (xb - xa) * s / n, ya + (yb - ya) * s / n
                for o in offs:
                    if abs(o) > rad + 1e-9:
                        continue
                    px, py = x + nx * o, y + ny * o
                    for dx in range(-pad, pad + 1):
                        for dy in range(-pad, pad + 1):
                            j = self.idx(px + dx * self.cell, py + dy * self.cell)
                            if j >= 0:
                                self.cells[j] = v


def build(ed, cell=2.0, include_unverified=False):
    g = Grid(ed.get("walkBounds") or ed["bounds"], cell)
    for a in ed.get("approach", []):
        if a.get("status", "open") != "open" and not include_unverified:
            continue
        if a.get("poly"):
            g.fill_poly(a["poly"], WALK)
        else:
            g.stroke(a["line"], WALK, width=a["width"])
    for s in ed["ground"]:
        g.fill_poly(s["poly"], WALK if s["walk"] else BLOCK, s["type"])
    for z in ed.get("zones", []):
        if z.get("walk"):
            g.fill_poly(z["poly"], WALK)
    # Open floors first, closed buildings after: a closed stand inside an open enclosure (BAR 16 VIP in the
    # Arena, the Ursus bars in the Beer Garden) must stay blocked whatever the list order.
    for is_open in (True, False):
        for b in ed["buildings"]:
            if b.get("sketch") or bool(b["open"]) != is_open:
                continue
            g.fill_poly(b["poly"], WALK if is_open else BLOCK)
    for z in ed.get("zones", []):
        if z.get("block"):
            g.fill_poly(z["poly"], BLOCK)
    for br in ed.get("barriers", []):
        g.stroke(br["line"], BLOCK)
    for op in ed.get("openings", []):
        if op["status"] == "open" or include_unverified:
            g.stroke(op["line"], WALK, pad=1)
    # Walled, separately ticketed areas (Arena, Beer Garden): enclosure number per cell. astar() only lets a
    # route through one if it starts or ends inside it (same rule as core/astar.js).
    g.enclosure = bytearray(g.w * g.h)
    polys = {b["id"]: b["poly"] for b in ed["buildings"]}
    k = 0
    for br in ed.get("barriers", []):
        if br.get("kind") == "enclosure" and br.get("building") in polys:
            k += 1
            mask = Grid(ed.get("walkBounds") or ed["bounds"], cell)
            mask.fill_poly(polys[br["building"]], k)
            for i, v in enumerate(mask.cells):
                if v:
                    g.enclosure[i] = v
    return g


# ---------------------------------------------------------------- search (mirrors core/astar.js)

NB = [(1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
      (1, 1, math.sqrt(2)), (1, -1, math.sqrt(2)), (-1, 1, math.sqrt(2)), (-1, -1, math.sqrt(2))]


def nearest_walkable(g, x, y, max_r=60):
    i = g.idx(x, y)
    if i >= 0 and g.cells[i] == WALK:
        return i
    c0, r0 = math.floor((x - g.x0) / g.cell), math.floor((y - g.y0) / g.cell)
    for rad in range(1, max_r + 1):
        best, bd = -1, 1e18
        for dc in range(-rad, rad + 1):
            for dr in (-rad, rad) if abs(dc) != rad else range(-rad, rad + 1):
                c, r = c0 + dc, r0 + dr
                if 0 <= c < g.w and 0 <= r < g.h and g.cells[r * g.w + c] == WALK:
                    d = dc * dc + dr * dr
                    if d < bd:
                        best, bd = r * g.w + c, d
        if best >= 0:
            return best
    return -1


def astar(g, a, b):
    """8-connected A*, no corner cutting. Returns (metres, [cell indices]) or (inf, [])."""
    s, t = nearest_walkable(g, *a), nearest_walkable(g, *b)
    if s < 0 or t < 0:
        return math.inf, []
    enc = getattr(g, "enclosure", None)
    es, et = (enc[s], enc[t]) if enc else (0, 0)
    tc, tr = t % g.w, t // g.w
    h = lambda i: math.hypot(i % g.w - tc, i // g.w - tr)
    dist = {s: 0.0}
    prev = {}
    pq = [(h(s), 0.0, s)]
    while pq:
        _, d, i = heapq.heappop(pq)
        if i == t:
            path = [i]
            while i in prev:
                i = prev[i]
                path.append(i)
            return d * g.cell, path[::-1]
        if d > dist.get(i, math.inf):
            continue
        c, r = i % g.w, i // g.w
        for dc, dr, w in NB:
            cc, rr = c + dc, r + dr
            if not (0 <= cc < g.w and 0 <= rr < g.h):
                continue
            j = rr * g.w + cc
            if g.cells[j] != WALK:
                continue
            if enc and enc[j] and enc[j] != es and enc[j] != et:
                continue
            if dc and dr and (g.cells[r * g.w + cc] != WALK or g.cells[rr * g.w + c] != WALK):
                continue
            nd = d + w
            if nd < dist.get(j, math.inf):
                dist[j] = nd
                prev[j] = i
                heapq.heappush(pq, (nd + h(j), nd, j))
    return math.inf, []

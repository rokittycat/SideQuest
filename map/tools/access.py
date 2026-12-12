"""Site access layer: how people get to, into and up to things.

Adds to an edition (both NIBIRU and Beach, Please!):
  approach   walkable corridors outside / between the venue features (OSM streets, paths, lots, camping)
  barriers   the surveyed outer fence, walled enclosures (Arena, Beer Garden), the railway
  openings   where barriers can be crossed: the two OSM "General Access" gates, level crossings,
             enclosure gaps (status "open"), and paths that cross the fence with no gate ("unverified",
             closed by default)
  site       the perimeter ring and its gates
  places[].entry   the point in front of a stand's counter / door, where a route should end

Sources: map/data/src/osm-access-raw.json (Overpass, OSM base 2026-12-12T13:50Z) and
map/data/src/osm-context.json (OSM), map/data/src/nibiru-bundle-labels.json (official facing tables).
Everything is documented in map/docs/sources-and-accuracy.md ("Access, fences and entrances").
"""
import json
import math
from pathlib import Path

import geo
import walkgrid

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "map" / "data" / "src"

WALK_BOUNDS = [-1100.0, -900.0, 700.0, 850.0]  # station, both NIBIRU car parks, camping, town, seafront
ROAD_WIDTH = {"major": 7.0, "minor": 5.0, "track": 3.0, "path": 2.5}
OSM_WIDTH = {"pedestrian": 4.0, "footway": 2.5, "path": 2.0, "steps": 2.0, "service": 4.0, "living_street": 5.0,
             "cycleway": 2.5}
GATE_GAP_M = 7.0        # width opened in the perimeter at a surveyed entrance
CROSSING_GAP_M = 5.0    # width opened in the railway barrier at a level crossing
ENTRY_OFFSET_M = 1.5    # entry point distance in front of the counter edge
STAGE_CAMERA = {"nib-189", "nib-350"}  # official camera default = audience side for these stages
PERIMETER_WAY = 1366545872
GENERAL_ACCESS = {12974139141: ("gate-general-access-parcare", "General Access · Parcare"),
                  12974139140: ("gate-general-access-faleza", "General Access · Faleza")}


def r1(v):
    return round(v, 2)


def load(name):
    return json.loads((SRC / name).read_text(encoding="utf8"))


# ---------------------------------------------------------------- geometry helpers

def seg_intersect(p1, p2, p3, p4):
    (x1, y1), (x2, y2), (x3, y3), (x4, y4) = p1, p2, p3, p4
    d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3)
    if abs(d) < 1e-12:
        return None
    t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d
    u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d
    if 0 <= t <= 1 and 0 <= u <= 1:
        return (x1 + t * (x2 - x1), y1 + t * (y2 - y1))
    return None


def crossings(line, ring, closed=True):
    pts = ring + [ring[0]] if closed else ring
    out = []
    for i in range(1, len(line)):
        for j in range(1, len(pts)):
            p = seg_intersect(line[i - 1], line[i], pts[j - 1], pts[j])
            if p:
                out.append(p)
    return out


def project_on_line(p, line):
    """Closest point on a polyline: (distance, segment index, t, point)."""
    best = (math.inf, 0, 0.0, line[0])
    for i in range(1, len(line)):
        (ax, ay), (bx, by) = line[i - 1], line[i]
        dx, dy = bx - ax, by - ay
        L2 = dx * dx + dy * dy or 1e-12
        t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2))
        q = (ax + t * dx, ay + t * dy)
        d = math.hypot(q[0] - p[0], q[1] - p[1])
        if d < best[0]:
            best = (d, i - 1, t, q)
    return best


def sub_line(line, p, half):
    """The piece of a polyline within `half` metres (along the line) of the point closest to p."""
    _, i, t, q = project_on_line(p, line)
    cum = [0.0]
    for k in range(1, len(line)):
        cum.append(cum[-1] + math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]))
    s0 = cum[i] + t * (cum[i + 1] - cum[i])
    a, b = s0 - half, s0 + half

    def at(s):
        s = max(0.0, min(cum[-1], s))
        for k in range(1, len(line)):
            if s <= cum[k] or k == len(line) - 1:
                L = cum[k] - cum[k - 1] or 1e-12
                u = (s - cum[k - 1]) / L
                return [r1(line[k - 1][0] + u * (line[k][0] - line[k - 1][0])),
                        r1(line[k - 1][1] + u * (line[k][1] - line[k - 1][1]))]
    out = [at(a)] + [[r1(x), r1(y)] for (x, y), s in zip(line, cum) if a < s < b] + [at(b)]
    return out


def closed(ring):
    return ring + [ring[0]]


# ---------------------------------------------------------------- layers

def osm_ways():
    raw = load("osm-access-raw.json")
    for e in raw["elements"]:
        if e["type"] == "way" and e.get("geometry"):
            yield e, [geo.to_local(n["lon"], n["lat"]) for n in e["geometry"] if n]


def osm_nodes():
    raw = load("osm-access-raw.json")
    for e in raw["elements"]:
        if e["type"] == "node":
            yield e, geo.to_local(e["lon"], e["lat"])


def in_bounds(line):
    x0, y0, x1, y1 = WALK_BOUNDS
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x, y in line)


def approach_layer(ctx):
    out = []
    for k, r in enumerate(ctx["roads"]):
        if r.get("area") or not in_bounds(r["line"]):
            continue
        out.append({"id": f"osm-road-{k}", "cls": r["cls"], "width": ROAD_WIDTH.get(r["cls"], 3.0),
                    "line": r["line"], "src": "osm"})
    seen = set()
    for e, line in osm_ways():
        hw = e.get("tags", {}).get("highway")
        if hw in OSM_WIDTH and in_bounds(line) and e["id"] not in seen:
            seen.add(e["id"])
            out.append({"id": f"osm-{e['id']}", "cls": hw, "width": OSM_WIDTH[hw],
                        "line": [[r1(x), r1(y)] for x, y in line], "src": "osm"})
    for kind in ("parking", "camping"):
        for p in ctx[kind]:
            out.append({"id": p["id"], "cls": kind, "poly": p["poly"], "src": "osm"})
    # Car parks and the camping have no mapped path to the street network in OSM; join each to the
    # nearest mapped street/path with a straight 3 m connector (flagged as inferred).
    lines = [a for a in out if "line" in a]
    for a in [a for a in out if a["cls"] in ("parking", "camping")]:
        best = min(((project_on_line(v, l["line"]), v, l) for v in a["poly"] for l in lines), key=lambda t: t[0][0])
        (d, _, _, q), v, l = best
        if d > 0.5:
            out.append({"id": f"connector-{a['id']}", "cls": "connector", "width": 3.0, "inferred": True,
                        "line": [[r1(v[0]), r1(v[1])], [r1(q[0]), r1(q[1])]], "src": f"inferred: joins {a['id']} "
                        f"to {l['id']} ({d:.0f} m); OSM maps no path between them"})
    # Camping -> Parcare gate. OSM maps no path; the camping only joins the network on its east side, so
    # every camper exits by Faleza. The 2025 official map shows "Access from camping" converging on the gate
    # at the railway crossing. Not confirmed for 2026, so it is closed unless include_unverified.
    camp = next((a for a in out if a["cls"] == "camping"), None)
    gate = next((xy for e, xy in osm_nodes() if e["id"] == 12974139141), None)  # General Access Parcare
    if camp and gate:
        gx, gy = gate
        tip = min(camp["poly"], key=lambda v: math.hypot(v[0] - gx, v[1] - gy))
        # End on the street network OUTSIDE the fence, at the Parcare gate, without crossing the fence.
        fence = ctx["venue"] + [ctx["venue"][0]]
        outside = [v for l in lines for v in l["line"]
                   if math.hypot(v[0] - gx, v[1] - gy) < 40 and not geo.point_in_ring(v[0], v[1], ctx["venue"])
                   and project_on_line(v, fence)[0] >= 4 and not crossings([tip, v], ctx["venue"])]
        q = min(outside, key=lambda v: math.hypot(v[0] - tip[0], v[1] - tip[1]))
        d = math.hypot(q[0] - tip[0], q[1] - tip[1])
        out.append({"id": "connector-camping-parcare", "cls": "connector", "width": 3.0, "inferred": True,
                    "status": "unverified", "line": [[r1(tip[0]), r1(tip[1])], [r1(q[0]), r1(q[1])]],
                    "src": f"unverified: camping west end to the street outside the Parcare gate ({d:.0f} m). OSM maps "
                           "no path; the 2025 official map shows camping access converging on this gate."})
    for k, p in enumerate(ctx["platforms"]):
        out.append({"id": f"osm-platform-{k}", "cls": "platform", "poly": p, "src": "osm"})
    for k, p in enumerate(ctx["beach"]):
        out.append({"id": f"osm-beach-{k}", "cls": "beach", "poly": p, "src": "osm"})
    return out


def barrier_layer(ctx, buildings):
    bars = [{"id": "site-perimeter", "kind": "perimeter", "line": closed(ctx["venue"]),
             "src": f"osm way {PERIMETER_WAY} (mapped on site 2026-07-28, edited 2026-08-21: aerial imagery, "
                    "Strava heatmap, local knowledge)"}]
    for b in buildings:
        if b.get("model") == "perimeter":
            bars.append({"id": f"enclosure-{b['id']}", "kind": "enclosure", "building": b["id"],
                         "line": closed(b["poly"]), "src": "NIBIRU official map: model 'perimeter' (walled outline)"})
    for k, line in enumerate(ctx["rail"]):
        if in_bounds(line):
            bars.append({"id": f"rail-{k}", "kind": "railway", "line": line, "src": "osm"})
    return bars


def clear_spot_on_edge(buildings, skip_id, mid, d, L, gap):
    """Centre of a `gap`-metre opening on an edge (midpoint `mid`, unit direction `d`, length L), as close
    to the middle as possible without any closed building within 1.5 m of it."""
    closed = [b["poly"] for b in buildings if not b["open"] and b["id"] != skip_id]

    def near(x, y):
        for poly in closed:
            if geo.point_in_ring(x, y, poly) or project_on_line((x, y), poly + [poly[0]])[0] < 1.5:
                return True
        return False

    half = (L - gap) / 2
    offsets = sorted((k * 0.5 for k in range(-int(half * 2), int(half * 2) + 1)), key=abs)
    for o in offsets:
        cx, cy = mid[0] + d[0] * o, mid[1] + d[1] * o
        if not any(near(cx + d[0] * t, cy + d[1] * t) for t in [gap * (i / 8 - 0.5) for i in range(9)]):
            return (cx, cy)
    return mid


def opening_layer(ctx, bars, approach, buildings):
    ops, gates = [], []
    perim = next(b for b in bars if b["kind"] == "perimeter")
    for e, p in osm_nodes():
        t = e.get("tags", {})
        if e["id"] in GENERAL_ACCESS:
            pid, name = GENERAL_ACCESS[e["id"]]
            ops.append({"id": f"open-{pid}", "kind": "gate", "status": "open", "place": pid, "name": name,
                        "line": sub_line(perim["line"], p, GATE_GAP_M / 2),
                        "src": f"osm node {e['id']} entrance=yes access=customers (mapped 2026-07-28)"})
            gates.append({"id": pid, "name": name, "x": r1(p[0]), "y": r1(p[1]), "osm": e["id"]})
        elif t.get("railway") in ("crossing", "level_crossing"):
            for rb in (b for b in bars if b["kind"] == "railway"):
                d, *_ = project_on_line(p, rb["line"])
                if d < 12:
                    ops.append({"id": f"open-rail-{e['id']}", "kind": "rail-crossing", "status": "open",
                                "line": sub_line(rb["line"], p, CROSSING_GAP_M / 2),
                                "src": f"osm node {e['id']} railway={t['railway']}"})
    # Paths that cross the fence where no gate is mapped: closed unless the caller opts in.
    gate_pts = [(g["x"], g["y"]) for g in gates]
    for a in approach:
        if "line" not in a or a["cls"] not in OSM_WIDTH:
            continue
        for p in crossings(a["line"], perim["line"], closed=False):
            if min(math.hypot(p[0] - gx, p[1] - gy) for gx, gy in gate_pts) < 15:
                continue
            ops.append({"id": f"open-unverified-{a['id']}-{len(ops)}", "kind": "gap", "status": "unverified",
                        "line": sub_line(perim["line"], p, a["width"] / 2 + 1),
                        "src": f"{a['id']} ({a['cls']}) crosses the fence; no entrance mapped there"})
    # Enclosure openings: where mapped OSM paths cross the wall (OSM paths here were traced from the
    # Strava heatmap, i.e. where people actually walk).
    for enc in (b for b in bars if b["kind"] == "enclosure"):
        found = []
        for a in approach:
            if "line" in a and a["cls"] in OSM_WIDTH:
                for p in crossings(a["line"], enc["line"], closed=False):
                    if all(math.hypot(p[0] - q[0], p[1] - q[1]) > 8 for q in found):
                        found.append(p)
                        ops.append({"id": f"open-{enc['building']}-{len(found)}", "kind": "enclosure-gap",
                                    "status": "open", "building": enc["building"],
                                    "line": sub_line(enc["line"], p, max(2.5, a["width"] / 2 + 1)),
                                    "src": f"{a['id']} ({a['cls']}) crosses the wall"})
        enc["openings_found"] = len(found)
        if not found:
            b = next(x for x in buildings if x["id"] == enc["building"])
            vec = facing_table(buildings).get(b["id"], (None, None))[1]
            if vec:
                mx, my, nx, ny, L = front_edge(b["poly"], vec)
                c = clear_spot_on_edge(buildings, b["id"], (mx, my), (-ny, nx), L, GATE_GAP_M)
                ops.append({"id": f"open-{b['id']}-front", "kind": "enclosure-gap", "status": "open",
                            "building": b["id"], "inferred": True,
                            "line": sub_line(enc["line"], c, GATE_GAP_M / 2),
                            "src": "no mapped path crosses the wall; opened on the enclosure's official front "
                                   f"side ({b.get('face') or 'vector'}), a {GATE_GAP_M:.0f} m gap at the spot "
                                   "nearest the middle that no stand stands on"})
                enc["openings_found"] = "0 (front side opened instead)"
    return ops, gates


# ---------------------------------------------------------------- stand entrances

def facing_table(buildings):
    F = load("nibiru-bundle-labels.json")["facing"]
    hint = {k: ("official-face", F["letter_vectors"][v]) for k, v in F["face_letters"].items()}
    for b in buildings:
        if b.get("face") in F["letter_vectors"]:
            hint[b["id"]] = ("official-face", F["letter_vectors"][b["face"]])
    for b in buildings:  # a front taken from a source drawing (the BP Main Stage: its catwalk direction)
        if b.get("front"):
            hint[b["id"]] = (b.get("front_src", "poster-front"), b["front"])
    for k, v in F["vectors"].items():
        if k not in F["vectors_camera_only"]:
            hint[k] = ("official-vector", v)
    # Camera defaults only set the official map's fly-to angle; for the stages that is the audience side.
    for k in STAGE_CAMERA:
        if k in F["camera_defaults"]:
            hint.setdefault(k, ("official-camera", F["camera_defaults"][k]))
    return hint


def openness(g, e, depth=8):
    """Share of walkable cells in a box `depth` m deep in front of an edge (validated as the side
    customers face: map/docs/sources-and-accuracy.md)."""
    mx, my, nx, ny, L = e
    tx, ty = -ny, nx
    n = tot = 0
    for s in range(1, depth + 1):
        for u in (-1.0, -0.5, 0.0, 0.5, 1.0):
            off = u * min(L, 4) / 2
            tot += 1
            n += g.walkable(mx + nx * s + tx * off, my + ny * s + ty * off)
    return n / tot


def edges_out(poly):
    """(midpoint, outward unit normal, length) per edge."""
    sign = 1 if geo.ring_area(poly) > 0 else -1  # CCW: outward normal of (dx,dy) is (dy,-dx)
    out = []
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % len(poly)]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy)
        if L < 0.6:
            continue
        out.append(((ax + bx) / 2, (ay + by) / 2, sign * dy / L, -sign * dx / L, L))
    return out


def front_edge(poly, vec):
    """Same rule as the official renderer: the edge whose outward normal best matches the hint,
    weighted by sqrt(edge length)."""
    return max(edges_out(poly), key=lambda e: (e[2] * vec[0] + e[3] * vec[1]) * math.sqrt(e[4]))


def place_entry(g, mx, my, nx, ny):
    for k in range(0, 9):  # step out from 1.5 m to 5.5 m until walkable
        x, y = mx + nx * (ENTRY_OFFSET_M + 0.5 * k), my + ny * (ENTRY_OFFSET_M + 0.5 * k)
        if g.walkable(x, y):
            return x, y, ENTRY_OFFSET_M + 0.5 * k
    return None


def add_entries(ed, g):
    hints = facing_table(ed["buildings"])
    B = {b["id"]: b for b in ed["buildings"]}
    stats = {"official": 0, "front_more_open": 0, "back_more_open": 0, "inferred": 0, "snapped": 0}
    for p in ed["places"]:
        b = B.get(p.get("building"))
        if b is None or b["open"]:
            continue
        src, vec = hints.get(b["id"], (None, None))
        if vec:
            mx, my, nx, ny, _ = front_edge(b["poly"], vec)
            stats["official"] += 1
            of = openness(g, (mx, my, nx, ny, _))
            ob = openness(g, front_edge(b["poly"], (-vec[0], -vec[1])))
            stats["front_more_open"] += of > ob + 0.1
            stats["back_more_open"] += ob > of + 0.1
        else:
            def score(e):
                s = g.surface_at(e[0] + e[2] * 2, e[1] + e[3] * 2)
                return (round(openness(g, e), 1), s in walkgrid.PAVED, e[4])
            mx, my, nx, ny, _ = max(edges_out(b["poly"]), key=score)
            src = "inferred-path-side"
            stats["inferred"] += 1
        hit = place_entry(g, mx, my, nx, ny)
        if hit is None:
            i = walkgrid.nearest_walkable(g, mx + nx * ENTRY_OFFSET_M, my + ny * ENTRY_OFFSET_M)
            if i < 0:
                continue
            x, y = g.xy(i)
            src += "+snapped"
            stats["snapped"] += 1
        else:
            x, y, _ = hit
        p["entry"] = [r1(x), r1(y)]
        p["entry_src"] = src
        p["face"] = [round(nx, 3), round(ny, 3)]
    return stats


def reachable_from(g, seeds):
    seen = bytearray(len(g.cells))
    stack = []
    for x, y in seeds:
        i = walkgrid.nearest_walkable(g, x, y)
        if i >= 0 and not seen[i]:
            seen[i] = 1
            stack.append(i)
    while stack:
        i = stack.pop()
        c, r = i % g.w, i // g.w
        for dc, dr, _ in walkgrid.NB:
            cc, rr = c + dc, r + dr
            if 0 <= cc < g.w and 0 <= rr < g.h:
                j = rr * g.w + cc
                if not seen[j] and g.cells[j] == walkgrid.WALK and not (
                        dc and dr and (g.cells[r * g.w + cc] != walkgrid.WALK or g.cells[rr * g.w + c] != walkgrid.WALK)):
                    seen[j] = 1
                    stack.append(j)
    return seen


def ensure_reachable(ed, g, gates):
    """Every place gets an entry inside the network reachable from the site gates."""
    seen = reachable_from(g, [(gt["x"], gt["y"]) for gt in gates])
    reach = [i for i in range(len(seen)) if seen[i]]
    moved = 0
    for p in ed["places"]:
        x, y = p.get("entry") or (p["x"], p["y"])
        i = walkgrid.nearest_walkable(g, x, y)
        if i >= 0 and seen[i]:
            if g.idx(x, y) != i:
                # Free-standing place off the walk network (e.g. poster icon on a lawn edge): snap once, here,
                # so every consumer routes to the same cell.
                ex, ey = g.xy(i)
                p["entry"] = [r1(ex), r1(ey)]
                p["entry_src"] = (p.get("entry_src") or "position") + "+snapped"
                p["entry_moved_m"] = round(math.hypot(ex - x, ey - y), 1)
            continue
        c0, r0 = math.floor((x - g.x0) / g.cell), math.floor((y - g.y0) / g.cell)
        j = min(reach, key=lambda k: (k % g.w - c0) ** 2 + (k // g.w - r0) ** 2)
        ex, ey = g.xy(j)
        p["entry"] = [r1(ex), r1(ey)]
        p["entry_src"] = (p.get("entry_src") or "position") + "+nearest-reachable"
        p["entry_moved_m"] = round(math.hypot(ex - x, ey - y), 1)
        moved += 1
    return moved


# ---------------------------------------------------------------- edition hook

def enclosure_stage_fronts(ed, g):
    """A stage inside a walled area (Scena 02 in the Arena, Scena 01 in the Beer Garden) plays to that
    area's floor. Its crowd point is the centroid of the walkable floor inside the walls, and its front is
    the direction from the stage to that point. This replaces the official camera angle, which is only
    where the official map flies the camera to."""
    B = {b["id"]: b for b in ed["buildings"]}
    k = 0
    for br in ed.get("barriers", []):
        if br.get("kind") != "enclosure" or br.get("building") not in B:
            continue
        k += 1
        floor = [i for i, v in enumerate(g.enclosure) if v == k and g.cells[i] == walkgrid.WALK]
        if not floor:
            continue
        fx = sum(g.xy(i)[0] for i in floor) / len(floor)
        fy = sum(g.xy(i)[1] for i in floor) / len(floor)
        encl = B[br["building"]]["poly"]
        for p in ed["places"]:
            sb = B.get(p.get("building"))
            if p["cat"] != "stage" or not sb or sb["id"] == br["building"] or "crowdX" in p:
                continue
            if not geo.point_in_ring(p["x"], p["y"], encl):
                continue
            dx, dy = fx - p["x"], fy - p["y"]
            n = math.hypot(dx, dy) or 1.0
            sb["front"], sb["front_src"] = [round(dx / n, 3), round(dy / n, 3)], "enclosure-floor"
            p["crowdX"], p["crowdY"] = r1(fx), r1(fy)
            p["crowd_src"] = f"centroid of the walkable floor inside {br['building']}"


FAN_GATES = ("nib-156", "nib-008")  # NIBIRU's own entrance buildings (Entrance 1, Entrance 2)


def link_fence_gates(ed, gates):
    """The OSM fence gates and the festival's entrances (NIBIRU gate buildings, or the Beach, Please!
    poster gates) are the same two entrances: the fence opening, then the entrance proper on the same
    footpath ~50-130 m in. Mark each fence-gate place `same_as` its entrance so fans see one entrance;
    the entrance gets `fence_gate` so routing can still seed from the surveyed opening."""
    fan = [p for p in ed["places"] if p["cat"] == "gate" and
           (p.get("building") in FAN_GATES or p["id"].startswith("bp-gate-"))]
    for gt in gates:
        osm = next(p for p in ed["places"] if p["id"] == gt["id"])
        best = min(fan, key=lambda p: math.hypot(p["x"] - osm["x"], p["y"] - osm["y"]))
        osm["same_as"] = best["id"]
        osm["same_as_m"] = round(math.hypot(best["x"] - osm["x"], best["y"] - osm["y"]))
        best["fence_gate"] = osm["id"]


def apply(ed, ctx):
    ed["walkBounds"] = WALK_BOUNDS
    ed["approach"] = approach_layer(ctx)
    ed["barriers"] = barrier_layer(ctx, ed["buildings"])
    ed["openings"], gates = opening_layer(ctx, ed["barriers"], ed["approach"], ed["buildings"])
    ed["site"] = {"perimeter": ctx["venue"], "gates": [g["id"] for g in gates],
                  "src": ed["barriers"][0]["src"]}
    have = {p["id"] for p in ed["places"]}
    for gt in gates:
        if gt["id"] not in have:
            ed["places"].append({"id": gt["id"], "name": gt["name"], "cat": "gate", "x": gt["x"], "y": gt["y"],
                                 "src": "osm", "osm": f"node {gt['osm']}",
                                 "desc": "Gate in the site fence. The entrance itself is a short walk further in on this path.",
                                 "note": "OpenStreetMap node on the venue fence, mapped on site 2026-07-28"})
    link_fence_gates(ed, gates)
    st = next((l for l in ctx["labels"] if l["kind"] == "station"), None)
    if st and "costinesti-station" not in have:
        ed["places"].append({"id": "costinesti-station", "name": "Costinești train station", "cat": "transport",
                             "x": st["x"], "y": st["y"], "src": "osm", "osm": "node 2411903743"})
    g = walkgrid.build(ed)
    enclosure_stage_fronts(ed, g)
    stats = add_entries(ed, g)
    stats["moved_to_reachable"] = ensure_reachable(ed, g, gates)
    # Lets other implementations (web/core/walkgrid.js, algorithms/) check they rasterise identically.
    ed["gridCheck"] = {"cell": g.cell, "w": g.w, "h": g.h, "walk": g.cells.count(walkgrid.WALK),
                       "block": g.cells.count(walkgrid.BLOCK)}
    notes = ed["accuracy"]["notes"]
    notes[:] = [n for n in notes if not n.startswith(("entries:", "enclosure-", "perimeter:"))]
    notes.append(f"entries: {stats['official']} from the official facing tables (front more open than back in "
                 f"{stats['front_more_open']}, back more open in {stats['back_more_open']}); "
                 f"{stats['inferred']} inferred as the most open side; {stats['snapped']} snapped to the nearest "
                 f"walkable cell; {stats['moved_to_reachable']} moved to the nearest cell reachable from the gates "
                 "(see entry_moved_m)")
    for enc in (b for b in ed["barriers"] if b["kind"] == "enclosure"):
        notes.append(f"{enc['id']}: {enc.pop('openings_found')} openings where mapped paths cross the wall")
    n_unv = sum(o["status"] == "unverified" for o in ed["openings"])
    notes.append(f"perimeter: {len(gates)} surveyed gates open; {n_unv} path crossings without a mapped "
                 "gate kept closed (status 'unverified')")
    return stats

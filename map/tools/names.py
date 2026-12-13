"""Fan-facing names: one place per facility cluster, and no two fan-visible places with the same name.

Used by build.py for both editions, after all places exist and before entries are computed.
"""
import math
import re

# Poster icons drawn side by side for one facility (a row of check-in lanes, a bank of lockers, one long bar
# split into counters) become one place. Same category and same name, chained within this distance.
CLUSTER_M = 15.0
CLUSTER_CATS = {"checkin", "locker", "tickets", "bar", "toilet", "topup", "cupreturn", "atm", "medical", "police"}
BRAND_CATS = {"food", "coffee", "shop"}
NOT_FAN = {"staff"}
# What a fan navigates by: the area name for a facility is the nearest of these.
ANCHOR_CATS = {"stage", "gate", "camping", "parking", "transport", "vip"}
ANCHOR_IDS = {"beer-garden", "ferris-wheel", "pista-cu-masinute", "basketball-court", "poster-tiroliana-lidl", "hype-play", "space-theater"}
ANCHOR_BIG_M2 = 400  # rides and attractions on a footprint at least this big are landmarks too (Ferris wheel, courts)
SIDE_BY_SIDE_M = 35.0
AREA_GROUNDS = {"nib-162": "Beer Garden"}  # a stand inside this open ground is named after it


def key(name):
    return re.sub(r"[^a-z0-9]", "", name.lower())


def _members(ps, i, radius):
    seen, todo = {i}, [i]
    while todo:
        j = todo.pop()
        for k, q in enumerate(ps):
            if k not in seen and math.hypot(q["x"] - ps[j]["x"], q["y"] - ps[j]["y"]) <= radius:
                seen.add(k)
                todo.append(k)
    return sorted(seen)


def merge_clusters(places, notes, radius=CLUSTER_M):
    """Merge same-category, same-name facility places within `radius` (single linkage) into one place.
    The member nearest the centroid keeps its id, position and building; the others are listed in `merged`
    (their ids) and `parts` (their buildings), and `count` says how many the source draws."""
    groups = {}
    for p in places:
        if p["cat"] in CLUSTER_CATS:
            groups.setdefault((p["cat"], key(p["name"])), []).append(p)
    drop = set()
    for ps in groups.values():
        done = set()
        for i in range(len(ps)):
            if i in done:
                continue
            idx = _members(ps, i, radius)
            done.update(idx)
            if len(idx) < 2:
                continue
            ms = [ps[k] for k in idx]
            cx, cy = sum(m["x"] for m in ms) / len(ms), sum(m["y"] for m in ms) / len(ms)
            keep = min(ms, key=lambda m: (math.hypot(m["x"] - cx, m["y"] - cy), m["id"]))
            keep["count"] = len(ms)
            keep["merged"] = sorted(m["id"] for m in ms if m is not keep)
            parts = sorted({m["building"] for m in ms if m.get("building") and m is not keep})
            if parts:
                keep["parts"] = parts
            if keep.get("err_m"):
                keep["err_m"] = round(max(m.get("err_m", 0) for m in ms), 1)
            drop.update(id(m) for m in ms if m is not keep)
            notes.append(f"{keep['name']}: {len(ms)} icons/buildings within {radius:.0f} m merged into {keep['id']} "
                         f"(was {', '.join(keep['merged'])})")
    return [p for p in places if id(p) not in drop]


def _compass(dx, dy):
    a = math.degrees(math.atan2(dx, dy)) % 360  # 0 = north
    return ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][int((a + 22.5) // 45) % 8]


def tell_apart(places, buildings, notes, polys=None):
    """Give every fan-visible place a unique name.
    - Two stands of one brand: "<brand> · Beer Garden" when inside it, else West/East (or North/South) of the twin.
    - Anything else that repeats (generic facilities, 3+ stands): "<name> · <nearest anchor>", and when two
      share an anchor, the side of the anchor they are on."""
    polys = polys or {b["id"]: b["poly"] for b in buildings if b["id"] in AREA_GROUNDS}
    from geo import point_in_ring
    from geo import ring_area
    area_of = {b["id"]: abs(ring_area(b["poly"])) for b in buildings}
    anchors = [p for p in places if not p.get("same_as") and not p.get("inferred") and p["cat"] not in NOT_FAN and (
        p["cat"] in ANCHOR_CATS or p["id"] in ANCHOR_IDS
        or (p["cat"] in ("ride", "activity") and area_of.get(p.get("building"), 0) >= ANCHOR_BIG_M2))]
    groups = {}
    for p in places:
        if p["cat"] not in NOT_FAN:
            groups.setdefault(key(p["name"]), []).append(p)
    for ps in groups.values():
        if len(ps) < 2:
            continue
        base = max((p["name"] for p in ps), key=lambda n: (n.count(" "), n))  # "Taco Bell" over "TacoBell"
        area = {p["id"]: next((n for bid, n in AREA_GROUNDS.items() if bid in polys and point_in_ring(p["x"], p["y"], polys[bid])), None)
                for p in ps}
        if len(ps) == 2 and all(p["cat"] in BRAND_CATS for p in ps):
            xs, ys = [p["x"] for p in ps], [p["y"] for p in ps]
            ew = max(xs) - min(xs) >= max(ys) - min(ys)
            mid = (sum(xs) / 2) if ew else (sum(ys) / 2)
            for p in ps:
                side = area[p["id"]] or (("East" if p["x"] > mid else "West") if ew else ("North" if p["y"] > mid else "South"))
                p["name"] = f"{base} · {side}"
                p["brand"] = base
        elif max(math.hypot(a["x"] - b["x"], a["y"] - b["y"]) for a in ps for b in ps) <= SIDE_BY_SIDE_M:
            # Side by side (two padel courts): number them west to east, as signs on site would.
            for n, p in enumerate(sorted(ps, key=lambda q: (q["x"], q["y"])), 1):
                p["name"] = f"{base} {n}"
        else:
            labels = _distinct_anchors(ps, anchors, area)
            for p in ps:
                p["name"] = f"{base} · {labels[p['id']]}"
                if p["cat"] in BRAND_CATS:
                    p["brand"] = base
            names, nth = [p["name"] for p in ps], {}
            for p, n in zip(ps, names):  # last resort: same anchor and same side -> number them
                if names.count(n) > 1:
                    nth[n] = nth.get(n, 0) + 1
                    p["name"] = f"{n} {nth[n]}"
        assert len({p["name"] for p in ps}) == len(ps), f"cannot tell {base} apart: {[p['name'] for p in ps]}"
        notes.append(f"{base}: {len(ps)} places, shown as " + "; ".join(p["name"] for p in ps))


def _distinct_anchors(ps, anchors, area):
    """Each place takes its nearest anchor; where two take the same one, the farther moves on to its next
    anchor if that is not much farther. What still clashes gets the side of the anchor it is on."""
    d = lambda p, a: math.hypot(a["x"] - p["x"], a["y"] - p["y"])
    cands, pick = {}, {}
    for p in ps:
        order = sorted((a for a in anchors if a is not p), key=lambda a: d(p, a))
        lim = max(d(p, order[0]) * 1.6, d(p, order[0]) + 40)
        cands[p["id"]] = [a for a in order if d(p, a) <= lim] or order[:1]
        pick[p["id"]] = 0
    lab = lambda p: area[p["id"]] or anchor_name(cands[p["id"]][pick[p["id"]]])
    for _ in range(len(ps) * 4):
        moved = False
        by = {}
        for p in ps:
            by.setdefault(lab(p), []).append(p)
        for group in by.values():
            if len(group) < 2:
                continue
            group.sort(key=lambda p: d(p, cands[p["id"]][pick[p["id"]]]))
            for p in group[1:]:
                if not area[p["id"]] and pick[p["id"]] + 1 < len(cands[p["id"]]):
                    pick[p["id"]] += 1
                    moved = True
        if not moved:
            break
    out = {p["id"]: lab(p) for p in ps}
    for p in ps:
        if sum(1 for v in out.values() if v == lab(p)) > 1 and not area[p["id"]]:
            a = cands[p["id"]][pick[p["id"]]]
            out[p["id"]] = f"{lab(p)}, {_compass(p['x'] - a['x'], p['y'] - a['y'])}"
    return out


ANCHOR_NAMES = {"bp-vip-platform": "VIP platform", "nib-ultra-vip": "VIP Zone", "nib-bus-stop": "Bus stop",
                "costinesti-station": "Costinești station"}


def anchor_name(a):
    return ANCHOR_NAMES.get(a["id"]) or short(a["name"])


def short(name):
    """Anchor names as a fan says them: 'Main entrance (West, by the railway) · Fast Lane' -> 'Main entrance'."""
    return re.split(r" \(| · ", name)[0]

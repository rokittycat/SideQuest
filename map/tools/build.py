"""Builds map/data/built/{nibiru,beach-please,context}.json from verified sources.

    python -I -X utf8 map/tools/build.py

Sources and their accuracy: map/docs/sources-and-accuracy.md. Output format: map/docs/data-format.md.
"""
import copy
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import geo  # noqa: E402
import georef  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
NIB = ROOT / "nibiru-data"
SRC = ROOT / "map" / "data" / "src"
DIST = ROOT / "map" / "data" / "built"

WALKABLE_SURFACES = {"alee", "piațetă", "beton", "terasă", "nisip", "iarbă"}
# Building footprints people walk across rather than around (same list as algorithms/prototypes/walkgraph.py).
OPEN_FLOOR_NAMES = {"Nibiru Arena", "Camping", "Parking 1", "Parking 2", "Bus Stop", "Beer Garden",
                    "Hype Play", "Parc de distracții", "Mina Square", "Ultra VIP",
                    "Energy Games Roller Rink", "Basketball Court"}
# NIBIRU's own map marks these as hand-drawn ("adaugat vizual v143"); OSM and imagery put the real
# parking 200-650 m away (map/docs/sources-and-accuracy.md). Kept out of the venue layer.
SKETCH_BUILDINGS = {"nib-401", "nib-402", "nib-403"}

# Display categories. OMNIS entity categories are too coarse (stages are "entertainment").
STAGES = {"center-stage", "nibiru-arena", "the-fool", "scena-2", "scena"}
RIDES = {"ferris-wheel", "fly-tower", "enterprise", "pendul", "blockbuster-line", "lobster-pot-line",
         "pista-cu-masinute", "rebound-island", "colours-islands", "hook-a-duck", "ring-toss"}
ENTITY_CAT = {"food": "food", "coffee": "coffee", "shopping": "shop", "beauty": "shop",
              "nightlife": "bar", "activities": "activity", "entertainment": "activity",
              "health": "medical", "events": "stage", "financial": "service",
              "government": "service", "transport": "transport"}
FACILITY_RULES = [  # (regex on building name, cat) for buildings no entity points at
    (r"^BAR\b|Bar$|^B10\b", "bar"), (r"^WC", "toilet"), (r"Medical", "medical"),
    (r"^Poarta Acces", "gate"), (r"^Top-up", "topup"), (r"^MAI$", "police"),
    (r"^Camping", "camping"), (r"^Scena", "stage"), (r"VIP", "vip"), (r"^Receptie", "info"),
    (r"^(Backstage|Tehnic|Depozitare|Birou)", None),  # staff-only, not a place
]
# Corrections from the legend audit (map/data/src/nibiru-legend.json): OMNIS links three fashion stands
# one building off. Building id -> entity public_id.
LINK_FIX = {"nib-232": "secret-fashion-society", "nib-030": "secret-fashion-society-2", "nib-231": None}
FACILITY_CAT = {"bar": "bar", "toilet": "toilet", "top-up": "topup", "check-in": "checkin",
                "locker-fanbox": "locker", "bilete": "tickets", "spital": "medical",
                "caravana-medici": "medical", "sistem-garantie": "cupreturn", "atm": "atm", "mai": "police",
                "help-desk": "info", "vip": "vip", "acces-rapid": "gate"}
FACILITY_NAME = {"checkin": "Check-in", "locker": "Lockers (Fanbox)", "tickets": "Tickets",
                 "cupreturn": "Cup return", "atm": "ATM", "medical": "First aid", "bar": "Bar",
                 "toilet": "Toilets", "topup": "Top-up", "police": "Police (MAI)", "gate": "Entrance"}
POSTER_FIT_ERR_M = 6.0      # NIBIRU poster local fit: LOO p90 5.8 m inside the park
POSTER_EXTRAP_ERR_M = 40.0  # outside the park the NIBIRU poster is compressed; treat as rough


def slug(s):
    s = s.lower()
    for a, b in (("ă", "a"), ("â", "a"), ("î", "i"), ("ș", "s"), ("ş", "s"), ("ț", "t"), ("ţ", "t")):
        s = s.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def r1(v):
    return round(v, 2)


def poly_local(geom):
    pts = [geo.to_local(*c[:2]) for c in geom["coordinates"][0]]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return [[r1(x), r1(y)] for x, y in pts]


def entity_cat(e):
    pid = e["public_id"]
    if pid in STAGES:
        return "stage"
    if pid in RIDES:
        return "ride"
    return ENTITY_CAT.get(e["category"], "activity")


def facility_cat(name):
    for rx, cat in FACILITY_RULES:
        if re.search(rx, name):
            return cat
    return "shop"


def load_json(p):
    return json.loads(Path(p).read_text(encoding="utf8"))


def finish(ed):
    for p in ed["places"]:
        p["lon"], p["lat"] = (round(v, 7) for v in geo.to_wgs(p["x"], p["y"]))
    feats = [f for f in ed["ground"] + ed["buildings"] if not f.get("sketch")]
    xs = [c[0] for f in feats for c in f["poly"]]
    ys = [c[1] for f in feats for c in f["poly"]]
    ed["bounds"] = [r1(min(xs)), r1(min(ys)), r1(max(xs)), r1(max(ys))]
    return ed


# ---------------------------------------------------------------- NIBIRU

def build_nibiru():
    feats = load_json(NIB / "venue-geometry.geojson")["features"]
    ents = load_json(NIB / "entities.json")
    legend = load_json(SRC / "nibiru-legend.json")

    ground, buildings, props = [], [], []
    for f in feats:
        p, g = f["properties"], f["geometry"]
        if p["kind"] == "surface":
            ground.append({"id": p["id"], "type": p["type"], "walk": p["type"] in WALKABLE_SURFACES,
                           "poly": poly_local(g)})
        elif p["kind"] == "building":
            b = {"id": p["id"], "name": p.get("name"), "h": p.get("height_m") or 3.0,
                 "cls": p.get("class"), "model": p.get("model"), "poly": poly_local(g),
                 "open": p.get("name") in OPEN_FLOOR_NAMES}
            if p.get("entity_public_id"):
                b["entity"] = p["entity_public_id"]
            if p["id"] in LINK_FIX:
                b["entity"] = LINK_FIX[p["id"]]
                if b["entity"] is None:
                    del b["entity"]
            if p["id"] in SKETCH_BUILDINGS:
                b["sketch"] = True
            buildings.append(b)
        else:
            x, y = geo.to_local(*g["coordinates"][:2])
            props.append({"id": p["id"], "kind": p["type"], "x": r1(x), "y": r1(y),
                          "h": p.get("height_m"), "color": p.get("color")})

    bcent = {b["id"]: geo.ring_centroid(b["poly"]) for b in buildings}
    by_entity = {b["entity"]: b["id"] for b in buildings if b.get("entity")}
    places, notes = [], []
    real = [e for e in ents if not e["is_dummy"] and e["type"] != "hub"]
    real_names = {slug(e["name"]) for e in real if e["type"] != "agent"}
    linked = set()
    for e in real:
        if e["type"] == "agent" and slug(e["name"]) in real_names:
            continue  # OMNIS agent twin of a real stand
        bid = by_entity.get(e["public_id"]) or (e.get("venue_feature_ids") or [None])[0]
        if bid in LINK_FIX and LINK_FIX[bid] != e["public_id"]:
            bid = by_entity.get(e["public_id"])
        ex, ey = geo.to_local(e["lng"], e["lat"])
        place = {"id": e["public_id"], "name": e["name"], "cat": entity_cat(e), "sub": e["category"]}
        if e.get("description"):
            place["desc"] = e["description"]
        if bid in bcent and bid not in linked:
            x, y = bcent[bid]
            place.update(x=r1(x), y=r1(y), building=bid, src="nibiru-geojson")
            linked.add(bid)
            d = math.hypot(x - ex, y - ey)
            if d > 15:
                notes.append(f"{e['public_id']}: OMNIS pin {d:.0f} m from building {bid}; building used")
        elif abs(ex) < 1500 and abs(ey) < 1500:
            place.update(x=r1(ex), y=r1(ey), src="nibiru-entity", err_m=15.0)
        else:
            notes.append(f"{e['public_id']}: dropped, OMNIS pin is {math.hypot(ex, ey) / 1000:.1f} km from the site")
            continue
        places.append(place)

    for b in buildings:  # facilities and stands with a footprint but no entity
        if b["id"] in linked or b.get("entity") or not b["name"] or b.get("sketch"):
            continue
        cat = facility_cat(b["name"])
        if cat is None:
            b["staff"] = True
            continue
        x, y = bcent[b["id"]]
        pid = "nib-" + slug(b["name"])
        if any(p["id"] == pid for p in places):
            pid += "-" + b["id"].split("-")[1]
        places.append({"id": pid, "name": b["name"], "cat": cat, "x": r1(x), "y": r1(y),
                       "building": b["id"], "src": "nibiru-geojson"})
        linked.add(b["id"])

    # Official poster legend: label every place it names; add what the poster shows but the data lacks.
    by_building = {p.get("building"): p for p in places if p.get("building")}
    by_id = {p["id"]: p for p in places}
    for e in legend["legend"]:
        tag = {"group": e["group"], "key": e["key"], "label": e["legend_label"].title()}
        target = by_building.get(e["building_id"]) or by_id.get(e.get("entity_public_id"))
        if target is not None:
            target.setdefault("legend", tag)
        elif e.get("est_latlng_from_poster") and e["status"] == "not_in_data" and "unlegended" not in e["key"]:
            lat, lon = e["est_latlng_from_poster"]
            x, y = geo.to_local(lon, lat)
            places.append({"id": "poster-" + slug(e["legend_label"]), "name": e["legend_label"].title(),
                           "cat": "activity" if e["group"] != "food" else "food", "x": r1(x), "y": r1(y),
                           "src": "poster-fit", "err_m": POSTER_FIT_ERR_M, "legend": tag})
    n = 0
    for f in legend["facilities"]:
        cat = FACILITY_CAT.get(f["type"])
        if not cat or f["status"] != "not_in_data" or not f.get("est_latlng"):
            continue
        lat, lon = f["est_latlng"]
        x, y = geo.to_local(lon, lat)
        n += 1
        extrap = "extrapolated" in (f.get("est_quality") or "")
        places.append({"id": f"poster-{cat}-{n}", "name": FACILITY_NAME.get(cat, cat.title()), "cat": cat,
                       "x": r1(x), "y": r1(y), "src": "poster-fit",
                       "err_m": POSTER_EXTRAP_ERR_M if extrap else POSTER_FIT_ERR_M})

    ed = {
        "edition": "nibiru", "version": 2,
        "origin": {"lat": geo.LAT0, "lon": geo.LON0},
        "ground": ground, "buildings": buildings, "props": props, "places": places,
        "zones": [], "barriers": [],
        "accuracy": {
            "base": "NIBIRU official map geometry (nibiru.net/en/map bundle, identical to live on 2026-12-12)",
            "georeference": "Checked against OpenStreetMap rail and footpaths: no rotation (<0.6 deg), ~3 m",
            "notes": notes,
        },
    }
    return finish(ed)


# ---------------------------------------------------------------- Beach, Please!

def bp_pairs(nib):
    F = {f["id"]: f["poly"] for f in nib["buildings"] + nib["ground"]}
    L = load_json(SRC / "bp-landmarks.json")
    pairs, names = [], []
    for p in L["pairs"]:
        if "xy" in p:
            q = tuple(p["xy"])
        else:
            refs = p["ref"] if isinstance(p["ref"], list) else [p["ref"]]
            cs = [geo.ring_centroid(F[r]) for r in refs]
            q = (sum(c[0] for c in cs) / len(cs), sum(c[1] for c in cs) / len(cs))
        pairs.append((tuple(p["px"]), q))
        names.append(p["name"])
    return pairs, names


BP_SIGMA_PX = 250  # moving-least-squares bandwidth; chosen by leave-one-out (map/docs/sources-and-accuracy.md)


class PosterFit:
    def __init__(self, pairs):
        self.pairs = pairs
        self.loo = georef.loo_errors(pairs, BP_SIGMA_PX)
        A = georef.fit_affine(pairs)
        self.m_per_px = math.sqrt(abs(A[0] * A[4] - A[1] * A[3]))

    def xy(self, px):
        x, y = georef.transform(self.pairs, px[0], px[1], BP_SIGMA_PX)
        return [r1(x), r1(y)]

    def err(self, px):
        return round(georef.err_at(self.pairs, self.loo, px[0], px[1], self.m_per_px), 1)


def build_bp(nib=None):
    nib = nib or build_nibiru()
    ov = load_json(SRC / "bp-overlay.json")
    pairs, names = bp_pairs(nib)
    fit = PosterFit(pairs)
    ed = copy.deepcopy(nib)
    ed["edition"] = "beach-please"

    hidden_b = set(ov["hidden"]["buildings"])
    ed["buildings"] = [b for b in ed["buildings"] if b["id"] not in hidden_b]
    ed["props"] = [p for p in ed["props"] if p["kind"] not in ov["hidden"]["prop_kinds"]]
    # Facility layer comes from the BP poster, not NIBIRU's. Stands, rides and shops stay.
    facility = {"bar", "toilet", "medical", "topup", "police", "atm", "gate", "checkin", "locker", "tickets",
                "cupreturn", "info", "vip"}
    ed["places"] = [p for p in ed["places"] if p.get("building") not in hidden_b and p["cat"] not in facility
                    and p["cat"] != "stage" and not p["id"].startswith("poster-")]
    for p in ed["places"]:
        p.pop("legend", None)

    bpoly = {b["id"]: b for b in ed["buildings"]}
    nib_fac = {}  # NIBIRU facility buildings by category, for snapping poster icons
    for p in nib["places"]:
        if p["cat"] in facility and p.get("building") in bpoly:
            nib_fac.setdefault(p["cat"], []).append(p)

    def place_at(pid, name, cat, px, snap=True, **extra):
        x, y = fit.xy(px)
        err = fit.err(px)
        if snap:
            best = min(nib_fac.get(cat, []), key=lambda q: math.hypot(q["x"] - x, q["y"] - y), default=None)
            if best and math.hypot(best["x"] - x, best["y"] - y) <= max(12.0, err):
                return {"id": pid, "name": name, "cat": cat, "x": best["x"], "y": best["y"],
                        "building": best["building"], "src": "nibiru-geojson", "seen_on": "bp-poster", **extra}
        return {"id": pid, "name": name, "cat": cat, "x": x, "y": y, "src": "poster-fit", "err_m": err, **extra}

    places = ed["places"]
    zones, barriers = [], []
    # Stages
    for s in ov["stages"]:
        if "building" in s:
            b = next(b for b in nib["buildings"] if b["id"] == s["building"])
            cx, cy = geo.ring_centroid(b["poly"])
            places.append({"id": s["id"], "name": s["name"], "cat": "stage", "x": r1(cx), "y": r1(cy),
                           "building": s["building"], "src": "nibiru-geojson",
                           **({"inferred": True} if s.get("inferred") else {}), "note": s["src"]})
        else:
            poly = [fit.xy(p) for p in s["poly"]]
            ed["buildings"].append({"id": s["id"], "name": s["name"], "h": 14.0, "model": "stage", "poly": poly,
                                    "open": False, "src": "poster-fit"})
            cx, cy = geo.ring_centroid(poly)
            places.append({"id": s["id"], "name": s["name"], "cat": "stage", "x": r1(cx), "y": r1(cy),
                           "building": s["id"], "src": "poster-fit", "err_m": fit.err(s["front"]), "note": s["src"]})
    cw = ov["catwalk"]
    a, b2 = fit.xy(cw["line"][0]), fit.xy(cw["line"][1])
    half = cw["width_px"] * fit.m_per_px / 2
    dx, dy = b2[0] - a[0], b2[1] - a[1]
    n = math.hypot(dx, dy)
    nx, ny = -dy / n * half, dx / n * half
    ed["buildings"].append({"id": "bp-catwalk", "name": "Catwalk", "h": 1.6, "model": "stage", "open": False,
                            "src": "poster-fit", "poly": [[r1(a[0] + nx), r1(a[1] + ny)], [r1(b2[0] + nx), r1(b2[1] + ny)],
                                                          [r1(b2[0] - nx), r1(b2[1] - ny)], [r1(a[0] - nx), r1(a[1] - ny)]]})
    c = fit.xy(cw["bstage"]["c"])
    r = cw["bstage"]["r_px"] * fit.m_per_px
    ed["buildings"].append({"id": "bp-bstage", "name": "B-stage", "h": 1.6, "model": "stage", "open": False,
                            "src": "poster-fit", "poly": [[r1(c[0] + r * math.cos(t * math.pi / 8)),
                                                           r1(c[1] + r * math.sin(t * math.pi / 8))] for t in range(16)]})
    # Zones
    ground_by_id = {g["id"]: g for g in nib["ground"]}
    for z in ov["zones"]:
        traced = [fit.xy(p) for p in z["poly"]]
        zone = {"id": z["id"], "name": z["name"], "kind": z["kind"], "walk": bool(z.get("walk")),
                "block": bool(z.get("block")), "note": z["src"]}
        if z.get("geo"):  # the poster outline confirms a footprint NIBIRU's geometry already has
            poly = ground_by_id[z["geo"]]["poly"]
            gc, tc = geo.ring_centroid(poly), geo.ring_centroid(traced)
            zone.update(poly=poly, src="nibiru-geojson", geo=z["geo"],
                        poster_check_m=round(math.hypot(gc[0] - tc[0], gc[1] - tc[1]), 1))
        else:
            poly = traced
            zone.update(poly=poly, src="poster-fit", err_m=max(fit.err(p) for p in z["poly"]))
        zones.append(zone)
        if z["kind"] == "audience":
            main = next(p for p in places if p["id"] == "bp-main-stage")
            main["crowdX"], main["crowdY"] = (r1(v) for v in geo.ring_centroid(poly))
        if z["kind"] == "vip":
            cx, cy = geo.ring_centroid(poly)
            places.append({"id": z["id"], "name": z["name"], "cat": "vip", "x": r1(cx), "y": r1(cy),
                           "src": zone["src"], **({"err_m": zone["err_m"]} if "err_m" in zone else {})})
    # Gates
    for g in ov["gates"]:
        places.append(place_at(g["id"], g["name"], "gate", g["px"]))
    # Facility icons
    for cat, pts in ov["icons"].items():
        for i, px in enumerate(pts, 1):
            places.append(place_at(f"bp-{cat}-{i}", FACILITY_NAME.get(cat, cat.title()), cat, px))
    # Two places may have snapped to the same NIBIRU building: keep the first.
    seen, uniq = set(), []
    for p in places:
        key = (p["cat"], p.get("building")) if p.get("seen_on") else p["id"]
        if key in seen:
            continue
        seen.add(key)
        uniq.append(p)
    ed["places"] = uniq
    ed["zones"], ed["barriers"] = zones, barriers
    ed["accuracy"] = {
        "base": nib["accuracy"]["base"],
        "overlay": "Beach, Please! 2026 poster, moving-least-squares fit to NIBIRU geometry",
        "landmarks": [{"name": nm, "loo_m": round(e, 1)} for nm, e in zip(names, fit.loo)],
        "loo_rms_m": round(georef.rms(fit.loo), 1),
        "m_per_poster_px": round(fit.m_per_px, 3),
        "notes": nib["accuracy"]["notes"] + [
            "Golden Circle extent is not published; only 'in front of the main stage' is sourced.",
            "Essence Stage at the NIBIRU Center Stage structure is inferred (3 stages, 3 stage structures on the poster).",
        ],
    }
    return finish(ed)


# ---------------------------------------------------------------- surroundings

def build_context():
    ctx = load_json(SRC / "osm-context.json")
    ctx["edition"] = "context"
    return ctx


def write(name, data):
    DIST.mkdir(parents=True, exist_ok=True)
    out = DIST / f"{name}.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    return out


if __name__ == "__main__":
    nib = build_nibiru()
    bp = build_bp(nib)
    for name, data in (("nibiru", nib), ("beach-please", bp), ("context", build_context())):
        out = write(name, data)
        print(out.name, out.stat().st_size, "bytes")
    print("BP poster fit LOO rms", bp["accuracy"]["loo_rms_m"], "m")

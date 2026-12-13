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
import access  # noqa: E402
import ops  # noqa: E402
import names  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
NIB = ROOT / "nibiru-data"
SRC = ROOT / "map" / "data" / "src"
DIST = ROOT / "map" / "data" / "built"

WALKABLE_SURFACES = {"alee", "piațetă", "beton", "terasă", "nisip", "iarbă"}
# Building footprints people walk ACROSS rather than around. Only open-air grounds: the walled Arena and
# Beer Garden floors (their walls and gaps are barriers/openings), the camping and the car parks.
# Not walk-through, even though fans go there: attractions with boards, fences or equipment (Roller Rink,
# courts, Parc de distracții car track, Hype Play playground), the restricted VIP Zone, and Mina Square,
# which is a P+2 landmark structure in the square, not the square. They get an entry on their side.
OPEN_FLOOR_NAMES = {"Nibiru Arena", "Camping", "Parking 1", "Parking 2", "Bus Stop", "Beer Garden"}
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
    (r"^(Backstage|Tehnic|Depozitare|Birou)", "staff"),  # staff-only buildings, labelled like the official map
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
# Entities dropped on purpose (reason kept for the docs).
DROP_ENTITIES = {
    "poarta-acces": "generic pin in the middle of the park; the real gates are buildings nib-156 and nib-008",
    "modish": "duplicate of ent-dubai-modish (nib-233), no geometry",
    "grim": "duplicate of grm, no geometry",
    "hub-nibiru-selly": "a person (OMNIS agent), not a place",
}
# Cryptic or misspelled labels a fan can't read. id -> (fan name, keep the old one in aka)
RENAME = {"bg-5": ("Coffee · Beer Garden", True), "bt": ("BT (Banca Transilvania)", True),
          "poster-coca-cola": ("Coca-Cola", True), "poster-piateta-nibiru": ("Piațeta NIBIRU", True),
          "poster-tiroliana-lidl": ("Tiroliana Lidl (zipline)", True),
          # One fan name per kind, so repeats get area names: 5 first-aid points, 3 Red Bull stands.
          "medical": ("First aid", True), "nib-cort-medical": ("First aid", True), "nib-b10-redbull": ("Red Bull", True)}
# On the official poster but not a place a visitor goes to.
NOT_A_DESTINATION = {"poster-promotors"}  # the promoters' (staff) point
# OMNIS descriptions that describe a different place (found while translating; e.g. "Altos" carries Nuba's text).
WRONG_DESC = {"nuba-2", "miniaturi", "dahlia", "hama", "secret-fashion-society-2"}
STAGE_OF_VENUE = {"scena": "nibiru-arena"}  # Scena 02 is the Arena's stage (NIBIRU edition)
GENERIC_NAMES = {"Scena"}  # use the building's own name ("Scena 01", "Scena 02") instead
DISPLAY_NAME = [(r"^Poarta Acces (\d+)$", r"Entrance \1"), (r"^Cort Medical$", "Medical tent"), (r"^WC( \d+)?$", "Toilets"),
                (r"^MAI$", "Police (MAI)"), (r"^Receptie$", "Reception"),
                (r"^Nibiru ", "NIBIRU ")]  # the brand as its own pins and the official map write it
# Official labels compiled into the nibiru.net/harta bundle (map/tools/bundle_extract.py). They are newer than
# the OMNIS entity names and are what the official map shows, so they win; the OMNIS name is kept as "aka".
BUNDLE_CAT = {"food": "food", "coffee": "coffee", "shopping": "shop", "beauty": "shop", "nightlife": "bar",
              "activities": "activity", "entertainment": "activity", "medical": "medical", "government": "service",
              "events": "vip", "transport": "transport"}
# Hand-drawn lots in the official map, matched to the real OSM lots (min total distance; numbering inferred).
SKETCH_TO_OSM = {"nib-402": ("osm-1300278467", "parking"), "nib-403": ("osm-1300278466", "parking")}
SKETCH_ERR_M = 150.0  # Bus Stop: only NIBIRU's sketch position is known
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
    if e["category"] == "health" and pid != "medical":
        return "shop"  # "Buzz Over" is a shop, not first aid
    return ENTITY_CAT.get(e["category"], "activity")


def display_name(name):
    for rx, rep in DISPLAY_NAME:
        if re.match(rx, name):
            return re.sub(rx, rep, name)
    return name


def facility_cat(name):
    for rx, cat in FACILITY_RULES:
        if re.search(rx, name):
            return cat
    return "shop"


def load_json(p):
    return json.loads(Path(p).read_text(encoding="utf8"))


def fan_names(ed):
    """Names a fan reads: display names over official short forms, one place per facility cluster,
    English descriptions, and no two fan-visible places with the same name (map/tools/names.py)."""
    notes = ed["accuracy"]["notes"]
    for p in ed["places"]:
        dn = display_name(p["name"])
        if dn != p["name"]:
            p.setdefault("aka", []).append(p["name"])
            p["name"] = dn
    for pid, (name, aka) in (RENAME.items() if ed["edition"] == "nibiru" else ()):
        p = next((q for q in ed["places"] if q["id"] == pid), None)
        if p:
            if aka:
                p.setdefault("aka", []).append(p["name"])
            p["name"] = name
    ed["places"] = [p for p in ed["places"] if p["id"] not in NOT_A_DESTINATION]
    en = load_json(SRC / "desc-en.json") if (SRC / "desc-en.json").exists() else {}
    for p in ed["places"]:
        if p["id"] in WRONG_DESC:
            p.pop("desc", None)
        elif p["id"] in en and p.get("desc"):
            p["desc"] = en[p["id"]]
    ed["places"] = names.merge_clusters(ed["places"], notes)
    names.tell_apart(ed["places"], ed["buildings"], notes)


def finish(ed):
    fan_names(ed)
    access.apply(ed, load_json(SRC / "osm-context.json"))
    # A stage that is the stage OF a walled venue is one destination with it: one pin, the venue's id, the
    # stage's crowd point (the official map labels both nib-155 "Nibiru Arena" and its stage nib-189 "Scena 02").
    for stage_id, venue_id in STAGE_OF_VENUE.items():
        st = next((q for q in ed["places"] if q["id"] == stage_id), None)
        ve = next((q for q in ed["places"] if q["id"] == venue_id), None)
        if st and ve:
            for k in ("crowdX", "crowdY", "crowd_src"):
                if k in st:
                    ve[k] = st[k]
            ve.setdefault("aka", []).append(st["name"])
            ve["merged"] = ve.get("merged", []) + [st["id"]]
            ve["parts"] = ve.get("parts", []) + [st["building"]]
            ed["places"].remove(st)
            ed["accuracy"]["notes"].append(f"{stage_id} ({st['name']}) is the stage of {venue_id}: merged into it")
    # Staff and production places (Tehnic, Backstage, Depozitare, Birou) are kept for ops and routing but out of
    # "places", so no fan surface (search, chips, pins, deep links) can reach them.
    ed["staffPlaces"] = ed.get("staffPlaces", []) + [{**p, "staff": True} for p in ed["places"] if p["cat"] == "staff"]
    ed["places"] = [p for p in ed["places"] if p["cat"] != "staff"]
    for p in ed["staffPlaces"]:
        p["lon"], p["lat"] = (round(v, 7) for v in geo.to_wgs(p["x"], p["y"]))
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
            if p.get("face"):
                b["face"] = p["face"]  # official counter / entrance side (N/S/E/W)
            if p.get("entity_public_id"):
                b["entity"] = p["entity_public_id"]
            if p["id"] in LINK_FIX:
                b["entity"] = LINK_FIX[p["id"]]
                if b["entity"] is None:
                    del b["entity"]
            if p["id"] in SKETCH_BUILDINGS:
                b["sketch"] = True
            if p.get("stack"):  # upper floors with their own footprint (e.g. a P+1 terrace block)
                b["tiers"] = [{"h": t["p"].get("height_m") or b["h"], "poly": poly_local({"coordinates": [t["ring"]]})}
                              for t in p["stack"]]
            buildings.append(b)
        else:
            x, y = geo.to_local(*g["coordinates"][:2])
            props.append({"id": p["id"], "kind": p["type"], "x": r1(x), "y": r1(y),
                          "h": p.get("height_m"), "color": p.get("color")})

    bcent = {b["id"]: geo.ring_centroid(b["poly"]) for b in buildings}
    by_entity = {b["entity"]: b["id"] for b in buildings if b.get("entity")}
    places, notes, unplaced = [], [], []
    real = [e for e in ents if not e["is_dummy"] and e["type"] != "hub"]
    real_names = {slug(e["name"]) for e in real if e["type"] != "agent" and e["public_id"] not in DROP_ENTITIES}
    linked = set()
    for e in real:
        if e["type"] == "agent" and slug(e["name"]) in real_names:
            continue  # OMNIS agent twin of a real stand
        if e["public_id"] in DROP_ENTITIES:
            notes.append(f"{e['public_id']}: dropped, {DROP_ENTITIES[e['public_id']]}")
            continue
        bid = by_entity.get(e["public_id"]) or (e.get("venue_feature_ids") or [None])[0]
        if bid in LINK_FIX and LINK_FIX[bid] != e["public_id"]:
            bid = by_entity.get(e["public_id"])
        ex, ey = geo.to_local(e["lng"], e["lat"])
        if bid not in bcent and e["public_id"].startswith("ent-"):
            # OMNIS "ent-*" records without a building sit on a placeholder grid (legend audit): position unknown.
            notes.append(f"{e['public_id']}: dropped, placeholder coordinates and no building")
            unplaced.append({"id": e["public_id"], "name": e["name"], "cat": entity_cat(e),
                             "note": "Real NIBIRU vendor; its location is not published (OMNIS placeholder pin)"})
            continue
        if bid not in bcent:  # pin with no link: adopt the unlinked building it sits in, if any
            inside = [b["id"] for b in buildings if not b.get("entity") and b["id"] not in linked
                      and geo.point_in_ring(ex, ey, b["poly"]) and not b["open"]]
            if inside:
                bid = inside[0]
                notes.append(f"{e['public_id']}: no link in OMNIS; pin lies in {bid}, linked")
        name = e["name"]
        if name in GENERIC_NAMES and bid in bcent:
            name = next(b["name"] for b in buildings if b["id"] == bid) or name
        place = {"id": e["public_id"], "name": name, "cat": entity_cat(e), "sub": e["category"]}
        if e.get("description"):
            place["desc"] = clean_desc(e["description"])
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
        if cat == "staff":
            b["staff"] = True
        x, y = bcent[b["id"]]
        pid = "nib-" + slug(b["name"])
        if any(p["id"] == pid for p in places):
            pid += "-" + b["id"].split("-")[1]
        places.append({"id": pid, "name": display_name(b["name"]), "cat": cat, "x": r1(x), "y": r1(y),
                       "building": b["id"], "src": "nibiru-geojson"})
        linked.add(b["id"])

    apply_official_labels(buildings, places, bcent, linked, notes)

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
        px = f.get("poster_px") or [n, 0]  # poster pixel = stable id across rebuilds
        places.append({"id": f"poster-{cat}-{px[0]}x{px[1]}", "name": FACILITY_NAME.get(cat, cat.title()), "cat": cat,
                       "x": r1(x), "y": r1(y), "src": "poster-fit",
                       "err_m": POSTER_EXTRAP_ERR_M if extrap else POSTER_FIT_ERR_M})

    ed = {
        "edition": "nibiru", "version": 2,
        "origin": {"lat": geo.LAT0, "lon": geo.LON0},
        "ground": ground, "buildings": buildings, "props": props, "places": places,
        "zones": [], "barriers": [], "unplaced": unplaced,
        "accuracy": {
            "base": "NIBIRU official map geometry (nibiru.net/en/map bundle, identical to live on 2026-12-12)",
            "georeference": "Checked against OpenStreetMap rail and footpaths: no rotation (<0.6 deg), ~3 m",
            "notes": notes,
        },
    }
    ed = finish(ed)
    ed["ops"] = ops.nibiru_ops(ed)
    ops.tag_barriers(ed, ed["ops"])
    return ed


def box_poly(cx, cy, w, d, rot):
    c, s = math.cos(rot), math.sin(rot)
    return [[r1(cx + x * c - y * s), r1(cy + x * s + y * c)] for x, y in
            ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]


def apply_official_labels(buildings, places, bcent, linked, notes):
    """Make our labels match nibiru.net/harta: same names, every labelled building present."""
    L = load_json(SRC / "nibiru-bundle-labels.json")
    labels = {**L["labels"], **{k: {"name": v["name"]} for k, v in L["facilities"].items()}}
    key = lambda n: re.sub(r"[^a-z0-9]", "", slug(n))
    by_b = {p["building"]: p for p in places if p.get("building")}
    renamed = 0
    for bid, lab in labels.items():
        p = by_b.get(bid)
        if p is None or bid in L["facilities"]:
            continue
        if key(p["name"]) != key(lab["name"]):
            p.setdefault("aka", []).append(p["name"])
            notes.append(f"{p['id']}: shown as \"{lab['name']}\" (official map label for {bid}); OMNIS calls it \"{p['name']}\"")
            p["name"] = lab["name"]
            renamed += 1
        elif p["name"] != lab["name"]:
            p["name"] = lab["name"]  # diacritics / spelling as on the official map
        if lab.get("description") and not p.get("desc"):
            p["desc"] = clean_desc(lab["description"])
        if L["aliases"].get(bid):
            p.setdefault("aka", []).extend(a for a in L["aliases"][bid] if a not in p.get("aka", []))
    # 3D models that exist only in the bundle (the park train, the planet museum): add footprint + place.
    for m in L["models"]:
        (w, d, h), (cx, cy, _) = m["box"], m["position"]
        b = {"id": m["id"], "name": m["name"], "h": h, "cls": None, "model": "box", "open": False,
             "poly": box_poly(cx, cy, w, d, m["rotationZ"]), "src": "nibiru-bundle-model"}
        buildings.append(b)
        bcent[b["id"]] = (cx, cy)
        slug_id = L["slugs"].get(m["id"]) or ("muzeul-planetelor" if m["id"] == "nib-planet" else None)
        p = next((q for q in places if q["id"] == slug_id or key(q["name"]) == key(m["name"])), None)
        if p is None:
            p = {"id": m["id"], "name": m["name"], "cat": "ride" if m["id"] == "nib-407" else "activity"}
            places.append(p)
        p.update(x=r1(cx), y=r1(cy), building=m["id"], src="nibiru-geojson")
        p.pop("err_m", None)
        linked.add(m["id"])
    # Lots and the bus stop are hand-drawn in the official map: label the real thing where we know it.
    ctx = load_json(SRC / "osm-context.json")
    lots = {q["id"]: q for q in ctx["parking"]}
    for bid in ("nib-401", "nib-402", "nib-403"):
        name = labels[bid]["name"]
        if bid in SKETCH_TO_OSM:
            lot = lots[SKETCH_TO_OSM[bid][0]]
            x, y = geo.ring_centroid(lot["poly"])
            places.append({"id": "nib-" + slug(name), "name": name, "cat": "parking", "x": r1(x), "y": r1(y),
                           "src": "osm", "osm": lot["id"]})
            notes.append(f"{bid} {name}: official map draws it by hand; labelled on OSM {lot['id']} "
                         f"(which lot is 1 vs 2 is inferred)")
        else:
            x, y = bcent[bid]
            places.append({"id": "nib-" + slug(name), "name": name, "cat": "transport", "x": r1(x), "y": r1(y),
                           "src": "nibiru-sketch", "err_m": SKETCH_ERR_M})
            notes.append(f"{bid} {name}: only the official map's hand-drawn position is known (±{SKETCH_ERR_M:.0f} m)")
    missing = [bid for bid in labels if bid not in {p.get("building") for p in places} and bid not in SKETCH_BUILDINGS]
    assert not missing, f"official labels without a place: {missing}"
    notes.append(f"official labels applied: {len(labels)} buildings, {renamed} renamed to the official name")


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


CMS_NOTE = re.compile(r"\s*Entitate de confirmat.*$", re.S)


def clean_desc(text):
    """Strip NIBIRU's CMS to-do note ('Entitate de confirmat inainte de mapare: ent-...') from descriptions."""
    return CMS_NOTE.sub("", text or "").strip() or None


def golden_circle(spec, a, b, cw, fit, buildings, zones):
    """Golden Circle pen, rebuilt from its 2025 arrangement on the 2026 geometry (see bp-overlay.json).

    2025 official map + promo render: the pen fills the stage front on both sides of the catwalk
    (the render shows its fence on the far side too), reaches out as far as the catwalk tip, and is
    entered at the crowd-side corner of the VIP platform. The far side is assumed as wide as the
    VIP side. We keep that arrangement and take every size from 2026 geometry instead of the
    2025 drawings (2026 stage and VIP platform differ in size)."""
    if not spec:
        return None
    ux, uy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(ux, uy)
    ux, uy = ux / L, uy / L
    vip = next(z for z in zones if z["kind"] == "vip")
    vc = geo.ring_centroid(vip["poly"])
    nx, ny = -uy, ux
    if (vc[0] - a[0]) * nx + (vc[1] - a[1]) * ny < 0:
        nx, ny = -nx, -ny
    along = lambda p: (p[0] - a[0]) * ux + (p[1] - a[1]) * uy
    perp = lambda p: (p[0] - a[0]) * nx + (p[1] - a[1]) * ny
    # Width: out to the VIP corner nearest the stage (the 2025 gate corner). Depth: to the catwalk tip.
    corner = min(vip["poly"], key=lambda p: math.hypot(p[0] - a[0], p[1] - a[1]))
    W = perp(corner) - spec.get("lane_m", 0)
    D = L + cw["bstage"]["r_px"] * fit.m_per_px
    pt = lambda s, t: [r1(a[0] + ux * s + nx * t), r1(a[1] + uy * s + ny * t)]
    stage = next(bb for bb in buildings if bb["id"] == "bp-main-stage")["poly"]
    # The pen spans both sides of the catwalk (2025 render: fenced on both sides). Its stage side
    # follows the 2026 stage front: the stage vertices inside the strip, ordered across it.
    front = sorted((p for p in stage if -W < perp(p) < W and along(p) > -15), key=perp, reverse=True)
    poly = [pt(D, -W), pt(D, W)]
    if not front or perp(front[0]) < W - 3:
        poly.append(pt(along(front[0]) if front else 0.0, W))
    poly += [[r1(p[0]), r1(p[1])] for p in front]
    if not front or perp(front[-1]) > -W + 3:
        poly.append(pt(along(front[-1]) if front else 0.0, -W))
    err = round(max(fit.err(cw["line"][0]), 8.0) + spec.get("extra_err_m", 10.0), 1)
    zone = {"id": "bp-golden-circle", "name": "Golden Circle", "kind": "golden-circle", "walk": False,
            "block": True, "access": spec["access"], "poly": poly, "src": "inferred", "inferred": True,
            "err_m": err, "note": spec["src"],
            "size_m": {"depth": round(D, 1), "width": round(2 * W, 1), "area_m2": round(abs(geo.ring_area(poly)))}}
    return zone, pt(D, W)


def clip_half_plane(poly, o, u):
    """Sutherland-Hodgman: the part of `poly` where (p - o) . u >= 0."""
    f = lambda p: (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]
    out = []
    for i in range(len(poly)):
        p, q = poly[i - 1], poly[i]
        fp, fq = f(p), f(q)
        if fq >= 0:
            if fp < 0:
                t = fp / (fp - fq)
                out.append([r1(p[0] + (q[0] - p[0]) * t), r1(p[1] + (q[1] - p[1]) * t)])
            out.append([r1(q[0]), r1(q[1])])
        elif fp >= 0:
            t = fp / (fp - fq)
            out.append([r1(p[0] + (q[0] - p[0]) * t), r1(p[1] + (q[1] - p[1]) * t)])
    return out


def main_audience(spec, zones, places, nib, buildings, a, b):
    """General-admission field of the Main Stage: NIBIRU's own lawn polygon in front of the stage.

    The poster only shows light beams over part of the lawn; the crowd stands on the whole lawn in front
    of the stage (2025 render and photos). So the field is the lawn surface, clipped at the stage front
    (the backstage side is not audience). The stage, VIP platform and Golden Circle are blocked on top of
    it by the walk grid. Adjacent lawns across the loop path are listed for overflow, not included."""
    if not spec:
        return
    zone = next(z for z in zones if z["kind"] == "audience")
    lawn = next(g for g in nib["ground"] if g["id"] == spec["lawn"])["poly"]
    ux, uy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(ux, uy)
    poly = clip_half_plane(lawn, a, (ux / n, uy / n))
    blocked = [bb["poly"] for bb in buildings if bb["id"] == "bp-main-stage"] + \
              [z["poly"] for z in zones if z.get("block")]
    xs, ys = [p[0] for p in poly], [p[1] for p in poly]
    free = [(x + 1, y + 1) for x in range(int(min(xs)), int(max(xs)) + 1, 2) for y in range(int(min(ys)), int(max(ys)) + 1, 2)
            if geo.point_in_ring(x + 1, y + 1, poly) and not any(geo.point_in_ring(x + 1, y + 1, q) for q in blocked)]
    ground = {g["id"]: g for g in nib["ground"]}
    zone.update(poly=poly, src="nibiru-geojson", geo=spec["lawn"], note=spec["src"],
                area_free_m2=len(free) * 4,
                overflow=[{"ground": gid, "area_m2": round(abs(geo.ring_area(ground[gid]["poly"])))} for gid in spec["overflow"]])
    zone.pop("err_m", None)
    main = next(p for p in places if p["id"] == "bp-main-stage")
    main["crowdX"], main["crowdY"] = r1(sum(p[0] for p in free) / len(free)), r1(sum(p[1] for p in free) / len(free))


def build_bp(nib=None):
    nib = nib or build_nibiru()
    ov = load_json(SRC / "bp-overlay.json")
    pairs, names = bp_pairs(nib)
    fit = PosterFit(pairs)
    ed = copy.deepcopy(nib)
    ed["edition"] = "beach-please"
    ed["unplaced"] = []  # NIBIRU vendors

    hidden_b = set(ov["hidden"]["buildings"])
    ed["buildings"] = [b for b in ed["buildings"] if b["id"] not in hidden_b]
    ed["props"] = [p for p in ed["props"] if p["kind"] not in ov["hidden"]["prop_kinds"]]
    # Facility layer comes from the BP poster, not NIBIRU's. Stands, rides and shops stay.
    facility = {"bar", "toilet", "medical", "topup", "police", "atm", "gate", "checkin", "locker", "tickets",
                "cupreturn", "info", "vip"}
    # NIBIRU's tenants (food, shops, cafés, sponsor activations, help desk) are NIBIRU 2026 and opened after
    # Beach, Please!; no source lists BP's vendors. Keep only the permanent attractions the BP poster draws,
    # and the real surroundings (car parks, camping, the station). The stand buildings stay drawn.
    keep = set(ov["keep_places"]["ids"]) | {"nib-camping", "nib-parking-1", "nib-parking-2", "costinesti-station"}
    dropped = [p for p in ed["places"] if p["cat"] not in facility and p["cat"] != "stage" and p["id"] not in keep]
    ed["places"] = [p for p in ed["places"] if p["id"] in keep and p.get("building") not in hidden_b]
    for p in ed["places"]:
        p.pop("legend", None)
        p.pop("desc", None)  # NIBIRU's text; BP texts below where a BP source has one
        p.pop("aka", None)
        p.update(ov["keep_places"]["names"].get(p["id"], {}))
    bp_notes = [f"{len(dropped)} NIBIRU tenants and services not shown: no Beach, Please! source places them"]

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
    # The stage front is the catwalk direction (stage -> B-stage on the poster): towards the crowd.
    ux, uy = b2[0] - a[0], b2[1] - a[1]
    n = math.hypot(ux, uy)
    next(b for b in ed["buildings"] if b["id"] == "bp-main-stage")["front"] = [round(ux / n, 3), round(uy / n, 3)]
    # The catwalk and B-stage are not drawn or labelled: they serve no visitor, and the Golden Circle
    # (built from the catwalk line below) already blocks that ground for routing.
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
    gc = golden_circle(ov.get("golden_circle"), a, b2, cw, fit, ed["buildings"], zones)
    if gc:
        zone, gate = gc
        zones.append(zone)
        main_audience(ov.get("main_audience"), zones, places, nib, ed["buildings"], a, b2)
        places.append({"id": "bp-golden-circle", "name": "Golden Circle", "cat": "vip",
                       "x": r1(geo.ring_centroid(zone["poly"])[0]), "y": r1(geo.ring_centroid(zone["poly"])[1]),
                       "src": "inferred", "inferred": True, "err_m": zone["err_m"], "note": zone["note"],
                       "entry": gate, "entry_src": "golden-circle-gate",
                       "desc": "Fenced standing area right in front of the Main Stage, for Golden Circle "
                               "tickets (sold with Ultra VIP). Enter from the corner by the VIP platform."})
        places.append({"id": "bp-golden-circle-gate", "name": "Golden Circle entrance", "cat": "gate",
                       "x": gate[0], "y": gate[1], "src": "inferred", "inferred": True, "err_m": zone["err_m"],
                       "note": "2025 official map: 'Golden Circle gate access' at the crowd-side corner of the VIP platform"})
    # Gates
    for g in ov["gates"]:
        places.append(place_at(g["id"], g["name"], "gate", g["px"]))
    # Facility icons
    for cat, pts in ov["icons"].items():
        for i, px in enumerate(pts, 1):
            places.append(place_at(f"bp-{cat}-{px[0]}x{px[1]}", FACILITY_NAME.get(cat, cat.title()), cat, px))
    # Things the BP poster draws that are not icons (bus station, check-in row), traced in poster pixels.
    for f in ov["poster_places"]:
        q = place_at(f["id"], f["name"], f["cat"], f["px"], snap=False, note=f["src"])
        if f.get("count"):
            q["count"] = f["count"]
        places.append(q)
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
        "notes": nib["accuracy"]["notes"] + bp_notes + [
            "Golden Circle: outline inferred from the official 2025 map's arrangement, sized from 2026 geometry (see zone bp-golden-circle).",
            "Essence Stage at the NIBIRU Center Stage structure is inferred (3 stages, 3 stage structures on the poster).",
        ],
    }
    ed = finish(ed)
    ed["ops"] = ops.bp_ops()
    ops.tag_barriers(ed, ed["ops"])
    return ed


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

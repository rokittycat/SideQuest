"""Builds map/data/built/<edition>.json from verified sources.

    python -I -X utf8 map/tools/build.py          # writes both editions

Sources and their accuracy are documented in map/docs/sources-and-accuracy.md.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import geo  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
NIB = ROOT / "nibiru-data"
DIST = ROOT / "map" / "data" / "built"

WALKABLE_SURFACES = {"alee", "piațetă", "beton", "terasă", "nisip", "iarbă"}
# Building footprints people walk across rather than around (same list as algorithms/prototypes/walkgraph.py).
OPEN_FLOOR_NAMES = {"Nibiru Arena", "Camping", "Parking 1", "Parking 2", "Bus Stop", "Beer Garden",
                    "Hype Play", "Parc de distracții", "Mina Square", "Ultra VIP",
                    "Energy Games Roller Rink", "Basketball Court"}

# Display categories. Entity categories from OMNIS are too coarse (stages are "entertainment").
STAGES = {"center-stage", "nibiru-arena", "the-fool", "scena-2", "scena"}
RIDES = {"ferris-wheel", "fly-tower", "enterprise", "pendul", "blockbuster-line", "lobster-pot-line",
         "pista-cu-masinute", "rebound-island", "colours-islands", "hook-a-duck", "ring-toss"}
ENTITY_CAT = {"food": "food", "coffee": "coffee", "shopping": "shop", "beauty": "shop",
              "nightlife": "bar", "activities": "activity", "entertainment": "activity",
              "health": "medical", "events": "stage", "financial": "service",
              "government": "service", "transport": "transport"}
FACILITY_RULES = [  # (regex on building name, cat) for buildings that no entity points at
    (r"^BAR\b|Bar$|^B10\b", "bar"), (r"^WC", "toilet"), (r"Medical", "medical"),
    (r"^Poarta Acces", "gate"), (r"^Top-up", "topup"), (r"^MAI$", "police"),
    (r"^Parking", "parking"), (r"^Bus Stop", "transport"), (r"^Camping", "camping"),
    (r"^Scena", "stage"), (r"VIP", "vip"), (r"^Receptie", "info"),
    (r"^(Backstage|Tehnic|Depozitare|Birou)", None),  # staff-only, not a place
]


def slug(s):
    s = s.lower()
    for a, b in (("ă", "a"), ("â", "a"), ("î", "i"), ("ș", "s"), ("ş", "s"), ("ț", "t"), ("ţ", "t")):
        s = s.replace(a, b)
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def r1(v):
    return round(v, 2)


def poly_local(geom):
    ring = geom["coordinates"][0]
    pts = [geo.to_local(*c[:2]) for c in ring]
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
            return cat, True
    return "shop", False


def build_nibiru():
    feats = json.loads((NIB / "venue-geometry.geojson").read_text(encoding="utf8"))["features"]
    ents = json.loads((NIB / "entities.json").read_text(encoding="utf8"))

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
            buildings.append(b)
        else:
            x, y = geo.to_local(*g["coordinates"][:2])
            props.append({"id": p["id"], "kind": p["type"], "x": r1(x), "y": r1(y),
                          "h": p.get("height_m"), "color": p.get("color")})

    bcent = {b["id"]: geo.ring_centroid(b["poly"]) for b in buildings}
    places, notes = [], []
    real = [e for e in ents if not e["is_dummy"] and e["type"] != "hub"]
    real_names = {slug(e["name"]) for e in real if e["type"] != "agent"}
    linked_buildings = set()
    for e in real:
        if e["type"] == "agent" and slug(e["name"]) in real_names:
            continue  # OMNIS agent twin of a real stand
        bid = (e.get("venue_feature_ids") or [None])[0]
        ex, ey = geo.to_local(e["lng"], e["lat"])
        place = {"id": e["public_id"], "name": e["name"], "cat": entity_cat(e), "sub": e["category"],
                 "desc": e.get("description") or None}
        if bid in bcent:
            x, y = bcent[bid]
            place.update(x=r1(x), y=r1(y), building=bid, src="nibiru-geojson")
            linked_buildings.add(bid)
            d = ((x - ex) ** 2 + (y - ey) ** 2) ** 0.5
            if d > 15:
                notes.append(f"{e['public_id']}: entity pin {d:.0f} m from building {bid}; building used")
        elif abs(ex) < 1500 and abs(ey) < 1500:
            place.update(x=r1(ex), y=r1(ey), src="nibiru-entity")
        else:
            notes.append(f"{e['public_id']}: dropped, pin is {(ex*ex+ey*ey)**.5/1000:.1f} km from the site")
            continue
        places.append(place)

    for b in buildings:  # facilities with a footprint but no entity
        if b["id"] in linked_buildings or b.get("entity") or not b["name"]:
            continue
        cat, known = facility_cat(b["name"])
        if cat is None:
            b["staff"] = True
            continue
        x, y = bcent[b["id"]]
        pid = "nib-" + slug(b["name"])
        if any(p["id"] == pid for p in places):
            pid += "-" + b["id"].split("-")[1]
        places.append({"id": pid, "name": b["name"], "cat": cat, "x": r1(x), "y": r1(y),
                       "building": b["id"], "src": "nibiru-geojson"})

    for p in places:
        p["lon"], p["lat"] = (round(v, 7) for v in geo.to_wgs(p["x"], p["y"]))

    xs = [c[0] for f in ground + buildings for c in f["poly"]]
    ys = [c[1] for f in ground + buildings for c in f["poly"]]
    return {
        "edition": "nibiru", "version": 1,
        "origin": {"lat": geo.LAT0, "lon": geo.LON0},
        "bounds": [r1(min(xs)), r1(min(ys)), r1(max(xs)), r1(max(ys))],
        "ground": ground, "buildings": buildings, "props": props, "places": places,
        "barriers": [], "gates": [p["id"] for p in places if p["cat"] == "gate"],
        "accuracy": {"base": "NIBIRU official map geometry (nibiru.net/en/map), WGS84", "notes": notes},
    }


def write(ed):
    DIST.mkdir(parents=True, exist_ok=True)
    out = DIST / f"{ed['edition']}.json"
    out.write_text(json.dumps(ed, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    return out


if __name__ == "__main__":
    out = write(build_nibiru())
    print(out, out.stat().st_size, "bytes")

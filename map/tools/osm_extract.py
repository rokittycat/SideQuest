"""Extracts the surroundings layer (roads, rail, coast, town buildings, parking, camping) from an
OpenStreetMap Overpass JSON dump into map/data/src/osm-context.json (local metres).

    python -I -X utf8 map/tools/osm_extract.py <overpass.json>

Overpass query used (2026-12-12, https://overpass-api.de/api/interpreter):
    [out:json][timeout:120];
    (nwr(43.950,28.625,43.980,28.660););
    out geom;
Data © OpenStreetMap contributors, ODbL 1.0.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import geo  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "data" / "src" / "osm-context.json"
BOX = (-1300, -1300, 1500, 1300)  # local metres kept around the site
VENUE_WAY = 1366545872            # amenity=events_venue "Nibiru"
NIBIRU_PARKING = {1300278466, 1300278467}
CAMPING = 1300278469
COASTLINE = [70416977, 70416978]  # south -> north; OSM convention: land on the left


def pts(e):
    return [[round(v, 1) for v in geo.to_local(n["lon"], n["lat"])] for n in e.get("geometry") or [] if n]


def near(p):
    return any(BOX[0] <= x <= BOX[2] and BOX[1] <= y <= BOX[3] for x, y in p)


def road_class(h):
    if h in ("trunk", "primary", "secondary", "tertiary"):
        return "major"
    if h in ("residential", "unclassified", "living_street", "service"):
        return "minor"
    if h in ("track",):
        return "track"
    return "path"


def extract(raw):
    el = raw["elements"]
    ways = {e["id"]: e for e in el if e["type"] == "way"}
    venue_paths = set()
    out = {"source": "OpenStreetMap via Overpass, " + raw.get("osm3s", {}).get("timestamp_osm_base", "?"),
           "license": "© OpenStreetMap contributors, ODbL 1.0",
           "roads": [], "rail": [], "platforms": [], "buildings": [], "beach": [], "breakwaters": [],
           "parking": [], "camping": [], "venue": None, "sea": None, "green": [], "labels": []}
    for w in ways.values():
        t, p = w.get("tags", {}), pts(w)
        if not p or not near(p):
            continue
        if w["id"] == VENUE_WAY:
            out["venue"] = p
        elif w["id"] in NIBIRU_PARKING:
            out["parking"].append({"id": f"osm-{w['id']}", "name": "Parcare NIBIRU", "poly": p})
        elif w["id"] == CAMPING:
            out["camping"].append({"id": f"osm-{w['id']}", "name": t.get("name", "Camping"), "poly": p})
        elif "highway" in t and t["highway"] not in ("crossing",):
            if t["highway"] == "pedestrian" and str(w["id"]).startswith("15390576"):
                venue_paths.add(w["id"])  # in-park paths: the venue geometry already covers them
                continue
            out["roads"].append({"cls": road_class(t["highway"]), "name": t.get("name"), "line": p,
                                 "area": t.get("area") == "yes"})
        elif t.get("railway") == "rail":
            out["rail"].append(p)
        elif t.get("railway") == "platform":
            out["platforms"].append(p)
        elif "building" in t:
            out["buildings"].append(p)
        elif t.get("natural") == "beach":
            out["beach"].append(p)
        elif t.get("man_made") == "breakwater":
            out["breakwaters"].append(p)
        elif t.get("amenity") == "parking":
            out["parking"].append({"id": f"osm-{w['id']}", "name": t.get("name", "Parcare"), "poly": p})
        elif t.get("leisure") in ("garden", "park") or t.get("landuse") in ("grass", "meadow", "forest"):
            if not str(w["id"]).startswith("15454510"):  # in-park gardens: covered by venue geometry
                out["green"].append(p)
    coast = [pt for wid in COASTLINE for pt in pts(ways[wid])]
    # Sea polygon: the coastline plus the box's east side (land is left of the south->north line).
    x1, y1 = BOX[2] + 2000, BOX[3] + 2000
    out["sea"] = coast + [[x1, coast[-1][1]], [x1, y1 * -1], [coast[0][0], y1 * -1]]
    for e in el:
        t = e.get("tags", {})
        if e["type"] == "node" and t.get("railway") == "station":
            x, y = geo.to_local(e["lon"], e["lat"])
            out["labels"].append({"kind": "station", "name": t.get("name", "Gara"), "x": round(x, 1), "y": round(y, 1)})
        if e["type"] == "way" and e["id"] == 31137490:  # Epava Evangelia (shipwreck)
            p = pts(e)
            out["labels"].append({"kind": "wreck", "name": t.get("name"), "x": p[0][0], "y": p[0][1]})
    seen = set()
    for r in out["roads"]:  # one label per named street, at its longest segment's midpoint
        if r["name"] and r["name"] not in seen and r["cls"] != "path":
            seen.add(r["name"])
    return out


if __name__ == "__main__":
    raw = json.loads(Path(sys.argv[1]).read_text(encoding="utf8"))
    ctx = extract(raw)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(ctx, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(OUT, OUT.stat().st_size, "bytes", {k: len(v) for k, v in ctx.items() if isinstance(v, list)})

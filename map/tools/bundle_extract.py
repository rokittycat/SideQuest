"""Extract the official NIBIRU map's own label tables from its JS bundle.

nibiru.net/harta labels every building from tables compiled into its Three.js bundle (not from the
OMNIS entity API). nibiru-data/raw/map-bundle.js is a copy of that bundle (2026-12-12; byte-for-byte
the same size as the live chunk on that date). This pulls out:

  labels     nib-id -> {name, description, category}   ("Exploreaza" list, 182 stands)
  facilities nib-id -> {name}                           (gates, WC, medical tent)
  categories nib-id -> category key                     (pin colour / filter)
  slugs      nib-id -> OMNIS entity public_id           (link to entities.json)
  aliases    nib-id -> [extra names]                    (search aliases)
  models     extra 3D models that are not in venue-geometry.geojson (local metres, the bundle's frame)

Writes map/data/src/nibiru-bundle-labels.json.  Run: python map/tools/bundle_extract.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = ROOT / "nibiru-data" / "raw" / "map-bundle.js"
OUT = ROOT / "map" / "data" / "src" / "nibiru-bundle-labels.json"


def grab(src, i):
    """Return the balanced {...} or [...] literal starting at src[i]."""
    depth, j, ins, esc = 0, i, False, False
    while True:
        ch = src[j]
        if ins:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                ins = False
        elif ch == '"':
            ins = True
        elif ch in "{[":
            depth += 1
        elif ch in "}]":
            depth -= 1
            if depth == 0:
                return src[i:j + 1]
        j += 1


def js_to_json(s):
    s = re.sub(r'([{,])([A-Za-z_$][A-Za-z0-9_$]*):', r'\1"\2":', s)
    s = re.sub(r'(?<=[:\[,])(-?)\.(\d)', r'\g<1>0.\2', s)
    return json.loads(s.replace("!0", "true").replace("!1", "false"))


def literal_after(src, anchor, offset_char="{"):
    i = src.index(anchor)
    return js_to_json(grab(src, src.index(offset_char, i)))


def extract(src):
    # Label dictionary: the object literal whose first entry is "nib-158":{name:"Alibaba"...
    i = src.index('"nib-158":{name:"Alibaba"')
    labels = js_to_json(grab(src, src.rindex("{", 0, i)))
    # Facility names: E={"nib-008":{name:"Poarta Acces 2"}...
    i = src.index('{"nib-008":{name:"Poarta Acces 2"}')
    facilities = js_to_json(grab(src, i))
    # Category map ends right before d={"nib-157":["VMax"]}
    i = src.index('"nib-407":"activities","nib-planet":"entertainment"}')
    start = src.rindex('={', 0, i) + 1
    categories = js_to_json(grab(src, start))
    aliases = js_to_json(grab(src, src.index('{"nib-157":["VMax"]}')))
    models = js_to_json(grab(src, src.index('[{id:"nib-407"')))
    # nib-id -> entity slug: object containing "nib-405":"space-theater"
    i = src.index('"nib-405":"space-theater"')
    j = src.rindex('Object.fromEntries(Object.entries({', 0, i) if 'Object.fromEntries(Object.entries({' in src[:i] else None
    slugs = js_to_json(grab(src, src.index("{", j))) if j is not None else {}
    # Stand facing (which side the counter / entrance is on). Same precedence as the official renderer:
    # lV (12 hard-coded letters) <- per-feature "face" letters (venue-geometry.geojson) <- lG vectors unless in lW.
    lv = js_to_json(grab(src, src.index("{", src.index("lV={"))))
    lg = js_to_json(grab(src, src.index("{", src.index("let lG={"))))
    lw = js_to_json(grab(src, src.index("[", src.index("lW=new Set("))))
    e8 = js_to_json(grab(src, src.index("{", src.index(",e8={") + 1)))
    lc = js_to_json(grab(src, src.index("{", src.index("lC={"))))
    return {
        "source": "nibiru-data/raw/map-bundle.js (nibiru.net/harta bundle, 2026-12-12)",
        "facing": {"face_letters": lv, "vectors": lg, "vectors_camera_only": lw, "camera_defaults": e8,
                   "rot_deg": lc, "letter_vectors": {"N": [0, 1], "S": [0, -1], "E": [1, 0], "W": [-1, 0]}},
        "labels": labels, "facilities": facilities, "categories": categories,
        "aliases": aliases, "models": models, "slugs": slugs,
    }


def main():
    data = extract(BUNDLE.read_text(encoding="utf8"))
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf8")
    print(f"labels {len(data['labels'])}, facilities {len(data['facilities'])}, "
          f"categories {len(data['categories'])}, slugs {len(data['slugs'])}, models {len(data['models'])} -> {OUT.name}")


if __name__ == "__main__":
    main()

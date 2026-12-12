# Data format

`python -I -X utf8 map/tools/build.py` writes three files to `map/data/built/`. They are committed, so the map and the app need no build step.

| File | What |
|---|---|
| `nibiru.json` | The NIBIRU season edition |
| `beach-please.json` | The Beach, Please! 2026 edition: the NIBIRU base, plus the festival layer, minus objects the festival removed |
| `context.json` | Surroundings from OpenStreetMap, shared by both editions |

## Coordinates

All geometry is in **local metres**: `x` east and `y` north of the origin `43.964672 N, 28.643956 E`. The projection is equirectangular. Over the 1.6 km site its error against a true projection is under 1 cm.

```
x = (lon − 28.643956) · 111320 · cos(43.964672°)
y = (lat − 43.964672) · 111320
```

The same origin and formula are used everywhere:
- `map/tools/geo.py`
- `map/web/core/project.js`
- `algorithms/prototypes/walkgraph.py`

Places also carry `lon` and `lat`.

## Edition file

```jsonc
{
  "edition": "nibiru" | "beach-please",
  "origin": {"lat": 43.964672, "lon": 28.643956},
  "bounds": [x0, y0, x1, y1],          // all venue features, including the 1.6 km rail strip
  "ground":    [{"id": "surf-053", "type": "alee", "walk": true, "poly": [[x, y], ...]}],
  "buildings": [{"id": "nib-002", "name": "Hype Play", "h": 9.6, "cls": "P+2", "model": null,
                 "poly": [...], "open": true, "entity": "hype-play", "staff": false, "sketch": false,
                 "tiers": [{"h": 6.4, "poly": [...]}],   // upper floors with their own footprint (from 0 to h)
                 "src": "nibiru-bundle-model"}],          // only on the two bundle-only models (model: "box")
  "props":     [{"id": "p3-020", "kind": "tree|tree2|sphere|dome", "x": 0, "y": 0, "h": 6, "color": "#f353e6"}],
  "places":    [{"id": "kfc", "name": "KFC", "cat": "food", "x": 0, "y": 0, "lon": 0, "lat": 0,
                 "building": "nib-123", "src": "nibiru-geojson|nibiru-entity|poster-fit|osm|nibiru-sketch", "err_m": 9.6,
                 "aka": ["Ursus Sports Bar"],  // other names (OMNIS name when the official label differs, aliases)
                 "osm": "osm-1300278467",      // src osm: the OSM feature the label sits on
                 "legend": {"group": "food", "key": "20", "label": "Kfc"},
                 "crowdX": 0, "crowdY": 0,     // stages: where the audience stands
                 "inferred": true, "note": "...", "desc": "..."}],
  "zones":     [{"id": "bp-vip-platform", "kind": "vip|audience", "poly": [...], "walk": false, "block": true,
                 "src": "...", "err_m": 12.3, "poster_check_m": 2.4}],
  "barriers":  [{"id": "...", "line": [[x, y], ...]}],
  "accuracy":  {"base": "...", "loo_rms_m": 9.5, "landmarks": [...], "notes": [...]}
}
```

### Ground types

| Type | Meaning |
|---|---|
| `alee` | Path |
| `piațetă` | Small plaza |
| `terasă` | Terrace |
| `beton` | Concrete |
| `nisip` | Sand |
| `iarbă` | Grass |
| `sine` | Rail |

All types are walkable except `sine`.

### Place categories (`cat`)

`stage`, `gate`, `bar`, `food`, `coffee`, `toilet`, `medical`, `topup`, `atm`, `police`, `info`, `checkin`, `locker`, `tickets`, `cupreturn`, `ride`, `activity`, `shop`, `vip`, `camping`, `transport`, `service`

## Walkability (for heatmaps and routing)

`map/web/core/walkgrid.js` rasterises the walking surface in this order (later steps overwrite earlier ones):
1. Ground: walkable if `walk`, otherwise blocked.
2. Zones with `walk`: walkable.
3. Buildings: walkable if `open` (arena floor, Hype Play, roller rink and so on), otherwise blocked. Stages, the catwalk and the B-stage are blocked.
4. Zones with `block`: blocked (the BP VIP platform for general-admission routes).
5. Barriers: blocked lines.

Anything else is unknown, and treated as blocked.

These are the same rules as `algorithms/prototypes/walkgraph.py`. `astar()` on a 2 m grid matches its walk matrix within 15% (`map/web/test/`).

## `context.json`

These come from OSM via `map/tools/osm_extract.py`:
- `roads` (`cls: major|minor|track|path`)
- `rail`, `platforms`
- `buildings` (the town)
- `beach`, `breakwaters`, `green`
- `parking`, `camping`
- `venue` (the NIBIRU site outline)
- `sea` (built from the coastline)
- `labels` (the station and the Evangelia wreck)

Data © OpenStreetMap contributors, ODbL 1.0.

## Inputs (`map/data/src/`)

| File | What |
|---|---|
| `osm-context.json` | The OSM extract, generated |
| `nibiru-legend.json` | Legend audit: poster legend ↔ entities and buildings, plus poster-only facilities |
| `bp-landmarks.json` | Pixel ↔ geometry pairs for georeferencing the BP poster, plus the pairs left out and why |
| `bp-overlay.json` | BP structures traced in poster pixels (stages, catwalk, zones, gates, facility icons) and the NIBIRU objects hidden during BP |

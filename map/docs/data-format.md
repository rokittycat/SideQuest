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
                 "poly": [...], "open": false, "entity": "hype-play", "staff": false, "sketch": false,
                 "tiers": [{"h": 6.4, "poly": [...]}],   // upper floors with their own footprint (from 0 to h)
                 "src": "nibiru-bundle-model"}],          // only on the two bundle-only models (model: "box")
  "props":     [{"id": "p3-020", "kind": "tree|tree2|sphere|dome", "x": 0, "y": 0, "h": 6, "color": "#f353e6"}],
  "places":    [{"id": "kfc", "name": "KFC", "cat": "food", "x": 0, "y": 0, "lon": 0, "lat": 0,
                 "building": "nib-123", "src": "nibiru-geojson|nibiru-entity|poster-fit|osm|nibiru-sketch|inferred", "err_m": 9.6,
                 "aka": ["Ursus Sports Bar"],  // other names (OMNIS name when the official label differs, aliases)
                 "brand": "Cartofisserie",     // only when a food/coffee/shop brand has several stands: the name then adds
                                               //   where each is ("Cartofisserie · Beer Garden", "… · East"); ids unchanged
                 "count": 6, "merged": ["poster-checkin-1233x262", ...], "parts": ["nib-321", ...],
                                               // one place for a cluster the source draws as several icons or counters:
                                               //   how many, the ids it replaces, their buildings (see "Fan names")
                 "osm": "osm-1300278467",      // src osm: the OSM feature the label sits on
                 "legend": {"group": "food", "key": "20", "label": "Kfc"},
                 "crowdX": 0, "crowdY": 0,     // stages: where the audience stands
                 "inferred": true, "note": "...", "desc": "...",
                 "entry": [x, y],              // where a walker reaches it: a walkable cell (see "Entries")
                 "entry_src": "official-face|official-vector|official-camera|inferred-path-side|position+snapped|...",
                 "face": "N",                  // the side the entry is on, when the stand has a front
                 "entry_moved_m": 4.7,         // only when the entry had to move to reach the network
                 "same_as": "nib-poarta-acces-1", "same_as_m": 98,  // OSM fence gate: the same entrance as that place;
                                               //   apps show only the other one
                 "fence_gate": "gate-general-access-parcare"}],     // on that entrance: its surveyed fence opening
  "staffPlaces": [{..., "cat": "staff", "staff": true}],  // Tehnic, Backstage, Depozitare, Birou: same shape as
                                               //   places, kept OUT of places so no fan surface can reach them
  "unplaced":  [{"id": "ent-little-new-york", "name": "Little New York", "cat": "food",
                 "note": "..."}],              // real vendors whose location is not published (no x/y); NIBIRU only
  "zones":     [{"id": "bp-vip-platform", "kind": "vip|audience|golden-circle", "poly": [...], "walk": false, "block": true,
                 "src": "nibiru-geojson|poster-fit|inferred", "err_m": 12.3, "poster_check_m": 2.4,
                 "access": "...", "size_m": {"depth": 35, "width": 112, "area_m2": 3609},  // golden-circle only
                 "area_free_m2": 15436, "overflow": [{"ground": "surf-069", "area_m2": 5149}]}],  // audience only
  "walkBounds": [-1100, -900, 700, 850], // the walk grid's extent: site, station, parking, camping
  "approach":  [{"id": "osm-road-1", "cls": "minor|path|...", "width": 5.0, "line": [...], "src": "osm"},
                {"id": "...", "poly": [...], "src": "osm"}],      // streets and paths outside the venue
  "barriers":  [{"id": "site-perimeter", "kind": "perimeter|enclosure|railway", "line": [...],
                 "building": "nib-155",                           // enclosures: the walled building
                 "access": "ticketed|mixed", "capacity": 30000, "hours": "...", "src": "..."}],
  "openings":  [{"id": "...", "kind": "gate|rail-crossing|enclosure-gap|gap", "line": [...],
                 "status": "open|unverified|inferred", "src": "osm node ..."}],
  "site":      {"perimeter": [[x, y], ...], "gates": ["gate-general-access-parcare", ...], "src": "osm way ..."},
  "gridCheck": {"cell": 2, "w": 901, "h": 876, "walk": 115462, "block": 10455},
  "ops":       {...},                    // operations: see "Operations"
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

`stage`, `gate`, `bar`, `food`, `coffee`, `toilet`, `medical`, `topup`, `atm`, `police`, `info`, `checkin`, `locker`, `tickets`, `cupreturn`, `ride`, `activity`, `shop`, `vip`, `camping`, `transport`, `service`. `staff` places (staff-only buildings) are only in `staffPlaces`, never in `places`.

### Fan names

Every name in `places` is unique within an edition (tested), and reads as a fan would say it (`map/tools/names.py`):
- **Clusters become one place.** Same category and name within 15 m (the poster's 6 check-in lanes, one Ursus bar
  drawn as 5 counters, banks of lockers): the member nearest the middle keeps its id, with `count`, `merged` and `parts`.
- **Repeats get an area.** Two stands of one brand: "· Beer Garden" when inside it, else East/West of the twin.
  Side-by-side courts are numbered ("Padel Court 1", "Padel Court 2", west to east). Anything else that repeats
  ("Toilets", "Bar", "First aid") gets the nearest landmark a fan navigates by (a stage, entrance, the Beer Garden,
  the Ferris wheel…), each its own where possible, else that landmark's side: "Bar · Space Theatre, north-east".
- **Area suffixes use the landmark's own pin name**, so "First aid · NIBIRU Central Stage" matches the stage pin
  "NIBIRU Central Stage" (place names starting "Nibiru " are written "NIBIRU ", as the brand writes it).
- **Display names win over official short forms** ("MAI" → "Police (MAI)", the official label kept in `aka`), and a few
  cryptic labels are glossed ("BG 5" → "Coffee · Beer Garden", "BT" → "BT (Banca Transilvania)").
- **Descriptions are English.** NIBIRU's Romanian CMS text is translated in `map/data/src/desc-en.json` (Romanian
  names keep their diacritics). Five OMNIS texts that describe a different place are dropped.

Renames keep ids. Merges remove ids: the removed ids are in the survivor's `merged`, and the 2026-12-13 change
list is `map/docs/place-id-changes-2026-12-13.json`.

## Walkability (for heatmaps and routing)

The reference implementation is `map/tools/walkgrid.py`; `map/web/core/walkgrid.js` is a line-for-line port. Over `walkBounds`, on a 2 m grid, later steps overwrite earlier ones:
1. Approach: `approach` lines stroked `width` metres wide, polygons filled. Walkable.
2. Ground: walkable if `walk`, otherwise blocked.
3. Zones with `walk`: walkable.
4. Buildings: open floors painted walkable first, then closed buildings blocked, so a stand inside an open enclosure stays blocked whatever the list order. Only open-air grounds are open floors: the Arena and Beer Garden floors (behind their walls and gaps), the camping and the car parks. Attractions with boards, fences or equipment (roller rink, courts, car track, Hype Play), the VIP Zone, Mina Square and the stages are blocked; fans reach them at their `entry`.
5. Zones with `block`: blocked (the BP VIP platform for general-admission routes).
6. Barriers: stroked so a diagonal step cannot slip through.
7. Openings with `status: "open"`: stroked walkable, one cell of padding. `unverified` and `inferred` openings stay closed unless you ask for them (`include_unverified` / `includeUnverified`). The same goes for approach features with a `status` other than `open` (the camping → Parcare gate link, `connector-camping-parcare`).

**Enclosures.** The grid also carries `enclosure`, the enclosure number per cell (Arena, Beer Garden; 0 elsewhere). `astar()` in both implementations only enters an enclosure if the route starts or ends inside it. Nobody cuts through the ticketed Arena on the way somewhere else.

Anything else is unknown, and treated as blocked. Cell values: 0 unknown, 1 walk, 2 block.

**Check your own rasteriser against `gridCheck`.** Same cell size and bounds must give the same `w`, `h` and walk/block counts (the JS port matches within 0.2%; the Python reference is exact). `astar()` is 8-connected with no corner cutting.

### Entries

Every place whose `x, y` a walker cannot stand on (a closed building, a raised platform, an icon just off a path) has `entry`, a walkable cell reachable from the site gates. Route **to `entry`**, not to `x, y`. For stages, route to `crowdX, crowdY` when present.

How the entry side is chosen (`entry_src`):
- `official-face` / `official-vector`: NIBIRU's own facing tables (`face` letters, facing vectors). Checked against the geometry: the chosen front is more open than the back for 57 of 59 NIBIRU stands with a face.
- `enclosure-floor`: a stage inside a walled area (Arena, Beer Garden) faces that floor; its `crowdX/crowdY` is the floor centroid (`crowd_src`). Replaces the official camera angle, which no stage uses any more.
- `poster-front`: a front read off a source drawing (the BP Main Stage: its catwalk direction, towards the crowd).
- `inferred-path-side`: no official facing; the side with the most walkable ground in front.
- `…+snapped`, `…+nearest-reachable`: the entry was moved (`entry_moved_m`) to the nearest walkable cell reachable from the gates.

A place with no `entry` already stands on walkable ground reachable from the gates (open-floor buildings, lawn areas); route to `x, y`.

## Operations (`ops`)

NIBIRU: `season {open, close}`, `areas` and `rides` (each with `place`, access, prices, hours where published), `gates`, `bus_stop`, `visitors`, `unknown` (what we could not find), `sources`.

Beach, Please!: `dates`, `rules`, `attendance` (by day) and `attendance_total`, `schedule` (per day: `doors`, `close`, `sets [{stage, artist, start, end, confidence, place}]`), `schedule_notes`, `unknown`, `sources`. Only start times are published; `end` is `null`. A set whose stage is unknown has `stage: "other:unknown"` and `place: null`.

Barriers carry `access`, `capacity` and `hours` from `ops` (the Arena and the Beer Garden are ticketed separately from the promenade).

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
| `bp-overlay.json` | BP structures traced in poster pixels (stages, catwalk, zones, gates, facility icons, bus station, check-in), the NIBIRU objects hidden during BP, and `keep_places`: the NIBIRU attractions the BP poster still draws (all other NIBIRU tenants are left out of BP) |
| `desc-en.json` | English fan descriptions by place id, translated from the NIBIRU CMS text |
| `nibiru-bundle-labels.json` | The official map's label table, categories, facing tables and models (`map/tools/bundle_extract.py`) |
| `osm-access-raw.json` | Overpass snapshot of the fence, gates, paths and level crossings (2026-12-12) |
| `nibiru-operations.json`, `bp-2026-schedule.json` | Operations research, with sources (see `docs/research/*-operations.md`) |

### Stable ids

Place ids never depend on build order. Poster-only facilities are keyed on their poster pixel: `poster-locker-1675x590` (NIBIRU poster), `bp-bar-631x310` (BP poster).

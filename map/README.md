# NIBIRU & Beach, Please! map

The festival-site map for SideQuest: NIBIRU (Costinești, season 2026) and Beach, Please! 2026 on the same ground. It provides:
- a 2D map and a tilted semi-3D map in the browser;
- built data files for routing, heatmaps and crowd simulation (`algorithms/`) and the fan app (`app/`).

Accuracy comes first. Every position carries its source and, where it isn't exact, an error radius. See [`docs/sources-and-accuracy.md`](docs/sources-and-accuracy.md).

## Run it

From the repo root:

```
python -m http.server 8770 --bind 127.0.0.1
```

Then open:
- http://127.0.0.1:8770/map/web/app.html?edition=nibiru
- `?edition=beach-please` for Beach, Please! 2026
- `&view=3d` for the semi-3D view
- `&place=<id>` to open on a place

The tests are at http://127.0.0.1:8770/map/web/test/index.html.

## Rebuild the data

```
python -I -X utf8 map/tools/build.py        # writes map/data/built/*.json (committed)
python -I -X utf8 map/tools/test_build.py   # data tests
python -I -X utf8 map/tools/test_access.py  # fence, gates, entries, reachability, ops
```

The inputs are in `map/data/src/`, plus `nibiru-data/` (NIBIRU's own geometry and map bundle; owned by the partner, read only here). To refresh them:
- `map/tools/osm_extract.py` refreshes the OSM extract.
- `map/tools/bundle_extract.py` refreshes the official map's label tables.

## Use the data

Read [`docs/data-format.md`](docs/data-format.md). The short version:
- Local metres: `x` east, `y` north of 43.964672 N, 28.643956 E.
- `places[]` with stable ids. Route to `entry` when present, otherwise to `x, y`.
- The walking surface:
  - `ground`, `buildings`, `zones`, `approach` say where people can walk;
  - `barriers` are the fence, walls and rail;
  - `openings` are gates and crossings, each with a `status`.
  - `map/tools/walkgrid.py` is the reference rasteriser. Check yours against `gridCheck`.
- `ops`: season, prices, hours, capacities, the BP 2026 timetable and attendance.

## Layout

```
map/
  web/            the map app (no build step): core/ data + walk grid + A*, render2d/, render3d/ (Three.js), ui/, test/
  tools/          build.py and its helpers (geo, georef, access, ops, walkgrid, osm_extract, bundle_extract) + tests
  data/src/       inputs, each with its source
  data/built/     nibiru.json, beach-please.json, context.json
  docs/           data format, sources and accuracy, research reports
  assets/         the official posters
```

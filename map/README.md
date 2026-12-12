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
- `&view=tilt` for the tilted semi-3D map, `&view=3d` for the detailed 3D view, `&nav=1` for the navigation demo
- `&place=<id>` to open on a place

The tests are at http://127.0.0.1:8770/map/web/test/index.html.

## Navigation view (3D)

`createMap3D(el, ed, theme, { detail: 'full', time: 'day' | 'night' })` adds, on top of the 2D API:
- `setMe(x, y, headingDeg | null, accuracyM)` — the visitor's puck, with a heading cone and an accuracy circle. Pass `null` to hide it.
- `setFollow('off' | 'north' | 'heading')` — the follow camera. `'heading'` is heading-up, tilted 58°, with the visitor below the centre. Any gesture sets it to `'off'` and fires `on('follow', mode)` and a `view` event (`view.follow`).
- `setRoute(path)` — the route as a glowing ribbon with flowing chevrons; the walked part dims.
- `setTarget(x, y, label | null)` — the mission beacon, with a gold chip showing the label and the distance.

It throws an `Error` with `code: 'NO_WEBGL'` when WebGL is missing. The demo is `app.html?edition=nibiru&nav=1` (`&time=day`, `&to=<place id>`).

## Performance

Measured in headless Chrome at 390 × 844 with a device pixel ratio of 3, on an Intel UHD iGPU. "4x" means Chrome's CPU throttled 4x, standing in for a mid-range phone. See the dates in the git log; this machine also runs other work, so single runs vary by ±30%.

**2D** (`render2d`, what the fan app ships), 4x CPU. Long tasks are main-thread tasks over 50 ms. "Before" is one run on 12 Dec 2026; "after" is the range over 2 runs.

| | NIBIRU before | NIBIRU after | Beach, Please! before | Beach, Please! after |
| --- | --- | --- | --- | --- |
| Pan, 4 s: long tasks (longest) | 1 (53 ms) | 1–4 (≤ 65 ms) | 0 | 0 |
| Zoom, 3 s of wheel or pinch: long tasks (longest) | 56 (103 ms) | 0–2 (≤ 56 ms) | 14 (65 ms) | 0 |
| Fly-to, 5 flights in 3 s: long tasks (longest) | 75 (159 ms) | 30–57 (≤ 114 ms) | 84 (149 ms) | 18–36 (≤ 129 ms) |
| First map frame, warm cache | – | 0.3–1.5 s | 1.1 s | 0.7–1.4 s |

On a cold cache NIBIRU's first map frame takes 2.6–3.2 s here. That covers fetching the modules and about 390 KB of uncompressed JSON from a local Python server, all under the 4x throttle.

What's left in 2D: a fly-to still re-rasterizes the SVG about every 150 ms (roughly 100 ms each under the 4x throttle). The fix would be to split the large merged context paths into tiles, so the browser can skip the parts off screen.

**3D** (`render3d`, detailed view, navigation demo in heading-up follow), in frames per second.

| | before (1x) | after (1x) | after (4x CPU) |
| --- | --- | --- | --- |
| NIBIRU night | 35 | 64 | 28 steady (30 fps cap), p95 frame 44 ms |
| NIBIRU day | – | 58 | 28–41 |
| Beach, Please! night | 46 | 60 | 28 steady (30 fps cap), p95 frame 42 ms |
| Beach, Please! day | – | 53 | 28–41 |

Before these fixes the 4x run gave 14 fps under tracing. With 4x CPU, three.js itself takes about 15 ms a frame (62 draw calls), so the cap holds 30.

What made the difference:
- **2D:** during a gesture or a fly-to the SVG layers move by CSS transform, and the `viewBox` is written once the view is still. The layers are drawn with half a screen of margin, so pans show map, not blank edges. Pins write to the DOM only what changed. The map no longer reads the container size per pin, which forced a layout for every pin.
- **3D:** the container size is cached, which removed the same per-pin layout (about 20 ms a frame). Other changes:
  - the shadow map renders once;
  - shadows use PCF instead of soft PCF;
  - the static world's matrices are frozen;
  - pins use CSS containment;
  - the food, bar and shop pins hide while navigating heading-up.

  A frame governor caps slow devices at a steady 30 fps rather than an uneven 25–45. It lowers the pixel ratio only if frames still take over 40 ms.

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

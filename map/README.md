# NIBIRU & Beach, Please! map

The festival-site map for SideQuest: NIBIRU (Costinești, season 2026) and Beach, Please! 2026 on the same ground. It provides:
- a 2D map, a tilted semi-3D map and a detailed 3D map in the browser;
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

## What a fan sees

- **Light by default.** Both editions open in a light palette in 2D, Tilt and 3D. Beach, Please! follows its light-green site poster, with lime as the accent. The night look is an option of the 3D views (`&time=night`). On a night scene the page's panels switch to dark glass, so the scale and attribution stay readable.
- **No staff places.** Staff and production places (`cat: "staff"`, tier 0) and the OSM fence gates that duplicate an entrance (`same_as`) never appear as pins, in search, in the layer chips or the legend, or through `?place=` links. Clicking their buildings in 3D selects nothing. Every fan surface goes through one helper, `isFanPlace(p)` in `editions/themes.js`.
- **Pins and labels** (`ui/overlay.js`):
  - Every stage is always on the map, with its name. Two stages closer than a pin (as at site zoom) are nudged apart, and a stage's name may go below or above its pin when the sides are taken.
  - Entrances are named from 2 m/px.
  - Tier-1 dots (stages, entrances, first aid) are placed before any label, and may overlap each other a little, so a label never hides them.
  - At area zoom (0.2–0.42 m/px), a named stand shows only when its name fits. At street zoom every icon shows.
  - Nothing goes under the page's panels. Each panel's rectangle is read from its layout (`getClientRects`, since every panel is `position: fixed`), and `fit()` frames the site between the top bar and the right-hand rail.
- **Opening view.** `ed.focus` is the extent of the places a fan uses plus the stage decks, so it leaves out the long lot north of the fence, the empty lots in the south and the camping field. 2D fits it 12 px inside the free area. Tilt and 3D frame its points as the camera sees them: with the railway-vertical bearing the site lines up with the screen and fills the free width. They open at 46°.
- **3D stages and ground.** Festival zones (the Golden Circle, audience fields) are a tint over the ground beneath, as in 2D. Paving is faint 2 m slabs. A stage house over 28 m wide (the Beach, Please! Main Stage) gets two portrait side screens on frames.
- **Beacon chip.** When the route ends at the target and the visitor is on it, the chip shows the metres left along the route.
- **No CDN.** `app.html` loads three.js 0.160 and the fonts from `web/vendor/` (see its README).
- **Renderer API** (2D and 3D alike):
  - `fit(box?, pad?)` frames a box (by default the venue) inside the area left free by `setPadding({ top, right, bottom, left, rects })`.
  - `flyTo(x, y, mpp?, ms?)` accepts `ms = 0`.
  - `mode` is `'light'` or `'dark'`, the scene's light.

## Navigation view (3D)

`createMap3D(el, ed, theme, { detail: 'full', time: 'day' | 'night' })` adds, on top of the 2D API:
- `setMe(x, y, headingDeg | null, accuracyM)` — the visitor's puck, with a heading cone and an accuracy circle. Pass `null` to hide it.
- `setFollow('off' | 'north' | 'heading')` — the follow camera. `'heading'` is heading-up, tilted 58°, with the visitor below the centre. Any gesture sets it to `'off'` and fires `on('follow', mode)` and a `view` event (`view.follow`).
- `setRoute(path)` — the route as a glowing ribbon with flowing chevrons; the walked part dims.
- `setTarget(x, y, label | null)` — the mission beacon, with a gold chip showing the label and the distance.

It throws an `Error` with `code: 'NO_WEBGL'` when WebGL is missing. The demo is `app.html?edition=nibiru&nav=1` (day by default; `&time=night`, `&to=<place id>`).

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

**Re-measured 13 Dec 2026, about 02:30–03:10 (audit P2-11).** The machine was at 100% CPU from other jobs all the while (`Win32_Processor LoadPercentage` 100), so the 4x figures above could not be reproduced. Same script, 390 × 844, DPR 3, GPU on:
- **1x CPU:** no long tasks in pan, pinch or fly-to, in either edition. The p95 frame was 8–20 ms.
- **4x CPU:** results vary from run to run.
  - NIBIRU pan: 4–11 long tasks (longest 101–318 ms).
  - NIBIRU fly-to: 30–66 long tasks (longest 130–571 ms).
  - Beach, Please! pan: 1–6 long tasks.
- **The renderer before tonight's changes (988e06b),** run alternately with the new one under the same load:
  - NIBIRU fly-to: 54–69 long tasks.
  - Beach, Please! pan: 6–17 long tasks.

  So tonight's changes did not make 2D slower; the load did. Beach, Please! is lighter now: 55 pins and 179 SVG nodes, against 184 and 426, because the NIBIRU tenants were removed from it.

Treat the 4x table as numbers from a quiet machine, and re-measure before quoting them.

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
- **2D:** during a gesture or a fly-to the SVG layers move by CSS transform, and the `viewBox` is written once the view is still. The layers are drawn with half a screen of margin, so pans show map, not blank edges. Pins write to the DOM only what changed. The map caches its container size (a ResizeObserver) instead of reading it per pin or per frame, which forced a layout.
- **3D:** the container size is cached, which removed the same per-pin layout (about 20 ms a frame). Other changes:
  - the shadow map renders once;
  - shadows use PCF instead of soft PCF;
  - the static world's matrices are frozen;
  - pins use CSS containment;
  - the food, bar and shop pins hide while navigating heading-up.

  A frame governor caps slow devices at a steady 30 fps rather than an uneven 25–45. It lowers the pixel ratio only if frames still take over 40 ms.

## Crowd heat

`setHeat(field)` (2D and 3D) draws a crowd field from `core/heat.js` (`createField`, values in people per m²). Both renderers use the same pipeline, so a colour means the same thing in 2D, 3D and the legends:
- **Smoothed:** a 5-tap blur on the 4 m grid, normalized by the walkable mask, so a busy spot by a wall keeps its level. Then a bilinear upscale to the walk grid's 2 m cells.
- **Masked:** heat shows on walkable ground only, never on roofs, stands or off site. The mask edge is feathered by one cell, and the heat fades out over the outer 40 m of the field, so a cropped field has no hard edge.
- **Ramp** (`RAMP`, with `RAMP_DARK` for dark themes): below 0.15 p/m² nothing; then a light wash; amber from 1 p/m² (the app's *Busy*); red from 2 p/m² (*Packed*), deepening up to 4 so a packed core keeps a gradient. The wash and amber stay at or under 0.36 opacity. The packed reds are pure (almost no green or blue) and rise to 0.82, because a translucent red over the pale lavender and sand floors otherwise mixes to a dull mauve. `HEAT_STEPS` gives the legend's Free/Busy/Packed colours.
- **Zoom:** opacity goes from 100% at the site overview down to 60% close in (`heatOpacity(mpp)`).

2D paints a canvas (`fieldToCanvas`): it only repaints 4 m blocks that are lit or were lit, and uploads only the changed rectangle. 3D uploads one byte per 4 m cell and applies the same ramp and mask in a shader (`heatValues`, `heatMask`, `heatLut`). The mask is built once per field shape. Fields that share a `mask` array share it: the fan app refills a copy of one cropped template each second.

Cost per repaint, on the whole 1.8 × 1.75 km field with demo heat at every place (the worst case; the app's site crop is smaller):

| | 1x | 4x CPU |
| --- | --- | --- |
| 2D repaint | 8–15 ms | 9–36 ms (median about 20) |
| 3D, with heat on: long tasks over 10 s | – | 0 (before: 50–107 ms at every repaint) |
| Mask build, once per field shape | 130 ms | about 0.5 s |

Before/after: the old ramp went blue, then green, yellow, red, up to 0.9 opacity. It was blurred by CSS and blended additively at night, so it spread over roofs as a rainbow haze.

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

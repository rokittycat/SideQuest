# Map rebuild: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Rebuild `map/` as a verified data layer per edition (NIBIRU, Beach, Please! 2026), plus a 2D vector map and a semi-3D (tilted) map that both render the data identically.

**Architecture:** Python (standard library + Pillow) tools build `map/data/built/<edition>.json` from the official NIBIRU geometry, OSM surroundings and a poster-georeferenced Beach, Please! overlay. Zero-build ES modules in `map/web/` read those files: a shared core (projection, walk grid, A*, heat), an SVG/Canvas 2D renderer and a Three.js semi-3D renderer.

**Tech stack:** Python 3.14 (`unittest`), Pillow, vanilla ES modules, Three.js `0.160.0` from cdn.jsdelivr.net, headless Chrome for JS tests and screenshots (`chrome --headless=new --dump-dom` / `--screenshot`). Node is not installed on this machine.

**Spec:** `map/docs/2026-12-12-map-rebuild-design.md`

## Global constraints

- Projection origin `43.964672 N, 28.643956 E`, equirectangular: `x = (lon − lon0) · 111320 · cos(lat0)` east, `y = (lat − lat0) · 111320` north. Metres. In SVG the y axis is flipped.
- Every derived position carries a `src` (`nibiru-geojson`, `osm`, `poster-fit`, `manual`) and, for `poster-fit`, an `err_m` estimate.
- No hotlinked NIBIRU or Beach, Please! assets. Official posters are used only locally, in the inspector overlay.
- No emojis in the UI. Each edition uses its own brand palette, and no brand colour may equal a heat colour.
- Edit only `map/` and `algorithms/`.

## Review focus

1. **Beach, Please! points far from the fit landmarks** (parking, camping): the error grows there. Expect `err_m` to rise, not to stay at the core RMS. Test: `test_err_grows_outside_hull`.
2. **Routing to a place whose centroid sits inside a building:** the route must end at the nearest walkable cell, not fail. Test: `astar snaps blocked endpoints`.
3. **Beach, Please! barriers:** a route must not cross the Golden Circle fence or the VIP fence. Test: `test_bp_route_avoids_golden_circle`.
4. **Phone-width viewport (390 × 844):** controls must not overlap, and labels must collide-hide. Checked with a screenshot at 390 × 844.
5. **2D and semi-3D disagreeing:** the same place must land on the same ground point. Test: `render3d ground point matches projection`.

---

### Task 1: Projection and the NIBIRU base data

**Files:** create `map/tools/geo.py`, `map/tools/build.py`, `map/tools/test_build.py`. Inputs: `nibiru-data/venue-geometry.geojson`, `nibiru-data/entities.json`.

**Produces:** `geo.to_local(lon, lat) -> (x, y)` and `geo.to_wgs(x, y) -> (lon, lat)`. `build.build_nibiru() -> dict` writes `map/data/built/nibiru.json`:

```
{edition, origin:{lat,lon}, bounds:[x0,y0,x1,y1],
 ground:[{id,type,walk:bool,poly:[[x,y]..]}],
 buildings:[{id,h,cls,poly,place?}],
 props:[{id,kind,x,y}],
 places:[{id,name,cat,x,y,lon,lat,building?,src,err_m?}],
 barriers:[{id,line:[[x,y]..],kind}], gates:[{id,name,x,y}],
 accuracy:{...}}
```

- [ ] Tests: round trip within 1e-6 m; the origin maps to (0, 0); feature counts 221 / 159 / 369; dummy entities are excluded; every place falls inside `bounds`; every place with a linked building lies within 15 m of that building's centroid, or is flagged `src:'manual'` with a note.
- [ ] Implement, run `python -I -X utf8 -m unittest map/tools/test_build.py` → PASS, then commit.

### Task 2: Surroundings and the Beach, Please! overlay

**Files:** `map/tools/georef.py`, `map/data/src/landmarks.json` (poster px ↔ local m pairs), `map/data/src/bp-overlay.json` (shapes traced in BP poster pixels), `map/data/src/osm-surroundings.json` (from the geo-validation research), and `map/tools/test_georef.py`.

**Produces:** `georef.fit_affine(pairs) -> (A, residuals)`, `georef.err_at(A, pairs, px) -> float`, and `build.build_bp() -> dict` written to `built/beach-please.json` (same schema). For Beach, Please!, the NIBIRU-only items (Muzeul Planetelor spheres, Berăria) are removed only where research confirms it. The overlay adds stages, Golden Circle, VIP, gates, fences, bars and toilets from the poster.

- [ ] Tests: an affine fit on synthetic points recovers a known transform; `test_err_grows_outside_hull`; residual RMS on the real landmarks is printed and stored in `accuracy`; `test_bp_route_avoids_golden_circle` (grid-level, Python BFS).
- [ ] Implement, run the tests → PASS, then commit.

### Task 3: Web core

**Files:** `map/web/core/{project.js,data.js,walkgrid.js,astar.js,heat.js}`, `map/web/test/index.html` (browser tests; prints `PASS n/n` into `<title>`).

**Produces:** `loadEdition(name) -> Promise<Edition>`; `buildWalkGrid(ed, cell=2) -> {w,h,cell,x0,y0,cells:Uint8Array}`; `astar(grid, from:[x,y], to:[x,y], cost?) -> [[x,y]..] | null` (snaps endpoints to the nearest walkable cell); `demoHeat(ed, t) -> Float32Array` on the grid.

- [ ] Tests: projection matches the Python values for 3 fixtures; `astar snaps blocked endpoints`; the route length from Arena to Center Stage is within ±15% of `algorithms/data/walk-matrix.json`; no path cell is blocked.
- [ ] Run `chrome --headless=new --virtual-time-budget=5000 --dump-dom http://127.0.0.1:8765/web/test/` → title `PASS`, then commit.

### Task 4: 2D renderer

**Files:** `map/web/render2d/{map2d.js,style.css}`, `map/web/editions/{nibiru.js,beach-please.js}` (palette, type, legend categories).

**Produces:** `createMap2D(el, ed, theme) -> {setHeat(grid,values), setRoute(path), select(id), on(evt,fn), fit()}`. SVG layers, from the bottom: ground, buildings, barriers, route, pins and labels. A Canvas heat layer sits under the pins. Pan and pinch zoom, a scale bar and a north arrow.

- [ ] Screenshots at 1440 × 900 and 390 × 844 for both editions, checked by eye, then commit.

### Task 5: Semi-3D renderer

**Files:** `map/web/render3d/map3d.js`.

**Produces:** `createMap3D(el, ed, theme) -> same API as 2D + setTilt(deg 0..60)`. Merged extruded meshes per category, soft hemisphere and directional light with shadows, ground decals for surfaces, heat as a canvas texture on the ground plane, the route as a ribbon, HTML pins projected each frame.

- [ ] Test `render3d ground point matches projection`: pick a place, project it via the camera and compare with a ray-ground hit within 0.5 m.
- [ ] Screenshots, then commit.

### Task 6: Pages, inspector, clean-up and docs

**Files:** `map/index.html` (edition picker), `map/web/app.html?edition=&view=2d|3d&inspect=1`, `map/serve.py` (kept). Delete `map/shared`, `map/nibiru`, `map/beach-please`, `map/portal.css`, the old docs and data. Repoint `algorithms/prototypes/walkgraph.py` to `nibiru-data/venue-geometry.geojson`. Write `map/README.md`, `map/docs/sources-and-accuracy.md` and `map/docs/data-format.md`.

- [ ] The walkgraph re-run gives an unchanged `walk-matrix.json` (git diff empty, apart from the source string). Final screenshots, then commit and push.

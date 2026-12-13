# Map rebuild: design (2026-12-12)

## Why

The current `map/` (Gemini/Antigravity) looks vibe-coded, and its docs mix real data with unsourced or invented figures (a "0.77 m RMS" fit, stage dimensions and visitor numbers with no source). Note: the Beach, Please! poster *is* roughly north-up (its railway sits within a few degrees of the real one, which runs about 24° off vertical); the NIBIRU poster is the one rotated so the railway runs vertically. The map has to be **accurate first**, because the crowd heatmaps and the walking navigation in `algorithms/` and `app/` run on the same coordinates. It also has to look good enough to present.

## Goals

1. **One verified data layer per edition** (NIBIRU, Beach, Please! 2026). Every place has a stable ID, a real-world position, a footprint and a category. Walkable areas, barriers and gates are explicit. Every number traces back to a source, and every estimate carries its error.
2. **A clean 2D map**: vector, north-up, a scale bar in real metres, the edition's colours, layer toggles, and a legend matching the official one.
3. **A semi-3D map** for the mobile app, in the spirit of the GTA VI map: a tilted camera, simple extruded blocks, soft light, flat colour, upright pins, and a smooth tilt between 2D and 3D. Buildings are simplified, not 1:1.
4. **Proof of alignment**: a demo heat layer and a demo walking route, drawn identically by both renderers from the same data.

## Non-goals

- Copying NIBIRU's or Beach, Please!'s artwork, or hotlinking their assets or API. The official posters stay local, as reference images for checking.
- Integrating the map into `app/`. That comes after this, and the renderers are written so the app can take them over.
- Live data. Heat and routes in this viewer are labelled demos.

## Anti-goals

- Any position, size or fact stated without a source or an error estimate.
- Visual polish that moves things away from where they really are.

## Approaches considered

**Data**
- **A (chosen):** use NIBIRU's own map geometry as the base (749 features, WGS84, extracted from the public site, nibiru.net), checked against OpenStreetMap and satellite imagery. Beach, Please! overlays are lined up from the official 2026 poster with a least-squares fit on landmarks both maps share, and their error is reported per point.
- B: trace everything fresh from OSM and satellite imagery. Rejected: less detail, and the imagery and OSM may predate the 2026 build.
- C: patch the Gemini map. Rejected: an unreliable foundation and about 17k lines of code we can't trust.

**Semi-3D renderer**
- **Three.js (chosen):** full control of the look, one merged mesh per layer so it runs smoothly on an iPhone, and it is already the project's 3D library.
- MapLibre with fill-extrusion: about 800 KB, a basemap style we don't need, and less control of the look.
- A CSS 3D transform of the SVG: cheap, but no real extrusion, and labels and pins distort.

**2D renderer:** SVG for shapes and pins, Canvas for heat. This is what `app/` already chose, so the code carries over.

## Design

- `map/data/src/`: inputs (official geometry, OSM extract, landmark pairs, the Beach, Please! overlay traced in poster pixels).
- `map/tools/` (Python, standard library): builds `map/data/built/<edition>.json`. That file holds the features in local metres plus WGS84, with places, categories, walkable and blocked areas, gates, and an `accuracy` block with residuals. Projection origin `43.964672 N, 28.643956 E`, the same as `algorithms/prototypes/walkgraph.py`.
- `map/web/`: zero-build ES modules. `core/` (projection, data loading, walk grid and A*, heat), `render2d/`, `render3d/` (Three.js, pinned CDN version), and `editions/` (palette and type per edition). There is one page per edition, plus an inspector mode that lays the official poster under the vector data to check alignment by eye.
- `map/docs/`: sources and accuracy (what was verified, how, residuals) and the data format. The old Gemini docs and code are deleted from the repo. A backup lives outside git at `../_backups/map-antigravity-2026-12-12/`.
- `algorithms/prototypes/walkgraph.py` currently reads `map/data/nibiru-official-geojson.json`. That file is identical to `nibiru-data/venue-geometry.geojson`, so the reader is repointed to the new data layer and the duplicate removed.

## Left to the builder

The exact palettes and type within each brand, camera limits, and label collision rules.

# Engineering Thinking, Spatial Forensics & Findings (`NIBIRU` & `BEACH, PLEASE!` 2026)

This document consolidates the research methodology, bundle reverse-engineering, pixel-to-survey calibration, architectural design decisions, visual/spatial QA bug fixes, and algorithm-ready coordinate specs behind the `map/` 3D interactive atlas.

---

## 1. Sources & Forensic Ground-Truth Methodology

### 1.1 Official NIBIRU 2026 Scene Bundle (`map/docs/nibiru-exact-spec.md`)
- Extracted `origin/main:nibiru-data/raw/map-bundle.js` (`2,299,295` chars / `2,302,046` bytes, OMNIS Z-up Three.js r128) into [`map/data/nibiru-bundle-extracted.json`](../data/nibiru-bundle-extracted.json) (`129,592` bytes, `json.tool` validated).
- Verified **100% parity (`0` diffs)** across all `749` GeoJSON features in [`map/data/nibiru-official-geojson.json`](../data/nibiru-official-geojson.json): `221` buildings, `159` surfaces, and `369` `prop3d` items, paired with [`map/data/nibiru-official-catalog.json`](../data/nibiru-official-catalog.json) (`182` venues across `12` categories) and [`map/data/nibiru-orientations.json`](../data/nibiru-orientations.json).
- Decoded every dispatch set and polyline directly from the bundle: `lB` (`16` booths), `lL` (`17` bars/VIP decks), `lD` (`9` direct amusement kiosks), `lz` (`113` promenade stands: `86` bespoke + `27` `AU` templates), `lj` (`143` excluded from generic extrusion), `l$` (`7` dark industrial buildings), `l_` (`13` special models), `lZ` (only `6` generic extrusions), `128` `ph` logo billboards, `48` `lC` degree rotations, `21` `lH` stacked floors, plus `sn` (`23` pts), `l5` (`36` pts / `131` picnic tables), `l8` (`30` pts / `42` café sets), and `l7`/`se` (`34` pts Kent Lounge ring).
- Cross-checked against [`map/assets/nibiru-harta-oficiala-2026.webp`](../assets/nibiru-harta-oficiala-2026.webp) and `15` live `cdn.nibiru.net` 2026 venue photographs.

### 1.2 Official BEACH, PLEASE! July 8–12, 2026 Map Calibration (`map/docs/beach-please-2026-exact-spec.md`)
- Audited `6` overlapping high-resolution crops of [`map/assets/beach-please-map-2026.webp`](../assets/beach-please-map-2026.webp) (`1600 × 1304 px`) alongside `beach-please.ro` (`/goldencircle`, `/vip`, `/vip/table`, `/camping`, `/guide`, `/how-to-get-here`, `/buses`, `/partners`) and technical staging reports (`scenotehnica.ro`, `claypaky.it`).
- Confirmed **`beach-please-map-2026.webp` is true North-up** (`rot_u = -0.66°`), unlike `nibiru-harta-oficiala-2026.webp` which is rotated to align the railway vertically.
- Solved an ordinary least-squares affine fit over `21` core landmarks against surveyed Three.js `(x, z)` coordinates:
  - Core accuracy: **`0.77 m` RMS**, **`1.42 m` maximum residual** (`nib-117`).
  - Peripheral compression finding: Parking 1 (`239.73 m` residual), Official Camping (`212.06 m`), Parking 2 (`199.14 m`), and Shuttle Bus Hub (`87.71 m`) are artistically pulled inward on the festival illustration to fit inside the poster frame. Therefore, external logistics stay anchored directly to surveyed `nibiru-official-geojson.json` footprints while festival overlays use the `0.77 m` RMS fit in [`map/data/beach-please-2026-layout.json`](../data/beach-please-2026-layout.json).

---

## 2. Root Cause: Why Nibiru Arena (`nib-155`) Appeared Walled Off

Prior iterations of `structures-builder.js` extruded solid opaque perimeter walls (`3.0 m × 0.9 m` on `nib-155` Nibiru Arena and `2.8 m × 0.35 m` on `nib-162` Beer Garden) plus an invented north portal arch, making `nib-155` look blocked off in **both** NIBIRU and BEACH, PLEASE!.

Inspecting `map-bundle.js` revealed the exact cause:
- `"perimeter"` sits inside `lk` (`8` special `properties.model` tags excluded from generic extrusion `lZ`).
- Inside the `l_` builder loop, `nib-155` explicitly skips even the base slab (`if ("nib-155" !== id)`), and there is **zero `model === "perimeter"` wall branch**.
- On real **NIBIRU 2026**, `nib-155` is an open-air seafront amphitheater with only the `23`-point translucent glass balustrade `sn` (`29.63 m`, `opacity: 0.22`) curving along its west walkway, while `nib-162` uses a flat `0.12 m` slab (`#3c404c`) ringed by separate `AF` Ursus bar buildings (`nib-321..325`, `nib-176..178`).
- On **BEACH, PLEASE! 2026**, `nib-155` is likewise **100% open-front on the north side** onto the central plaza (`surf-301`/`surf-302` circular lawns, `2` clusters of `5` palms, center Nibiru swirl emblem, `nib-189` acid-green Stage 3 with front moat, flanking `nib-009` UVIP, `nib-011` House of Glo, and `nib-010` Arena VIP).

**Fix:** Removed `buildArenaPerimeter()` and solid `nib-162` enclosure walls completely; NIBIRU renders bundle-faithful [`map/shared/nibiru-faithful.js`](../shared/nibiru-faithful.js) (`sn` glass rail, `l5` tables, `l8` cafés, `se` Kent Lounge, Roller Rink, Altos pergola, Tiroliana), and BEACH, PLEASE! renders the calibrated open-front Stage 3 courtyard in [`map/shared/bp-2026-builder.js`](../shared/bp-2026-builder.js).

---

## 3. Structural Diff: NIBIRU 2026 vs. BEACH, PLEASE! 2026

| Domain | NIBIRU 2026 (`map/nibiru/`) | BEACH, PLEASE! 2026 (`map/beach-please/`) |
| :--- | :--- | :--- |
| **Hidden / Swapped Assets** | All `21` `Muzeul Planetelor` illuminated spheres + `24` `Berăria NIBIRU by Ursus` complex structures active; `surf-074` concrete slab | **45 NIBIRU-only IDs hidden** (`21` planet spheres + `24` Berăria IDs); `surf-074` converted to park lawn; retired 2024–2025 Tram & Rapstalgia stages omitted; retained verified venues (`nib-002`, `nib-053`, `nib-075`, `nib-405`, `p3-020`/`021`, `nib-140`, `nib-145..147`) kept active |
| **Main Stage Field (`surf-125`)** | Green park lawn housing `Muzeul Planetelor` + `nib-005 -> nib-003` Tiroliana | **104 m Chevron Main Stage** (`(-232.37, 99.15)`, `rotY = 2.7746 rad`, `152 m` wing span facing NNE toward `surf-151`), `36 m` catwalk + `5.8 m` radius octagonal B-stage, 2-story FOH booth, `4` delay towers, Backstage + `8` artist trailers |
| **Golden Circle & Check-In** | Not present | **`4,032 m²` Trapezoidal Golden Circle** (`92 m` front, `52 m` rear, `56 m` depth), checkered cobblestone approach carpet, `5 m` FOH emergency/camera split corridor, dedicated **`gc-entrance-west`** & **`gc-entrance-east`** wristband-check chutes |
| **West Strip (`surf-126`)** | Landscaped grass strip west of Promenade | **3-Tier West VIP & Ultra VIP Platform** (`92 m × 28 m`, levels at `2.6 m` / `4.5 m` / `6.4 m`), lavender **West VIP Access Corridor** (`corridor-west-vip-access`), dedicated **`vip-west-entrance`**, and private VIP restrooms/bars |
| **Perimeter Fences & Gates** | Resort promenade paths + `nib-008` / `nib-156` resort gates | **`6` continuous outer Heras fence sectors** (`552` instanced bays), **`17` internal corridors/barriers** (`234` Mojo crowd-crush units), **`5` calibrated gates** (`nw-gate-1` screening tents + Fast Lane `35 m` NW of `nib-156` funfair bridge, `se-gate-2` twin screening tents + magenta Fast Lane + circular pink turnstile plaza, `gc-entrance-west`, `gc-entrance-east`, `vip-west-entrance`) |
| **NE Stage & Ziplines** | Silver twin-tower Nibiru Center Stage (`nib-350`), Central Tiroliana Lidl (`93.2 m`) + rocket glider | Acid-green **The Essence Stage (Stage 2)** at `nib-350` with front security moat + **`2` ziplines** (`zipline-central-lidl` `93.2 m` and `zipline-ne-cliffside` `137.94 m` center-to-center / `140.42 m` visual span via A-frame mid tower) |

---

## 4. Design System Decisions (Apple Maps Liquid Glass + Authentic 2026 Branding)

1. **Spatial Canvas-First HUD ([`map/shared/hud-base.css`](../shared/hud-base.css)):**
   - Replaced heavy neon boxes and emoji clutter with translucent **Apple Maps Liquid Glass** pills (`--glass: rgba(20, 20, 26, 0.72)`, `backdrop-filter: blur(28px) saturate(180%)`, subtle `0.5 px` specular inner bevels, SF Pro / Inter system typography).
   - Search explorer starts cleanly collapsed; clicking or typing filters active POIs (`214` in NIBIRU, `218` in BEACH, PLEASE!) across `12` categories and opens a single compact **Place Card** with Street View & Aerial focus actions.
   - Added keyboard & pill controls tailored to spatial inspection: `1–9` curated camera presets, `M` for `3D` / `2D` official raster switching, `C` (plus right-rail layer button) in BEACH, PLEASE! for toggling security fences & translucent corridor overlays (`setCorridorsVisible`), dynamic North compass, pop-out radar minimap, and camera-preserving `#cam=x,y,z,tx,ty,tz` links when switching between editions.
2. **Authentic Brand Separation:**
   - **NIBIRU 2026 (`#000000` obsidian / `#FFA0D1` pastel pink / `#C1A5FC` lavender / `#BCE7FF` ice blue, `Syne` + `Space Grotesk`, default Golden Hour sky)** preserves warm timber/sand/mint-teal resort architecture and the `7 Nights` theme selector.
   - **BEACH, PLEASE! 2026 (`#050505` obsidian / `#00FF00` acid green / `#E24CF8` magenta / `#FFC94D` VIP gold, `Anton` + `Montserrat` + `Inter`, default Midnight Festival lighting)** showcases touring black-truss rigs, Searchlight Claypaky skybeams, checkered approach lanes, and hierarchical access zoning.

---

## 5. Visual & Spatial QA Defect Log

Every defect caught across live `1440 × 900` Chromium WebGL inspection (`orca browser`) and resolved cleanly:

1. **Dynamic Top Bar Safe Offset & Clean Scrollbars (`map-engine.js`, `hud-base.css`):** Added `ResizeObserver`-driven `--topbar-h` CSS variable syncing so narrow panes never clip the search drawer behind top pills; hid ugly native horizontal scrollbars on category/viewpoint capsules and tightened the bottom viewpoint dock so all `9` presets sit comfortably in view.
2. **Pin De-Cluttering & Unobstructed Main Stage LED Wall (`map-engine.js`, `structures-builder.js`):** Added distance-prioritized screen-space `118 × 28 px` overlap suppression on 3D floating pins; relocated inner Main Stage truss columns and delay flanking arrays clear of the panoramic LED wall so center stage visuals read unobstructed from Golden Circle POV.
3. **Hype Play (`nib-002`) Blinding Lime Floor -> Obsidian Architectural Rim (`structures-builder.js`):** Replaced the full-polygon emissive `#00FF00` slab covering the entire `nib-002` courtyard with a matte `#1e2434` slate terrace and a thin `0.22 m × 0.24 m` perimeter green fascia ribbon tracing only the outer polygon boundary.
4. **Main Stage Catwalk & Octagonal B-Stage Deck (`bp-2026-builder.js`):** Replaced the oversized chartreuse catwalk strip and solid `octRim` disc with matte touring stage decking, a slim `0.18 m` inlaid center spine seam + steel/magenta kickrails, a hollow vertical octagonal fascia collar, and an aligned `RingGeometry` perimeter bezel (`rotation.z = 0`).
5. **`se-gate-2` Screening Tent Overlap Fix (`beach-please-2026-layout.json`):** Polygon intersection testing caught two vertices of the old `se-gate-2.screeningTentsPolygonXZ` extending inside the southern arm of `nib-002` Hype Play. Shifted `screeningTentsCenterXZ` to `[83.11, 195.17]` (`[[72.38, 187.77], [95.88, 192.58], [93.84, 202.58], [70.33, 197.76]]`), clearing `nib-002` by **`6.57 m`**, `nib-008` by **`3.20 m`**, `nib-298` by **`3.48 m`**, `nib-299` by **`5.23 m`**, and `nib-300` by **`6.69 m`**.
6. **Promenade Stand Grounding, Dark Albedo Lift & Cladding Relief (`structures-builder.js`):** Grounded ground-floor stands to `y = 0` (`bodyGeomHeight = h + 0.22`), added `0.38 m` plinth + roof parapet to `nib-095` Hospital, added `liftArchitectureAlbedo` so crushed pitch-black stands separate from shadows, and applied a cached procedural corrugated-metal `bumpMap` (`_claddingBumpTex`, removing 3 accidental duplicate helper declarations caught on live browser reload).

**Final Browser Verification Status (`orca browser` at `1440 × 900`):**
- Reloaded Portal Hub, NIBIRU 3D, and BEACH, PLEASE! 3D after all edits: **`0` console errors** across all three pages (`entries: []`).
- Visually confirmed clean screenshots on **NIBIRU View `4` (Promenade)**, **NIBIRU View `6` (Beer Garden / `nib-095`)**, **BEACH, PLEASE! View `3` (Golden Circle / Catwalk / B-Stage)**, and **BEACH, PLEASE! View `6` (SE Gate 2 / Hype Play / Tents)**.

---

## 6. Algorithm & Spatial Routing Integration Reference

Developers building crowd simulation, pathfinding, or access-tier routing algorithms on top of `map/` can consume exact ground-truth metric data directly:

- **Coordinate System ([`map/shared/geo.js`](../shared/geo.js)):**
  - `ORIGIN = { lon: 28.643956, lat: 43.964672 }` (`M_PER_DEG_LAT = 111320`, `M_PER_DEG_LON = 111320 * cos(ORIGIN.lat)`).
  - Local Three.js / metric XZ frame: `+X` = East (Black Sea), `-X` = West (CFR Railway / DN 39), `-Z` = North (Camping / Tuzla), `+Z` = South (Costinești).
- **Walkable Surfaces & Static Obstacles ([`map/data/nibiru-official-geojson.json`](../data/nibiru-official-geojson.json)):**
  - `kind === "surface"` (`159` polygons: `alee`, `piațetă`, `terasă`, `beton`, `nisip`, `iarbă`, `sine`) define terrain & pedestrian walkways.
  - `kind === "building"` (`221` polygons) + [`map/data/nibiru-official-catalog.json`](../data/nibiru-official-catalog.json) (`nib-XXX` IDs, `12` categories) + [`map/data/nibiru-bundle-extracted.json`](../data/nibiru-bundle-extracted.json) (`l5`, `l8`, `sn`, hidden/special sets).
- **BEACH, PLEASE! 2026 Access Graph ([`map/data/beach-please-2026-layout.json`](../data/beach-please-2026-layout.json)):**
  - Hard barriers: `outerPerimeterFences` (`6` polylines), `internalCorridorsAndBarriers` (`17` moats/chutes/fences), and `removedOrReplacedNibiruIds.hiddenGroups` (`45` removed obstacle IDs).
  - Tiered entry/routing nodes: `entryGates` (`nw-gate-1`, `se-gate-2`, `gc-entrance-west`, `gc-entrance-east`, `vip-west-entrance`), `goldenCircle`, `westVipComplex`, `mainStageComplex`, `essenceStage`, `nibiruArenaOpenZone`.
- **Runtime Programmatic Hook ([`map/shared/map-engine.js`](../shared/map-engine.js)):**
  - `createMapApp(config)` returns `{ scene, camera, renderer, atmosphere, cameraController, geojson, catalog, poisById, featureCenters, selectPoi, flyToPreset, setAtmosphereMode, setViewMode, setCorridorsVisible, destroy }` — ready for adding custom navigation meshes, heatmaps, or 3D agent paths directly into `app.scene`.

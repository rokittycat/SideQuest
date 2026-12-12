# Costinești–Tuzla 2026 · NIBIRU & BEACH, PLEASE! 3D Interactive Atlas

Zero-build Three.js WebGL 3D maps anchored to real WGS84 coordinates (`43.964672° N, 28.643956° E`) along the Black Sea coast between Costinești (`+Z` south) and Tuzla (`-Z` north), pairing **Apple Maps Liquid Glass** spatial HUD ergonomics with the distinct **2026** visual identities, extracted NIBIRU bundle forensics, and **`0.77 m` RMS** calibrated July 8–12, 2026 **BEACH, PLEASE!** layout.

---

## Quick Start

Serve the `map/` directory over HTTP using Python 3 (no Node.js or build step required):

```powershell
python map/serve.py 8765
```

Open in your browser:
- **Dual-Edition Portal Hub:** `http://127.0.0.1:8765/index.html`
- **NIBIRU 2026 3D Map:** `http://127.0.0.1:8765/nibiru/index.html`
- **BEACH, PLEASE! 2026 3D Map:** `http://127.0.0.1:8765/beach-please/index.html`

Optional URL query parameters & camera hash:
- `?atmo=day|golden|night` — override initial sky/lighting atmosphere (links seamlessly preserve or select time of day)
- `?view=3d|2d` — open directly into the 3D WebGL canvas or the official 2026 2D masterplan viewer
- `#cam=x,y,z,tx,ty,tz` — preserve exact camera coordinates when switching between NIBIRU and BEACH, PLEASE!

---

## Key 2026 Differences Between Editions

| Feature | NIBIRU 2026 (`map/nibiru/`) | BEACH, PLEASE! 2026 (`map/beach-please/`) |
| :--- | :--- | :--- |
| **Visual System** | Pure Obsidian (`#000000`), Pastel Pink (`#FFA0D1`), Lavender (`#C1A5FC`), Ice Blue (`#BCE7FF`), `Syne` + `Space Grotesk` | Obsidian (`#050505` / `#0C0D0C`), Acid Green (`#00FF00`), VIP Gold (`#FFC94D`), Magenta (`#E24CF8`), `Anton` + `Montserrat` + `Inter` |
| **Default Atmosphere** | Golden Hour (`18:00`, warm sunset light + sky reflections) | Midnight Festival (`night`, Claypaky beams, LEDs, pyro lighting) |
| **Spatial Calibration & Data** | Forensically extracted 1:1 from the official NIBIRU 3D bundle (`nibiru-bundle-extracted.json`, `749` GeoJSON features, `0` diffs) | **`0.77 m` RMS** affine-calibrated across `21` core anchors (`beach-please-2026-layout.json`, `0` building collisions): **`6` outer perimeter fences**, **`17` internal corridors/barriers**, **`5` gates** (incl. Fast Lanes, GC West/East chutes & West VIP entrance), **`2` ziplines** |
| **Main / Arena Stages** | **Open-air NIBIRU Arena** (`nib-155` zero solid outer walls + `sn` translucent west glass rail + `nib-189` 4-ring circular portal & 3-tier LED wings), **Center Stage** (`nib-350` twin 20m silver towers + 9-segment crown arch), **Berăria NIBIRU** (`nib-162` flat slab + `l5` 131 picnic tables + `nib-195` Scena 01) | **SW 104m Chevron Main Stage** (`(-232.37, 99.15)`, `152m` full wing span facing NNE `21.03°` dead-on to `surf-151`, `36m` catwalk + `11.6m` octagonal B-stage, `4,032 m²` Trapezoidal Golden Circle + checkered approach carpet, 2-story FOH, 4 Delay Towers, Backstage + 8 trailers), **3-tier West VIP/UVIP Platform & Lavender Corridor** (`surf-126`), **The Essence Stage** (`nib-350`), **Open-Front Nibiru Arena Stage 3** (`nib-155`/`nib-189` zero north wall + 2 palm clusters & center swirl) |
| **Unique Grounds & Props** | Includes **Muzeul Planetelor** (`21` illuminated spheres + `nib-planet`), **Berăria NIBIRU by Ursus** (`131` tables), **Kent Lounge canopy** (`nib-404`), **Altos pergola** (`nib-046`), **`l8` Promenade café sets** (`42`), **octagonal Roller Rink** (`nib-140`), **30m Tiroliana Rocket Glider**, and collapsible `7 Nights` widget | Hides all **`45` NIBIRU-only IDs** (`21` planet spheres + `24` Berăria IDs, swapping `surf-074` to park lawn) and omits retired 2024–2025 Tram/Rapstalgia stages, while retaining verified active venues (`nib-002` Hype Play, `nib-053` Lidl, `nib-075` The Fool, `nib-405` Space Theatre, `p3-020`/`021` Geodesic Domes, `nib-140` Roller Rink, `nib-145..147` Sports Hub) + both ziplines (`93.2m` Central & `137.9m` NE Cliffside) |
| **Official 2D Map** | `map/assets/nibiru-harta-oficiala-2026.webp` (`584 KB`) | `map/assets/beach-please-map-2026.webp` (`351 KB`, `1600 × 1304 px`, true North-up) |

---

## Spatial Data & Directory Architecture

```text
map/
├── serve.py                              Zero-dependency Python HTTP server (default port 8765)
├── index.html & portal.css               Apple Liquid Glass dual-edition portal + 2D masterplan switcher
├── README.md                             Project documentation
├── assets/
│   ├── nibiru-harta-oficiala-2026.webp   Official 2026 NIBIRU 2D map
│   └── beach-please-map-2026.webp        Official July 8–12, 2026 BEACH, PLEASE! 2D map
├── data/
│   ├── nibiru-official-geojson.json      749 real WGS84 GeoJSON features (159 surfaces, 221 buildings, 369 props)
│   ├── nibiru-official-catalog.json      182-stand & venue catalog across 12 categories
│   ├── nibiru-surroundings.json          3,255 Costinești/Tuzla/Black Sea coastline, water & building polygons
│   ├── nibiru-orientations.json          Official building rotation/facing tables (49 rotDeg, 88 face, 20 facingVec)
│   ├── nibiru-bundle-extracted.json      Forensically extracted NIBIRU 2026 3D bundle spec (sn, l5, l8, se/nib-404, gates, rides)
│   └── beach-please-2026-layout.json     0.77m RMS calibrated BP 2026 layout (6 fences, 17 corridors/barriers, 5 gates, 9 viewpoints)
├── shared/
│   ├── geo.js                            WGS84 <-> local meters projection (origin 43.964672 N, 28.643956 E)
│   ├── atmosphere.js                     Sky dome, PMREM environment reflections, Day / Sunset / Night lights
│   ├── terrain-builder.js                Coastline surf ribbon, Black Sea & Lacul Costinești, 159 paved/grass zones, Evanghelia hull (549.3, 456.7), Railway, Camping, Heliport
│   ├── nibiru-faithful.js                Bundle-faithful NIBIRU 2026 builders (sn glass rail, l5 tables, l8 cafés, Kent Lounge, Roller Rink, Altos, gates, Tiroliana)
│   ├── bp-2026-builder.js                Calibrated BEACH, PLEASE! 2026 builder (18 bp-* landmarks, 6 fences, 17 corridors/barriers, 5 gates, open Arena, 2 ziplines)
│   ├── structures-builder.js             Unified 3D venue orchestrator dispatching NIBIRU & BEACH, PLEASE! builders
│   ├── camera-controller.js              OrbitControls damping, clamped ground bounds, cubic flights, WASD/QE, #cam sync
│   ├── map-engine.js                     createMapApp(config) core orchestrator, spatial pins, search, corridor toggle & pop-out minimap
│   └── hud-base.css                      Apple Maps Liquid Glass spatial HUD styling (zero emojis/neon clutter)
├── nibiru/
│   ├── index.html, nibiru-theme.css, nibiru-app.js
├── beach-please/
│   ├── index.html, beach-please-theme.css, beach-please-app.js
└── docs/
    ├── architecture-and-findings.md      Consolidated spatial forensics, architecture, QA log & algorithm integration
    ├── nibiru-exact-spec.md              Exhaustive NIBIRU 2026 bundle forensics & architectural spec
    ├── beach-please-2026-exact-spec.md   BEACH, PLEASE! 2026 spatial forensics, 0.77m RMS calibration & 6-sector audit
    ├── nibiru-research.md & nibiru-layout.json
    └── beach-please-research.md & beach-please-layout.json
```

---

## Apple Liquid Glass HUD & Navigation Controls

The 3D UI uses a spatial canvas-first layout inspired by Apple Maps:
- **Top-Left Search & Explorer Pill:** Collapsed by default; click or type to filter active venues, stages, gates, and stands across `12` categories, or click any featured POI to open the floating **Place Card** bottom-left.
- **Top-Right Pill Controls:** Atmosphere switcher (`Day` / `Golden` / `Night`), `3D` / `2D` map dimension switcher, NIBIRU `7 Nights` selector (NIBIRU edition), and `Switch Edition` (`#cam=...` camera-preserving handoff).
- **Right-Edge Tool Rail:** Dynamic North Compass (click to reset Overview), `+` / `−` Zoom step buttons, Toggle `Pins`, Toggle `Corridors` (BEACH, PLEASE!), Auto `Tour`, and pop-out interactive **Minimap** radar (click inside the minimap to jump).
- **Bottom Viewpoints Capsule:** One-click cubic camera flights across **`9` curated viewpoints** per edition.

| Shortcut | Action |
| :--- | :--- |
| `Left-Drag` | Orbit smoothly around target |
| `Right-Drag` | Pan horizontally across grounds & coastline |
| `Scroll` / `Q` `E` | Zoom altitude & focus range |
| `W` `A` `S` `D` / `Arrows` | Smooth camera pan |
| `Keys 1 – 9` | Fly to curated edition camera viewpoints |
| `C` | Toggle corridors & crowd barrier overlays (BEACH, PLEASE!) |
| `R` | Reset to Edition Overview camera |
| `M` | Toggle between 3D WebGL & 2026 2D Official Map |
| `Esc` | Close active Place Card / Search Explorer |

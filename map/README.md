# Costinești–Tuzla 2026 · NIBIRU & BEACH, PLEASE! 3D Interactive Atlas

Zero-build Three.js WebGL 3D maps anchored to real WGS84 coordinates (`43.964672° N, 28.643956° E`) along the Black Sea coast between Costinești (`+Z` south) and Tuzla (`-Z` north), pairing **Apple Maps Liquid Glass** spatial HUD ergonomics with the distinct **2026** visual identities and real-world layouts of **NIBIRU** and **BEACH, PLEASE!**.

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
| **Main / Arena Stages** | **Nibiru Arena** (`nib-189` concentric planetary arch + 3-tier LED wings), **Center Stage** (`nib-350` silver twin towers + 9-segment arch), **Berăria NIBIRU** (`nib-162`/`nib-195`) | **SW 104m Chevron Main Stage** (`-232, 86` on SW lawn facing NNE, `36m` catwalk + octagonal B-stage, Trapezoidal Golden Circle, 2-story FOH, 4 Delay Towers), **3-tier West VIP/UVIP Terrace** (`surf-126`), **Essence Stage** (`nib-350` twin 21m lattice towers + modular LED cubes), **Nibiru Arena Stage** (`nib-189` Stage 3) |
| **Unique Grounds** | Includes **Muzeul Planetelor** (`21` illuminated spheres + `nib-planet`), **Berăria NIBIRU by Ursus**, and `7 Nights` weekly universes popover | Clears NIBIRU-only **Muzeul Planetelor** & **Berăria NIBIRU** (and omits historical 2024–2025 Tram/Rapstalgia stages) in favor of authentic July 8–12, 2026 Main/VIP infrastructure |
| **Official 2D Map** | `map/assets/nibiru-harta-oficiala-2026.webp` (`584 KB`) | `map/assets/beach-please-map-2026.webp` (`351 KB`) |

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
│   └── nibiru-orientations.json          Official building rotation/facing tables (49 rotDeg, 88 face, 20 facingVec)
├── shared/
│   ├── geo.js                            WGS84 <-> local meters projection (origin 43.964672 N, 28.643956 E)
│   ├── atmosphere.js                     Sky dome, PMREM environment reflections, Day / Sunset / Night lights
│   ├── terrain-builder.js                Coastline surf ribbon, Black Sea & Lacul Costinești, 159 paved/grass zones, Evanghelia hull (549.3, 456.7), Railway, Camping, Heliport
│   ├── structures-builder.js             Faithful NIBIRU landmarks & authentic Beach, Please! 2026 SW Main/VIP/Essence rigs
│   ├── camera-controller.js              OrbitControls damping, clamped ground bounds, cubic flights, WASD/QE, #cam sync
│   ├── map-engine.js                     createMapApp(config) core orchestrator, spatial pins, search & pop-out minimap
│   └── hud-base.css                      Apple Maps Liquid Glass spatial HUD styling (zero emojis/neon clutter)
├── nibiru/
│   ├── index.html, nibiru-theme.css, nibiru-app.js
├── beach-please/
│   ├── index.html, beach-please-theme.css, beach-please-app.js
└── docs/
    ├── nibiru-research.md & nibiru-layout.json
    └── beach-please-research.md & beach-please-layout.json
```

---

## Apple Liquid Glass HUD & Navigation Controls

The 3D UI uses a spatial canvas-first layout inspired by Apple Maps:
- **Top-Left Search & Explorer Pill:** Collapsed by default; click or type to filter `182` venues/stands across `12` categories, or click any featured POI to open the floating **Place Card** bottom-left.
- **Top-Right Pill Controls:** Atmosphere switcher (`Day` / `Golden` / `Night`), `3D` / `2D` map dimension switcher, NIBIRU `7 Nights` selector (NIBIRU edition), and `Switch Edition` (`#cam=...` camera-preserving handoff).
- **Right-Edge Tool Rail:** Dynamic North Compass (click to reset Overview), `+` / `−` Zoom step buttons, Toggle `Pins`, Auto `Tour`, and pop-out interactive **Minimap** radar (click inside the minimap to jump).
- **Bottom Viewpoints Capsule:** One-click cubic camera flights across `8` curated viewpoints per edition.

| Shortcut | Action |
| :--- | :--- |
| `Left-Drag` | Orbit smoothly around target |
| `Right-Drag` | Pan horizontally across grounds & coastline |
| `Scroll` / `Q` `E` | Zoom altitude & focus range |
| `W` `A` `S` `D` / `Arrows` | Smooth camera pan |
| `Keys 1 – 8` | Fly to curated edition camera viewpoints |
| `R` | Reset to Edition Overview camera |
| `M` | Toggle between 3D WebGL & 2026 2D Official Map |
| `Esc` | Close active Place Card / Search Explorer |

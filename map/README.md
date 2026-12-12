# Costinești–Tuzla Black Sea 3D Masterplan — NIBIRU & BEACH, PLEASE!

A zero-build-step, browser-native **Three.js WebGL 3D Map Suite** showcasing the shared 21-hectare coastal entertainment complex (and 56-hectare operational footprint) between **Costinești** and **Tuzla** on Romania's Black Sea coast across **two distinct, officially branded 3D editions**:

1. **NIBIRU Resort 3D Map** (`map/nibiru/index.html`) — The permanent seasonal seaside entertainment city (*2M+ visitors, 53–74 summer nights, 6 anchor venues, 50,000+ sqm Promenade, Muzeul Planetelor, 40m Ferris Wheel & 7 Weekly Themed Universes*).
2. **BEACH, PLEASE! Festival 3D Map** (`map/beach-please/index.html`) — The world's largest hip-hop and urban music festival (*600,000+ visits over 5 days, 130m Main Stage with 1,100 m² LED & Claypaky Skylos sky beams, Essence/Tram/Rapstalgia stages, Golden Circle & Ultra VIP/VIP decks*).

Both editions are driven by the same real-world **749-feature WGS84 GeoJSON** and **182-stand & facility catalog**, unified through the **Dual-Edition Portal Hub** (`map/index.html`).

---

## Quick Start (Zero Node.js / Zero Build Step)

No `npm install`, bundler, or compilation is required — just serve `map/` over a local HTTP server (ES modules and `fetch()` require HTTP rather than `file://`).

### Option 1 — Built-in Python Server (Recommended)
```bash
python map/serve.py
```
Optional custom port:
```bash
python map/serve.py 9000
# or
python map/serve.py --port 9000
```

### Option 2 — Standard Python `http.server`
```bash
python -m http.server 8765 --directory map
```

### Open in Your Browser
- **Portal Hub:** `http://localhost:8765/`
- **NIBIRU 3D Edition:** `http://localhost:8765/nibiru/`
- **BEACH, PLEASE! 3D Edition:** `http://localhost:8765/beach-please/`

---

## Two Distinct Themed Editions

| Attribute | NIBIRU 3D Edition (`map/nibiru/`) | BEACH, PLEASE! 3D Edition (`map/beach-please/`) |
| :--- | :--- | :--- |
| **Brand Identity** | Cosmic futuristic seaside luxury (curved `24px` glass HUD) | Brutalist urban hip-hop street-trap energy (sharp edges, grid & film grain) |
| **Official Palette** | Obsidian `#000000` · Nibiru Pink `#FFA0D1` / `#FF3DB8` · Lavender `#C1A5FC` · Ice Blue `#BCE7FF` · Gold `#DDBB63` | Pitch-Black `#050505` / `#0C0D0C` · Acid Neon Green `#00FF00` / `#73F84C` · Electric Magenta `#E24CF8` · VIP Gold `#FFC94D` |
| **Typography** | `Syne` (ExtraBold display) + `Space Grotesk` (UI/body) | `Anton` (condensed uppercase poster display) + `Montserrat` (tracked uppercase badges) |
| **Default Atmosphere** | **Golden Hour / Sunset** (`18:00`, warm coastal glow) + Cosmic Night & Day modes | **Midnight Rave Night** (high-contrast searchlight beams & LED glow) + Sunset & Day modes |
| **Hero Stages & Venues** | **NIBIRU Arena** (30k cap), **NIBIRU Center Stage**, **Berăria NIBIRU by Ursus** (1,000 seats), **The Fool**, **Hype Play**, **Space Theater / MINA**, **Muzeul Planetelor** (21 spheres), **40m Roata Panoramică**, **Promenada NIBIRU** (48 Food + 27 Fashion) | **130m Main Stage** (1,100 m² LED, Claypaky Skylos beams, pyro), **Essence Stage**, **Tram Stage**, **Rapstalgia Stage**, **Golden Circle Pit**, **Ultra VIP West** & **VIP East** decks, **Official Camping** & **24/7 Shuttles** |
| **Special HUD Widgets** | Interactive **7 Weekly Themed Universes** selector (Mon–Sun dynamic Promenade accent & lighting presets) | Live festival **Ticker Strip** & brutalist tactical HUD badges (GA+, Golden Circle, Ultra VIP/VIP) |
| **Camera POV Presets** | 9 resort-tailored cinematic viewpoints (Coastal Overview, NIBIRU Arena, Promenada Sunset, Muzeul Planetelor & Ferris Wheel, Center Stage & Sea, Epava Evanghelia, Funfair & Berăria, etc.) | 9 festival-tailored cinematic viewpoints (Festival Aerial, Main Stage Golden Circle Pit, Ultra VIP / VIP Elevated Decks, Essence Stage, Tram Stage, Ferris Wheel, Camping & NW Gate, etc.) |

---

## Interactive Features & Controls

Both 3D maps share the full interactive engine in `map/shared/map-engine.js`:

- **3D / 2D Masterplan Switcher:** Toggle instantaneously between the live Three.js 3D world and the zoomable/pannable official 2026 2D site map (`assets/nibiru-harta-oficiala-2026.webp`).
- **Real-Time Atmosphere & Lighting:** Switch live between **☀ Day**, **🌅 Sunset (Golden Hour)**, and **✦ Night** — dynamically updating sky domes, shadows, coastal reflections, night emissive facades, and volumetric stage searchlight beams.
- **Live Search & 12 Category Filters:** Search across **182 cataloged stands & facilities** (177 stands + 5 major facilities, plus coastal landmarks) and filter by all 12 official categories (*Evenimente, Nightlife, Entertainment, Activități, Mâncare, Cafea, Shopping, Beauty, Intrări, Toalete, Medical, Info & servicii*) plus *Landmarks*.
- **3D Click Picking & Detail Cards:** Click any 3D structure or floating category pin to inspect GPS coordinates, badges, highlights, and fly to **Street-Level POV** or **Aerial Focus**.
- **Auto-Tour & 9 Cinematic POVs:** Launch the automated camera tour (`▶ Tour`) or jump instantly between curated camera presets.
- **Interactive Compass & Radar Minimap:** Real-time rotating compass rose + clickable 60fps 2D radar minimap showing your camera frustum cone — click anywhere on the radar to fly straight there.
- **Cross-Edition Camera-Preserving Switcher (`⇄ Switch Theme`):** Switching between **NIBIRU** and **BEACH, PLEASE!** serializes your exact camera position and orbit target into the URL hash (`#cam=px,py,pz,tx,ty,tz`), dropping you into the exact same spot in the other universe.

### Keyboard & Mouse Reference

| Control | Action |
| :--- | :--- |
| **Left-Click + Drag** | Orbit camera around target |
| **Right-Click + Drag** | Pan horizontally across the resort & coastline |
| **Mouse Scroll** | Smooth zoom (`12m` street-level to `950m` aerial) |
| **`W` `A` `S` `D` / Arrow Keys** | Free-fly forward, backward, strafe left/right |
| **`Q` / `E`** | Zoom out / zoom in along view vector |
| **`1` – `9`** | Smooth cubic-eased flight to Camera POV Presets 1–9 |
| **`R`** | Reset camera to Hero Coastal Overview |
| **`Esc`** | Close active POI detail card (or fullscreen lightbox on Portal Hub) |
| **Click 3D Building / Pin** | Open venue info card & highlight with pulsing ground ring |
| **Click Minimap Radar** | Fly camera directly to clicked location |

---

## Directory Structure

```text
map/
├── index.html                        # Unified Dual-Edition Portal Hub + Interactive 2D Lightbox
├── portal.css                        # Dual-identity styles (NIBIRU cosmic + BEACH, PLEASE! brutalist)
├── serve.py                          # Zero-dependency Python local HTTP server (default port 8765)
├── README.md                         # Documentation, controls & data provenance
├── assets/
│   └── nibiru-harta-oficiala-2026.webp   # Official 2026 high-res 2D illustrated site map
├── data/
│   ├── nibiru-official-geojson.json      # 749 real WGS84 features (221 buildings, 159 surfaces, 369 3D props)
│   └── nibiru-official-catalog.json      # 12 categories, 177 stands & 5 facilities inventory
├── docs/
│   ├── nibiru-research.md                # Full NIBIRU spatial, architectural & brand research dossier
│   ├── nibiru-layout.json                # Structured NIBIRU zones, POIs & camera definitions
│   ├── beach-please-research.md          # Full BEACH, PLEASE! stages, tiers & brand research dossier
│   └── beach-please-layout.json          # Structured BEACH, PLEASE! zones, stages & camera definitions
├── shared/
│   ├── geo.js                            # WGS84 <-> Three.js XZ meter projection & polygon helpers
│   ├── atmosphere.js                     # Day / Golden Hour / Night lighting, sky, stars & beam sync
│   ├── terrain-builder.js                # Black Sea coastline, cliff terrain, CFR railway, roads & 159 surfaces
│   ├── structures-builder.js             # 221 buildings, 369 3D props, hero stages, 40m Ferris Wheel & Epava Evanghelia
│   ├── camera-controller.js              # OrbitControls, WASD flight, cubic flights & #cam= hash serialization
│   ├── map-engine.js                     # Unified interactive HUD, search, filters, pins, radar & 2D/3D engine
│   └── hud-base.css                      # Shared responsive glass HUD primitives
├── nibiru/                               # NIBIRU 3D Map Edition (entry point, theme & resort config)
└── beach-please/                         # BEACH, PLEASE! 3D Map Edition (entry point, theme & festival config)
```

---

## Data Sources, Geographic Accuracy & References

### Real-World Coordinate Frame (`map/shared/geo.js`)
- **WGS84 Projection Origin:** **`43.964672° N, 28.643956° E`** (local meter origin `(0, 0)` on the Costinești–Tuzla coastal plateau).
- **Right-Handed Three.js Orientation (True North-Up):**
  - **`+X` (East):** Str. Emil Costinescu, Black Sea shoreline (`~260m` east), and **Epava Evanghelia** shipwreck offshore SE (`43.96068° N, 28.65068° E`).
  - **`-X` (West):** CFR Constanța–Mangalia railway (`~342m` west), VIP Heliport, Shuttle Bus Hub, Parking 1 & 2 (`~16.7 ha`), and **DN39 / E87**.
  - **`-Z` (North):** **Official Camping** (`~12.5 ha`, Lun.R Camp) and **Tuzla** (`44.0016° N`, `~4.1 km` north).
  - **`+Z` (South):** **Str. Henri Coandă**, **Gara Costinești** (SW), and **Costinești** resort center (`43.9488° N`, `~1.8 km` south).

### Primary Datasets & Branding Sources
- **Spatial Geometry & Inventory:** 749-feature WGS84 GeoJSON (`221` buildings, `159` surfaces, `369` 3D props) and 182-venue/facility catalog extracted from official 2026 spatial data published via `nibiru.net/en/map` and `nibiru.net/harta` (stored locally in `map/data/`).
- **Official 2026 2D Masterplan:** *Harta Oficială 2026* (`map/assets/nibiru-harta-oficiala-2026.webp`).
- **Live Brand Design Tokens:**
  - **NIBIRU:** Verified directly from `https://nibiru.net` production CSS tokens (`#000000`, `#FFA0D1`, `#FF93D9`, `#FF3DB8`, `#C1A5FC`, `#BCE7FF`, `#DDBB63`, `Syne`, `Space Grotesk`).
  - **BEACH, PLEASE!:** Verified directly from `https://beach-please.ro` production CSS tokens (`#050505`, `#0C0D0C`, `#00FF00`, `#73F84C`, `#E24CF8`, `#FFC94D`, condensed poster display + `Montserrat`).
- **Complete Research Dossiers & Citations:** See [map/docs/nibiru-research.md](./docs/nibiru-research.md), [map/docs/nibiru-layout.json](./docs/nibiru-layout.json), [map/docs/beach-please-research.md](./docs/beach-please-research.md), and [map/docs/beach-please-layout.json](./docs/beach-please-layout.json) for full architectural specs, production partner credits, press citations, and coordinate tables.

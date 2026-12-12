# BEACH, PLEASE! 2026 — Spatial Forensics, Multi-Source Calibration & Exact 3D Specification

**Edition:** BEACH, PLEASE! 2026 (July 8–12, 2026, Costinești, Constanța County, Romania)  
**Calibrated Machine Data:** [`map/data/beach-please-2026-layout.json`](../data/beach-please-2026-layout.json)  
**Primary Ground-Truth Sources:**
- Official July 2026 Festival Map Raster: [`map/assets/beach-please-map-2026.webp`](../assets/beach-please-map-2026.webp) (`1600 × 1304 px`)
- Surveyed WGS84 CAD/GIS Venue Footprint: [`map/data/nibiru-official-geojson.json`](../data/nibiru-official-geojson.json) (`749` features) & [`map/data/nibiru-official-catalog.json`](../data/nibiru-official-catalog.json)
- Three.js Coordinate Projection Engine: [`map/shared/geo.js`](../shared/geo.js)
- Official Platform & Media: `https://beach-please.ro` (`/goldencircle`, `/vip`, `/vip/table`, `/camping`, `/guide`, `/how-to-get-here`, `/buses`, `/partners`), `https://nibiru.net/harta`, `scenotehnica.ro`, `claypaky.it`, `adevarul.ro`, `euronews.ro`, `stirileprotv.ro`.

---

## 1. Coordinate System & Geo Transform Verification

Verified directly against [`map/shared/geo.js`](../shared/geo.js#L11-L30):

| Parameter | Exact Value | Notes |
| :--- | :--- | :--- |
| `ORIGIN.lon` | `28.643956° E` | WGS84 origin of `nibiru-official-geojson.json` |
| `ORIGIN.lat` | `43.964672° N` | WGS84 origin of `nibiru-official-geojson.json` |
| `M_PER_DEG_LAT` | `111,320.0 m/deg` | Exact meridional scale |
| `M_PER_DEG_LON` | `80,115.6562 m/deg` | `111320 * cos(43.964672°)` |
| `x(lon)` | `(lon - 28.643956) * 80115.6562` | `+X` = East (Black Sea), `-X` = West (CFR Railway / DN39) |
| `z(lat)` | `-(lat - 43.964672) * 111320` | **Confirmed negative sign:** `-Z` = North (Camping / Tuzla), `+Z` = South (Costinești) |

> [!IMPORTANT]
> **Critical Orientation Finding:** Unlike `nibiru-harta-oficiala-2026.webp` (which is rotated ~21° CCW to make the railway vertical), **`beach-please-map-2026.webp` is ALREADY True North-Up** (`u`-axis rotation = `-0.66°`), matching the true compass bearing of the Constanța–Costinești CFR railway and `nibiru-official-geojson.json` directly!

---

## 2. Least-Squares Affine Calibration & Residual Analysis

### 2.1 Core Festival Affine Fit (`21` Crisp Point Anchors)
Fitting `(u, v)` pixel coordinates on `beach-please-map-2026.webp` (`1600 × 1304`) to surveyed Three.js `(x, z)` area centroids from `nibiru-official-geojson.json` via ordinary least squares yields:

```text
x(u, v) =  0.665886 * u + 0.019758 * v - 694.433932
z(u, v) = -0.007685 * u + 0.625938 * v - 463.444958
```

- **Horizontal scale (`u`):** `0.6659 m/px` (`rot_u = -0.66°`)
- **Vertical scale (`v`):** `0.6262 m/px` (`skew_v = +1.81°`, `~6.0%` vertical isometric foreshortening)
- **Overall 21-Anchor Core RMS Error:** **`0.77 m`** (`~1.15 px` across a `600 m × 480 m` footprint!)
- **Maximum Core Residual:** **`1.42 m`** (`nib-117` NW Gate 1 WC Block)

| Anchor ID | Landmark | Pixel `(u, v)` | Surveyed GeoJSON `(x, z)` | Predicted `(x, z)` | `dx (m)` | `dz (m)` | Residual `(m)` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `surf-151` | Central Main Lawn Roundabout | `(729, 753)` | `(-194.87, 1.57)` | `(-194.13, 2.28)` | `+0.74` | `+0.71` | `1.02` |
| `surf-149` | North-West Small Roundabout | `(759, 601)` | `(-176.97, -93.62)` | `(-177.15, -93.09)` | `-0.18` | `+0.53` | `0.55` |
| `surf-126` | West VIP Platform Footprint | `(618, 703)` | `(-268.92, -26.98)` | `(-269.03, -28.16)` | `-0.11` | `-1.18` | `1.18` |
| `nib-117` | NW Gate 1 WC Block | `(685, 474)` | `(-230.34, -171.81)` | `(-228.94, -172.01)` | `+1.41` | `-0.21` | `1.42` |
| `nib-129` | NE Promenade WC Block | `(1188, 629)` | `(108.36, -78.15)` | `(109.07, -78.86)` | `+0.71` | `-0.71` | `1.00` |
| `nib-140` | Orange Circular Pad (Roller) | `(691, 599)` | `(-222.33, -94.23)` | `(-222.47, -93.82)` | `-0.14` | `+0.41` | `0.43` |
| `nib-145` | Basketball Court | `(925, 621)` | `(-66.14, -82.38)` | `(-66.22, -81.85)` | `-0.08` | `+0.53` | `0.54` |
| `nib-146` | Padel Court West | `(955, 634)` | `(-46.00, -74.64)` | `(-45.99, -73.94)` | `+0.01` | `+0.70` | `0.70` |
| `nib-147` | Padel Court East | `(972, 641)` | `(-35.01, -70.11)` | `(-34.53, -69.69)` | `+0.48` | `+0.42` | `0.64` |
| `nib-005` | Central Zipline Launch Pad | `(851, 658)` | `(-114.96, -58.43)` | `(-114.76, -58.12)` | `+0.20` | `+0.31` | `0.37` |
| `nib-003` | Central Zipline Landing Pad | `(916, 787)` | `(-68.72, 22.49)` | `(-68.93, 22.13)` | `-0.21` | `-0.36` | `0.42` |
| `nib-053` | Lidl Supermarket | `(1335, 793)` | `(210.28, 22.45)` | `(210.19, 22.66)` | `-0.09` | `+0.21` | `0.23` |
| `nib-010` | Arena VIP East Deck | `(987, 980)` | `(-17.49, 142.15)` | `(-17.84, 142.39)` | `-0.36` | `+0.24` | `0.43` |
| `nib-011` | House of Glo (`G`) | `(865, 879)` | `(-100.89, 80.08)` | `(-101.08, 80.11)` | `-0.18` | `+0.03` | `0.19` |
| `nib-189` | Nibiru Arena Stage | `(907, 1016)` | `(-70.06, 165.66)` | `(-70.40, 165.54)` | `-0.34` | `-0.13` | `0.36` |
| `nib-075` | The Fool Amphitheater | `(1076, 886)` | `(39.66, 83.44)` | `(39.57, 82.87)` | `-0.09` | `-0.57` | `0.58` |
| `nib-008` | SE Gate 2 Portal (`nib-008`) | `(1127, 1084)` | `(77.19, 207.20)` | `(77.44, 206.41)` | `+0.25` | `-0.79` | `0.83` |
| `p3-020` | Central Geodesic Dome West | `(972, 776)` | `(-31.65, 13.91)` | `(-31.86, 14.81)` | `-0.21` | `+0.90` | `0.92` |
| `p3-021` | Central Geodesic Dome East | `(1029, 799)` | `(6.54, 28.52)` | `(6.55, 28.77)` | `+0.01` | `+0.25` | `0.25` |
| `nib-196` | NW Gate Top-Up 01 | `(799, 401)` | `(-153.43, -217.73)` | `(-154.47, -218.58)` | `-1.03` | `-0.86` | `1.34` |
| `nib-199` | NW Gate Top-Up 04 | `(829, 414)` | `(-133.45, -210.23)` | `(-134.23, -210.68)` | `-0.78` | `-0.45` | `0.90` |

### 2.2 Peripheral & Stylized Illustration Residuals (Non-Uniform Outer Margin Compression)
Visual polygon overlay of all `380` surveyed GeoJSON polygons onto `beach-please-map-2026.webp` reveals that **inside the fenced festival core (`x ∈ [-360, +260], z ∈ [-240, +260]`), the map is an exact affine CAD projection (`0.77 m RMS`)**, whereas **external logistics zones outside the fence are artistically pulled inward** so Parking, Heliport, Bus Hub, and Camping fit inside the `1600 × 1304` graphic frame:

| ID | Feature | Illustrated `(u, v)` | Predicted `(x, z)` | Surveyed GeoJSON `(x, z)` | Residual `(m)` | Forensic Cause |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `nib-156` | NW Gate 1 Funfair Ramp | `(813, 456)` | `(-144.06, -184.27)` | `(-145.38, -183.50)` | `1.53` | Matches striped bridge into Funfair; actual screening tents are 35 m NW |
| `nib-009` | Arena UVIP West | `(854, 937)` | `(-107.25, 116.50)` | `(-115.08, 115.64)` | `7.87` | Graphic icon nudged east inside courtyard |
| `nib-095` | Hospital (`+`) | `(648, 566)` | `(-251.76, -114.14)` | `(-261.71, -115.23)` | `10.01` | Surveyed compound extends ~12 m further west toward railway than purple roof graphic |
| `nib-157` | NW Funfair Deck | `(862, 446)` | `(-111.63, -190.90)` | `(-118.51, -198.78)` | `10.46` | Illustrated dark-purple deck covers entire carnival zone vs smaller GeoJSON pad |
| `nib-002` | Hype Play | `(1057, 1019)` | `(29.54, 166.26)` | `(44.88, 163.23)` | `15.63` | GeoJSON polygon is an L-shaped east strip vs full illustrated dark courtyard |
| `nib-350` | The Essence Stage | `(1315, 696)` | `(194.96, -37.90)` | `(178.90, -35.67)` | `16.21` | Stylized isometric 3D roof extrusion offset east |
| `nib-401` | Shuttle Bus Hub | `(575, 250)` | `(-306.61, -311.38)` | `(-273.47, -392.58)` | `87.71` | **Artistic compression:** pulled ~88 m SSE toward rail crossing |
| `nib-403` | Parking 2 | `(285, 160)` | `(-501.50, -365.49)` | `(-655.39, -491.87)` | `199.14` | **Artistic compression:** pulled ~199 m SE toward rail crossing |
| `nib-351` | Official Camping | `(900, 315)` | `(-88.91, -273.19)` | `(111.95, -341.19)` | `212.06` | **Artistic compression:** pulled ~212 m SSW toward Gate 1 |
| `nib-402` | Parking 1 | `(470, 115)` | `(-379.20, -395.07)` | `(-382.66, -634.77)` | `239.73` | **Artistic compression:** pulled ~240 m S toward rail crossing |

**Calibration Rule for 3D Rendering:** Use the surveyed `nibiru-official-geojson.json` footprints for all external logistics (`nib-351`, `nib-401`, `nib-402`, `nib-403`) and core buildings (`nib-095`, `nib-350`, `nib-002`, `nib-189`, `nib-053`, `surf-126`), and use the `0.77 m RMS` affine-calibrated coordinates in `beach-please-2026-layout.json` for all BP 2026 overlays, fences, corridors, gates, Main Stage, Golden Circle, FOH, Delay Towers, and Ziplines.

---

## 3. Six-Sector Pixel-Accurate Visual Audit (`beach-please-map-2026.webp`)

Six overlapping high-resolution crops (clean + 25 px coordinate-gridded) were extracted into `$env:TEMP\bp-2026-crops\` and visually audited:

### Sector 1 — NW Logistics & Entrances (`01_nw_logistics_entrances.png`, `u=180..1150, v=0..560`)
- **West of Railway (`surf-167`):** Two striped parking lots (`Parking 1` north, `Parking 2` west), circular **`H` Heliport** with helicopter pad between Parking 2 and the bus road, and **Shuttle Bus Terminal** (`3` diagonal coach bays + `1` vertical bay + `6` stop kiosks + `1` south bar icon).
- **Railway Crossing:** Striped pedestrian level crossing at `(-263.65, -233.30)` directly linking the parking/bus road across the double-track CFR railway into the NW Gate 1 arrival plaza.
- **Official Camping (`nib-351`):** North of the festival fence, showing white/pink 4-point star shade canopies, SW beige BYO tent plot grid, dark pre-pitched tent/squad-cabin rows, and purple glamping rows. A curved fenced exterior pedestrian walkway (`corridor-camping-to-nw-gate-1`) routes campers along the southern camping edge directly west into NW Gate 1 (`~200 m` walk).
- **NW Gate 1 (`nw-gate-1`):**
  - Black pin icon at `(-228.08, -224.27)`.
  - Bright magenta **`FAST LANE`** lane along the **north edge** of the approach chute (`(-221.5, -226.9)` -> `(-189.2, -214.0)`), clearly separated from the wider General Access snake queue corridor directly south of it.
  - **Twin side-by-side pink pitched security/check-in screening tents** centered at **`(-182.92, -205.94)`** (35 m NW of GeoJSON `nib-156`, which marks the striped funfair ramp!).
  - Inside Gate 1: **4 Top-Up / Info / Locker booths** (`nib-196..199`) along the north tree-line fence, **`MAI`** command post (`nib-303`), **`ATM`** near the funfair ramp, and the **NW purple WC Restroom block (`nib-117`)** on the west flank (`black circle + green male|female WC icon`).

### Sector 2 — West Corridor & West VIP Complex (`02_west_corridor_vip.png`, `u=450..1020, v=280..860`)
- **`Berăria NIBIRU by Ursus` (`nib-162`, `nib-195`, `nib-163..178`, `nib-306`, `nib-321..325`) is 100% ABSENT:** Replaced by a lush tree-ringed landscaped green lawn with two pink lounge/beanbag sculptures (`(-204.2, -127.9)` & `(-185.5, -125.0)`). Concrete slab `surf-074` should render as grass.
- **NW Dark-Purple Funfair (`nib-157`):** Re-skinned as a dark-purple checkered carnival deck featuring a bright pink/white spoked circular wheel (`(-115.3, -180.2)`), green/purple circular thrill ride (Enterprise/Pendul at `(-84.8, -184.9)`), north ride pavilion, striped west entry ramp (`nib-156`), and SE bar.
- **Hospital (`nib-095` `+`):** Prominent purple medical compound with white cross along the west railway edge, plus a small orange circular **Caravana cu Medici / Red Cross tent** immediately north at `(-242.1, -146.8)`.
- **Orange Circular Pad (`nib-140`):** Terracotta circular zone (`Roller Rink` / west activation pad) directly SE of Hospital (`(-222.33, -94.23)`).
- **3-Tier West VIP & Ultra VIP Platform (`bp-vip-west` on surveyed `surf-126`):**
  - Fits surveyed `surf-126` (`(-268.92, -26.98)`, `96 m × 48 m`) to sub-meter accuracy!
  - **West 15 m strip (`corridor-west-vip-access`):** Distinct **lavender/pink dedicated West VIP Access Corridor** running the full `94 m` length along the railway tree-line, entered from the north via **`vip-west-entrance`** (immediately south of Hospital `nib-095`), housing **private VIP restrooms** (`WC` icon at `(-289.5, -45.5)`) and a magenta west check-in/service bar (`(-291.5, -22.3)`).
  - **East 28 m strip (`grandstandDeck`):** Monumental **3-tier purple stepped VIP & Ultra VIP stadium terrace** (`VIP` label in center), featuring an upper northern Ultra VIP table grid, southern lounge table terrace, palm-tree perimeter, and **2 purple bars** along its east front edge facing ESE (`110.2°`, `rotY = 1.919 rad`) directly across the Golden Circle and Main Stage chevron.

### Sector 3 — SW Main Stage, Golden Circle & Backstage (`03_sw_mainstage_gc.png`, `u=430..1020, v=540..1060`)
- **SW Main Stage (`bp-main-stage`):**
  - **Exact Calibrated Center:** **`(-232.37, 99.15)`** — **correcting a `13.3 m` northward error** in the earlier uncalibrated estimate (`(-232, 86)` in `structures-builder.js`)!
  - **Exact Orientation:** Facing **NNE `21.03°` East of North** (`rotY = 2.7746 rad`), aligned dead-on (within `0.6°`) toward the surveyed **Central Roundabout `surf-151` (`-194.87, 1.57`, `104.53 m` ahead)**!
  - **Dimensions:** `104 m` wide × `22 m` deep × `30 m` high 8-bay cantilevered chevron core (`~1,100 m²` LED, `>70,000` scaffold elements) with extended outer dark-purple stepped lighting/truss wings spanning **`152 m`** (`westTip (-303.31, 71.88)` to `eastTip (-161.43, 126.42)` resting cleanly on concrete pad `surf-129` without colliding with `nib-009`!).
  - **Front Security Moat (`moat-main-stage-front`):** `4.5 m` Mojo barricade pit wrapping the entire `104 m` stage lip, the `36 m` lime-green/magenta-outlined **Catwalk** (`width 4.2 m`), and the **`11.6 m`-diameter Octagonal B-Stage** centered at `(-214.43, 52.48)`.
- **Golden Circle (`bp-golden-circle`) & Entrances:**
  - Trapezoidal fenced front pit (`front 92 m`, `rear 52 m`, `depth 56 m`, `area 4,032 m²`) enclosing the entire catwalk & B-stage, backed by the **2-Story FOH Control Booth** (`(-205.82, 30.08)`, `12 m × 7 m × 7.6 m`) and **4 Symmetrical Audio/Lighting Delay Towers** at `d = 86 m` (`east = -42, -16, +16, +42 m`, completely clear of `surf-151` roundabout and `surf-126` VIP!).
  - **Checkered Cobblestone Approach Carpet:** Clearly illustrated `~16–19 m` wide white/grey paved walkway extending from the Main Stage/B-stage straight NNE through the FOH axis to Central Roundabout `surf-151`.
  - **Central Camera / Emergency FOH Corridor (`corridor-foh-central-emergency`):** `5 m`-wide fenced service corridor splitting Golden Circle into West & East pits from the B-stage tip (`fwd = 57 m`) back to FOH (`74 m`) and `surf-151`.
  - **Two Dedicated Golden Circle Entrance Chutes:**
    - `gc-entrance-west` (`(-248.47, 45.88)`): `7.5 m` fenced wristband-check chute serving `Ultra VIP + Golden Circle` & West Lawn traffic descending from `surf-126`.
    - `gc-entrance-east` (`(-182.19, 71.36)`): `7.5 m` fenced wristband-check chute serving East Curved Promenade & Nibiru Arena traffic.
- **Backstage Compound & South Service Road:** Fenced restricted compound directly behind the Main Stage (`fwd = -12..-34 m`) housing **8 backstage production trailers/artist cabins**, bordered by the **wide white South Backstage Service Road** curving from the west railway behind Main Stage, continuing uninterrupted behind `nib-189` Nibiru Arena Stage and `nib-002` Hype Play all the way to SE Gate 2.

### Sector 4 — South-Center Open Nibiru Arena & SE Gate 2 (`04_south_nibiru_arena_se.png`, `u=760..1320, v=750..1270`)
- **Nibiru Arena Courtyard (`nib-155`) IS 100% OPEN-FRONT ON ITS NORTH SIDE:**
  - Forensic crop inspection confirms **ZERO front/north wall** and **ZERO blocking overhead north arch** across the north edge (`(-103.25, 61.99)` to `(9.75, 101.99)`). The plaza opens seamlessly onto the central promenade!
  - Inside the open beige plaza: a large printed **Nibiru swirl emblem** (`(-57.45, 131.66)`) and **two lush clusters of 5 palm trees** (`(-62.35, 102.92)` and `(-37.44, 111.40)`).
  - **Nibiru Arena Stage (`nib-189`, Stage 3):** Re-skinned in **acid-green & black** for Beach, Please! 2026 (`(-70.06, 165.66)`, `rotY = 2.7907 rad` facing NNE), with front security moat (`moat-nibiru-arena-stage`).
  - **Flanking VIP & Services:** West flank has **`nib-009` (Arena UVIP)** + **`nib-011` (`House of Glo`, black `G` badge)**; East flank has **`nib-010` (Arena VIP · Bar 16)** + **East Arena WC Block** (`(-7.61, 129.10)`).
- **Hype Play (`nib-002`):** Retained at `(44.88, 163.23)` with dark-navy checkered floor, neon-purple/acid-green play tracks, white `hype` logo, and NW green geodesic dome.
- **SE Gate 2 (`se-gate-2` / `nib-008`):**
  - Black entrance pin at `(99.71, 278.78)` near Black Sea & `Epava Evanghelia`.
  - Bright pink/magenta **`FAST LANE`** hugging the **east tree-line shoulder** (`(95.3, 243.1)` -> `(84.9, 206.9)`).
  - Directly west of the Fast Lane: a distinctive **circular woven pink General Access check-in/turnstile plaza** (`center (71.88, 217.74)`, `radius 11.5 m`).
  - Both lanes converge through **twin side-by-side pink pitched security screening tents** at `(73.80, 193.92)`, flanked north by `MAI` (`nib-299`), first-aid medical (`nib-300`), `ATM`, and `Top-Up 16` (`nib-203`).

### Sector 5 — Central Grounds, Sports Hub & Promenade (`05_central_grounds.png`, `u=700..1300, v=420..960`)
- **All 21 `Muzeul Planetelor` spheres (`p3-022..030`, `p3-358..369`) AND the SW pink striped circus tent are 100% GONE** from `surf-125`.
- **Retained NIBIRU Permanent Venues (Verified Visibly Present on `beach-please-map-2026.webp`!):**
  - **Oval Promenade Food Corner & Fashion Street stands:** Fully present along the north and central-east oval walkways.
  - **Urban Sports Hub:** Basketball Court (`nib-145`) + Twin Blue Padel Courts (`nib-146`, `nib-147`) + adjacent dark-navy skate/roller pavilion.
  - **`The Fool` Amphitheater (`nib-075`):** Visibly retained north of Hype Play as a black/green semi-circular amphitheater bowl with bar icon.
  - **`Nibiru Space Theatre` (`nib-405`) & Twin Geodesic Domes (`p3-020`, `p3-021`):** Visibly retained as green wireframe/lattice domes bordering Piațeta Nibiru!
- **Central-West Zipline (`zipline-central-lidl`):** Cable clearly visible stretching `93.21 m` SSE from **`nib-005`** (`(-114.96, -58.43)`) to **`nib-003`** (`(-68.72, 22.49)`).
- **40 m Ferris Wheel (`nib-006`) Forensic Note:** On `beach-please-map-2026.webp`, surveyed `nib-006` (`(-152.24, -96.98)`) is drawn as a flat green pad among the triangular booth cluster, while a prominent spoked purple-white wheel is drawn inside the NW Funfair (`nib-157`) at `(-115.3, -180.2)`. Both locations are collision-free; 3D scenes may preserve the iconic 40 m Ferris Wheel at `nib-006` (shared NIBIRU permanent skyline) or inside `nib-157`.

### Sector 6 — NE Corner: Essence Stage, Lidl & 2nd Zipline (`06_ne_essence_lidl_coast.png`, `u=1040..1580, v=480..1260`)
- **The Essence Stage (`nib-350`, Stage 2):** Rendered in acid-green & black on the NE cliffside pad (`(178.90, -35.67)`, `rotY = -1.9693 rad` facing WSW into the NE plaza), with twin `21 m` truss towers, stacked modular LED cubes, and front security moat (`moat-essence-stage`).
- **Lidl Pop-Up Supermarket (`nib-053`):** Large lime-green rectangular roof directly south of Essence Stage (`(210.28, 22.45)`), flanked by two yellow/white **ASAP Recycling** kiosks.
- **2nd Zipline Discovered (`zipline-ne-cliffside`):** Clearly illustrated running **`140.42 m`** SSE across the entire NE plaza from a launch tower on the North Promenade (`(133.24, -72.88)`, just east of NE WC `nib-129`), passing over an **A-frame lattice truss tower** (`(138.45, -55.41)`), and landing on the east cliff ridge south of Lidl (`(181.94, 56.19)`).
- **East Seafront (`Str. Emil Costinescu`) & Offshore:** Cliffside retail/bar row descending to SE Gate 2, sandy beach, Black Sea water, and **`Epava Evanghelia`** rendered as a split magenta/purple hull offshore SE (real OSM coordinates `(549.3, 456.7)`, `136.2 m` length).

---

## 4. Automated Collision & Perimeter Verification Summary

Running the automated polygon/segment intersection verifier against all **`192` active (non-hidden) surveyed `nib-*` building polygons** in `nibiru-official-geojson.json` confirms:

| Verification Check | Count Checked | Collisions / Clips | Status |
| :--- | :---: | :---: | :---: |
| New BP 2026 Solid Footprints (Main Stage, FOH, 4 Delays, 8 Trailers, West VIP Deck & Corridor, Golden Circle, Gate Tents) | `18` solids vs `192` active `nib-*` | **`0`** | PASS |
| Outer Perimeter Fence Polylines (`6` continuous segments with `5` gate/access breaks) | `6` fences vs `192` active `nib-*` | **`0`** | PASS |
| JSON Syntax Validation (`python -m json.tool`) | `62,709 bytes` | `0` errors | PASS |
| Visual Overlay Back-Projection (`bp_layout_verify.png`) | All fences, corridors, gates, stages, VIP, GC, ziplines | Verified pixel-aligned | PASS |

---

## 5. Explicit Comparison: BEACH, PLEASE! 2026 vs. NIBIRU 2026

| Feature / Zone | NIBIRU 2026 Seasonal Setup | BEACH, PLEASE! 2026 (July 8–12) | Action in 3D Engine |
| :--- | :--- | :--- | :--- |
| **SW Lawn (`surf-125`, `surf-200`)** | Open park + 21 `Muzeul Planetelor` spheres + pink circus tent | **104 m Chevron Main Stage (`(-232.37, 99.15)`), 36 m Catwalk, Octagonal B-Stage, Golden Circle (`4,032 m²`), 2 GC Entrances, Checkered Carpet, FOH, 4 Delay Towers, Backstage + 8 Trailers** | **Hide all 21 `p3-*` spheres**; build full `mainStageComplex` & `goldenCircle` |
| **West Strip (`surf-126`)** | Landscaped grass strip | **3-Tier West VIP & Ultra VIP Platform (`92 m × 28 m`) + Lavender West VIP Corridor (`94 m × 15 m`) + `vip-west-entrance` + Private WC** | Build `westVipComplex` + `corridor-west-vip-access` on `surf-126` |
| **NW Beer Garden (`nib-162`, `nib-195`, `nib-163..178`, `nib-306`, `nib-321..325`, `surf-074`)** | Berăria NIBIRU by Ursus + Scena 01 + 22 bars/sheds on concrete slab | **Completely removed** — landscaped green park with trees & 2 pink lounge sculptures | **Hide all 24 `nib-*` IDs**; swap `surf-074` concrete to grass |
| **Nibiru Arena Courtyard (`nib-155`)** | Enclosed club courtyard with north perimeter wall & overhead portal arch | **100% OPEN-FRONT courtyard** — ZERO north wall, ZERO north overhead arch; 2 palm clusters & center swirl | Set `openFrontNorthWall: true`; remove north wall & arch |
| **Nibiru Arena Stage (`nib-189`)** | Main Nibiru Arena magenta/gold stage | **Stage 3** re-skinned in acid-green (`#00FF00`) & black + front moat | Apply BP 2026 skin + `moat-nibiru-arena-stage` |
| **NE Stage (`nib-350`)** | Nibiru Center Stage (silver twin towers + curved crown) | **The Essence Stage (Stage 2)** — twin 21 m truss towers + stacked modular LED cubes + front moat | Swap to Essence rig + `moat-essence-stage` |
| **Hype Play (`nib-002`) & Funfair (`nib-157`)** | Bright pink/pastel resort styling | Dark-navy/purple checkered festival skins with neon green/magenta accents | Apply BP 2026 dark-neon styling |
| **Retained Venues (`nib-075`, `nib-405`, `p3-020`, `p3-021`, `nib-140`, `nib-053`, `nib-145..147`)** | The Fool, Space Theatre, 2 Geodesic Domes, Roller Rink, Lidl, Sports Hub | **Visibly retained on `beach-please-map-2026.webp`** | Keep active (do NOT hide!) |
| **Ziplines** | `Tiroliana Lidl` (`nib-005 -> nib-003`) + NE cliff zipline | **Both ziplines active:** Central (`93.2 m`) + NE Cliffside (`140.4 m`) | Render both cables & towers |
| **Historical 2024–2025 Stages** | N/A | **Tram Stage & Rapstalgia Stage retired** (absent from July 2026 map) | Do not render |

---

## 6. Real-World Ticketing, Access & Production References (`beach-please.ro` & Press)

- **Ticketing & Access Tiers (`beach-please.ro/goldencircle`, `/vip`, `/vip/table`):**
  - All tickets are **strictly nominal** (mandatory online check-in matching government ID; minimum age 14+, ages 14–15 require accompanying parent/guardian with matching passes).
  - **Fast Lane (`Acces Rapid`)** dedicated expedited corridors at both `NW Gate 1` and `SE Gate 2` are bundled with **GA+, Golden Circle, VIP, Ultra VIP, and Ultra VIP + Golden Circle**.
  - **Golden Circle** provides dedicated fenced front-of-stage standing access wrapping the catwalk & B-stage via dedicated wristband-check chutes (`gc-entrance-west`, `gc-entrance-east`). Standard VIP/Ultra VIP tickets do **not** include Golden Circle unless purchased as *Ultra VIP + Golden Circle*.
  - **VIP & Ultra VIP Elevated Platforms** (`bp-vip-west` on `surf-126` + Arena `nib-009`/`nib-010`) include private bars, private restrooms, and bookable VIP/Ultra VIP tables with bottle service.
- **Transport, Buses & Camping (`beach-please.ro/how-to-get-here`, `/buses`, `/camping`):**
  - **100+ branded shuttle buses** operate non-stop to the west bus hub (`nib-401`): hourly from Constanța (12:00–21:00) & Mangalia (14:00–20:00), return shuttles 00:00–06:00, **15 coastal stops** (Constanța–Olimp), and **11 daily direct shuttles from Bucharest OTP Airport**.
  - **Official Camping (`nib-351`)** sits ~200 m north of NW Gate 1 (requires BOTH a valid Festival Pass and a nominal Camping Pass; offers BYO plots, pre-pitched tents, glamping, cabins, container homes, and RV hookups).
- **Production & Brand Partners (`beach-please.ro/partners`, `scenotehnica.ro`, `claypaky.it`):**
  - Strategic Partner: **Lidl** (`>1,000 m²` supermarket + ASAP Recycling + Zipline). Key Partners: **Banca Transilvania, Coca-Cola, eMAG, Ursus, Bumbu, 5 to go, Takis, Jägermeister, Essence, OPPO, BUMP, Head & Shoulders, Old Spice, Mastercard, Orange, Fanbox, Glo (`House of Glo`)**.
  - Technical staging verified across `scenotehnica.ro`, `claypaky.it`, `adevarul.ro`, and `stirileprotv.ro`: Eurotruss/Prolyte heavy-duty modular scaffolding (`>70,000` elements), `~1,100 m²` panoramic LED, Claypaky Skylos vertical searchlight beams on GrandMA3 timecode, cryo/flame jets, and multi-tower perimeter delay audio arrays built for `155,000` peak daily capacity (`600,000+` 5-day total visits).

# NIBIRU 2026 Resort (Costinești, Romania) — Exhaustive 3D Bundle Forensics & Real-World Architectural Specification

> **Source of Truth:** Forensically extracted from `origin/main:nibiru-data/raw/map-bundle.js` (`2,299,295` chars / `2,302,046` bytes, Three.js r128), cross-verified 1:1 against [`nibiru-official-geojson.json`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/data/nibiru-official-geojson.json) (`749` features, `0` diffs), [`nibiru-official-catalog.json`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/data/nibiru-official-catalog.json), [`nibiru-harta-oficiala-2026.webp`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/assets/nibiru-harta-oficiala-2026.webp), `origin/main:nibiru-data/locations.json`, and `https://nibiru.net`.
> **Machine-Readable Companion:** [`nibiru-bundle-extracted.json`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/data/nibiru-bundle-extracted.json)

---

## 1. Coordinate System & Data Parity

| Parameter | Official `map-bundle.js` (OMNIS Z-Up) | Workspace Engine [`geo.js`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/shared/geo.js) (Three.js Y-Up) |
| :--- | :--- | :--- |
| **WGS84 Origin** | `lon = 28.643956`, `lat = 43.964672` | Identical (`ORIGIN`) |
| **Meters / Deg Lat** | `111320` | `111320` |
| **Meters / Deg Lon** | `111320 * cos(43.964672°)` = `80123.621358` | `80123.621358` |
| **Axes** | `+X` East, `+Y` North, `+Z` Up (`camera.up = (0,0,1)`) | `+X` East, `+Y` Up, `+Z` South (`z = -bundleY`) |
| **Exact Transform** | `lT(lon, lat) -> [ox, oy]` | `x = ox`, `y = oz`, `z = -oy`, `rotation.y = bundleRotZ` |
| **GeoJSON Feature Parity** | `lI`: `749` features (`221` buildings, `159` surfaces, `369` `prop3d`) | `nibiru-official-geojson.json`: `749` features (**100% identical, 0 diffs**) |

- **3D Brand Logo Billboards (`ph`):** `128` oriented quad meshes across `128` unique venues, dynamically atlased at runtime into a single `2048px`-wide (`16` columns × `128px` tiles) texture with a full manually generated mipmap chain.

---

## 2. Complete Bundle ID Sets & Dispatch Hierarchy

Every building feature in `lI` (`221` total) is routed through a strict precedence pipeline in `map-bundle.js`:

| Symbol | Count | Role & Material / Builder Rule |
| :--- | ---: | :--- |
| **`lk`** | `8` | Special `properties.model` types routed to `l_` (excluded from generic extrusion `lZ`): `["wheel","stage","track","court_b","court_p","skate","perimeter","vending"]`. |
| **`l_`** | `13` | Buildings matching `lk`: `nib-006` (`wheel`), `nib-189`/`nib-195`/`nib-350` (`stage`), `nib-157` (`track`), `nib-145` (`court_b`), `nib-146`/`nib-147` (`court_p`), `nib-140` (`skate`), `nib-155`/`nib-162` (`perimeter`), `nib-297`/`nib-298` (`vending`). |
| **`lM`** | `3` | Generic building class colors: `{"P+2": "#d9d0c9", "P+1": "#d9d0c9", "P": "#d9d0c9"}` (fallback `#cccccc`). |
| **`l$`** | `7` | Dark industrial override (`#2f3237`) on `nib-169..175` (5 in `lZ`: `nib-169..173` Depozitare/Backstage; `nib-174..175` `Tehnic 01/02` filtered out of `lZ` by `!/^Tehnic/`). |
| **`lB`** | `16` | Check-in / ticket / top-up pavilions (`nib-196..203`, `287`, `288`, `293..296`, `302`, `305`): cosmic-wrapped `2.94m` booths with 4 service windows (`nib-305` uses generic canopy pavilion). |
| **`lL`** | `17` | Branded bars & VIP terraces (`nib-010`, `076`, `115`, `144`, `149`, `150`, `154`, `159`, `167`, `168`, `188`, `216`, `217`, `225`, `267`, `286`, `306`): bespoke builders for `010`, `115`/`188`, `149`, `154`, `217`, `267`; remaining use `sj()` green corrugated bar container with rooftop sign & light poles. |
| **`lD`** | `9` | Direct amusement/kiosk builders: `nib-204` (`At`), `nib-210` (`An`), `nib-205` (`Ai`), `nib-208` (`Ar`), `nib-318` (`AX` Pendul), `nib-319` (`AY` Fly Tower), `nib-161` (`sl` pink/teal kiosk), `nib-117`/`nib-129` (`ss` vending/toilet blocks). |
| **`lz`** | `113` | Commercial promenade stands categorized into 5 base styles: **`f` food (`47`)**, **`s` stand (`26`)**, **`r` retail (`25`)**, **`b` bar (`10`)**, **`l` lounge (`5`)**. Within the `lz` loop, **`86` IDs** invoke bespoke individual builders (including `AD()` 2-story terrace on `nib-284`/`285`, `sm()` eMAG on `nib-310`), **`27` IDs** invoke `AL()` via `AU`, and remaining fall back to the 5 `lz` templates. |
| **`lj`** | `143` | Superset (`lz` + 30 custom venues: `nib-315`, `299..301`, `303`, `206`, `207`, `209`, `350`, `274`, `158`, `321..325`, `160`, `320`, `176..178`, `009`, `255`, `351..355`, `404`, `405`) excluded from `lZ`. |
| **`AF`** | `8` | Beer Garden perimeter Ursus bars (`nib-321..325`, `nib-176..178`), automatically facing toward `nib-162` center. |
| **`lH`** | `21` | Parent-to-child stacked upper floor pairs (`nib-179->332`, `211->333`, `212->334`, `219->326`, `220->327`, `221->328`, `224->331`, `234->338`, `244->337`, `251->335`, `252->336`, `254->340`, `258->341`, `259->342`, `261->343`, `263->344`, `275->345`, `276->346`, `280->347`, `283->[329,330]`, `290->349`). `lK = {"nib-349"}` extrudes down to ground `0..3.29m`. |
| **`lV` / `lG` / `lW`** | `12` / `20` / `5` | Cardinal face overrides (`lV`), merged with GeoJSON `properties.face`, then overridden by exact 2D unit vectors in `lG` except `lW = {"nib-317","nib-311","nib-310","nib-290","nib-289"}`. |
| **`lC`** | `48` | Exact rotation overrides in degrees applied inside `lP(id, ob)` (e.g., `nib-319: -15.44°`, `nib-147: +1.5°`, plus `±90°`/`180°`/`270°` flips). |
| **`lX`** | `14` | Amusement park bounding group (`nib-157`, `158`, `320`, `318`, `319`, `159`, `160`, `204..210`) all mapped to `nib-157` for group camera framing (`lY`). |
| **`lZ`** | `6` | **ONLY 6 buildings** receive plain generic extrusion: `nib-004` (`Mina Square`, `10m`, `#d9d0c9`) and `nib-169..173` (`Depozitare`/`Backstage`, `#2f3237`). |
| **Legacy Absent** | `2` | `nib-018` and `nib-190` appear ONLY in the `lZ` exclusion string; neither exists in `lI` or `nibiru-official-geojson.json`. |

---

## 3. CRITICAL: Fence, Barrier & Perimeter Rules (Official Bundle vs Erroneous Old Code)

### 3.1 Why `nib-155` (Nibiru Arena) and `nib-162` (Beer Garden) Have ZERO Solid Outer Walls

In `map-bundle.js`, `"perimeter"` is listed in `lk` (line 8 of `part1_builders_a.js`), which excludes both `nib-155` and `nib-162` from generic building extrusion `lZ` and routes them into the `l_` loop (`L112–L559` of `part3_scene_builders.js`):

```js
for (let e of l_) {
  if ("nib-157" === e.properties.id) continue;
  let o = e.properties.model;
  if ("nib-155" !== e.properties.id) {
    // ONLY adds a flat 0.12m translucent dark slab (#3c404c, opacity 0.85)
  }
  if ("wheel" === o) ...
  else if ("stage" === o) ...
  // ... court_b, court_p, track, skate, vending ...
  // THERE IS NO `else if ("perimeter" === o)` BRANCH AT ALL!
}
```

| Venue | Official `map-bundle.js` Behavior | Erroneous Old [`structures-builder.js`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/shared/structures-builder.js) Behavior | Required Fix |
| :--- | :--- | :--- | :--- |
| **`nib-155` Nibiru Arena** | **ZERO solid outer walls** and **ZERO base slab** (`"nib-155" !== id` skips even the slab so Arena surfaces & `surf-301`/`surf-302` grass circles show cleanly). ONLY the 23-point west-curve `sn` builds a sleek **translucent glass/mesh crowd rail** (`opacity: 0.22`, posts every `3m`, rails at `0.7m`/`1.6m`, panel `1.806m` tall). | `buildArenaPerimeter()` (L982–1028) wraps the ENTIRE `160m × 100m` ring in an opaque **3.0m tall × 0.9m thick `#1b1d24` fortress wall** + `#9ca3af` cap + invented 18m portal & FOH tower. | Remove the solid perimeter wall & invented portal/FOH completely; render ONLY the 23-point `sn` translucent glass/mesh rail (`opacity: 0.22`). |
| **`nib-162` Beer Garden** | **ZERO solid outer walls**. Receives ONLY a flat `0.12m` translucent dark slab (`#3c404c`, `opacity: 0.85`). Interior filled by `l5` wooden picnic tables (`131` placed, cap `260`), perimeter planters (every 3rd vertex), and `6.4m` light poles (every 9th vertex). Surrounding Ursus bars are separate `AF()` buildings (`nib-176..178`, `321..325`). | `buildBeerGardenAndStage()` (L1202–1270) wraps the ENTIRE `62m × 48m` ring in an opaque **2.8m tall × 0.35m thick `#1f1d1b` wall** + 5.6m poles + only 24 generic 4m boxes + invented bar box. | Remove solid perimeter wall & invented bar; render flat `#3c404c` (`0.85` opacity) slab + exact `l5` picnic tables (`nib-318` aligned) + planters & `6.4m` poles. |

### 3.2 Complete Fence & Railing Specification Table

| Barrier | Applied To | Posts | Horizontal Rails | Infill Panel / Glass |
| :--- | :--- | :--- | :--- | :--- |
| **`sn` Arena West Crowd Rail** | West curve of `nib-155` (`23` pts, `29.63m`, `22` sub-segs) | `0.12 × 0.12 × 2.1m` at `y=1.05m`, spacing `~3.0m`, `#2b2f38` | 2 rails (`0.07 × 0.07m`) at `y=0.70m` and `y=1.60m`, `#2b2f38` | `0.03m` thick × `1.806m` tall at `y=1.008m`, **`#9aa7b3`, `opacity: 0.22`**, `DoubleSide` |
| **`Ax(e)` Sports Court Outer Fence** | `nib-145` (Basketball), `nib-146`, `nib-147` (Padel) | `0.12 × 0.12 × 4.0m` at `y=2.0m`, inset `0.3m`, spacing `~3.0m`, **`#d9b021` gold** | Top rail `0.08 × 0.10m` at `y=4.0m`, **`#d9b021` gold** | `0.05m` thick × `3.6m` tall at `y=2.0m`, **`#14161a`, `opacity: 0.45`**, `DoubleSide` |
| **`l6()` Padel Inner Glass Walls** | `nib-146`, `nib-147` | 4 corner posts `0.16 × 0.16 × 3.3m` (`#2b2f38`) | None | 4 perimeter glass walls `0.08m` thick × `3.0m` tall (**`#bcd3e0`, `opacity: 0.20`**) + center net `0.05m × 0.9m` (`#223344`, `opacity: 0.45`) |
| **`nib-140` Roller Rink Railing** | `nib-140` octagon (`R = 11.665m`) | 8 vertex posts `0.14 × 0.14 × 1.3m` (`#17181c`) | Top handrail `0.08 × 0.08m` at `y=1.2m` (`#17181c`) | 8 glass panels `0.06m` thick × `1.0m` tall at `y=0.64m` (**`#e8f0f2`, `opacity: 0.55`**) |
| **`sg()` Rooftop / Ride Railing** | `nib-009`, `nib-010`, `nib-158`, `nib-320`, 2-story `lz="l"` | Cylindrical posts `r=0.035m`, spacing `~2.2m` | Top rail `0.06 × 0.06m` at `z0 + h` | Open stanchions (no panel) |

---

## 4. Extracted Polylines & Generator Specs (Three.js Y-Up Meters)

All vertex arrays (both WGS84 `[lon, lat]` and Y-up `[x, z]` meters) are stored verbatim in [`nibiru-bundle-extracted.json`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/data/nibiru-bundle-extracted.json).

| Polyline | Points | Type | Length / Area | Y-Up Meter Bounds `[x, z]` | Exact Generator Parameters |
| :--- | ---: | :--- | :--- | :--- | :--- |
| **`sn`** | `23` | Open curve | `29.63 m` | `x: [-137.89, -126.08]`, `z: [125.17, 152.26]` | `22` sub-segments (`~3m` step); `#2b2f38` posts (`2.1m`) + rails (`0.7m`, `1.6m`) + `#9aa7b3` glass (`opacity: 0.22`, `1.806m`). |
| **`l5`** | `36` | Closed poly | `131.90 m` / `1,144.70 m²` | `x: [-214.17, -174.48]`, `z: [-176.38, -132.13]` | Aligned to **`nib-318` angle (`160.903°`)**. Grid `3.2m` along × `2.6m` across, endpoint check `±1.1m`, cap `260` (**`131` simulated tables**). Table top `2.2×0.8×0.06m` (`y=0.76m`, `#b9854a`), 2 legs at `±0.85m` (`#9a6c38`), 2 benches at `±0.58m` (`2.2×0.26×0.05m`, `y=0.47m`), base `y=0.10m`. Also planters (`1.15³×0.75m` `#bdbfc2` + tree `r=0.95m`) every 3rd vertex (`1.5m` inset) and `6.4m` poles (`#c3c6ca`) every 9th vertex. |
| **`l8`** | `30` | Closed poly | `88.03 m` / `473.66 m²` | `x: [46.27, 71.89]`, `z: [34.04, 64.22]` | Axis-aligned grid `3.4m × 3.4m` + jitter `(7*y%1)*0.5`, cap `120` (**`42` simulated café sets**). Base `y=0.05m`: round foot `r=0.28..0.32m` (`#2b2e36`), stem `r=0.05×0.62m`, round tabletop `r=0.40×0.05m` (`y=0.72m`, `#f1efe8`), plus **3 angled wooden chairs** at radius `0.78m` (`θ = 0.5 + 2πk/3`), seat `0.38×0.38×0.05m` (`y=0.45m`, `#8a5a2b`), backrest `0.05×0.38×0.42m` (`y=0.66m`, radial `+0.18m`), central leg (`#6d4621`). |
| **`l7` / `se` (`KENT_RING`)** | `34` | Closed poly | `69.62 m` / `229.70 m²` | `x: [22.71, 40.30]`, `z: [27.10, 52.74]` | `se` loads `nib-404` from `lI` (exact `0.000m` match with hardcoded `l7`). Dark floor slab (`y=0.14m`, `#23262b`), translucent canopy at **`y=7.4m`** (`#2c3138`, `opacity: 0.50`) with perimeter rim beam (`0.22×0.30m`) & columns every 3rd vertex (`0.26×0.26×7.4m`, `#8f969e`), `10m` tall back mural wall between `[28.6444945, 43.9644827]` and `[28.6443102, 43.9641183]` with `r=2.2m` pink disc (`#e0359a`, `y=6.2m`), interior bar (`4.2×1×1.12m`, cyan neon strip `#35d0ff`), **9 interior palm trees `st()`** (`h=2.2..3.0m`, 6 fronds), and 2 entrance pylons (`0.9×0.9×5.2m`, `#f2f4f6` + teal cap `#2f6fd0`). |

---

## 5. Exhaustive Named Venue, Attraction & Landmark 3D Specifications

### 5.1 Major Stages, Arenas & Entrances

| ID & Name | Y-Up Center `(x, z)` & OBB | Exact Bundle Geometry & Materials |
| :--- | :--- | :--- |
| **`nib-189` Nibiru Arena Stage (`Scena 02`)** | `(-70.15, 165.71)` · `63.04 × 20.81 m`, `-19.85°` | Deck `(L-2)×(W-4)×2.2m` (`#0e0f11`); front gold/foliage banner `3.4m` tall; 9 front subwoofers (`#0c0d0f`); 13 silver crowd barricades (`#cfd3d8`); **central circular LED portal** `r=7.872m` at `y=11.6m` (`#0a0a0c`) framed by **4 concentric torus rings** (`r=8.256, 8.832, 9.504, 10.176m` in `#d6d0c2`/`#b08a3e`/`#8a5a28`), 8 radial ribs, 15 upper spotlights; DJ booth `6.2×2.0×0.9m` (`y=2.85m`) + curved rail `r=3.4m`; twin `15.5m` truss towers at `±12.42m` with 9-box curved line arrays; 3-tier stepped side wings (`y=4.0, 8.2, 12.1m`) with gold foliage strips (`y=6.1, 10.2m`). |
| **`nib-350` Center Stage** | `(178.94, -35.70)` · `45.15 × 19.04 m`, `-55.44°` | Sculptural stage (`L8759`): deck `30×12×1.6m` (`#1a1b1e`), back wall `36×1.2×12m` (`#241d3c`), central LED `16×0.3×7m` (`#5a2a86`); **twin `20m` silver towers** at `±13.5m` (`4.6×6.0×20m`, `#c3c7cf`) with magenta/violet vertical LED strips (`#d24ae0`, `#b833c4`) and dome caps; **9-segment curved crown arch** (`r=10.8m`, centered `y=7.5m`, alternating `#e8e9ec`/`#c3c7cf`) with central disc (`r=1.7m`) & ring (`r=2.2m`) at `y=17.9m`; roof canopy `y=15m`; 4 front neon columns; 2 outer flanking silver towers (`±18.6m`, `12.5m` tall) with `4.8×6.2m` screens. *(Note: bundle also invokes `l_` generic stage because `model="stage"`; clean renderers should build ONLY this bespoke stage.)* |
| **`nib-195` Beer Garden Stage (`Scena 01`)** | `(-202.27, -130.75)` · `11.74 × 6.32 m`, `158.93°` | Smallest stage (`74.2 m²` -> `m = "nib-195"`, rotated `+180°` to face Beer Garden): dark deck `0.9L × 0.6W × 1.8m` (`#2b2f38`), 3 front steps, `6.0m` truss goalpost (`#40444d`) with 6 colored lights (`#ff8a3d`, `#ff5a7a`, `#ffd24d`, `#8a5cff`), 5-box line arrays per side, red drum kit + 2 brass cymbals (`#d8b13a`), 2 speaker stacks, keyboard, 3 mic stands, 3 wedge monitors, safety rails. |
| **`nib-008` Poarta Acces 2** | `(77.14, 207.18)` · `27.61 × 8.68 m`, `-11.67°` | **Twin side-by-side white gable canopies** at local `x = ±6.6m`: 6 steel columns (`0.28×0.28×4.2m`, `#8a8f96`) per canopy, white eave beams (`12.1m`, `y=4.34m`, `#f2f3f5`), pitched roof rising `1.7m` over `6.25m` half-span (ridge `y=5.97m`), 4 turnstile lanes per canopy, plus 3 magenta check-in panels (`1.9×1.6m`, `#c21f6e`). |
| **`nib-156` Poarta Acces 1** | `(-145.71, -183.37)` · `25.20 × 4.23 m`, `-144.83°` | **Monumental 11-segment cosmic semicircle arch** (`R_inner = 7.1m`, `R_mean = 8.375m`, `R_outer = 9.65m`, center `y=1.75m`, total height `~11.5m`) in alternating dark indigo (`#2b2450`/`#221d3e`), neon magenta/purple underside (`#c636b8`/`#8a30d8`), 11 decorative facade panels, 7 silver crown fins, top signboard `7.4×1.85m` (`y=11.05m`), twin concrete piers at `±8.375m`, and a **6.0m white/pink Astronaut statue** holding a glowing `#ff5fb5` orb at one end! |

### 5.2 Signature Attractions, Sports, Retail & Landmarks

| ID & Name | Y-Up Center `(x, z)` / Footprint | Exact Bundle Geometry & Materials |
| :--- | :--- | :--- |
| **`nib-002` Hype Play** | `(43.87, 169.85)` · `100.64 × 59.13 m`, `-114.13°` | 8 named child sub-structures: **(1) `iglu` geodesic dome** at local `(-40.7c, -19.9c)` (`r=9.7m`, `scaleY=0.74`, base `y=1.8m`, flat-shaded white top `#f2f3f5`, translucent glass lower band `#cfe0ea` `opacity: 0.20` with `#41454c` diamond lattice, `#a8adb4` back shell); **(2) `receptie`** (`BILETE & ATRACTII`, `WELCOME TO HYPE PLAY`, `50..250 LEI`); **(3) `catarare`** (`GRAVITY CLIMB`, `hyPe and JUMP`); **(4) `casuta`** kids playhouse; **(5) `gonflabil`** (`INFLATABLE PLANET`, `COSMIC BULLS`); **(6) `ninja`** (`NINJA WARRIOR`); **(7) `tobogane`** (`DROP TOWER`, `GALAXY GLIDER`, `ROCKET LAUNCH`); **(8) `casca`** giant astronaut helmet. |
| **`nib-006` Roata Panoramică (Ferris Wheel)** | `(-152.24, -96.98)` · `22.56 × 15.23 m`, `-20.0°` | `R = max(4, L/2 * 0.9) = 10.153m`, width `5.077m`, hub at `y = 11.353m`, 2 white rims (`#f2f4f6`), 12 pairs of radial spokes, 12 alternating `#f4f6f8`/`#e3e7ec` gondolas, 4 `#e8eaee` A-frame legs, dark blue plinth (`#2447ae`). *(Note: real-world marketing states ~40m height, whereas the 3D bundle derives `R = 10.153m` -> ~21.5m top from footprint `lenLong = 22.56m`.)* |
| **`nib-046` Altos (Timber Pergola + Teal Bar)** | `(10.03, -38.22)` · `16.67 × 8.13 m`, `-110.52°` | **Pass 1 (`L2847`):** Timber pergola on dark deck (`0.25m`, `#1c1e22`), 4 corner wood posts (`0.3×0.3×3.4m`, `#9a6c38`) with **warm amber vertical corner LEDs (`#ffb45e`, `3.128m`)**, wood top beams + `#ffb45e` under-beam LEDs, dark roof slab (`y=3.68m`) topped with lush foliage spheres (`r=0.42m`, `#2e7c3f`) & hanging vines (`#3a8448`), interior timber bar (`#9a6c38`/`#c59a5f`) with under-bar `#ffb45e` LED & bottles, 6 hanging octahedron pendant lamps (`#ffd27a`), flanking planters. **Pass 2 (`L9000`):** Overlaid teal bar facade (`#2fa8a0`, `3.4m`) + `6.4m` vertical side pylon. |
| **`nib-140` Energy Games Roller Rink** | `(-222.33, -94.23)` · `36.38 × 25.73 m`, `159.99°` | **Octagonal white skating slab** (`R = min(L/2, W/2) - 1.2 = 11.665m`, `0.14m` thick, `#e8eaec`), 8-sided translucent railing (`1.3m` `#17181c` posts, `1.0m` `#e8f0f2` glass `opacity: 0.55`, `1.2m` top rail), central cylindrical island (`r=1.5m`, `h=0.5m`, `#2a2c31`), pole (`1.3m`, `#4a4c53`) supporting a **mirror disco ball (`r=1.05m` at `y=2.5m`, `#d8dce2`)**. |
| **`nib-157` Parc de Distracții (VMax Bumper Cars)** | `(-118.31, -198.84)` · `26.26 × 12.82 m`, `-19.13°` | Skipped in `l_`; bespoke VMax bumper-car pavilion (`L8876`): raised `0.85m` deck + `0.92m` dark track floor (`#26282c`), **10 bumper cars (`2×5` grid)** with rubber torus bumpers (`r=0.62m`) & colored oval bodies, 6 steel columns (`4.4m`), canopy roof (`y=5.1m`, `#2a4aa2`) with gold edge trim (`#f2c31d`), angled `2.3m` carnival-striped fascia (`#d8347c`/`#f2a020`/`#3fa8d8`/`#e8d020`), dual-sided **`VMax`** lighted signboards (`6.2×1.55m`, `y=6.28m`), ticket booth. |
| **`nib-145` Basketball & `nib-146`/`147` Padel** | `(-66.16, -82.55)`, `(-46.03, -74.64)`, `(-35.21, -70.13)` | `l6()` courts: Basketball `#2b2e36` with `#ffe600` lines + 2 hoops (`3.6m` poles, `#ff7a1a` rims at `y=3.05m`, translucent nets); Padel `#2f7d9f` with `#ffffff` lines + `3.0m` `#bcd3e0` (`0.20`) glass walls + `0.9m` net; ALL THREE wrapped in `Ax()` `4.0m` gold-post / `3.6m` dark-mesh (`0.45`) outer fence. |
| **`nib-053` LIDL** | `(210.28, 22.45)` · `37.70 × 27.75 m`, `160.0°` | `l9()` supermarket oriented toward south zipline tower: light grey body (`#e8eaee`), upper band (`#cdd2d8`), sloped shed roof (`l3()`, `#d7dade`), blue storefront glazing (`#9fc4e8`, `opacity: 0.55`) with dark mullions, 5-pillar front canopy, blue/yellow LIDL rooftop emblem (`#123a9e` + `#ffd400` disc `r=1.0m`). |
| **`nib-095` Spital (Cort Medical)** | `(-261.71, -115.23)` · `44.81 × 34.52 m`, `-110.01°` | Extruded white `#f0f2f4` hall (`h = max(3, 0.95*height_m) = 3.04m`), dark roof cap (`#3a3f45`), glazed front (`#5c6978`, `opacity: 0.75`), bold white/red medical cross emblem (`1.1×1.1m`, `#d21f1f`), `2.2m` concrete apron, rooftop HVAC unit. |
| **`nib-003` & `nib-005` LIDL Zipline Towers** | `(-68.72, 22.49)` & `(-114.96, -58.43)` | `nib-003` (`11.95m` LIDL blue/red/yellow stacked cube tower) and `nib-005` (`11.7m` 4-tier stepped tower with 6 shade sails, 6 lounge chairs & kiosk) linked by **2 catenary cables** (`±0.4m`, `18` segments, `y = 11.7 -> 11.6m`, sag `3%`). |
| **Tiroliana + Rocket Glider (`@1840000`)** | North `(147.65, -71.63)` -> South `(160.78, 19.68)` | Two **`30.0m` tall `l1()` steel lattice truss towers** (tapering 4-leg truss, gold top deck `#c9a227` with `1.0m` dark railing) connected by **2 catenary cables** (`±0.5m`, `18` segments, `r=0.05m`, sag `3%`). At `t = 0.35` hangs the **Rocket Glider** (`y = cableY - 0.95m`): white fuselage (`r=0.38, len=2.0m`, `#e8eaee`), red nose cone (`#d23b34`), grey nozzle (`#9aa0a8`), 3 red tail fins, cyan cockpit orb (`#35d0ff`), 2 suspension rods. |
| **`nib-298` Vending Machines** | `(95.03, 213.70)` · `12.4 × 2.0 m`, `-91.3°` | Hardcoded anchor `[28.6451605, 43.9630622]`: row of **9 vending kiosks** (`0.8×0.55×1.95m`), branded magenta/lime/red artwork, upper red canopy (`0.42m`), angled metal ramp & dispenser chute. |
| **`nib-407` Trenuleț** | `(-150.40, -124.40)`, `40.0°` | Tourist train at `A9 = (-150.4, 124.4)` Z-up: 1 locomotive (`4.6m`) + 2 open-canopy wagons (`4.6m` each, `0.6m` couplers), dark purple chassis (`#241a3a`), warm headlight (`#fff2c4`), and multicolor festival LED strips & arches (`#ff3db8`, `#35e0ff`, `#48ff7a`, `#b46bff`, `#ffd83d`, `#ff6b3d`). |
| **`nib-009` Ultra VIP & `nib-010` BAR 16 VIP** | `(-114.84, 116.11)` & `(-17.48, 142.14)` | Flanking Nibiru Arena: dark charcoal `4.05–4.2m` decks facing `nib-189` stage, rooftop safety railings (`sg()`), gold trim (`#c9a227`), rooftop bars, 3 cabanas, sofas, glowing orb lamp (`#ffe9b0`), planters. |
| **Amusement Rides (`nib-158`, `318`, `319`, `320`)** | `(-117.32, -185.77)` .. `(-94.30, -185.78)` | `nib-158` Alibaba (`10.5m` tower + 7 gondolas); `nib-318` Pendul (`9.2m` 4-leg A-frame + 10-seat ring); `nib-319` Fly Tower (`19.15m` telescoping white/teal swing tower + 8 suspended chairs); `nib-320` Enterprise (tilted 14-gondola rainbow wheel on hydraulic arm). |
| **`nib-405` Nibiru Space Theater** | `(51.81, 48.35)` · screen `[28.6444963, 43.9642345]`, `70°` | Open-air cinema: **`36.0m × 8.0m`** screen, 4 truss lighting towers (`7.5m`), and `5 × 17` (**85** colorful outdoor chairs). |
| **Standalone Landmarks & Site Props** | Various (see JSON) | White Ribbed Dome (`r=6.4m` at `(-203.48, -117.37)`), South Entrance Pink Nibiru Planet (`r=2.3m` at `(75.60, 223.97)`), VOYO 3D Letters (`(-94.67, -66.59)`), White/Pink Swirl Globe (`r=2.7m` at `(-82.00, -37.00)`), Coca-Cola Red Translucent Globe (`r=5.0m`, `opacity: 0.55` at `(-196.47, -84.69)`), Medical Container (`(-79.99, 43.82)`), Giant Pink Astronaut (`AZ()` at `(-653.49, -292.55)`), Evanghelia Shipwreck (`epava` at `(549, 457)`), 3 Totems (`pA`: eMAG, VOYO, Hype Play), 1 ATM + 2 Lockers (`pp`). |

### 5.3 `nib-planet` & All 21 `Muzeul Planetelor` Spheres

- **Hero Planet (`nib-planet`, `L8480–L8507`):** Center Three.js Y-up **`(-253.0, 5.3, 45.9)`**, radius **`4.8 m`**, purple/magenta/cyan banded procedural texture (`#5a2d94`, `#e0359a`, `#8a4fd0`, `#3fd8e8`), tilted magenta Saturn ring (`Torus(7.2, 0.32)`, `tilt = 0.42 rad`, `#d8347c`), dark pedestal (`r=1.4..1.8m`, `h=0.5m`, `#2a2d33`).
- **21 Illuminated Solar-System Spheres (`prop3d`, `type: "sphere"`, `radius = max(0.4, height_m / 2)`, `centerY = radius`):**

| ID | WGS84 `[lon, lat]` | Three.js Y-Up `(x, y, z)` | Radius (m) | Color |
| :--- | :--- | :--- | ---: | :--- |
| `p3-022` | `[28.6421179, 43.9645985]` | `(-147.275, 2.50, 8.182)` | `2.50` | `#257e34` |
| `p3-023` | `[28.6423227, 43.9647854]` | `(-130.866, 2.50, -12.624)` | `2.50` | `#fe2a2a` |
| `p3-024` | `[28.6423734, 43.9646385]` | `(-126.804, 1.50, 3.729)` | `1.50` | `#757575` |
| `p3-025` | `[28.6417525, 43.9647231]` | `(-176.552, 1.50, -5.688)` | `1.50` | `#e4e186` |
| `p3-026` | `[28.6425146, 43.9648265]` | `(-115.490, 2.00, -17.199)` | `2.00` | `#e4e186` |
| `p3-027` | `[28.6426720, 43.9646869]` | `(-102.879, 3.00, -1.659)` | `3.00` | `#a7850c` |
| `p3-028` | `[28.6418629, 43.9645760]` | `(-167.707, 2.00, 10.687)` | `2.00` | `#a7850c` |
| `p3-029` | `[28.6420227, 43.9647383]` | `(-154.903, 2.00, -7.381)` | `2.00` | `#a7850c` |
| `p3-030` | `[28.6427196, 43.9648808]` | `(-99.065, 2.50, -23.244)` | `2.50` | `#3aacf2` |
| `p3-358` | `[28.6421225, 43.9647945]` | `(-146.907, 1.00, -13.637)` | `1.00` | `#c94b4b` |
| `p3-359` | `[28.6425043, 43.9646523]` | `(-116.316, 1.00, 2.193)` | `1.00` | `#c94b4b` |
| `p3-360` | `[28.6417640, 43.9645923]` | `(-175.631, 1.00, 8.872)` | `1.00` | `#44ab63` |
| `p3-361` | `[28.6418555, 43.9648256]` | `(-168.300, 1.50, -17.099)` | `1.50` | `#c1440e` |
| `p3-362` | `[28.6422512, 43.9645660]` | `(-136.595, 1.25, 11.800)` | `1.25` | `#8c7853` |
| `p3-363` | `[28.6419703, 43.9644393]` | `(-159.101, 1.75, 25.904)` | `1.75` | `#d9b87c` |
| `p3-364` | `[28.6412065, 43.9646495]` | `(-220.299, 1.50, 2.505)` | `1.50` | `#b03030` |
| `p3-365` | `[28.6414249, 43.9644807]` | `(-202.800, 2.00, 21.296)` | `2.00` | `#c88a4a` |
| `p3-366` | `[28.6410892, 43.9642669]` | `(-229.698, 1.25, 45.096)` | `1.25` | `#bfb8b0` |
| `p3-367` | `[28.6412178, 43.9648867]` | `(-219.394, 3.50, -23.900)` | `3.50` | `#3f54ba` |
| `p3-368` | `[28.6408521, 43.9646100]` | `(-248.695, 3.25, 6.902)` | `3.25` | `#7fd4d4` |
| `p3-369` | `[28.6412253, 43.9644313]` | `(-218.793, 3.50, 26.795)` | `3.50` | `#2e6fb8` |

### 5.4 `ghirlande` (String Lights), Street Lamps & Building Facade Rules

- **`ghirlande` (`L9373–L9416`):** Walks every `alee` surface edge `>= 9m`, subdividing into `~13m` spans (cap **`420` spans** — hits full `420` spans on the NIBIRU GeoJSON). Each span places a `4.0m` dark pole (`r=0.05..0.07m`, `#2a2d31`) topped by a glowing **magenta orb (`r=0.24m`, `y=4.1m`, `#ec4aa4`)**, plus **6 warm gold catenary bulbs (`r=0.11m`, `#ffd88a`)** drooping `0.55m` from `y=3.9m`.
- **Street / Site Lamps:**
  - Parking lots (`A4`, `AG`): `6.0m` silver/grey poles (`r=0.07..0.12m`) with warm light heads (`#ffe9b8` / `#f5edd8`).
  - Beer Garden (`l5`): `6.4m` silver poles (`#c3c6ca`) at every 9th vertex.
  - Branded bars (`sj`): `3.2m` dark poles with `#f5e6a8` warm lantern heads.
- **Building Facade Templates (`lz` + `AU`/`AL` + `AD` + `AF`):**
  - `lz = "f"` (Food): Warm timber `#c49a6c`, gable roof `#6d7178`, cream awning `#ece6d7`, gold fascia `#c9a227`, dark slate counter `#0a1828`, supports stacked upper floors (`lH`).
  - `lz = "b"` (Bar): Deep navy `#223349` (`3.16m`), dark parapet, `1.2m` cream canopy with **4–9 warm gold bulb spheres (`#c9a227`)**, gold counter top.
  - `lz = "l"` (Lounge): Dark plinth (`0.5m`), cream `#ece6d7` body, teal glass `#27405e`, gold trim, rooftop safety railing (`sg`) when 2-story.
  - `lz = "r"` (Retail): Cream `#ece6d7`, sky-blue storefront glass `#a9c3d3` + mullion, gold/cream signage.
  - `lz = "s"` (Stand): Dark plinth (`0.35m`), sand `#d8d2c4` body, dark cornice `#13233a`, counter & framed sign.
  - `AU` (`27` IDs via `AL()`): Default mint-teal `#9ed3cd` (`3.55m`, or `6.2m` for `"tall"`) with 9 facade styles: `glass`, `roller`, `open`, `plain`, `arch`, `louvre`, `tall`, `panels`, `shutter`.
  - `AD` (`nib-284`, `nib-285`): 2-story louvered terrace (`7.32m` tall, 12-step external stair, rooftop tables/benches).

---

## 6. Surfaces, Procedural Textures & Vegetation

| Surface Type | Count | Base Hex | Tile Scale `S` | Orient to OBB | Bundle `z` -> Post-Pass `y` | Procedural Canvas Texture & Extras |
| :--- | ---: | :--- | ---: | :---: | :---: | :--- |
| **`terasă`** | `33` | `#c9a06a` | `1.6 m` | Yes | `0.14` -> `0.08 m` | 8 wooden planks with grain & knots |
| **`iarbă`** | `80` | `#5f9e60` | `2.6 m` | No | `0.12` -> `0.06 m` | Dappled grass blades (`surf-152` overridden to **`#6b4aa6` purple grass**; `surf-301`/`302` are circular lawns inside Nibiru Arena) |
| **`alee`** | `18` | `#9aa3ad` | `2.4 m` | Yes | `0.12` -> `0.06 m` | Speckled concrete/asphalt with hairline cracks (`si()`) |
| **`piațetă`** | `13` | `#979ea8` | `2.6 m` | Yes | `0.12` -> `0.06 m` | Staggered `32px` bevelled paving tiles |
| **`beton`** | `12` | `#bcbec4` | `3.0 m` | No | `0.12` -> `0.06 m` | `2×2` expansion-joint concrete slabs with aggregate speckles |
| **`nisip`** | `2` | `#e3d2a0` | `2.4 m` | No | `0.12` -> `0.06 m` | Rippled golden Costinești beach sand |
| **`sine`** | `1` | `#8a8378` | `2.6 m` | No | `0.12` -> `0.06 m` | Gravel ballast + **3D double-track railway** (`±1.25m` track centers, `1.435m` gauge rails `#8f949c`, sleepers `#4a3a2c` every `0.62m`) |

- **Base Ground Disk:** `CircleGeometry(3900, 48)` at `y = -0.05m`, dark purple cosmic grid (`#2e1c52` + pink `rgba(255,96,200,0.30)` & cyan `rgba(96,170,255,0.32)` lines, `repeat(312, 312)`).
- **Surface Post-Pass Upgrade:** All textured surface meshes are upgraded to `MeshStandardMaterial({ roughness: 0.95, metalness: 0, color: 0xb2b2b2, depthWrite: false })`, lowered by `0.06m`, `receiveShadow = true`.
- **Road Markings:** Dashed white centerlines, lane arrows, and translucent red/yellow bus lanes generated on `surf-163`, `surf-164`, `surf-165`.
- **`prop3d` (`369` features):**
  - `tree` (`173`): trunk `r=0.12..0.16, h=1.1m` (`#7a4c28`) + conical canopy `r=1.0, h=max(1.8, 1.4*height_m)` (`#3a8448`).
  - `tree2` (`173`): trunk `1.1m` + spherical canopy `r=1.0` at `y=1.9m` (`#4a9954`).
  - `sphere` (`21`): Muzeul Planetelor spheres (table above).
  - `dome` (`2`): **`p3-020`** (`(-31.65, 13.92)`) and **`p3-021`** (`(6.54, 28.52)`), rendered via `sa()` geodesic dome (`r = max(3, 0.75 * 6) = 4.5m`, cream `#f4ede0` + tan `#c9a875` triangular lattice + `#b89a6a` base torus).
- **Procedural `iarbă` Foliage Scatter:** Fills all `iarbă` surfaces EXCEPT `["surf-054","surf-168","surf-200","surf-301","surf-302"]` with up to **`1,650`** flat-shaded instanced trees/shrubs/conifers/bushes (`minSpacing = 2.2m`, 6 foliage greens `#2f7a37`..`#479a4e`, 3 bark browns).

---

## 7. Atmosphere, Lighting, Sky Shader & Camera Configuration

- **Renderer & Materials:** `PCFSoftShadowMap`, `sRGBEncoding`, `ACESFilmicToneMapping` (`baseExposure = 1.05`, dynamic `0.82–0.95`), `logarithmicDepthBuffer: true`, `pixelRatio <= 1.5`. All `MeshLambertMaterial` meshes auto-upgraded to `MeshStandardMaterial({ roughness: 0.82, metalness: 0.04, envMap: PMREM(skyDome), envMapIntensity: 0.4 })`.
- **Lights (Y-Up Converted):**
  1. `HemisphereLight(#c6d2ff, #8f8028, 0.45 -> dynamic 0.12..0.30)`
  2. Magenta Rim `DirectionalLight(#ff8ec4, 0.26)` at `(180, 150, 40)`
  3. Main Sun `DirectionalLight(#fff1da -> lerp #ff7a9a..#ffe9e4, 0..1.5)` orbiting at `R=620m` around target `(39, 0, -113)`, `3072×3072` shadow map, ortho `[-370, 370]`, `near=50, far=1500`, `bias=-0.0007`, `normalBias=1.15`
  4. Moon `DirectionalLight(#9ab0d8, 0..0.16)` at `(-260, 420, -180)`
- **Sky Dome (`R = 4100m` GLSL 3-stop vertical gradient) + Fog (`THREE.Fog(botColor, 1500, 3900)`):**

| Solar Elev | Sky Top | Sky Mid | Sky Bot / Fog | Sun Int | Exposure | Hemi Int |
| ---: | :--- | :--- | :--- | ---: | ---: | ---: |
| `-18°` (Night) | `#070b1c` | `#140a2e` | `#0e1428` | `0.00` | `0.82` | `0.12` |
| `-8°` (Nautical) | `#0d1430` | `#2a163e` | `#1c2444` | `0.00` | `0.85` | `0.16` |
| `-3°` (Twilight) | `#1e2a56` | `#743963` | `#7a2b5e` | `0.15` | `0.90` | `0.20` |
| **`+2°` (Golden Sunset / `hour=18` Mood)** | **`#5168be`** | **`#d76a90`** | **`#ff7f9e`** | **`0.95`** | **`0.95`** | **`0.22`** |
| `+10°` (Late Afternoon) | `#4468ac` | `#e86fae` | `#c490d8` | `1.30` | `0.90` | `0.26` |
| `+30°` (Day) | `#3d6390` | `#ec5fae` | `#b88ad0` | `1.50` | `0.90` | `0.30` |

- **Celestial Extras:** Floating pink Nibiru sky planet (`r=68m` at Y-up `(-72.2, 400, 25.6)` + `290×290` pink halo sprite), `30` procedural clouds (`R=950..1900m`, `y=240..540m`), `1,200` Fibonacci stars (`R=2150m`, night opacity `0.95`).
- **Default Time & Camera:** Bundle evaluates live `Europe/Bucharest` solar position unless overridden by `hour` prop (canonical sunset preset **`hour: 18`**; day/night snapshot cutoff `< 6.5 || >= 20.5`). Camera is `PerspectiveCamera(55, aspect, 2, 7000)`, default orbit `K`: target `(-45, 0, 10)` (Y-up), `dist = 430m`, `yaw = -18°`, `pitch = 50°`, pitch clamped `[0.22, 1.45]` rad, dist `[25, 1100]m`. *(No named camera preset array exists inside `map-bundle.js`; clicking any building frames its OBB dynamically.)*

---

## 8. Real-World 2026 Visual & Media Reference Catalog

### 8.1 Official 2026 Map Verification ([`nibiru-harta-oficiala-2026.webp`](file:///C:/Users/dvdga/orca/workspaces/SideQuest-davidcristianpetrea/Map_2/map/assets/nibiru-harta-oficiala-2026.webp))
Visual inspection of the 2026 official illustrated map confirms every major spatial relationship extracted from `map-bundle.js`:
- **West Border:** DN 39, Parking (`PARCARE`), Bus Station (`STATIE AUTOBUZ`), Heliport, and the Costinești–Constanța double-track railway (`CALEA FERATA`).
- **North / Northwest:** `CAMPING` at north, `Poarta Acces 1` (`ACCES RAPID` magenta gate), `C` = Berăria Nibiru by Ursus (open-air courtyard surrounded by perimeter bars), `F` = Parc de Distracții (Ferris wheel, Pendul, Fly Tower, VMax bumper cars), `Q` = Roller Rink by Energy Games, Hospital/Medical (`+`) on the western edge.
- **Central Spine & Southwest Lawn:** `G` = Muzeul Planetelor (wide green lawn dotted with oversized illuminated Solar System planets + hero pink/purple Saturn planet), `O`/`P` = Basketball by BT & 2 Padel courts by Lidl, `J` = Tiroliana Lidl diagonal cable span, `V`/`I`/`D` = Piațeta Nibiru / Nibiru Space Theatre / The Fool Stand-Up Comedy, `L`/`H`/`T` = Expo Reptile / Ferris Wheel / The Bus, Food Corner (48 food concepts) & Fashion Street (27 retail stands).
- **East / Black Sea Coast (`Str. Emil Costinescu` & `Marea Neagră`):** `B` = Nibiru Central Stage (northeast angled plaza), `E` (LIDL supermarket) right south of Central Stage, Evanghelia shipwreck offshore in the southeast corner of the sea.
- **South (`Str. Henri Coandă` / Costinești):** `A` = **Nibiru Arena** (massive open-air concert plaza with curved magenta/gold stage at south, twin flanking VIP decks `nib-009`/`nib-010`, grass circles on the floor, and **zero solid enclosure walls**), **`E` = Hype Play** (`3,500 m²` family zone east of Arena with white geodesic dome `iglu` at its NW corner and colorful slides/inflatables), and `Poarta Acces 2` (`ACCES RAPID`) at the SE corner.

### 8.2 Verified Official 2026 Photography & `nibiru.net` Media URLs

| Zone / Subject | Official 2026 Real Photo / Card URL (`cdn.nibiru.net`) | Architectural & Visual Notes |
| :--- | :--- | :--- |
| **Resort Wide Panorama (Day)** | `https://cdn.nibiru.net/media/nibiru/events/Nibiru_wide_day_4.webp` | Full aerial/wide resort context between Costinești railway and Black Sea |
| **Nibiru Arena (Real 2026)** | `https://cdn.nibiru.net/media/nibiru/events/nibiru-arena-real-2026.webp` | World's largest open-air club; open crowd floor, massive circular/curved LED portal stage, flanking elevated VIP terraces, zero solid walls |
| **Nibiru Arena (Card / Portrait)** | `https://cdn.nibiru.net/assets/locations/cards/nibiru-arena.webp?v=1` · `https://cdn.nibiru.net/media/nibiru/events/arena_3.png` | Pink/magenta lighting signature & open-sky atmosphere |
| **Nibiru Promenade** | `https://cdn.nibiru.net/media/nibiru/events/promenada-nibiru.jpg` · `https://cdn.nibiru.net/assets/locations/cards/nibiru-promenade.webp?v=1` | 50,000+ sqm pedestrian spine, 30+ food concepts, 5,000+ trees/plants, catenary warm string lights (`ghirlande`), silver twin-tower Center Stage |
| **The Beer Garden (Real 2026)** | `https://cdn.nibiru.net/media/nibiru/events/beer-garden-real-2026.webp` · `https://cdn.nibiru.net/assets/locations/cards/the-beer-garden.webp?v=1` | 1,000-seat Ursus open-air courtyard, dense rows of wooden picnic tables, surrounding dark/red Ursus bars, open truss live stage (`nib-195`) |
| **Hype Play (Real 2026)** | `https://cdn.nibiru.net/media/nibiru/events/hype-play-real-2026.webp` · `https://cdn.nibiru.net/assets/locations/cards/hype-play.webp?v=1` | 3,500 sqm family zone: white geodesic dome (`iglu`), climbing walls, giant slides, Ninja Warrior, inflatable arena, astronaut helmet |
| **Amusement Park / VMax (Real 2026)** | `https://cdn.nibiru.net/media/nibiru/events/amusement-park-real-2026.webp` · `https://cdn.nibiru.net/media/nibiru/events/amusement_park.png` | Night seaside amusement park: Ferris wheel, Fly Tower, Pendul, Enterprise, VMax bumper-car pavilion, carnival game booths |
| **The Fool Stand-Up (Real 2026)** | `https://cdn.nibiru.net/media/nibiru/events/the-fool-real-2026.jpg` · `https://cdn.nibiru.net/assets/location/the-fool/HERO.jpg` | Open-air stand-up comedy amphitheater in central-east Promenade |
| **Museum of Planets (2026)** | `https://cdn.nibiru.net/assets/promenada/hero/hero-planets-2026.webp?v=1` · `https://cdn.nibiru.net/media/nibiru/events/planets_4.png` | 21 illuminated Solar System spheres + purple/magenta ringed hero Nibiru planet on SW green lawn |
| **Promenade Family / Sports** | `https://cdn.nibiru.net/assets/promenada/hero/hero-family-real.webp` | Family walk, Roller Rink, BT Basketball, Lidl Padel courts, Lidl Zipline |
| **Official Interactive Map** | `https://nibiru.net/en/map` (OMNIS widget) | Live 2D/3D Three.js viewer source of `map-bundle.js` |

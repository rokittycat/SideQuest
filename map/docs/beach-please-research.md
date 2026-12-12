# Beach, Please! Festival (Costinești, Romania) — Deep Research & 3D Map Dossier

**Last Updated:** December 2026  
**Scope:** 2024, 2025, and verified July 8–12, 2026 edition (plus announced 2027 context)  
**Calibrated Spatial Specification:** [`beach-please-2026-exact-spec.md`](./beach-please-2026-exact-spec.md) · [`map/data/beach-please-2026-layout.json`](../data/beach-please-2026-layout.json)  
**Primary Sources:** Official website (`https://beach-please.ro`), archived July 8–12, 2026 festival masterplan (`map/assets/beach-please-map-2026.webp`, `1600 × 1304 px`), surveyed NIBIRU WGS84 GeoJSON (`map/data/nibiru-official-geojson.json`, `749` features), technical production partners (`scenotehnica.ro`, `claypaky.it`), and Romanian press.

---

## Executive Summary

**Beach, Please!** is the world's largest hip-hop and urban music festival, founded in 2022 by Romanian creator/entrepreneur **Andrei Șelaru (Selly)** alongside **Global Records** (Ștefan Lucian) and partners. Held annually in **Costinești, Constanța County, Romania** on the Black Sea coast, attendance scaled from **35,000 (2022)** to **150,000 (2023)**, **300,000+ (2024)**, **500,000+ (2025, ~155,000 peak daily)**, and **600,000+ total visits across 5 days in 2026** (July 8–12, 2026).

Starting in 2026 (and continuing July 7–11, 2027), Beach, Please! operates on the expanded **~21–22 hectare** Costinești–Tuzla coastal site shared with **NIBIRU**, while deploying a distinct, festival-calibrated architecture. Least-squares affine calibration of the official July 2026 raster (`beach-please-map-2026.webp`, which is **already True North-up**, `u`-axis rotation `-0.66°`) against `21` surveyed GeoJSON point anchors achieves **`0.77 m` RMS accuracy** (`max 1.42 m`) with **`0` collisions** across all `192` active structures. The verified July 2026 layout comprises **`6` outer perimeter fences**, **`17` internal corridors/barriers**, **`5` gates** (NW Gate 1 & SE Gate 2 with Fast Lanes, Golden Circle West & East chutes, and West VIP Entrance), a **104 m chevron SW Main Stage (`152 m` extended wings)** at **`(-232.37, 99.15)`** facing NNE `21.03°` straight at `surf-151`, a **3-tier West VIP & Ultra VIP terrace + lavender corridor** on `surf-126`, a **100% open-front Nibiru Arena palm courtyard (`Stage 3`)**, **The Essence Stage (`Stage 2`)**, and **two active ziplines**.

---

## 1. Ground-Truth 2D/3D Map Sources & Spatial Calibration

### 1.1 Official `beach-please.ro` Platform & Archived 2026 Masterplan
* **Web Routes & App Map:** Public routes on `https://beach-please.ro` (`/`, `/vip`, `/goldencircle`, `/vip/table`, `/camping`, `/news`, `/guide`, `/line-up`, `/how-to-get-here`, `/buses`, `/partners`, `/get-the-app`, `/previous-editions`) pair with the Official Mobile App for live GPS wayfinding.
* **Archived 2026 Festival Masterplan (`map/assets/beach-please-map-2026.webp`):** `1600 × 1304 px` (`351 KB`) true North-up official July 8–12, 2026 map. Fitted via 21 crisp point anchors to `nibiru-official-geojson.json` (`0.77 m RMS`):
  * Inside the fenced core (`x ∈ [-360, +260], z ∈ [-240, +260]`): sub-meter affine CAD projection.
  * Outside the perimeter (`nib-351` Camping, `nib-401` Bus Hub, `nib-402`/`nib-403` Parking): artistically compressed inward on the 2D graphic, so 3D rendering anchors external logistics strictly to their surveyed WGS84 GeoJSON polygons.

### 1.2 Shared Venue Data & Bundle Forensics (`nibiru.net/harta`)
* **Surveyed WGS84 GeoJSON (`map/data/nibiru-official-geojson.json`):** `749` features (`221` buildings, `159` surfaces, `369` `prop3d`) verified with `0` diffs against the NIBIRU 3D bundle (`map/data/nibiru-bundle-extracted.json` & [`nibiru-exact-spec.md`](./nibiru-exact-spec.md)).
* **Surroundings (`map/data/nibiru-surroundings.json`):** `3,255` OpenStreetMap context polygons covering Costinești, Tuzla, Black Sea shoreline, Lacul Costinești, CFR railway, DN 39, and **Epava Evanghelia** offshore (`(549.3, 456.7)`, `136.2 m` hull).

---

## 2. Real-World Geography, Coordinates & Compass Orientation

### 2.1 Verified WGS84 Projection (`map/shared/geo.js`)
* **WGS84 Origin `(0, 0)`:** `43.964672° N, 28.643956° E` (`M_PER_DEG_LAT = 111,320 m`, `M_PER_DEG_LON = 80,115.6562 m`).
* **`+X` = East:** `Str. Emil Costinescu`, northern Costinești beach, **Black Sea (`Marea Neagră`)**, and **Epava Evanghelia** offshore SE (`(549.3, 456.7)`).
* **`-X` = West:** **Calea Ferată Costinești–Constanța** double-track railway, pedestrian level crossing (`(-264.17, -232.97)`), **Shuttle Bus Terminal (`nib-401`)**, **Heliport**, **Parking 1 & 2 (`nib-402`/`nib-403`)**, and **DN 39**.
* **`-Z` = North:** **Official Camping (`nib-351`)** (~200 m north of NW Gate 1 via fenced walkway) and onward (~5–6 km) to **Tuzla**.
* **`+Z` = South:** **Str. Henri Coandă**, **Gara Costinești**, and **Costinești resort / Obelisk** (~2–3 km south).

### 2.2 Explicit 2026 Festival Differences vs. NIBIRU Seasonal Setup
During Beach, Please! (July 8–12, 2026), **`45` NIBIRU-only feature IDs** are hidden/cleared (`removedOrReplacedNibiruIds.hiddenIds` in `beach-please-2026-layout.json`):
* **All `21` `Muzeul Planetelor` illuminated spheres (`p3-022..030`, `p3-358..369`) & `nib-planet`:** Cleared from the SW/central lawn (`surf-125`) to open uninterrupted sightlines for the Main Stage, Golden Circle, checkered approach carpet, FOH, and 4 Delay Towers.
* **All `24` `Berăria NIBIRU by Ursus` structures (`nib-162`, `nib-195`, `nib-163..178`, `nib-306`, `nib-321..325`):** Completely removed; concrete slab `surf-074` swaps to a landscaped green park with trees and two pink lounge sculptures (`(-204.2, -127.8)` & `(-185.5, -124.9)`).
* **Retired Historical 2024–2025 Stages:** **Tram Stage** and **Rapstalgia Stage** are absent from the July 2026 Costinești layout and omitted from the 3D scene.
* **Retained Permanent Venues (Verified Visibly Present on `beach-please-map-2026.webp`):** Oval Promenade Food Corner (`48` concepts) & Fashion Street (`27` shops), **The Fool Amphitheater (`nib-075`)**, **Nibiru Space Theatre (`nib-405`)**, **Twin Geodesic Domes (`p3-020`, `p3-021`)**, **West Circular Roller Rink Pad (`nib-140`)**, **Urban Sports Hub (`nib-145` Basketball, `nib-146`/`nib-147` Padel)**, **Lidl Supermarket (`nib-053`)**, **Hype Play (`nib-002`, dark-navy/neon-purple BP festival skin)**, and **NW Funfair (`nib-157`, dark-purple checkered neon carnival skin)**.

---

## 3. Complete Inventory of Stages, Gates, Corridors & Amenities (July 2026)

### 3.1 Verified 3-Stage Festival Architecture

| Stage Name | Engine ID | Calibrated Center `(x, z)` & Facing | Lineup & Role | Verified Tech & Architectural Specs | Est. Capacity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Main Stage (SW Chevron Mega-Stage)** | `bp-main-stage` | **`(-232.37, 99.15)`**, facing NNE **`21.03°`** (`rotY = 2.7746 rad`) straight at `surf-151` | Global Hip-Hop, Trap & Urban Headliners (Playboi Carti, Future, Don Toliver, Tyla, Yeat, Quavo) | **`104 m` core chevron / `152 m` full wing span** × `22 m` deep × `30 m` high, `~1,100 m²` LED, `>70,000` scaffold elements, **`36 m` catwalk** + **`11.6 m` octagonal B-stage** `(-214.43, 52.48)`, `4.5 m` front Mojo moat, Claypaky Skylos beams, pyro, 2-story FOH `(-205.82, 30.08)`, **4 Delay Towers at `86 m`**, Backstage + **8 trailers**. | 110,000+ (peak site 155,000/day) |
| **The Essence Stage (Stage 2)** | `bp-essence-stage` (`nib-350`) | **`(178.90, -35.67)`**, facing WSW (`rotY = -0.9676 rad`) | Romanian trap/hip-hop, underground showcases & Day 0 warm-up (Killa Fonic, Șatra B.E.N.Z., Albert NBN, Petre Ștefan, RAVA) | Twin **`21 m` open-lattice truss towers**, stacked modular glowing LED cubes, acid-green (`#00FF00`) & magenta (`#E24CF8`) lighting rig, `4 m` front security moat (`moat-essence-stage`) beside Lidl. | 25,000–35,000 |
| **Nibiru Arena Stage (Stage 3)** | `bp-nibiru-arena-stage` (`nib-189` / `nib-155`) | **`(-70.06, 165.66)`**, facing NNE (`rotY = 2.7953 rad`) | Stage 3 showcases & late-night urban/electronic DJ sets | Re-skinned in **acid-green & black** with front moat (`moat-nibiru-arena-stage`) inside the **100% OPEN-FRONT `nib-155` courtyard** (**ZERO north wall or blocking overhead arch**), featuring **two 5-palm clusters** (`(-62.39, 102.83)`, `(-37.47, 111.31)`), center swirl emblem `(-57.48, 131.58)`, flanking UVIP (`nib-009`), VIP Bar 16 (`nib-010`), House of Glo (`nib-011`), and East Arena WC. | 25,000–30,000 |

### 3.2 Ticketing Tiers, Fences (`6`), Corridors/Barriers (`17`) & Gates (`5`)
All passes are **strictly nominal** (mandatory online check-in matching government ID; age 14+, ages 14–15 require accompanying guardian with matching passes):
1. **Outer Perimeter Fences (`6` continuous Heras segments, `0` building clips):** `fence-west-railway-north`, `fence-west-railway-south`, `fence-south-backstage-corridor`, `fence-north-camping-border`, `fence-east-cliff-north`, `fence-east-seafront-south`.
2. **NW Gate 1 (`bp-nw-gate-1`) & Fast Lane (`bp-nw-fast-lane`):** Pedestrian railway crossing `(-264.17, -232.97)` + fenced 200 m Camping walkway (`corridor-camping-to-nw-gate-1`) feeding magenta north-edge **Fast Lane (`Acces Rapid`)** and 8 General Access snake queues into twin pink screening tents `(-183.37, -205.73)`, backed by 4 Top-Up booths (`nib-196..199`), MAI command post, ATM, and NW WC block (`nib-117`).
3. **SE Gate 2 (`bp-se-gate-2`) & Fast Lane (`bp-se-fast-lane`):** Costinești seafront entry with east tree-line magenta **Fast Lane (`Acces Rapid`)** alongside a **`23 m`-diameter circular woven pink GA turnstile plaza** `(71.80, 217.75)` feeding twin screening tents `(73.71, 193.93)` beside Hype Play, MAI, first aid, ATM, and Top-Up 16.
4. **Golden Circle (`bp-golden-circle`) & Dedicated Check-In Chutes (`bp-gc-entrance-west`, `bp-gc-entrance-east`):** `4,032 m²` trapezoidal pit (`92 m` front, `52 m` rear, `56 m` deep) enclosed by Mojo crush barriers, entered via `7.5 m` West (`(-249.94, 45.90)`) and East (`(-183.66, 71.38)`) wristband-check chutes and bisected by the `5 m` central camera/emergency FOH corridor (`corridor-foh-central-emergency`) over the checkered cobblestone approach carpet.
5. **West VIP & Ultra VIP 3-Tier Platform (`bp-vip-west`) & Dedicated Entrance (`bp-vip-entrance`):** Anchored on surveyed `surf-126` (`(-268.92, -26.98)`), combining a **`94 m × 15 m` lavender West VIP Access Corridor** (`corridor-west-vip-access`, entered from north via `bp-vip-entrance` immediately south of Hospital `nib-095`, housing private VIP WC & west lounge bar) with a **`92 m × 28 m` 3-tier stadium terrace** (`2.6 m`, `4.5 m`, `6.4 m` tiers) facing ESE across Golden Circle and Main Stage.
6. **Backstage Compound (`bp-backstage`):** `2.8 m` opaque-fenced compound behind Main Stage housing `8` production trailers and linked along the wide South Backstage Service Road continuing behind Nibiru Arena and Hype Play.

### 3.3 Twin Ziplines, Brand Partners, Safety & Transport
* **Two Active Ziplines:**
  * **Central-West Zipline (`bp-zipline-central` / `Tiroliana Lidl`):** `93.2 m` span SSE from `nib-005` (`(-114.96, -58.43)`, `18 m`) to `nib-003` (`(-68.72, 22.49)`, `6 m`).
  * **Northeast Cliffside Zipline (`bp-zipline-ne`):** `137.94 m` span SSE from North Promenade `(133.24, -72.88)` over an A-frame lattice truss `(138.45, -55.40)` across Essence/Lidl plaza to the east seafront ridge `(181.94, 56.18)`.
* **Food, Retail & Strategic Partners:** `48` Food Corner vendors, `8` Cafes/Bars, `27` Fashion Street shops, **Lidl (`nib-053`, `>1,000 m²` supermarket + 2 ASAP Recycling kiosks)**, Banca Transilvania, Coca-Cola, eMAG, Ursus, Bumbu, 5 to go, Takis, Jägermeister, Essence, OPPO, BUMP, Head & Shoulders, Old Spice, Mastercard, Orange, Fanbox Lockers, and Glo (`nib-011` House of Glo).
* **Medical & Transport:** 24/7 **Festival Field Hospital (`nib-095`)** + north **Caravana cu Medici** tent `(-242.13, -146.82)` + west ambulance road; **Official Camping (`nib-351`)** 200 m north of NW Gate 1; **100+ branded shuttle buses** at `nib-401` (15 coastal stops Constanța–Olimp, hourly lines, 00:00–06:00 night returns, and 11 daily direct Bucharest OTP Airport shuttles); **Parking 1 & 2 (`nib-402`, `nib-403`)** and **VIP Heliport**.

---

## 4. Official Beach, Please! Brand Theme, Color Scheme & Typography

Directly extracted from live production stylesheets on **`https://beach-please.ro`** (`bf6179e70486f18d.css`, `5a6ebf9a537fdbc3.css`) and `bplogo.svg`, paired in the 3D viewer with Apple Maps Liquid Glass ergonomics (no emojis, tickers, or HUD clutter):

| Token Name (`beach-please.ro`) | Exact Hex / Value | Role in UI & 3D HUD |
| :--- | :--- | :--- |
| `--bp-bg` / `<meta theme-color>` | `#050505` / `#000000` | Primary obsidian canvas & dark-mode backdrop |
| `--bp-surface` / `--bp-material` | `#0C0D0C` / `rgba(12, 14, 12, 0.78)` | Frosted dark glass HUD panels (`backdrop-filter: blur`) |
| `--bp-green` / Primary Accent | **`#00FF00`** | Signature acid-green primary accent (CTAs, active pins, focus) |
| `--bp-gold` | **`#FFC94D`** | VIP / Ultra VIP / Golden Circle tier accents |
| `--bp-magenta` | **`#E24CF8`** | Fast Lane (`Acces Rapid`), Essence Stage & nightlife accents |
| `--bp-red` | **`#FF453A`** | Medical, emergency & safety indicators |
| Typography | `Anton` / `Gravity` (display), `Montserrat` (eyebrows/controls), `Inter` / `Geist` (body), `JetBrains Mono` (tabular coords) | High-contrast street-poster hierarchy with crisp spatial legibility |

---

## 5. Cited Sources & Companion Files

1. **Workspace Technical Specs & Machine Data:**
   * [`map/docs/beach-please-2026-exact-spec.md`](./beach-please-2026-exact-spec.md) & [`map/data/beach-please-2026-layout.json`](../data/beach-please-2026-layout.json) (`0.77 m RMS` calibration & complete geometry)
   * [`map/docs/nibiru-exact-spec.md`](./nibiru-exact-spec.md) & [`map/data/nibiru-bundle-extracted.json`](../data/nibiru-bundle-extracted.json) (NIBIRU 2026 bundle forensics)
   * [`map/docs/beach-please-layout.json`](./beach-please-layout.json) (synced reference schema)
2. **Official Platforms & Technical Production:**
   * `https://beach-please.ro` (`/goldencircle`, `/vip`, `/vip/table`, `/camping`, `/guide`, `/how-to-get-here`, `/buses`, `/partners`, `/previous-editions`)
   * `https://nibiru.net/harta` & `https://nibiru.net/en/map`
   * `scenotehnica.ro`, `claypaky.it`, `adevarul.ro`, `euronews.ro`, `stirileprotv.ro`, `g4media.ro`, `revistaprogresiv.ro`

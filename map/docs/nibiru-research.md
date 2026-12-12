# NIBIRU Resort (Costinești–Tuzla, Romania) — Deep Research & 3D Map Dossier

> **Research Date:** December 2026 (covering Season 1 operations July–September 2026 and confirmed Season 2 / 2027 expansion)
> **Primary Official Source:** [https://nibiru.net](https://nibiru.net) (live HTML, CSS design tokens, Next.js RSC payloads, official 2D map, and official 3D map bundle inspection)
> **Purpose:** Authoritative spatial, architectural, brand, and POI reference for building an accurate interactive 3D map in `map/`.

---

## Executive Summary

- **What NIBIRU Is:** A large-scale seasonal entertainment resort and "festival-city" on the Romanian Black Sea coast between **Costinești** and **Tuzla** (Constanța County), co-founded and led by **Andrei Șelaru (Selly)** with **Global Records Group** (Ștefan Lucian / Lucian Gîtiță) and private investors, with **€50M+ Phase 1 investment**.
- **Season 1 Results & 2027 Calendar:** Opened **16 July – 6 September 2026** (53 operational days), reporting **2M+ NIBIRU visitors** (~42,000/day average), **2.6M total visits across the ecosystem including Beach, Please! (600,000 attendees)**, 350+ events, and 500 artists. Season 2 runs **24 June – 5 September 2027**.
- **Official 3D/2D Map Status:** **Confirmed live and public** at [https://nibiru.net/harta](https://nibiru.net/harta) and [https://nibiru.net/en/map](https://nibiru.net/en/map). It features a **2D/3D toggle**:
  - **3D Mode:** Custom procedural **Three.js WebGL** map widget (`NibiruFestivalWidget`) powered by **OMNIS** (`https://myomni.ai`, proxied via `/omni`), embedding **749 GeoJSON features** (221 buildings, 159 surfaces, 369 3D props).
  - **2D Mode:** High-resolution static illustrated WebP map (`https://nibiru.net/harta/harta-oficiala-2026-v2.webp`) rendered with `react-zoom-pan-pinch`.
  - **Legitimate Reuse Assessment:** Because the OMNIS 3D widget, `/omni` API, and 2D artwork are proprietary/third-party, our `map/` implementation should be built as an **original Three.js 3D map** informed by the verified real-world geography, official zone layout, architectural inventory, and NIBIRU brand design system documented below (without hotlinking proprietary assets or reusing OMNIS API keys).
- **Critical Geographic Correction:** In real-world geography along Romania's Black Sea coast, **Tuzla (`44.0016° N`) is NORTH** of NIBIRU and **Costinești (`43.9488° N`) is SOUTH** of NIBIRU! NIBIRU sits right at **`43.9647° N, 28.6440° E`** — with the **Black Sea & Epava Evangelia to the EAST (+X)**, **Camping & Tuzla to the NORTH (-Z)**, **Costinești & Str. Henri Coandă to the SOUTH (+Z)**, and **CFR Railway, Parking, Bus Hub, Heliport, and DN39 to the WEST (-X)**.
- **Official Brand Palette:** **Dark Obsidian (`#000000` / `#111111`) + Signature Cosmic Pastel Pink (`#FFA0D1` / `#FF93D9`) + Electric Magenta Route (`#FF3DB8`)**, accented with **Cosmic Ice Blue (`#BCE7FF`)**, **Cosmic Violet (`#C1A5FC`)**, **Solar Gold (`#DDBB63`)**, and **Warm Sand (`#F7EDE2`, light mode)**, paired with **Space Grotesk**, **Helvetica Now Display**, and **NibiruSyne** typography.

---

## 1. Existing Accessible 3D / 2D Map Investigation (CRITICAL)

### 1.1 Official Public Map URLs
- **Romanian Official Map:** [https://nibiru.net/harta](https://nibiru.net/harta)
- **English Official Map:** [https://nibiru.net/en/map](https://nibiru.net/en/map)
- **Official Static 2D Map Asset:** [https://nibiru.net/harta/harta-oficiala-2026-v2.webp](https://nibiru.net/harta/harta-oficiala-2026-v2.webp) (584 KB WebP, titled *"NIBIRU HARTA OFICIALA 2026"*)
- **Directions & External Maps:** [https://nibiru.net/en/about/how-to-get-there](https://nibiru.net/en/about/how-to-get-there) ([RO](https://nibiru.net/cum-ajungi))
  - Official Google Maps pin: [https://maps.app.goo.gl/naiGK9dFFoncGNcJ6](https://maps.app.goo.gl/naiGK9dFFoncGNcJ6)
  - Official Waze pin: [https://waze.com/ul/hsxu65fgpy](https://waze.com/ul/hsxu65fgpy) (geohash `sxu65fgpy` → **`43.961771° N, 28.645756° E`**, Southeast / Costinești entrance)
- **Sitemap:** [https://nibiru.net/sitemap.xml](https://nibiru.net/sitemap.xml) (public `Allow: /` in `robots.txt`)

### 1.2 Exact Technology Stack of `nibiru.net/en/map`
Direct inspection of `nibiru.net/en/map` HTML, CSS (`2b9vifegdn5o8.css`), page component (`0mzxyo7fiaxhn.js`), and lazy-loaded 3D bundle (`3s4c_zpthftu9.js`, 2.3 MB) confirms the exact architecture:

| Component | Confirmed Implementation |
|---|---|
| **Host Framework** | Next.js App Router + Turbopack (`/_next/static/chunks/...`), bilingual (`ro` / `en`) |
| **3D Map Vendor / Engine** | **OMNIS** (`https://myomni.ai` / `https://api.myomni.ai`) — React component `NibiruFestivalWidget` / `NibiruFestivalMap`, client-side only (`ssr: false`) |
| **3D Rendering Library** | **Pure Three.js (`THREE.WebGLRenderer`, `PerspectiveCamera`)** — **NOT** Mapbox, MapLibre, Leaflet, or Unity WebGL |
| **Map Geometry & Assets** | **Procedural Three.js meshes** driven by an embedded 749-feature GeoJSON array (`221` buildings, `159` surfaces, `369` 3D props) + OSM-derived binary context (Black Sea water, shoreline, CFR railway with sleepers/rails, roads, and procedural 3D **Epava Evangelia** shipwreck). No external tile server or downloadable `.glb`/`.gltf` model library is exposed publicly; buildings use procedural facades (`glass`, `louvre`, `arch`, `panels`, `shutter`, `roller`, `open`, `tall`) and runtime Canvas2D signage textures. |
| **Coordinate Projection** | Local equirectangular tangent plane centered at **`lat0 = 43.964672° N, lon0 = 28.643956° E`** (`M_lat = 111,320 m/deg`, `M_lon = 111,320 * cos(43.964672°) ≈ 80,123.5 m/deg`). |
| **Default 3D Camera** | `PerspectiveCamera(fov=55, near=2, far=7000)`, default orbit `{ tx: -45, ty: -10, dist: 430, yaw: -18°, pitch: 50° }`, zoom range `25–1100m`, default lighting hour `hour: 18` (golden hour/sunset). |
| **Live Metadata & Search API** | Proxied through `apiBaseUrl: "/omni"` (upstream `https://api.myomni.ai`) using a client key (`opk_...`), powering React hooks `useExplore`, `useEntity`, `useExploreLogos`, `useCustomerEvents`, and Cookiebot-gated analytics (`/api/widget/events`). |
| **Interactive Features** | Raycasting hover tooltips (`.nibiru-tip`), click-to-focus smooth cubic camera flight, vendor info/menu drawer (`.nibiru-mapcard`, `.nibiru-menusheet`), walkable-grid pedestrian routing (`.nibiru-route` in `#ff3db8`), category filtering, and split-panel explorer sidebar (`.nibiru-widget--split`). |
| **2D Map Mode** | Toggle button (`3D` / `2D`) switches to `react-zoom-pan-pinch` pan/zoom viewer displaying `/harta/harta-oficiala-2026-v2.webp` with zoom in/out/reset controls. |

### 1.3 Accessibility & Legitimate Reuse Assessment
- **Public Access:** `nibiru.net/en/map` and `nibiru.net/harta` are publicly accessible with no login or CAPTCHA (note: telemetry requires Cookiebot statistics consent, and the site warns on the directions page that embedded interactive widgets may depend on cookie preferences).
- **Can we directly reuse/embed their 3D widget, API, or map artwork?** **No.**
  - `NibiruFestivalWidget` and `/omni` are proprietary commercial services operated by **OMNIS (`myomni.ai`)** for NIBIRU, protected by copyright and a site-scoped API key.
  - `harta-oficiala-2026-v2.webp` is copyrighted NIBIRU promotional artwork (`© 2026 Nibiru. All rights reserved`).
  - There is **no public open-data GeoJSON API or open-licensed GLB asset pack** published by NIBIRU.
- **Recommended Strategy for `map/`:** Build our own **100% original, ultra-detailed Three.js interactive 3D map** in `map/` using the **verified real-world coordinates, authentic spatial layout, exact venue inventory, architectural styling, and official NIBIRU brand palette** documented in this dossier and `map/docs/nibiru-layout.json`.

---

## 2. Real-World Geography, Orientation & Scale

### 2.1 Geographic Location & Coordinate Frame
NIBIRU occupies coastal plateau land along the southern Romanian Black Sea coast in **Constanța County**, situated **between Costinești (south) and Tuzla (north)**, bounded on the east by the Black Sea cliff/beach corridor (`Str. Emil Costinescu`) and on the west by the Constanța–Mangalia railway (`Calea Ferată Costinești–Constanța`) and **DN39 (E87)** national road.

| Geographic Reference | Confirmed Coordinates | Relation to NIBIRU Site Center | Source |
|---|---|---|---|
| **NIBIRU Site Origin (Core Center)** | `43.964672° N, 28.643956° E` | `(0, 0)` local origin | Official NIBIRU 3D map projection |
| **NIBIRU Official Waze Pin (SE Gate)** | `43.961771° N, 28.645756° E` | `x = +144m, z = +322m` (SE / Str. Henri Coandă) | [waze.com/ul/hsxu65fgpy](https://waze.com/ul/hsxu65fgpy) |
| **Full Operational Map Bounds** | `43.95857°–43.97321° N`, `28.63347°–28.64869° E` | ~`1,220m (E–W) × 1,628m (N–S)` (incl. Parking, Bus Hub, Camping) | Official 3D map bounding box |
| **Core Built Resort Bounds (Phase 1)** | `43.96263°–43.96665° N`, `28.64039°–28.64686° E` | `518.3m (E–W) × 446.7m (N–S)` (~23.2 ha bbox / ~21 ha net) | Official 3D map building footprints |
| **Black Sea Shoreline (East)** | `~28.6470°–28.6475° E` | `x ≈ +245m to +290m` (East of LIDL & Center Stage, via Str. Emil Costinescu) | Official 2026 map + coastal geometry |
| **Epava Evangelia (Shipwreck)** | `43.96068° N, 28.65068° E` | `x ≈ +539m, z ≈ +444m` (Offshore SE in Black Sea) | [Mapcarta](https://mapcarta.com) + Official 2026 map |
| **Costinești Resort Center** | `43.9488° N, 28.6310° E` | **~1.8 km SOUTH** (`+Z`) — ~5 min local transfer | [Mapcarta](https://mapcarta.com) / [nibiru.net](https://nibiru.net/en/about/how-to-get-there) |
| **Tuzla Commune Center** | `44.0016° N, 28.6387° E` | **~4.1 km NORTH** (`-Z`) — ~5 min local transfer | [Mapcarta](https://mapcarta.com) / [nibiru.net](https://nibiru.net/en/about/how-to-get-there) |
| **Tuzla Aerodrome (ICAO: LRTZ)** | `43.9842° N, 28.6097° E` | **~3.5 km NORTHWEST** | [Airmate](https://airmate.aero) / [METAR-TAF](https://metar-taf.com) |
| **CFR Costinești–Constanța Railway** | Runs N–S at `x ≈ -342m` (`~28.6397° E`) | Immediately WEST of resort, separating core grounds from Parking/Bus/DN39 | Official 2026 map + `surf-167` |
| **Gara Costinești (Train Station)** | Southwest of site along railway | ~3–5 min walk from resort perimeter | [nibiru.net](https://nibiru.net/en/about/how-to-get-there) |
| **DN39 / E87 National Highway** | Runs N–S west of Parking 1 & 2 (`x ≈ -820m`) | Main road artery south from Constanța / A2 (~3h from Bucharest) | [nibiru.net](https://nibiru.net/en/about/how-to-get-there) |

> **IMPORTANT ORIENTATION NOTE FOR 3D MAP COORDINATES:**
> In standard Three.js right-handed North-up coordinates (`+X = East`, `-Z = North`, `+Z = South`), **North (`-Z`) faces Tuzla & NIBIRU Camping**, while **South (`+Z`) faces Costinești, Str. Henri Coandă, and Gara Costinești**. East (`+X`) faces **Str. Emil Costinescu, the Black Sea, and Epava Evangelia**; West (`-X`) faces the **CFR Railway, Bus Station, Heliport, Parking 1 & 2, and DN39**. (Note that earlier informal descriptions sometimes reversed Costinești/Tuzla north-south; real GPS coordinates and the official *Harta Oficială 2026* confirm Tuzla is North and Costinești is South.)

### 2.2 Site Scale: Phase 1 Operational Footprint vs. 160-Hectare Masterplan Vision
Public press investigations (*Rise Project*, *Adevărul*, *Economica.net*, *HotNews*) and official developer clarifications establish two distinct scale figures that are both accurate in their respective scopes:
1. **Phase 1 Operational Resort (2026–2027, Confirmed):**
   - **Core fenced entertainment resort:** ~**21–23 hectares** (`~518m × 447m`, including ~50,000–60,000 sqm / 5–6 ha of paved/landscaped **Promenada NIBIRU** walkways, plazas, terraces, and lawns).
   - **Total Season 1 operational footprint including logistics & camping:** ~**56 hectares** when adding **NIBIRU Camping** (~12.5 ha north of the venue), **Parking 1 & Parking 2** (~16.7 ha west of the railway), and the **Bus Station & Heliport** (~3.7 ha).
2. **Long-Term Masterplan Ecosystem Vision (15-year horizon, Planned/Estimated):**
   - **~1.6 million sqm (160 hectares)** communicated as the multi-phase long-term vision extending northward toward the former Tuzla orchard (*livada*) and neighboring coastal parcels (Costinești–Tuzla corridor), encompassing expanded festival infrastructure, future residential/vacation cabins, and expanded thrill/hospitality districts (e.g., planned 30,000 sqm VMAX karting/Thrill District).

### 2.3 Spatial & Operational Relationship with **Beach, Please!**
- **Confirmed Shared Ecosystem & Grounds:** **Beach, Please! 2026** (July 2026, **600,000 attendees**) was hosted directly on the newly built **NIBIRU mega-venue perimeter** between Costinești and Tuzla (Str. Henri Coandă / DN39 access), serving as the season's blockbuster opening milestone before NIBIRU's daily 53-day resort season launched on 16 July 2026.
- **Official Cross-Ecosystem Stats:** `nibiru.net/en/about` explicitly reports **"2M+ NIBIRU visitors"** and **"2.6M visits across the ecosystem with Beach, Please!"** (`2.0M + 0.6M`).
- **Spatial Usage:** The 150,000-capacity festival grounds ("Arena Festival") and **NIBIRU Arena** form the heavy-duty concert infrastructure within the same coastal perimeter, with Beach, Please! utilizing the expansive open festival fields (including south/west/north expansion tracts alongside the core Promenade and NIBIRU Arena) while NIBIRU's permanent/seasonal Promenade, Arena, Beer Garden, and attractions operate continuously for 53–74 summer nights.

---

## 3. Complete Inventory of Zones, Venues, Landmarks & POIs

All coordinates below use the official NIBIRU local-meter origin `(0, 0) = (43.964672° N, 28.643956° E)` with **`+X = East (Black Sea)`, `-Z = North (Tuzla)`, `+Z = South (Costinești)`**.

### 3.1 Major Zones & Core Anchor Venues ("6 Locations / Districts. One Universe.")

| # | Zone / Venue | Official Map Code | Local Center `(x, z)` m | Footprint `(W × D × H)` m | Capacity / Scale | Status |
|---|---|---|---|---|---|---|
| 1 | **NIBIRU Arena** (Open-Air Mega Club + Scena 02 + 2 VIP Wings) | **A** | `(-82.4, +128.5)` | `184 × 133 × 18` (stage `66 × 41`) | **30,000** | Confirmed |
| 2 | **NIBIRU Center Stage** (Main Promenade Concert Stage) | **B** | `(+178.9, -35.7)` | `41 × 48 × 14` | Daily promenade crowds (thousands) | Confirmed |
| 3 | **Promenada NIBIRU** (Central Spine, Food Corner, Fashion Street, Plazas) | Central | `(+26.0, -16.0)` | `347 × 270 × 6` (~50,000+ sqm) | ~42,000/day avg | Confirmed |
| 4 | **Berăria NIBIRU by URSUS** (Beer Garden + Scena 01 + 6 Ursus Bars) | **C** | `(-193.7, -154.4)` | `67 × 75 × 8` | **1,000 seats** | Confirmed |
| 5 | **The Fool — Summer Comedy Club** (Open-Air Stand-Up Amphitheatre) | **D** | `(+39.7, +83.4)` | `33 × 26 × 5` | Intimate amphitheatre (~400–600 est.) | Confirmed |
| 6 | **Hype Play** (Family & Children's Mega Playground) | **E** | `(+40.7, +170.1)` | `67 × 114 × 9.6` | **3,500–5,000 sqm** | Confirmed |
| 7 | **Parc de Distracții** (Nighttime Funfair: Pendul, Fly Tower, Enterprise, Alibaba, Track) | **F** | `(-112.0, -182.0)` | `85 × 55 × 24` | Multi-ride thrill zone | Confirmed |
| 8 | **Muzeul Planetelor** (21 Illuminated Solar System Spheres Park) | **G** | `(-173.9, +10.6)` | `155 × 85 × 7` | Walk-through cosmic park | Confirmed |
| 9 | **Roata Panoramică (NIBIRU Ferris Wheel)** | **H** | `(-152.2, -97.0)` | `26 × 22 × 40` | **40m tall** landmark | Confirmed |
| 10 | **NIBIRU Space Theater & MINA Square** (Immersive Projections & Performing Arts) | **I / V** | `(+46.0, +46.0)` | `45 × 48 × 10` | Open-air immersive plaza | Confirmed |
| 11 | **Sports District** (BT Basketball Court + 2 LIDL Padel Courts) | **O / P** | `(-50.0, -76.0)` | `65 × 35 × 5` | 1 full basketball + 2 padel courts (Central & Panoramic) | Confirmed |
| 12 | **Energy Games Roller Rink** | **Q** | `(-222.3, -94.2)` | `43 × 37 × 4` | Open-air skating rink | Confirmed |
| 13 | **LIDL Zipline (`Tiroliana LIDL`)** | **J** | Tower #1 `(-68.7, +22.5)` → Tower #2 `(-115.0, -58.4)` (2D map also spans toward NE LIDL) | `~100–250m` aerial run, `9.6–18m` towers | Aerial adrenaline line | Confirmed |
| 14 | **LIDL Supermarket & East Coastal Edge** | **E (Partner)** | `(+210.3, +22.5)` | `45 × 39 × 6.4` | Full on-site festival supermarket | Confirmed |
| 15 | **NIBIRU Camping (Operated by Lun.R Camp)** | **CAMPING** | `(+113.7, -341.2)` | `531 × 236 × 4` (~12.5 ha) | 6 accommodation types (tents, glamping, bungalows) | Confirmed |
| 16 | **Parking 1 & 2, Bus Hub & Heliport** | **PARCARE / HELIPORT / STATIE AUTOBUZ** | Parking 1 `(-364, -647)`, Parking 2 `(-659, -492)`, Bus `(-278, -378)` | `~550 × 450` combined | Tens of hectares; 20 RON coastal shuttles every 30–45 min until 03:00 | Confirmed |
| 17 | **Black Sea Beach & Coastal Strip + Epava Evangelia** | **MAREA NEAGRĂ** | Shoreline `x ≈ +260..+320`, Shipwreck `(+539, +444)` | Full eastern coastline | Seaside backdrop & beach access via Str. Emil Costinescu | Confirmed |
| 18 | **Arena Festival / Future Thrill District (VMAX Karting)** | Masterplan | Adjacent west/south/north expansion parcels | Up to **150,000** festival capacity; **30,000 sqm** VMAX karting concept | Masterplan / festival expansion | Confirmed concept, Estimated footprint |

### 3.2 Seven Weekly Themed Universes (Artistic Direction: Răzvan Dincă)
Confirmed on `nibiru.net/en/promenade` — rather than static geographic corners, NIBIRU's **7 themed universes** transform the **entire Promenada NIBIRU & Center Stage** each night of the week from 17:00 onward (with daily parades, street artists, acrobats, and lighting transformations):
1. **Monday — *Summer Disco Love***: Gold lighting, giant disco ball aesthetic, classic retro dance hits.
2. **Tuesday — *American Soul System***: Three-act staging spanning blues, Broadway spectacle, and hip-hop.
3. **Wednesday — *Worlds of NIBIRU***: Grand crossover night uniting characters, music, and dance from all universes.
4. **Thursday — *Circus of Wonders***: International circus acrobatics, aerialists, exotic vocals, and carnival choreography.
5. **Friday — *Neon Asia***: Electric-blue glowing promenade, glowing lanterns, illuminated light dragons, and Asian night-market rhythms.
6. **Saturday — *Velvet Cabaret***: Classic Parisian/velvet glamour, dramatic spotlighting, couture costumes, and grand choreography.
7. **Sunday — *Barrio Carnaval***: Vibrant Latin percussion, street samba parades, and high-color carnival energy.

### 3.3 Complete Confirmed Attractions, Experiences, Music Spots & Festivals
- **Major Festivals Hosted at NIBIRU Arena (2026–2027):** *Galaxia Festival* (mid-July), *Nebula X Festival* (late July), *Rock Days* (late July/Aug), *K-Pop Days* (early Aug), *STARDUST* (mid-Aug), *Popcorn Days* (Aug), *RETROGRADE* (late Aug), plus *Beach, Please!* (early July, 600,000 attendees). International acts in 2026 included Black Coffee, Busta Rhymes, Ozuna, Timbaland, Somi, Jenny (Ace of Base), plus major Romanian bands (Phoenix, Holograf, Vunk, Direcția 5, Bere Gratis, etc.).
- **Interactive & Cultural Experiences:**
  - **Muzeul Planetelor** (`G`): 21 individually illuminated Solar System spheres (diameters 2–7m) spread across the SW green lawn, best explored at night.
  - **MINA (Museum of Immersive New Art) & NIBIRU Space Theater** (`I`): Open-air immersive new-media projections (e.g., *"În Inima Oceanului"*), cinema screen, and theatre/musicals.
  - **Expo Reptile / TaranTerra** (`L`): Live reptile exhibition pavilion.
  - **Internet Café: Aryo Gaming / No Name Lounge** (`K`): Gaming café & VR simulators (`x=+99.8, z=+36.6`).
  - **Book Zone Library** (`54`): Open-air bookshop, cafe & kids' reading workshops (`x=-8.7, z=-76.0`).
  - **Noriel** (`5`): Flagship toy store on Fashion Street (`x=+140.6, z=+104.4`).
  - **SoundWaves Tattoo** (`M`, `x=+108.0, z=+56.3`) & **Codite Afro by Nazra** (`N`, `x=+43.5, z=-3.3`) & **Urban Braids**.
  - **Carnival Midway Games** (near Funfair): *Hook a Duck*, *Colours Islands*, *Lobster Pot Line*, *Ring Toss*, *Blockbuster Line*, *Basketball shootout*, *La Bâlci*, *Rebound Island*, *Alibaba*.
  - **Music Spots & Mini-Stages:** *Piațeta Nibiru* (`V`), *Eclipse Music Spot* (`R`), *Domeniile Mitroi* (`S`), *The Bus* (`T`), *Cocktail Bar + Kiss FM* (`x=+91.9, z=+7.2`), *Pizza Mafia* (`17`).

### 3.4 Complete Confirmed Food Corner, Cafés, Fashion Street & Brand Partners (Official 2026 Map)
- **Food Corner (48+ concepts across Promenade & Food Plaza):** *American Ice Cream, Eat Here Donuts, Famous Waffles, Pizza Vibe, Nikos Greek Taverna, Burgr Factory, August Rumenit, Splendid Chicken, Cartofisserie, La Mici, Treevi & Bao House, The Food Story, Sea You Noodles, Domino's, Trenta Pizza, Shaormeria Băneasa, Pizza Mafia, Burgerini, Dabo, KFC, Taco Bell, Cannoleria, Macaroni, Reina, Bulevard Doner, Texas BBQ, Meat Inc, Panadrino, Vafe Obraznice, Pure Vibe, Pokka Churros, Buzz Over, Ruby, Kranz, Lotto, Dooz, Vitium Burgers, Boutique Sweet, La Bâlci, Galactic Popcorn, Japanos, Gold Baklava, Sombrero, Ikaria, Le Jambon, Transalpina, Krust, Republica Pljeskavica, Gyros, BBQ Mafia.*
- **Cafés & Bars (8+ concepts + 16 numbered NIBIRU Bars `BAR 01`–`BAR 16 VIP`):** *5 to Go (×2), Pick Up Coffee, Tanz Coffee, KAF, Daiana Dines, Book Zone + Cafenea, Domeniile Ostrov, Altos Bar.*
- **Fashion Street & Retail (27 brands, central/east promenade):** *PORC, Bogas, Neovista, Made by Society, Noriel, Young Rich White (YRW), ICE Concept, Eau Dubai, Flash Art, Secret Fashion Society, Signature by G, Modish, Lainer, FDA, Party Shop, Urban Brands, Maws Shop, Waves, Girl Code, Hamza, Miniso (×2), Florăria Dahlia, Art Area, Southside, Barner, GRM.*
- **Major Brand Partner Pavilions (A–Y):** *Ursus (Cooler, Sports Bar, Remix, Beer Station, Beer Garden), LIDL (Supermarket + ASAP Lidl + Padel Courts + Zipline), Coca-Cola, House of Glo (Glo Hilo Join the Circle), BT (Banca Transilvania Basketball), eMAG, Essence, Sprite, Bump App, Takis, Bumbu, Oppo, Velo, Head & Shoulders + Old Spice, Jägermeister, Stay Fit, Red Bull, Kent, Tuborg, Promotors, Love Beach.*

### 3.5 Entrances, Transport, Medical & Operational Infrastructure
- **Poarta Acces 1 (NW Main Gate — Parking / Bus / Railway / Camping):** `x = -145.3, z = -183.4` (`43.96632° N, 28.64214° E`) with Fast Lane (`Acces Rapid`), ticket/check-in booths, and **MAI (Police/Jandarmerie)** post (`-171.2, -181.8`).
- **Poarta Acces 2 (SE Costinești Gate — Str. Henri Coandă / Str. Emil Costinescu):** `x = +77.1, z = +207.2` (`43.96281° N, 28.64492° E`) with Fast Lane, **MAI** post (`+99.7, +205.6`), and **South Medical Post** (`+103.7, +194.8`).
- **Spital / Cort Medical (Main Field Hospital):** Far west edge at `x = -261.7, z = -115.2` (`48 × 54m`), plus *Caravana cu Medici*.
- **Restrooms (`WC`):** Major restroom hubs at NW (`WC 1`, `-230.3, -171.8`), NE (`WC`, `+108.4, -78.2`), and Arena/SE clusters.
- **Visitor Services:** `Help Desk` (`+160.5, +50.4`), `16 Top-Up` cashless stations (`Top-up 01–16`), `Locker - Fanbox`, `ATMs`, `Vending Machines`, `Sistem de Garanție (SGR)` recycling points, and Backstage/Technical compounds (`Backstage 01–03`, `Tehnic 01–11`).
- **Off-Site Partner Accommodation:** In addition to on-site **NIBIRU Camping (Lun.R Camp)** directly north of the resort (plus Lun.R Camp Costinești properties on Str. Emil Costinescu), **Valiza.ro** is the official coastal accommodation partner for hotels, villas, and apartments across Costinești, Tuzla, Eforie, Constanța, and Mamaia.

---

## 4. Points of View & Visual / Architectural References

### 4.1 Architectural Philosophy & Creative Team
- **Concept:** **"Event Architecture" & Temporary Urbanism** — intentionally avoiding dense residential high-rise blocks in favor of a curated, walkable open-air seaside entertainment city inspired by **Miami, Ibiza, Mykonos, and Dubai** festival-resort aesthetics.
- **Creative & Technical Leadership (Confirmed via `nibiru.net`, `Brisk Group`, Romanian business press):**
  - **CEO / Co-Founder:** Andrei Șelaru (**Selly**) & **Global Records Group**
  - **Creative Director:** **Joshua Cox** (co-founder of *SOLE DXB*, Dubai)
  - **Lead Architect:** **Răzvan Luca**
  - **Project Management / Engineering:** **Brisk Group** (Octavian Panaitescu)
  - **Artistic / Show Direction:** **Răzvan Dincă** (weekly thematic promenade productions)
  - **Hospitality/Nightlife Inspiration & Ecosystem Partners:** High-end Romanian nightlife & F&B operators alongside international/national brands.

### 4.2 Visual Materials, Landscaping & Night-Lighting Vocabulary
Based on official `nibiru.net` photo gallery captions, 2026 press imagery, and the procedural 3D facade definitions inside `nibiru.net`'s official 3D map:
- **Ground Surfaces & Hardscape:**
  - Warm travertine/sandstone-toned paved plazas (`#D9D0C9` / `#F7EDE2` concrete & interlocking promenade pavers — `piațetă` & `alee`).
  - Lush landscaped lawns (`iarbă`) planted with **5,000+ trees & Mediterranean plants** (official site reports 5,000+ trees & plants on Promenade; press reports nearly 10,000 trees/plants brought on-site across the full complex).
  - Dedicated **sand zones (`nisip`)** near the eastern cliff/coastal fringe and outdoor amphitheater seating (*The Fool* stand-up with sand underfoot).
- **Architectural Structures & Facades:**
  - **Modular Pavilion Urbanism:** Low-to-mid-rise modular retail and F&B pavilions (`3.2m–6.4m` tall) with varied architectural skins: **floor-to-ceiling glass storefronts (`glass`)**, **warm timber/metal louvre slats (`louvre`)**, **futuristic rounded portals/arches (`arch`)**, **perforated architectural panels (`panels`)**, **industrial shutters (`shutter`)**, and **open-air canopy terraces (`open`)**.
  - **Monumental Anchors:**
    - **NIBIRU Arena:** Massive open-air stadium-club enclosure (`184 × 133m`) anchored by a `66m`-wide curved mega-stage (`Scena 02`) wrapped in giant LED screens, towering lighting rigs, and flanking 2-tier elevated **Ultra VIP** & **VIP** decks (`6.4m` high).
    - **NIBIRU Center Stage:** Angled seaside concert stage (`41 × 48m`) framing the NE promenade horizon with concert LED walls and fireworks launching over the Black Sea.
    - **Iconic Vertical Landmarks:** **40m illuminated Ferris Wheel** (`Roata Panoramică`), **Fly Tower** & **Pendul** thrill rides, **LIDL Zipline Towers**, **21 glowing planetary spheres** (`2m–7m` diameter) + **2 neon magenta geodesic domes (`#F353E6`)**, the illuminated **NIBIRU Globe**, and **Hype Play's** neon-lit `9.6m` futuristic family complex.
- **Lighting Atmosphere (Golden Hour → Neon Night):**
  - Default official 3D mood is **18:00 Sunset / Golden Hour** transitioning into a vibrant **Obsidian Night** lit by **NIBIRU Pink (`#FFA0D1` / `#FF3DB8`)**, **Electric Blue (`#BCE7FF` / Neon Asia)**, **Cosmic Purple (`#C1A5FC`)**, and **Warm Amber/Gold (`#DDBB63`)** festival washes, string lights over terraces, and laser beams over NIBIRU Arena.

### 4.3 Recommended 3D Camera POV Presets
1. **Master Aerial Overview (Default):** Elevated SW-to-NE hero angle (`cameraPos: [-320, 260, 340]`, `lookAt: [-20, 0, -10]`), showcasing NIBIRU Arena in foreground, Promenada & Planets Park in center, Center Stage & Black Sea coastline to the east, and Camping/Funfair to the north (echoing the official 3D map's `dist: 430, pitch: 50°, yaw: -18°` hero framing).
2. **NIBIRU Arena Night Drop:** Low dramatic angle inside the arena looking south at the 66m LED mega-stage flanked by Ultra VIP decks.
3. **Promenada Sunset Walk:** Human-scale/low-drone corridor view along the central palm-lined boulevard toward Center Stage and the sea.
4. **Muzeul Planetelor & Ferris Wheel:** Dusk shot across the 21 glowing Solar System spheres with the 40m Ferris Wheel rising behind them.
5. **Seaside & Epava Evangelia Panorama:** East-to-west coastal overview looking across the Black Sea and Evangelia shipwreck back onto the illuminated resort cliffside.
6. **Funfair & Berăria NW Approach:** View from Poarta Acces 1 across the Pendul, Fly Tower, Ferris Wheel, and Ursus Beer Garden.

---

## 5. Exact Official NIBIRU Brand Theme, Color Scheme & UI Style

Extracted directly from `nibiru.net`'s live production stylesheets (`/_next/static/chunks/2qs4hmgkwdcy-.css`, `2b9vifegdn5o8.css`, and `3azj-d7jt_4ck.css`):

### 5.1 Official Hex Color Palette (100% Verified from Live CSS `:root`)

| Token / Role | Dark Mode (Default) | Light Mode (`:root:not(.dark)`) | Usage / Visual Notes |
|---|---|---|---|
| **Primary Background** (`--background`) | **`#000000`** | `#FFFFFF` | Pure obsidian black canvas (night-festival elegance) |
| **Card / Surface** (`--card`, `--nibiru-surface`) | **`#111111`** | `#FFFFFF` | Elevated dark UI cards & 3D map panels |
| **Deep Surface** (`--nibiru-card-dark`) | **`#0A0A0A`** | `#F5F5F5` | Secondary recessed dark surface |
| **Separator / Subtle Stroke** (`--nibiru-separator`) | **`#242424`** | `#EBEBEB` | Dividers & panel seams |
| **Primary Brand Accent** (`--primary`, `--nibiru-pink`) | **`#FFA0D1`** | `#FFA0D1` | **Signature NIBIRU Cosmic Pastel Pink** (CTAs, highlights, pins) |
| **Primary Accent Text** (`--primary-text`) | **`#FFA4D7`** | `#FFA4D7` | Highlighted headings & inline accent text |
| **Primary Accent Foreground** (`--primary-foreground`) | **`#000000`** | `#000000` | High-contrast black text on pink pills/buttons |
| **Neon Pink Border** (`--border`) | **`#FF93D9`** | `#FF93D9` | Signature glowing pink outlines & active card borders |
| **Map Route / Electric Magenta** (`--nibiru-route`) | **`#FF3DB8`** | `#FF3DB8` | Active 3D map wayfinding path & high-energy highlight |
| **Secondary Accent / Coral** (`--accent`) | **`#FFAFAF`** | `#FFAFAF` | Warm blush/coral secondary highlight |
| **Cosmic Ice Blue** (`--nibiru-blue`) | **`#BCE7FF`** | `#BCE7FF` | Sky/coastal/Neon Asia accent (black text `#000000`) |
| **Cosmic Purple** (`--nibiru-purple`) | **`#C1A5FC`** | `#C1A5FC` | Cosmic night/festival/stage accent |
| **Solar Champagne Gold** (`--nibiru-gold`) | **`#DDBB63`** | `#D9B24D` | VIP, sunset, premium hospitality accents |
| **Warm Sand Surface** (`--yellow-background`) | `#000000` | **`#F7EDE2`** | Coastal sand background in light/daytime sections |
| **Soft Pink Tint** (`--pink-background`) | `#000000` | **`#FFF2FB`** | Light blush tint |
| **Foreground / Primary Ink** (`--foreground`, `--nibiru-ink`) | **`#FFFFFF`** / `#F4F4F5` | `#303030` / `#000000` | Crisp high-contrast typography |
| **Muted Text** (`--muted-foreground`) | **`#FFFFFF99`** (`60%` white) | `#00000099` | Secondary descriptions & labels |
| **Status Success / Danger** | **`#74CA3B`** / **`#FF6A6A`** (`#E40014`) | `#74CA3B` / `#E40014` | Live open indicators / alerts / destructive |
| **Brand Data/Zone Ramp** (`--chart-1..5`) | `#F8A7D3` → `#F872B7` → `#ED4B9B` → `#DB2475` → `#BD145C` | Same | Official 5-step NIBIRU pink-to-berry gradient |

### 5.2 Official Typography (`3azj-d7jt_4ck.css` & `2b9vifegdn5o8.css`)
- **Primary Body & UI Font:** **`Space Grotesk`** (weights 300–700, `--default-font-family: var(--font-space-grotesk)`) — geometric, slightly futuristic grotesk.
- **Primary Display / Hero Headlines:** **`Helvetica Now Display`** (`helveticaNowDisplay`, weights 100–950 + italics, `--font-helvetica-now`) — bold, tightly tracked editorial headlines (`tracking-tight`, uppercase display statements).
- **3D Map Widget Branding Display Font:** **`NibiruSyne`** (**Syne ExtraBold 800**) — wide avant-garde futuristic display font used inside the official 3D map widget.
- **Accent / Campaign Fonts:** **`Lobster`** (`--font-script`, summer retro touches), **`Comic Relief`** (`--font-comic`, playful/family accents), and **`Geist Mono`** (`--default-mono-font-family`, technical/ticket/coordinate readouts).

### 5.3 UI Aesthetic & Motion Style
- **Visual Identity Keywords:** *Cosmic futuristic seaside luxury • Obsidian dark minimalism × electric pastel-pink neon • Editorial Swiss-grotesk typography • High-contrast pill buttons (`--radius: 24px`) • Translucent dark glass HUD panels (`color-mix(in oklab, #111 92%, transparent)` with `16%` ink hairline borders)*.
- **Motion Curves:** `--ease-out-quart: cubic-bezier(.25, 1, .5, 1)` and `--ease-out-expo: cubic-bezier(.16, 1, .3, 1)` for snappy, silky camera flights and slide-in panels (`.22s ease-out`).

---

## 6. Cited Sources

1. **NIBIRU Official Website (Homepage, About, Promenade, Locations, Directions, Sitemap):**
   - [https://nibiru.net](https://nibiru.net) & [https://nibiru.net/en](https://nibiru.net/en)
   - [https://nibiru.net/harta](https://nibiru.net/harta) & [https://nibiru.net/en/map](https://nibiru.net/en/map)
   - [https://nibiru.net/harta/harta-oficiala-2026-v2.webp](https://nibiru.net/harta/harta-oficiala-2026-v2.webp)
   - [https://nibiru.net/en/promenade](https://nibiru.net/en/promenade)
   - [https://nibiru.net/en/about](https://nibiru.net/en/about)
   - [https://nibiru.net/en/about/how-to-get-there](https://nibiru.net/en/about/how-to-get-there)
   - [https://nibiru.net/en/location/nibiru-arena](https://nibiru.net/en/location/nibiru-arena)
   - [https://nibiru.net/en/location/the-beer-garden](https://nibiru.net/en/location/the-beer-garden)
   - [https://nibiru.net/en/location/hype-play](https://nibiru.net/en/location/hype-play)
   - [https://nibiru.net/en/location/parc-de-distractii](https://nibiru.net/en/location/parc-de-distractii)
   - [https://nibiru.net/en/location/the-fool](https://nibiru.net/en/location/the-fool)
   - [https://nibiru.net/en/location/muzeul-planetelor](https://nibiru.net/en/location/muzeul-planetelor)
   - [https://nibiru.net/en/bus-transport](https://nibiru.net/en/bus-transport)
   - [https://nibiru.net/sitemap.xml](https://nibiru.net/sitemap.xml)
2. **Official Navigation & Geographic Coordinates:**
   - Official Google Maps Pin: [https://maps.app.goo.gl/naiGK9dFFoncGNcJ6](https://maps.app.goo.gl/naiGK9dFFoncGNcJ6)
   - Official Waze Pin: [https://waze.com/ul/hsxu65fgpy](https://waze.com/ul/hsxu65fgpy)
   - Mapcarta (Costinești, Tuzla, Epava Evangelia coordinates): [https://mapcarta.com](https://mapcarta.com)
   - Airmate / METAR-TAF (Tuzla Aerodrome LRTZ): [https://airmate.aero](https://airmate.aero)
3. **3D Map Platform Reference:**
   - OMNIS (Official 3D Widget Provider): [https://myomni.ai](https://myomni.ai)
4. **Romanian & International Press / Architecture / Project Coverage:**
   - Ziarul Financiar (`zf.ro`), Profit.ro (`profit.ro`), Economica.net (`economica.net`), Săptămâna Financiară (`sfin.ro`) — €50M+ Phase 1 investment, Global Records & Selly partnership, 2026 launch & economic impact.
   - Brisk Group (`briskgrp.com`), Mediafax (`mediafax.ro`) — Event architecture concept, Joshua Cox (SOLE DXB), Lead Architect Răzvan Luca, Brisk Group project management.
   - Adevărul (`adevarul.ro`), Rise Project (`riseproject.ro`), HotNews (`hotnews.ro`) — Clarification of ~21 ha Phase 1 site vs. 160 ha (1.6M sqm) 15-year masterplan vision across the Costinești–Tuzla corridor.
   - Zile și Nopți (`zilesinopti.ro`), Știrile ProTV (`stirileprotv.ro`), InfoMusic (`infomusic.ro`), Dobrogea Live (`dobrogealive.ro`), Ziua de Constanța (`ziuaconstanta.ro`), WebcamRomania (`webcamromania.ro`) — 2026 season attractions, MINA projections, TaranTerra, Lun.R Camp, Beach, Please! integration, and visitor logistics.

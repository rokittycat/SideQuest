# Beach, Please! Festival (Costinești, Romania) — Deep Research & 3D Map Dossier

**Last Updated:** December 2026  
**Scope:** 2024, 2025, and 2026 editions (plus announced 2027 edition context)  
**Primary Sources:** Official website (`https://beach-please.ro`), Official NIBIRU venue platform & 2026 Official Map (`https://nibiru.net/harta`), technical production partners (`scenotehnica.ro`, `claypaky.it`), and Romanian press & festival guides.

---

## Executive Summary

**Beach, Please!** is the world's largest hip-hop and urban music festival, founded in 2022 by Romanian creator/entrepreneur **Andrei Șelaru (Selly)** alongside **Global Records** (Ștefan Lucian) and partners. Held annually in **Costinești, Constanța County, Romania** on the Black Sea coast, the festival scaled from **35,000 attendees (2022)** to **150,000 (2023)**, **300,000+ (2024)**, **500,000+ (2025, ~155,000 peak daily)**, and **600,000+ total visits across 5 days in 2026** (8–12 July 2026).

Crucially for 3D spatial modeling, **starting in 2026 (and continuing for 7–11 July 2027), Beach, Please! is hosted inside the permanent coastal entertainment complex _NIBIRU_**—built on the same expanded **~21–22 hectare** coastal site in northern Costinești stretching toward Tuzla. While `beach-please.ro` hosts its interactive festival map exclusively inside the Beach, Please! mobile app, **`https://nibiru.net/harta` publishes an accessible official 2D vector site map (`harta-oficiala-2026-v2.webp`) and a proprietary 3D web map viewer** covering the exact shared 21-hectare grounds, coastal roads, railway, camping, parking, heliport, arena, secondary stage, promenade, and Black Sea shoreline (including the iconic **Evangelia Shipwreck** offshore).

---

## 1. Existing Accessible 3D / 2D Map Investigation (CRITICAL)

### 1.1 Official `beach-please.ro` Platform
* **Public Web Map:** **None.** Direct inspection of `https://beach-please.ro/robots.txt`, `https://beach-please.ro/sitemap_index.xml`, and `https://beach-please.ro/sitemap.xml` confirms all public web routes (`/`, `/vip`, `/goldencircle`, `/vip/table`, `/camping`, `/news`, `/guide`, `/line-up`, `/how-to-get-here`, `/where-to-stay`, `/crew`, `/discount`, `/buses`, `/faq`, `/about`, `/get-the-app`, `/partners`, `/previous-editions`, `/rules`, `/refund-policy`, `/privacy`, `/cookies`). There is no `/map`, `/harta`, or downloadable static SVG/PNG/GeoJSON map endpoint on `beach-please.ro`.
* **Mobile App Map:** Beach, Please! distributes its festival-specific interactive GPS map exclusively inside the **Official Beach, Please! Mobile App** (iOS App Store & Google Play via `https://beach-please.ro/get-the-app`), displaying real-time pin locations for stages, VIP/Ultra VIP decks, food courts, bars, cashless top-up points, water stations, lockers, camping, and medical stations.

### 1.2 Shared Venue Platform: `https://nibiru.net/harta` (and `/en/map`)
Because NIBIRU and Beach, Please! share the same founding team, coastal grounds, and CDN infrastructure (`beach-please.b-cdn.net` serves NIBIRU's favicon alongside `cdn.nibiru.net`), **`https://nibiru.net/harta` provides critical, publicly accessible spatial ground truth for the exact 2026/2027 site**:
* **Public 2D Official Site Map (Accessible Image):**
  * Direct URL: `https://nibiru.net/harta/harta-oficiala-2026-v2.webp` (584 KB, high-resolution illustrated vector plan rendered inside a 6x zoom/pan viewer using `react-zoom-pan-pinch`).
  * Depicts the complete fenced 21-hectare venue, surrounding roads (`DN 39`, `Str. Henri Coandă`, `Str. Emil Costinescu`), `Calea Ferată Costinești – Constanța` railway, `Gara Costinești`, `Parcare`, `Heliport`, `Stație Autobuz`, `Camping`, `Marea Neagră`, `Epava Evanghelia`, both main entrances with `Acces Rapid` (Fast Lane), `Nibiru Arena` (Main Stage + `UVIP` + `VIP` + `Glo Hilo`), `Nibiru Central Stage`, `Berăria Nibiru by Ursus`, `The Fool`, `Hype Play`, `Parc de Distracții`, `Muzeul Planetelor`, `Roata Panoramică`, `Nibiru Space Theatre`, `Tiroliana Lidl`, `Teren de Basket by BT`, `Terenuri de Padel by Lidl`, `Roller Rink`, `The Bus` music spot, `Piațeta Nibiru`, `Spital` (medical), `Magazin Lidl`, 48 Food Corner vendors, 8 Cafes/Bars, 27 Fashion Street shops, and 22 Brand Partners.
* **Public 3D Interactive Map Viewer (Proprietary SDK):**
  * `https://nibiru.net/harta` includes a live `3D / 2D` toggle (`aria-label="Comută harta 2D / 3D"`), defaulting to `"3d"` with default golden-hour lighting (`hour: 18`).
  * Inspection of the public client bundle (`/_next/static/chunks/0mzxyo7fiaxhn.js`) shows the 3D view is powered by a proprietary hosted 3D map widget proxied through `/omni` with a client key—it is **not** an open GeoJSON/glTF dataset we can or should scrape. Our custom 3D interactive map should be built natively from scratch in Three.js/WebGL using the verified spatial proportions and official Beach, Please! design system documented here.
* **Embedded Location Metadata:**
  * The SSR payload of `https://nibiru.net/harta` includes an `initialLocations` array for 7 anchor venues (`Promenada Nibiru` + `Center Stage`, `Berăria Nibiru`, `Hype Play`, `Parcul de distracții`, `Nibiru Arena`, `The Fool`, `Muzeul Planetelor`), though `latitude`/`longitude` fields are `null` on 6 of 7 entries (and `Hype Play` holds a placeholder Cluj-Napoca coordinate `46.7712, 23.6236`). Thus, real coordinates must be anchored via verified Costinești geographic data rather than that CMS array.

---

## 2. Real-World Geography & Relation to Costinești & NIBIRU

### 2.1 Geographic Coordinates & Footprint
* **Location:** Northern coastal fringe of **Costinești**, Constanța County, Romania, running parallel to the Black Sea cliff/shoreline between **Costinești** (south) and **Tuzla** (north).
* **Primary Street Reference:** **Strada Henri Coandă** (southern access corridor; Google Maps pin `"Strada Henri Coandă 1, Costinești"` / `"Beach Please Costinești"`) and **Strada Emil Costinescu** (eastern seafront cliff road).
* **Verified WGS84 Coordinates:**
  * **NIBIRU / Beach, Please! Site Center (Published / Wikipedia):** `43°57'30.0"N 28°36'15.0"E` (`43.958333° N, 28.604167° E`) — note: the actual coastal strip east of the railway along Str. Henri Coandă / northern Costinești cliffside sits around **`43.9626° N, 28.6396° E`** (Str. Henri Coandă No. 48 reference) to **`43.9660° N, 28.6410° E`** right beside the Black Sea shoreline (`~28.643° E`).
  * **Costinești Town / Center (South):** `~43.9500° N, 28.6400° E` (Obelisk ~2–3 km south along the beach).
  * **Tuzla Commune & Airfield (North):** `~43.9800°–44.0000° N, 28.6157°–28.6360° E` (~5–6 km north of Costinești).
* **Site Scale:**
  * **Active Festival & Phase 1 NIBIRU Footprint:** **~21–22 hectares** (`~212,800 m²`, modeled cleanly as **560 m East–West × 380 m North–South** inside the main perimeter), including **6 hectares of paved walkways**, underground power/water utilities, and thousands of planted trees/landscaped green areas.
  * **Adjacent External Logistics:** Official Camping (~3–4 ha directly north of the main perimeter, ~200 m from the NW main entrance), plus extensive Car Parking, Shuttle Bus Terminal, and Heliport directly west across the Constanța–Costinești railway toward DN 39.
  * **Long-Term NIBIRU Masterplan Vision:** Announced at **~160 hectares (1.6 million m²)** across multi-year expansion phases stretching northward toward Tuzla.

### 2.2 Spatial Relationship Between Beach, Please! and NIBIRU
* **2022–2023:** Held on the beach in Costinești (smaller beachfront footprint).
* **2024–2025:** Expanded onto the dedicated **21-hectare** coastal plain north of Costinești off Str. Henri Coandă to handle 300k–500k+ attendees and 82 m–130 m+ main stage structures.
* **2026–2027 (Full NIBIRU Integration):** The Beach, Please! grounds were upgraded into **NIBIRU**, a permanent seasonal "entertainment city by the sea" operating daily from late June through early September (50,000+ m² promenade, 30+ restaurants, amusement park, beer garden, comedy club, open-air club/arena). **Beach, Please! (8–12 July 2026; 7–11 July 2027)** acts as the flagship 5-day mega-festival anchor of NIBIRU, taking over the entire 21-hectare complex (`Nibiru Arena` serves as the **Main Stage**, `Nibiru Central Stage` aligns with the **Essence Stage** secondary concert pad, central music spots host the **Tram Stage** & **Rapstalgia Stage**, and the Promenade/Amusement/Lidl/Sports zones operate seamlessly inside the festival perimeter).

### 2.3 Real-World Compass Orientation & Coordinate System Clarification
> [!IMPORTANT]
> **Geographic Compass Clarification:** In real-world Romanian geography—confirmed both by WGS84 latitude (`Costinești ≈ 43.95°N`, `NIBIRU/Beach, Please! ≈ 43.96°N`, `Tuzla ≈ 43.98°–44.00°N`) and by the official 2026 site map (`harta-oficiala-2026-v2.webp`)—**Tuzla lies NORTH** of the festival site and **Costinești town lies SOUTH** of the festival site.
>
> Our local 3D coordinate system in `beach-please-layout.json` preserves true right-handed world space matching both real geography and the official 2026 map top-to-bottom:
> * **`+X` = East:** Toward **Str. Emil Costinescu**, **Black Sea (`Marea Neagră`)**, and **Evangelia Shipwreck (`Epava Evanghelia`)** offshore to the Southeast.
> * **`-X` = West:** Toward **Calea Ferată Costinești – Constanța** (railway), **DN 39**, **Parcare**, **Heliport**, and **Stație Autobuz**.
> * **`-Z` = North:** Toward **Official Camping** and onward (~5 km) to **Tuzla**.
> * **`+Z` = South:** Toward **Str. Henri Coandă**, **Gara Costinești** (~10–15 min walk SW), and **Costinești resort / Obelisk** (~2–3 km south).

---

## 3. Complete Inventory of Stages, Ticket Zones, Attractions & Amenities

### 3.1 Official Stages (2024–2026 Editions & NIBIRU Venue Mapping)

| Stage Name | Edition History | NIBIRU Map Counterpart | Music Focus / Lineup | Dimensions & Tech Specs (Verified) | Est. Capacity |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Main Stage** | 2022–2027 | **Nibiru Arena** (`A`) | Global hip-hop/trap headliners (2024: Travis Scott, Wiz Khalifa, Don Toliver, Anitta; 2025: A$AP Rocky, 21 Savage, Young Thug, Lil Baby, Ken Carson; 2026: Playboi Carti, Future, Don Toliver, Tyla, Yeat, Quavo) | **2024:** 82m W × 26m H × 16m D, ~1,000 m² LED. **2025:** >130m W × ~30m H, ~2,500 m² built decor. **2026:** ~1,100 m² LED screens, >70,000 scaffolding pieces, ~2-ton overhead rigging, Claypaky Skylos searchlight beams, lasers, CO2 & pyro. | 80,000–120,000+ (peak site 155,000/day) |
| **Essence Stage** | 2024–2026 | **Nibiru Central Stage** (`B`, NE corner) | 2nd largest stage: Romanian trap/hip-hop stars, underground showcases, artist takeovers & Day 0 warm-up (Killa Fonic, Șatra B.E.N.Z., Albert NBN, Petre Ștefan, RAVA & Friends, Ian, Azteca, M.G.L., Oscar) | Medium-large open-air truss stage (~48m W × 18m H × 14m D est.), panoramic LED backdrop + dual IMAG wings, club/festival lighting & cryo jets. | 25,000–35,000 |
| **Tram Stage** | 2024–2026 | **The Bus / Central Music Spot** (`T`, central park) | Electronic, house, techno, bass & club-remix DJ sets | Signature repurposed & brightly graffiti-painted vintage tram carriage retrofitted into an elevated DJ booth with surround sound towers & ambient neon/strobe lighting (~22m × 6m × 8m). | 5,000–8,000 |
| **Rapstalgia Stage** | 2024 (prominent), 2025–2026 throwback zone | **Piațeta Nibiru / Eclipse Spot** (`V`/`R`, east-central plaza) | 2000s hip-hop classics, golden-era rap & nostalgic throwbacks | Retro-themed urban stage (~28m W × 12m H × 10m D est.) with throwback graffiti signage, LED backdrop, and circular crowd plaza. | 8,000–12,000 |
| **Berăria Nibiru Stage** *(NIBIRU venue)* | 2026–2027 | **Berăria Nibiru by Ursus** (`C`, NW) | Live Romanian rock/pop/party bands & social beer-garden concerts | 1,000-seat open-air beer hall & covered wooden/steel stage pavilion (~32m × 10m × 18m). | 1,000 seated / 2,500 standing |
| **Nibiru Space Theatre** *(NIBIRU venue)* | 2026–2027 | **Nibiru Space Theatre** (`I`, east-central) | MINA immersive 360° audio-visual projections & late-night visual showcases | Geodesic/cylindrical projection dome (~32m diameter × 14m H). | 1,500–2,500 |
| **The Fool Comedy Stage** *(NIBIRU venue)* | 2026–2027 | **The Fool Stand-Up** (`D`, east-central) | Live stand-up comedy & creator talks on a sand-floor open-air amphitheater | Intimate open-air sand amphitheater (~26m × 9m × 22m). | 1,000–1,500 |

### 3.2 Ticket & Viewing Tiers (Verified from `beach-please.ro/vip`, `/goldencircle`, `/faq`)
All passes are **strictly nominal** (ID-verified at check-in; minimum age 14+ with parental consent rules for minors):
1. **General Access (GA):** Standard 5-day (or single-day) standing access across the main festival lawn, secondary stages, food courts, and promenade.
2. **General Access Plus (GA+):** All GA areas plus **Fast Lane (`Acces Rapid`)** priority entry lanes at the NW and SE gates.
3. **Golden Circle:** Dedicated high-energy front-of-stage standing pit directly in front of the **Main Stage** (with Fast Lane entry). Does *not* include elevated VIP decks unless bundled.
4. **VIP / Premium VIP:** Access to the elevated **VIP Platform** flanking the **East side** of the Main Stage (verified on official 2026 map), featuring elevated sightlines, private VIP bars, dedicated VIP restrooms, and Fast Lane entry.
5. **Ultra VIP (`UVIP`):** Access to the exclusive multi-tier **Ultra VIP Elevated Platform** flanking the **West side** of the Main Stage (verified on official 2026 map alongside the **Glo Hilo / BELLEVIEW** premium deck), with luxury lounge seating, private Ultra VIP bars, dedicated restrooms, Fast Lane entry, and VIP table reservation service (`/vip/table`).
6. **Ultra VIP + Golden Circle:** Combined all-access luxury tier granting both the front-stage **Golden Circle** pit and the **Ultra VIP** elevated deck + table reservations.
7. **Backstage & Artist Village:** Restricted production/artist compound located directly behind (south of) the Main Stage, with private backstage tables (`Mese Backstage` referenced on NIBIRU ticketing diagrams), artist trailers, and direct load-in access from Str. Henri Coandă.

### 3.3 Festival Infrastructure, Food, Activations & Services
* **Entrances, Check-In & Cashless System:**
  * **Northwest Main Gate (`Acces Rapid` + General Lanes):** Primary entry linking directly to Official Camping (200 m north) and across the railway to Parking, Shuttle Bus Terminal, and Heliport. Features monumental **Beach, Please!** portal arch, security screening, nominal ID Check-In & RFID wristband swap, cashless **Top-Up** booths, **Fanbox Lockers**, and **MAI** (Police/Gendarmerie) posts.
  * **Southeast Costinești Gate (`Acces Rapid` + General Lanes):** Secondary major gateway at the corner of `Str. Henri Coandă` & `Str. Emil Costinescu` serving pedestrians arriving from Costinești resort and beachfront. Includes Check-In, Top-Up, ATMs, and MAI security.
  * **Cashless Payments:** RFID wristband top-up (online + on-site top-up booths across entrances and promenade; Banca Transilvania / BT iPay financial infrastructure).
* **Food Court & Street Food Alley (48 Vendors + 8 Cafes/Bars verified on 2026 Map):**
  * Major culinary boulevard spanning the **North Promenade (`Food Corner 4–13`)** and the **Central-East Oval Plaza (`Food Corner 1–48` & `Cafenea/Bar 49–56`)**.
  * Confirmed real vendors: *Shaormeria Băneasa, Cartofisserie, Splendid Chicken, Burgr Factory, La Mici, Pescăria lui Matei, Trenta Pizza, Domino's, KFC, Taco Bell, Pizza Mafia, Nikos Greek Taverna, American Ice Cream, Famous Waffles, Sea You Noodles, Bulevard Doner, Texas BBQ, 5 to Go, Book Zone + Cafenea, Domeniile Ostrov*.
* **Fashion Street & Official Merch (27 Shops verified on 2026 Map):**
  * Curated streetwear retail loop (`Fashion Street 1–27`) inside the Central-East Promenade including *Porc, Made By Society, Bogas, Urban Brands, Miniso, Noriel, Hamza, Secret Fashion Society*, plus official **Beach, Please! Merch** booths (hoodies, tees, caps).
* **Flagship Attractions & Sports:**
  * **40m Panoramic Ferris Wheel (`Roata Panoramică`, `H`):** Iconic glowing night landmark offering coastal views over the Main Stage and Black Sea.
  * **Amusement Park (`Parc de Distracții`, `F`):** Carnival rides, thrill swings, and arcade games near the NW entrance.
  * **Zipline (`Tiroliana Lidl`, `J`):** Aerial zipline cutting diagonally SW across the festival grounds from the NE ridge near Essence/Central Stage & Lidl down to the central plaza.
  * **Planets Museum (`Muzeul Planetelor`, `G`):** Illuminated open-air solar system sculpture garden in the SW green park.
  * **Hype Play (`E`, 3,500 m²):** Massive interactive play & urban activity zone beside the Main Stage SE entrance.
  * **Urban Sports Hub:** **Streetball / Basketball Court by BT (`O`)**, **Padel Courts by Lidl (`P`)**, **Roller Rink by Energy Games (`Q`)**, and dedicated **Skate Park** ramps.
  * **Lifestyle & Custom Booths:** **Soundwaves Tattoo (`M`)**, **Codițe Afro by Nazra (`N`)** hair/braiding & barber booths, **Aryo Gaming Internet Cafe (`K`)**, and brand photo-op installations.
* **Major Sponsor & Brand Activations (22 Partners verified on 2026 Map):**
  * **Lidl Pop-Up Supermarket (>1,000 m²):** Full-scale seasonal supermarket on the far-east seafront (`Str. Emil Costinescu`) selling regular-priced groceries, bakery items, cold drinks, and festival essentials, paired with **ASAP Romania x Lidl Recycling Beach** (`FreestyleASAP` rap-for-recycling challenge).
  * **Glo (`BELLEVIEW` / `Glo Hilo Join The Circle`, `G`):** Multi-level VIP viewing deck & lounge positioned right next to the Main Stage Ultra VIP deck.
  * **Ursus (`Berăria`, `Ursus Cooler`, `Ursus Sports Bar`, `Ursus Remix`):** Primary beer partner across bars and the 1,000-seat beer garden.
  * **Red Bull:** Mobile DJ units, energy bars, and chill-out container lounges.
  * **Other Confirmed On-Site Partners:** *Coca-Cola, Sprite, Banca Transilvania (BT), eMAG, Jägermeister, Bumbu, Takis, Oppo, Velo, Kent, Head & Shoulders + Old Spice, Stay Fit, Bump App*.
* **Safety, Medical, Hydration & Utilities:**
  * **Main Medical Hospital (`Spital`) & `Caravana cu Medici` + Red Cross (`Crucea Roșie`):** Dedicated medical compound on the western perimeter (`+` cross) with on-site ambulances, emergency doctors, and first-aid tents.
  * **Police / Gendarmerie / Fire (`MAI`):** Permanent command posts at both main gates and perimeter patrols.
  * **Info Point / Help Desk, Lost & Found, Free Water Stations (`Apă Gratuită`), Lockers (`Fanbox`), ATMs, Restroom Blocks (`Toalete`):** Clustered near both gates, the North Promenade, and flanking the Main Stage VIP deck.
* **Camping, Parking, Shuttle & Beach Access:**
  * **Official Camping & Glamping (~200 m north of NW Gate):** Secure 24/7 wristband-only village with BYO tent plots, pre-pitched 2-person tents, safari glamping tents with real beds, **Squad Cabins**, RV/campervan hookups, flush toilets, clean showers, lockers, phone charging, food trucks, bars, and volleyball/football courts.
  * **Parking (`Parcare`), Shuttle Bus Terminal (`Stație Autobuz`), & Heliport:** Positioned west across the Constanța–Costinești railway adjacent to DN 39. Non-stop branded **Beach, Please! Shuttle Buses** run from Constanța, Gara Costinești, Eforie, Neptun, Mangalia, Olimp, and direct from Bucharest Otopeni Airport (OTP).
  * **Beach Access:** Direct pedestrian access east across `Str. Emil Costinescu` down to the northern Costinești beach overlooking the **Evangelia Shipwreck**.

---

## 4. Points of View & Stage / Crowd Visual References

To capture the unmistakable atmosphere of Beach, Please! in 3D, key visual landmarks and camera perspectives should emphasize:

1. **Main Stage Brutalist-Urban Architecture:**
   * Monumental **130 m wide × 30 m high** raw dark-steel modular scaffolding mega-structure (>70,000 truss elements) inspired by American hip-hop mega-festivals (Rolling Loud / Astroworld energy).
   * **~1,100 m² panoramic high-contrast LED wall** spanning a massive central screen + angled architectural LED columns + giant left/right IMAG broadcast screens.
   * **Signature Lighting & FX:** Dense arrays of **Claypaky Skylos** vertical white/acid-green sky-piercing searchlight beams (visible tens of kilometers along the Black Sea coast), synchronized laser fans, towering flame/pyro columns along the stage lip, and cryo CO2 blasts.
   * **Giant 3D Signage:** Oversized illuminated **`BEACH, PLEASE!`** block lettering / neon green emblem crowning the stage roof and standing as an iconic photo-op monument inside the entrance plaza.
2. **Main Entrance Portal & Fast-Lane Approach:**
   * Sweeping industrial truss arch spanning the NW main entry plaza with glowing `#00FF00` neon accents, LED ticker banners, security lanes, and dramatic arrival sightlines toward the Ferris Wheel and glowing Main Stage towers in the distance.
3. **Golden Circle Pit POV (Crowd-Level Immersion):**
   * Low-angle perspective (`y ≈ 2.2 m`) inside the packed front-stage pit looking straight up at the colossal 30 m steel-and-LED cliff of the Main Stage, framed by mosh-pit energy, flame plumes, and towering speaker delay towers.
4. **VIP & Ultra VIP Elevated Deck POV:**
   * Elevated side-stage overlook (`y ≈ 7.5 m`) from the multi-tiered dark-steel scaffolding decks (`UVIP` west / `VIP` east), showcasing plush lounge tables, glowing bottle-service bars, sweeping oblique sightlines across the entire 100,000+ crowd sea, and the Main Stage LED wall.
5. **Secondary Stages (Essence & Tram Stage):**
   * **Essence Stage:** High-energy street-trap amphitheater in the NE corner with aggressive neon magenta (`#E24CF8`) and acid-green (`#00FF00`) strobe trusses and the Black Sea horizon just behind it.
   * **Tram Stage:** Street-art centerpiece—a brightly graffiti-wrapped vintage urban tram sitting in the central park surrounded by dancing crowds, palm trees, and overhead neon string lights.
6. **Aerial Drone & Coastline Sunset Views:**
   * **Golden Hour (`18:00`—matching NIBIRU's own 3D viewer default!):** Warm amber-pink sunset coming from the west (inland over DN 39) casting long silhouettes across the 21-hectare festival city, illuminated 40 m Ferris Wheel, glowing Planets Museum spheres, and deep teal Black Sea waves crashing around the rusted **Evangelia Shipwreck** to the southeast.
   * **Midnight Peak (`00:30`):** Pitch-black obsidian coastal night lit solely by 1,100 m² LED glare, acid-green & magenta laser skies, fireworks bursting over the Black Sea, and tens of thousands of glowing phone flashlights across the Main Stage lawn.

---

## 5. Exact Official Beach, Please! Brand Theme, Color Scheme & Style

Direct inspection of the live production stylesheets on **`https://beach-please.ro`** (`/_next/static/chunks/bf6179e70486f18d.css`, `/_next/static/chunks/5a6ebf9a537fdbc3.css`) and the official vector emblem (**`https://beachpleaseapp.b-cdn.net/site/bplogo.svg`**) reveals the **100% authentic official Beach, Please! design system**:

### 5.1 Official Hex Color Palette (Directly Extracted from `beach-please.ro`)
Contrary to generic "pastel beach" assumptions, **Beach, Please! uses an ultra-high-contrast Pitch-Black Obsidian & Electric Acid Neon Green (`#00FF00`) urban street-trap palette**, accented by **Electric Magenta**, **VIP Gold**, and **Alert Red**:

| Token Name (from `beach-please.ro`) | Exact Hex / Value | Role in UI & 3D HUD |
| :--- | :--- | :--- |
| `--bp-bg` / `<meta theme-color>` | `#050505` / `#05070A` / `#000000` | Primary obsidian canvas & dark-mode sky/backdrop |
| `--bp-surface` | `#0C0D0C` | Primary card & HUD panel background |
| `--bp-surface-2` | `#161816` | Elevated secondary panels, chips, dropdowns |
| `--bp-surface-3` | `#232523` | Active states, hover tiles, control tracks |
| `--bp-material` | `#0E100EC7` | Frosted translucent dark glass HUD (`backdrop-blur`) |
| `--bp-green` / `--primary` / `bplogo.svg` | **`#00FF00`** (`#0f0`) | **Signature Primary Brand Accent** (CTAs, active markers, neon glow, focus rings) |
| Acid Lime Glow / `bplogo.svg` Highlight | `#3DFF3D` / `#56FF50` / `#73F84C` | Hover state, logo lime highlight, neon bloom |
| `--bp-magenta` / `--chart-2` | **`#E24CF8`** / `#DF0BF6` / `#F12AFF` | Secondary electric accent (Essence/nightlife/electronic markers & gradients) |
| `--bp-gold` | **`#FFC94D`** | VIP / Ultra VIP / Golden Circle tier badges & accents |
| `--bp-red` / `--destructive` | **`#FF453A`** / `#FB2C36` / `#EF4444` | Urgent alerts, medical/safety indicators, sold-out tags |
| `bplogo.svg` Deep Ink Shadow | `#081631` | Deep navy-black emblem shadow / coastal night water tone |
| `--bp-label` | `#FFFFFF` (`#FEFEFE`) | Primary crisp white text |
| `--bp-label-2` | `#FFFFFFA8` (~66% white) | Secondary body & metadata labels |
| `--bp-label-3` | `#FFFFFF7A` (~48% white) | Muted captions, timestamps, coordinates |
| `--bp-edge` / `--bp-edge-2` | `#FFFFFF17` / `#FFFFFF24` | Crisp 1px frosted glass hairline borders |

### 5.2 Typography (Directly Extracted from `beach-please.ro`)
* **Display / Poster Headings (`--bp-display`):** **`Gravity`** (`font-family: "gravity", Impact, "Arial Narrow", sans-serif` — ultra-condensed, tall industrial display typeface with `size-adjust: 55.3%`, tight leading `.8`–`1.0`, uppercase brutalist street-poster impact).
* **Primary UI / Body Sans (`--font-sans`):** **`Geist`** (clean modern geometric grotesque for legible HUD panels, tooltips, and descriptions).
* **Secondary Display / Subheadings (`--font-display`):** **`Montserrat`** (weights 400–900, wide tracking `.15em`–`.3em` for uppercase eyebrow badges & ticker strips).
* **Monospace (`--font-mono`):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` with `tabular-nums` for coordinates, capacities, distances, and live festival clock.

### 5.3 Visual & UI Aesthetic Signature
* **Tactile Obsidian Glass + Film Grain:** Dark frosted panels (`#0E100EC7` + `backdrop-filter: blur(16px)`), subtle inner glossy bevel (`inset 0 1px 0 #ffffff21, inset 0 -1px 0 #00000080, inset 0 0 0 1px #ffffff14`), overlaid with subtle analog concrete/film noise (`--bp-grain`).
* **Neon Green Glow Energy:** Signature outer glows (`0 0 20px #00ff004d`, `0 0 30px #00ff0080`) on primary CTAs, selected stage pins, and HUD focus rings (`0 0 0 2px #000, 0 0 0 4px #0f0`).
* **Motion Curve:** Snappy exponential ease-out (`cubic-bezier(.23, 1, .32, 1)`), ticker bars (`36–38px`), and crisp high-contrast festival HUD badges (raw urban street-trap energy blended with ultra-polished dark-mode tech UI).

---

## 6. Cited Sources & References

1. **Official Beach, Please! Website & Live CSS/Sitemap:**
   * `https://beach-please.ro` (live HTML, CSS chunks `bf6179e70486f18d.css` & `5a6ebf9a537fdbc3.css`, `sitemap.xml`, `robots.txt`)
   * `https://beach-please.ro/previous-editions` (official 2022–2026 attendance & headliner archive)
   * `https://beach-please.ro/vip`, `https://beach-please.ro/goldencircle`, `https://beach-please.ro/camping`, `https://beach-please.ro/get-the-app`, `https://beach-please.ro/guide`, `https://beach-please.ro/buses`, `https://beach-please.ro/partners`
   * `https://beachpleaseapp.b-cdn.net/site/bplogo.svg` (official SVG emblem & fill colors)
2. **Official NIBIRU Venue Platform & 2026 Map:**
   * `https://nibiru.net/harta` & `https://nibiru.net/en/map` (live 2D/3D map viewer & embedded location data)
   * `https://nibiru.net/harta/harta-oficiala-2026-v2.webp` (official 2026 2D site map of the 21-ha Costinești coastal venue)
   * `https://nibiru.net/promenade`, `https://nibiru.net/arena`, `https://nibiru.net/sitemap.xml`
3. **Stage Engineering, Lighting & Production Specs:**
   * `scenotehnica.ro` — Beach, Please! Main Stage engineering (82m × 26m × 16m 2024 specs, heavy scaffolding & truss)
   * `claypaky.it` — Romanian premiere of Claypaky Skylos lighting rig at Beach, Please! (lighting designer Andrei Predut / APart Productions)
   * `protv.ro` / `stirileprotv.ro` — 2025 Main Stage expansion (>130m wide × ~30m high, ~2,500 m² scenic decor) & 2026 opening-day attendance
   * `adevarul.ro` / `dobrogealive.ro` — 2026 Main Stage specs (~1,100 m² LED screens, >70,000 scaffolding elements, 21-ha site, 150–200 artists)
4. **Stages, Brand Activations, Lineups & Geography:**
   * `g4media.ro` — Detailed breakdown of Main Stage, Essence Stage, Rapstalgia Stage, and Tram Stage
   * `euronews.ro` & `zilesinopti.ro` — 2025/2026 daily programs (including Day 0 Essence Stage warm-up) and nominal ticketing/age rules
   * `revistaprogresiv.ro`, `adplayers.ro`, `myglo.com`, `business-review.eu`, `luxuryonline.ro` — Lidl >1,000 m² pop-up supermarket, ASAP Recycling Beach, Glo BELLEVIEW VIP deck, Food Court brands, and 6-ha paved NIBIRU infrastructure
   * `wikipedia.org`, `riseproject.ro`, `romaniaturistica.ro`, `cazarepensiunicostinesti.ro`, `maptons.com` — Costinești–Tuzla coordinates (`43°57'30.0"N 28°36'15.0"E`, Str. Henri Coandă `43.9626°N, 28.6396°E`), DN39 access, Evangelia Shipwreck proximity, and 21-ha vs. 160-ha NIBIRU masterplan

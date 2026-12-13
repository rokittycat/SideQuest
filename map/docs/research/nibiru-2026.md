# NIBIRU 2026: verified fact base for the map

Compiled 2026-12-12. Machine-readable companion: `nibiru-legend-map.json` (same folder). Raw downloads, scripts and crops: `nibiru/` (`dl/`, `scripts/`, `img/`). Web research notes with every source: `nibiru/web-facts.md`.
Confidence tags: **VERIFIED** (checked directly against a primary file or page), **PRESS** (reputable press or organiser claim, cited), **UNVERIFIED**.

## 1. Is the live site newer than our extraction? No.
- `https://nibiru.net/en/map` and `/harta` (also `/ro/harta`, `/map`, `/en/harta`) were fetched with a generic browser user agent. The map widget is the lazily loaded Turbopack chunk `https://nibiru.net/_next/static/chunks/3s4c_zpthftu9.js`, 2,301,749 bytes. **VERIFIED**
- After decoding, its text is **character-for-character identical** to `nibiru-data/raw/map-bundle.js`: 2,299,293 characters, zero diff. The 292-byte size difference comes from encoding or line endings only. So the live geometry is still 749 features (221 buildings, 159 surfaces, 369 props) with the same ids. **VERIFIED**
- The page's only poster is `/harta/harta-oficiala-2026-v2.webp`. It is byte-identical to `map/assets/nibiru-harta-oficiala-2026.webp`, so our poster IS v2. The paths `harta-oficiala-2026.webp`, `-v1` and `-v3` all return 404. **VERIFIED**
- OMNIS spot checks (`/omni/api/entities/{id}`): `hype-play` came back identical to the extracted copy. `kamalion`, `muzeul-planetelor`, `eclipse-music` and `the-bus` exist. Guessed ids for unmapped legend items (`miniso`, `coca-cola`, `expo-reptile`, `le-jambon`, `flash-art`, `waves`, `kent`, `piateta-nibiru`, `tiroliana-lidl`) all return 404. **VERIFIED**
- I did not call the keyed widget list endpoint, so no full check of the entity list was possible. The map bundle is unchanged, though.

## 2. Poster facts and how matching was done
- Poster 3840×2016. Map area is x≈1500–3600, y≈380–1900; legend is x≈200–1320. **The poster is not north-up.** In the geojson the park's long axis runs WNW–ESE, about 25° off true east, and the poster draws that axis horizontal. Scale also varies (the Arena is enlarged). Never georeference the poster with a single global transform.
- Each marker's position was read by eye from zoomed, gridded crops of the full-resolution poster. Bars, toilets, check-ins and the medical icons were cross-checked with template matching. The two medical icon types were told apart by colour: Spital = dark #401040, Caravană = #801070.
- For each poster point, `est_latlng` comes from a **local** weighted affine fit to the 8 nearest stand markers, each paired with the centroid of its linked building. Leave-one-out error is **median 3.0 m, p90 5.8 m** across 111 control points; the worst is 46 m, for E Magazin Lidl at the edge. Inside the park the poster and the geojson agree locally to a few metres. Points outside the park (bus station, gate pins, SE lockers and tickets) are **extrapolated and unreliable**.
- Legend entries:
  - Locații A–D, Experiențe E–N, Sport O–Q, Music R–V plus 17, Food corner 1–48, Cafenea/Bar 49–56, Fashion Street 1–27, Parteneri A–Y. Partners has no I, W or X.
  - Facilities: Bar, Toaletă, Bilete, Check-in, Locker-Fanbox, Spital, Caravana cu medici, Sex shop by Love Beach, Top-up, Help desk, Sistem de garanție, ATM, MAI, Zonă VIP.

### Counts
- **127 legend entries plus 2 unlegended map letters, drawn as 139 markers.**
- By unique entry:
  - **109 matched** cleanly (entity and building linked both ways, and within 15 m).
  - **6 matched with issues.**
  - **5 building only.**
  - **2 entity only.**
  - **7 not in data** (5 legend entries plus the 2 unlegended letters).
- By marker: 117 matched, 6 with issues, 6 building only, 2 entity only, 8 not in data. The extra not-in-data marker is a third "49".
- Not in data:
  - J Tiroliana Lidl (zipline).
  - L Expo Reptile.
  - V Piațeta Nibiru (an open plaza, no feature).
  - Partner F Coca-Cola.
  - Partner Y Promotors.
  - Magenta "I" and "W" on the map, which have no legend entry.
  - A third "49 5 TO GO" marker beside Altos (nib-046).
- Building only:
  - 45 Le Jambon (nib-307).
  - FS 9 Flash Art (nib-231, linked to the wrong entity).
  - FS 18 Waves (nib-241).
  - FS 27 Miniso (nib-406).
  - Partner U Red Bull B10 (nib-304).
  - Partner V Kent (nib-404).
- Entity only:
  - G Muzeul Planetelor (an area, no building).
  - R Eclipse Music Spot.

### Facility icons (69 icons on the poster)

| Facility | On poster | Matched to a building |
|---|---|---|
| Bar | 22 | 16 matched, 3 probable, 3 none |
| Toaletă | 3 | 2 (WC 1 nib-117, WC nib-129). The third, east of the Arena by the VIP area, has no WC building. |
| Top-up | 14 | All 14 match nib-196…203 and nib-287/288/293…296/302. The geojson has 16 top-ups. |
| Spital | 4 | 2 (Cort Medical nib-095, Medical nib-300). No feature for the icons by the zipline (≈2417,1338) or by Central Stage (≈3089,601). |
| Caravana cu medici | 1 | none |
| Help desk | 1 | Help Desk nib-301 (0.3 m) |
| MAI | 2 | nib-303, nib-299 |
| Sex shop | 1 | Love Beach nib-013 |
| VIP | 2 | VIP matches nib-010. UVIP is probably nib-009, 27 m away. |
| Acces rapid | 2 | nib-156 Poarta Acces 1 and nib-008 Poarta Acces 2. The pins are labels drawn about 85 m outside the gate buildings. |
| ATM | 2 | none |
| Locker | 6 | none |
| Bilete | 2 | none |
| Check-in | 6 | none (bus station) |
| Sistem de garanție | 2 | none (cup-return points by the Lidl store) |

| Type | Poster px | Est. lat,lng | Matched geo id | Status | Nearest building (m) | Surface at point |
|---|---|---|---|---|---|---|
| bar | 1838,738 | 43.966002,28.641754 | nib-168 | matched | nib-162 Beer Garden (0.0), nib-168 Ursus Beer Garden Bar (0.4) | surf-074 beton |
| bar | 1679,738 | 43.966137,28.641227 | nib-167 | matched | nib-167 BAR 02 (2.1), nib-162 Beer Garden (2.3) | surf-074 beton |
| bar | 1330,408 | 43.967136,28.640593 | - | not_in_data | nib-401 Bus Stop (0.4), nib-117 WC 1 (95.3) | surf-162 alee |
| bar | 2314,772 | 43.965551,28.643188 | nib-144 | matched | nib-144 BAR 06 (1.9), nib-059 KAF (7.2) | surf-047 terasă |
| bar | 3040,1238 | 43.963867,28.644967 | nib-076 | matched | nib-076 BAR 14 (1.1), nib-013 Love Beach (8.9) | surf-076 alee |
| bar | 3277,1100 | 43.963932,28.645834 | nib-153 | matched | nib-153 RedBull (0.0), nib-152 Ursus Remix (2.9) | surf-091 iarbă |
| bar | 2288,617 | 43.965912,28.643241 | nib-217 | matched | nib-217 BAR 05 (0.0), nib-122 Domeniile Mitroi (2.3) | surf-104 beton |
| bar | 3013,698 | 43.965087,28.645418 | nib-115 | matched | nib-115 BAR 09 (7.8), nib-296 Top-up 09 (17.7) | surf-001 piațetă |
| bar | 2846,1252 | 43.964181,28.644276 | - | not_in_data | nib-404 Kent (3.9), nib-004 Mina Square (5.0) | surf-071 beton |
| bar | 3094,1147 | 43.964037,28.645246 | nib-213 | matched | nib-213 Ursus Beer Station (0.0), nib-016 Made by Society (4.3) | surf-013 alee |
| bar | 2393,1069 | 43.964851,28.643185 | nib-194? | probable | nib-194 Tuborg (8.0), nib-193 Jagermeister (9.2) | surf-064 iarbă |
| bar | 2360,1298 | 43.964404,28.642872 | nib-286 | matched | nib-286 BAR 12 (0.0), nib-191 Red Bull (8.9) | surf-065 beton |
| bar | 3197,881 | 43.96455,28.646001 | nib-188 | matched | nib-188 BAR 11 (3.0), nib-302 Top-up 10 (25.1) | surf-001 piațetă |
| bar | 2751,1591 | 43.963397,28.643724 | nib-010 | matched | nib-010 BAR 16 · VIP (0.0), nib-155 Nibiru Arena (0.0) | surf-053 alee |
| bar | 2429,1428 | 43.964063,28.642889 | nib-225? | probable | nib-155 Nibiru Arena (0.5), nib-011 House of Glo (5.7) | surf-053 alee |
| bar | 2138,552 | 43.96616,28.642837 | nib-159 | matched | nib-159 BAR 03 (2.7), nib-319 Fly Tower (10.3) | surf-104 beton |
| bar | 2255,990 | 43.965103,28.642823 | nib-150 | matched | nib-150 BAR 08 (0.0), nib-305 Top-up 08 (16.7) | surf-070 iarbă |
| bar | 3226,1289 | 43.963634,28.645489 | nib-154 | matched | nib-154 BAR 15 (3.8), nib-079 Noriel (12.0) | surf-091 iarbă |
| bar | 2212,592 | 43.966019,28.643048 | - | not_in_data | nib-122 Domeniile Mitroi (3.3), nib-209 Blockbuster Line (3.4) | surf-104 beton |
| bar | 2424,1604 | 43.963733,28.642691 | nib-225? | probable | nib-155 Nibiru Arena (0.0), nib-009 Ultra VIP (3.7) | surf-053 alee |
| bar | 2760,955 | 43.964735,28.644391 | nib-216 | matched | nib-239 Maws Shop (0.0), nib-238 Urban Braids (0.6) | surf-001 piațetă |
| bar | 2962,955 | 43.964574,28.645074 | nib-267 | matched | nib-267 Cocktail bar + Kiss FM (0.7), nib-265 American Ice Cream (6.1) | surf-014 terasă |
| toilet | 1620,725 | 43.966217,28.641067 | nib-117 | matched | nib-117 WC 1 (0.0), nib-167 BAR 02 (17.3) | surf-074 beton |
| toilet | 2933,611 | 43.965371,28.64527 | nib-129 | matched | nib-129 WC (0.0), nib-294 Top-up 06 (6.5) | surf-105 beton |
| toilet | 2790,1499 | 43.96351,28.643971 | - | not_in_data | nib-155 Nibiru Arena (2.1), nib-010 BAR 16 · VIP (10.4) | surf-053 alee |
| top-up | 1800,503 | 43.966528,28.641923 | nib-196..199 (group of 4) | matched_group | nib-196 Top-up 01 (12.7), nib-197 Top-up 02 (15.9) | surf-048 piațetă |
| top-up | 1825,503 | 43.966509,28.641995 | nib-196..199 (group of 4) | matched_group | nib-196 Top-up 01 (12.6), nib-197 Top-up 02 (13.1) | surf-048 piațetă |
| top-up | 1851,503 | 43.966487,28.642074 | nib-196..199 (group of 4) | matched_group | nib-197 Top-up 02 (12.6), nib-198 Top-up 03 (13.0) | surf-048 piațetă |
| top-up | 1877,503 | 43.966467,28.642148 | nib-196..199 (group of 4) | matched_group | nib-156 Poarta Acces 1 (10.9), nib-157 Parc de distracții (12.4) | surf-048 piațetă |
| top-up | 2887,695 | 43.965233,28.645057 | nib-293..296 (group of 4) | matched_group | nib-293 Top-up 05 (11.7), nib-294 Top-up 06 (13.7) | surf-001 piațetă |
| top-up | 2911,695 | 43.965201,28.645116 | nib-293..296 (group of 4) | matched_group | nib-293 Top-up 05 (13.2), nib-294 Top-up 06 (13.3) | surf-001 piațetă |
| top-up | 2937,695 | 43.965173,28.645183 | nib-293..296 (group of 4) | matched_group | nib-294 Top-up 06 (14.2), nib-295 Top-up 07 (14.4) | surf-001 piațetă |
| top-up | 2962,695 | 43.965147,28.645248 | nib-293..296 (group of 4) | matched_group | nib-295 Top-up 07 (15.1), nib-294 Top-up 06 (15.8) | surf-001 piațetă |
| top-up | 2437,1310 | 43.964276,28.643037 | nib-287/nib-288 | matched | nib-191 Red Bull (3.4), nib-287 Top-up 11 (7.7) | surf-065 beton |
| top-up | 3267,958 | 43.964275,28.646085 | nib-302 | matched | nib-302 Top-up 10 (3.8), nib-301 Help Desk (8.8) | surf-091 iarbă |
| top-up | 3196,1371 | 43.963419,28.645268 | nib-200 | matched | nib-200 Top-up 13 (3.3), nib-201 Top-up 14 (3.6) | surf-053 alee |
| top-up | 3200,1407 | 43.963331,28.645234 | nib-201 | matched | nib-201 Top-up 14 (4.7), nib-202 Top-up 15 (7.9) | surf-053 alee |
| top-up | 3205,1457 | 43.963209,28.645185 | nib-202 | matched | nib-202 Top-up 15 (4.4), nib-203 Top-up 16 (5.2) | surf-088 piațetă |
| top-up | 3210,1485 | 43.963139,28.645164 | nib-203 | matched | nib-203 Top-up 16 (5.8), nib-202 Top-up 15 (10.0) | surf-088 piațetă |
| check-in | 1233,262 | 43.967528,28.640465 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (139.7) | - |
| check-in | 1250,280 | 43.967475,28.640496 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (133.3) | - |
| check-in | 1269,296 | 43.967425,28.640537 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (126.9) | - |
| check-in | 1290,313 | 43.967371,28.640582 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (120.1) | - |
| check-in | 1309,329 | 43.967321,28.640623 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (113.7) | - |
| check-in | 1330,345 | 43.96727,28.640669 | - | not_in_data | nib-401 Bus Stop (0.0), nib-117 WC 1 (107.2) | - |
| locker-fanbox | 1675,590 | 43.966459,28.64146 | - | not_in_data | nib-165 Gyros (8.6), nib-164 Cartofisserie (8.6) | surf-049 piațetă |
| locker-fanbox | 1690,590 | 43.966443,28.641504 | - | not_in_data | nib-164 Cartofisserie (8.0), nib-162 Beer Garden (8.1) | surf-049 piațetă |
| locker-fanbox | 1705,590 | 43.966425,28.641545 | - | not_in_data | nib-164 Cartofisserie (7.1), nib-162 Beer Garden (7.4) | surf-049 piațetă |
| locker-fanbox | 3180,1836 | 43.962031,28.644939 | - | not_in_data | nib-002 Hype Play (73.7), nib-298 Vending machines (74.0) | - |
| locker-fanbox | 3190,1836 | 43.962327,28.644645 | - | not_in_data | nib-002 Hype Play (34.8), nib-008 Poarta Acces 2 (52.9) | surf-089 piațetă |
| locker-fanbox | 3204,1836 | 43.962317,28.644688 | - | not_in_data | nib-002 Hype Play (36.8), nib-298 Vending machines (53.2) | surf-089 piațetă |
| bilete | 3260,1862 | 43.962212,28.644825 | - | not_in_data | nib-002 Hype Play (51.6), nib-298 Vending machines (57.4) | surf-053 alee |
| bilete | 3287,1867 | 43.96218,28.644901 | - | not_in_data | nib-002 Hype Play (57.5), nib-298 Vending machines (58.6) | surf-053 alee |
| spital | 1605,953 | 43.965804,28.640792 | nib-095 | matched | nib-095 Cort Medical (0.0), nib-140 Energy Games Roller Rink (22.9) | surf-125 iarbă |
| spital | 2417,1338 | 43.964248,28.642959 | - | not_in_data | nib-287 Top-up 11 (1.2), nib-288 Top-up 12 (8.4) | surf-065 beton |
| spital | 3089,601 | 43.965226,28.645766 | - | not_in_data | nib-297 Vending Machines (4.5), nib-350 Center Stage (18.4) | surf-001 piațetă |
| spital | 3237,1570 | 43.962918,28.645137 | nib-300 | matched | nib-300 Medical (7.5), nib-299 MAI (8.7) | surf-088 piațetă |
| caravana-medici | 3240,1403 | 43.96331,28.645362 | - | not_in_data | nib-201 Top-up 14 (6.1), nib-202 Top-up 15 (8.8) | surf-091 iarbă |
| sex-shop-love-beach | 2995,1227 | 43.963916,28.644846 | nib-013 | matched | nib-291 La Bâlci (1.2), nib-013 Love Beach (1.7) | surf-076 alee |
| help-desk | 3257,987 | 43.964197,28.645969 | nib-301 | matched | nib-301 Help Desk (0.3), nib-151 TacoBell (6.5) | surf-091 iarbă |
| sistem-garantie | 3302,887 | 43.964441,28.646385 | - | not_in_data | nib-053 LIDL (0.0), nib-302 Top-up 10 (29.3) | surf-103 beton |
| sistem-garantie | 3438,903 | 43.964269,28.646838 | - | not_in_data | nib-053 LIDL (8.2), nib-302 Top-up 10 (61.9) | - |
| atm | 1986,627 | 43.966113,28.642308 | - | not_in_data | nib-160 Rebound Island (6.8), nib-318 Pendul (11.6) | surf-108 alee |
| atm | 3207,1547 | 43.962995,28.645075 | - | not_in_data | nib-300 Medical (14.5), nib-008 Poarta Acces 2 (18.3) | surf-088 piațetă |
| mai | 1808,612 | 43.966288,28.641822 | nib-303 | matched | nib-303 MAI (0.5), nib-162 Beer Garden (0.6) | surf-075 iarbă |
| mai | 3270,1633 | 43.962744,28.645156 | nib-299 | matched | nib-298 Vending machines (0.7), nib-008 Poarta Acces 2 (6.4) | surf-091 iarbă |
| vip | 2400,1552 | 43.963848,28.642679 | nib-009? | probable | nib-011 House of Glo (0.0), nib-155 Nibiru Arena (0.0) | surf-053 alee |
| vip | 2765,1537 | 43.963468,28.64385 | nib-010 | matched | nib-155 Nibiru Arena (0.0), nib-010 BAR 16 · VIP (0.5) | surf-053 alee |
| acces-rapid | 1565,515 | 43.966711,28.641203 | nib-156 (Poarta Acces 1; pin is a label ~85 m off) | matched | nib-165 Gyros (38.1), nib-162 Beer Garden (38.1) | - |
| acces-rapid | 3385,1878 | 43.962078,28.645187 | nib-008 (Poarta Acces 2; pin is a label ~85 m off) | matched | nib-298 Vending machines (67.5), nib-008 Poarta Acces 2 (75.1) | surf-053 alee |
| railway-crossing | 1435,460 | 43.966937,28.64086 | - | not_in_data | nib-401 Bus Stop (21.6), nib-117 WC 1 (67.3) | surf-162 alee |
## 3. Data problems
1. **Shifted fashion links:** entity `secret-fashion-society` is linked to nib-231, which is named "Flash Art". Entity `secret-fashion-society-2`, named "Signature by G", is linked to nib-232, which is named "Secret Fashion Society". nib-030 "Signature by G" is unlinked. The correct links per the poster are FS10 → nib-232 and FS11 → nib-030, and Flash Art → nib-231 has no entity.
2. **Entity point more than 15 m from its linked building centroid:**
   - `the-bus` → nib-149: 20 m. The building is named "BAR 07".
   - `space-theater` → nib-405: 17 m.
   - `hype-play` → nib-002: 16 m.
   - All other links are within 15 m, and every link is two-way except item 1.
3. **Placeholder coordinates:** 17 non-dummy `ent-*` agent entities have no geometry. Most sit on a fake lattice (lat 43.96596/43.966156/43.96635, lng in 0.00023 steps) that lands them in the Beer Garden and NW corner. Examples: `ent-la-mici`, `ent-texas-bbq`, `ent-trenta-pizza`. Ignore their lat/lng. All 43 `is_dummy` entities sit on similar grids.
4. **`beach-please-hub` is named "Nibiru Arena" but placed at 44.05549, 28.63298,** about 10 km away. `locations.json` gives Hype Play Cluj coordinates (already noted in the README).
5. **Name conflicts with the poster:**
   - nib-246 is "Kamalion" in the data but "21 MINISO" on the poster.
   - "Urban Braids" (data) vs "URBAN BRANDS" (legend).
   - nib-166 is named "BBQ Mafia", linked to entity `pizza-burger-mafia` "Pizza Mafia".
   - nib-157 is named "Parc de distracții" but linked to `pista-cu-masinute`.
   - nib-149 is named "BAR 07" but linked to `the-bus`.
   - nib-144 is named "BAR 06" but linked to `ursus-sport-bar`.
6. **Duplicates with no geometry:** `modish` (twin of `ent-dubai-modish`) and `grim` (twin of `grm`). Also `scena`, which is the Arena stage nib-189 but unlinked.
7. **Incomplete buildings:**
   - nib-401 to nib-406 have no `class`.
   - nib-404 Kent, nib-405 Space Theater and nib-406 Miniso have no height.
   - Camping nib-351 is a single 2.5 m "building" slab with no paths.
8. **Bars in geometry with no poster icon:** BAR 01 nib-306, BAR 07 nib-149, and nib-321…325, five extra "Ursus Beer Garden Bar" counters.
9. **Not in geometry at all:** ATMs, lockers, ticket booths, check-in kiosks, cup-return points, the medical caravan, two first-aid points, the third toilet, the heliport, Gara Costinești, the zipline cable, the Coca-Cola partner stand, Expo Reptile, and the circus-style tent in the SW park (drawn on the poster, unlabelled).
10. The poster puts lockers and tickets at the SE gate and lockers by the NW gate. Their extrapolated positions fall 35–75 m outside any geojson feature, so treat them as approximate.

## 4. 2026 facts (sources in `nibiru/web-facts.md`)
- **Season:**
  - Public opening **16 July 2026** (PRESS: Cotidianul 2026-07-16, RevistaBiz 2026-03-23; one source says 17 July).
  - Planned close was 31 Aug; it was **extended to 6 Sep** with "Christmas in September" (PRESS: zilesinopti.ro 2026-08-21 and 2026-09-08). nibiru.net/en/about says "53 days".
- **Hours:** **18:00–03:00 daily** (PRESS, 2 sources). The current FAQ's 17:00–03:00 refers to 2027. Whether hours varied by day is UNVERIFIED.
- **Entry:**
  - The Promenade was free with a 25-lei prepaid drink minimum, subject to capacity (PRESS).
  - The Arena, The Fool and Berăria needed event tickets (PRESS).
- **Size and visitors:** area figures conflict: about 21 ha / 210,000 m², versus "1.6 M m²" in pre-launch copy. The Arena is "30,000" in current copy vs "150,000" pre-launch. The organiser reports 2M+ visitors, 42k a day on average, peaks around 50k. A daily cap was never published (UNVERIFIED).
- **Map version:** only v2 is published (VERIFIED). No statement on what changed from v1 (UNVERIFIED). No reported venue moves or closures during the season (UNVERIFIED).
- **Beach, Please! 8–12 July 2026:**
  - It took place **before** NIBIRU's public opening, as a soft opening. Festival ticket holders got free entry on NIBIRU's opening night (PRESS).
  - Three stages: the main BP stage, The Essence, and NIBIRU Arena (PRESS, one source).
  - **Which Promenade areas were open to festival-goers, and where the main stage stood, is UNVERIFIED.**
  - Attendance: 600k+ cumulative over five days is the organiser figure; one daily peak is reported as 155k.
  - Festival camping was "next to the main entrance, ~200 m", with a bus terminal at the festival (beach-please.ro).
- **Gates (poster, VERIFIED):** two "ACCES RAPID" entrances.
  - NW gate: on the west edge by the railway level crossing, facing the parking, heliport and bus station. Data: nib-156 Poarta Acces 1.
  - SE gate: on the beach side by Str. Henri Coandă. Data: nib-008 Poarta Acces 2.
  - Check-in kiosks (6) are at the bus station. Lockers are at both gates; ticket booths only at the SE gate.

## 5. Walking network (geojson analysis)
- **Surface types** (count, area):
  - alee 18 (51.9k m²), piațetă 13 (36.2k), beton 12 (24.7k), terasă 33 (8.4k), nisip 2 (5.1k): walkable hard surface.
  - iarbă 80 (106.5k m²): walkable lawn and park, a soft network (planets park).
  - sine 1 (9.5k m²): the railway, a barrier.
  - The background is not a surface. There is no site boundary polygon, and no node/edge graph in the bundle.
- **Connectivity:** I rasterised the walkable surfaces at 0.5 m, with 1 m gap bridging and buildings removed (except the Arena and Beer Garden perimeters). The result is **one main component of 111,600 m²**, plus about 44 slivers under 15 m².
- **Gates and buildings:**
  - Both gates, all stages, the WCs, the help desk and Medical are on the main network.
  - Cort Medical, Hype Play, the Lidl store and the Roller Rink have no hard surface within 10 m. Their entrances need connectors.
- **Outside the park:**
  - Alee strips surf-162 to 166 ("drumul original de acces…") form a path net along the parking edges (nib-402 Parking 1, nib-403 Parking 2) and the bus stop (nib-401).
  - surf-162 crosses the railway at the level crossing into the NW corner. This matches the poster.
- **Gaps:**
  - (a) **Camping nib-351** (north, across the field) has no path.
  - (b) **Gara Costinești** (SW on the poster) is absent, with no route.
  - (c) There is no link from the SE gate to Str. Henri Coandă or Costinești town, and no link to the beach.
  - (d) There is no heliport feature.
  - (e) Parking polygons are only edged by paths, with no interior aisles.
  - (f) There is no DN39 connection.
  - (g) The east spur near Central Stage and the sand strips (surf-092, surf-095) end at the park edge.
- For routing, use hard surfaces as primary and grass as secondary (higher cost). Add manual edges for camping → NW gate (beach-please.ro says about 200 m), station → SE or NW gate, and SE gate → town.

## 6. Legend-to-data table (all markers)
| Grp | Key | Legend label | Poster px | entity public_id | building | Status | Notes |
|---|---|---|---|---|---|---|---|
| food | 1 | AMERICAN ICE CREAM | 2124,753 | american-ice-cream | nib-219 American Ice Cream | matched |  |
| food | 1 | AMERICAN ICE CREAM | 3022,928 | american-ice-cream-2 | nib-265 American Ice Cream | matched |  |
| food | 2 | EAT HERE DONUTS | 2152,753 | eat-here-donuts | nib-220 Eat Here Donuts | matched |  |
| food | 2 | EAT HERE DONUTS | 3090,1047 | eat-here-donuts-2 | nib-276 Eat Here Donuts | matched |  |
| food | 3 | FAMOUS WAFFLES | 2180,742 | famous-waffles | nib-221 Famous Waffles | matched |  |
| food | 3 | FAMOUS WAFFLES | 2845,828 | famous-waffles-2 | nib-254 Famous Waffles | matched |  |
| food | 4 | PIZZA VIBE | 2352,610 | pizza-vibe | nib-179 Pizza Vibe | matched |  |
| food | 5 | NIKOS GREEK TAVERNA | 2395,610 | nikos | nib-180 Nikos | matched |  |
| food | 6 | BURGR FACTORY | 2445,610 | burgr-factory | nib-181 Burgr Factory | matched |  |
| food | 7 | AUGUST RUMENIT | 2546,610 | august-rumenit | nib-182 August Rumenit | matched |  |
| food | 8 | SPLENDID CHICKEN | 2592,610 | splendid-chicken | nib-074 Splendid Chicken | matched |  |
| food | 9 | CARTOFISSERIE | 2641,610 | cartofisserie | nib-183 Cartofisserie | matched |  |
| food | 9 | CARTOFISSERIE | 1700,638 | cartofisserie-2 | nib-164 Cartofisserie | matched |  |
| food | 10 | LA MICI | 2690,610 | la-mici | nib-184 La Mici | matched |  |
| food | 11 | TREEVI & BAO HOUSE | 2753,610 | treevi-bao-house | nib-185 Treevi/Bao House | matched |  |
| food | 12 | THE FOOD STORY | 2808,610 | the-food-story | nib-186 The Food Story | matched |  |
| food | 13 | SEA YOU NOODLES | 2857,610 | sea-you-noodles | nib-187 Sea You Noodles | matched |  |
| food | 14 | DOMINOS | 2386,752 | domino-s | nib-222 Domino's | matched |  |
| food | 15 | TRENTA PIZZA | 2527,734 | trenta-pizza | nib-062 Trenta Pizza | matched |  |
| food | 16 | SHAORMERIA BANEASA | 2591,747 | shaormeria-baneasa | nib-212 Shaormeria Baneasa | matched |  |
| food | 17 | PIZZA MAFIA | 2409,891 | pizza-mafia | nib-041 Pizza Mafia | matched | Two stands: nib-041 Pizza Mafia (promenade) and nib-166 building named "BBQ Mafia" (entity pizza-burger-mafia, Beer Garden). Music spot "17" is the same nib-041 marker. |
| food | 17 | PIZZA MAFIA | 1700,690 | pizza-burger-mafia | nib-166 BBQ Mafia | matched | Two stands: nib-041 Pizza Mafia (promenade) and nib-166 building named "BBQ Mafia" (entity pizza-burger-mafia, Beer Garden). Music spot "17" is the same nib-041 marker. |
| food | 18 | BURGERINI | 2668,848 | burgerini | nib-251 Burgerini | matched |  |
| food | 19 | DABO | 2700,839 | dabo | nib-252 Dabo | matched |  |
| food | 20 | KFC | 2738,865 | kfc | nib-284 KFC | matched |  |
| food | 21 | TACO BELL | 2800,856 | taco-bell | nib-285 Taco Bell | matched |  |
| food | 22 | CANNOLERIA | 2887,820 | cannoleria | nib-258 Cannoleria | matched |  |
| food | 23 | MACARONI | 2912,839 | macaroni | nib-259 Macaroni | matched |  |
| food | 24 | REINA | 2952,846 | reina | nib-261 Reina | matched |  |
| food | 25 | BULEVARD DONER | 2962,885 | bulevard-doner | nib-263 Bulevard Doner | matched |  |
| food | 26 | TEXAS BBQ | 2996,892 | texas-bbq | nib-264 Texas BBQ | matched |  |
| food | 27 | MEAT INC | 3035,965 | meat-inc | nib-269 Meat Inc | matched |  |
| food | 28 | PANADRINO | 3057,985 | panadrino | nib-270 Panadrino | matched |  |
| food | 29 | VAFE OBRAZNICE | 2997,1015 | vafe-obraznice | nib-271 Vafe Obraznice | matched |  |
| food | 30 | PURE VIBE | 3025,1009 | pure-vibe | nib-272 Pure Vibe | matched |  |
| food | 31 | POKKA CHURROS | 3080,1010 | pokka | nib-275 Pokka | matched | Legend "POKKA CHURROS"; entity pokka. |
| food | 32 | BUZZ OVER | 3037,1093 | buzz-over | nib-278 Buzz Over | matched |  |
| food | 33 | RUBY | 3037,1118 | ruby | nib-279 Ruby | matched |  |
| food | 34 | KRANZ | 3058,1075 | kranz | nib-277 Kranz | matched |  |
| food | 35 | LOTTO | 3090,1112 | lotto | nib-282 Lotto | matched |  |
| food | 36 | DOOZ | 3068,1173 | dooz | nib-080 Dooz | matched |  |
| food | 37 | VITIUM BURGERS | 3005,1180 | vitium-burgers | nib-290 Vitium Burgers | matched |  |
| food | 38 | BOUTIQUE SWEET | 2970,1200 | boutique-sweet | nib-289 Boutique Sweets | matched |  |
| food | 39 | LA BALCI | 2980,1227 | seray-shaorma | nib-291 La Bâlci | matched | Entity public_id "seray-shaorma" named La Bâlci. |
| food | 40 | GALACTIC POPCORN | 2056,620 | safir-popcorn | nib-161 Galactic Popcorn | matched | Entity public_id "safir-popcorn" named Galactic Popcorn. |
| food | 41 | JAPANOS | 2542,988 | japanos | nib-085 Japanos | matched |  |
| food | 42 | GOLD BAKLAVA | 2556,1011 | gold-baklava | nib-226 Gold Baklava | matched |  |
| food | 43 | SOMBRERO | 2583,996 | sombrero | nib-227 Sombrero | matched |  |
| food | 44 | IKARIA | 2720,998 | ikaria | nib-027 Ikaria | matched |  |
| food | 45 | LE JAMBON | 2749,998 | - | nib-307 Le Jambon | building_only | Building nib-307 "Le Jambon" exists but has no entity (no entity_public_id). |
| food | 46 | TRANSALPINA | 2773,998 | transalpina | nib-308 Transalpina | matched |  |
| food | 47 | KRUST | 2798,1010 | krust | nib-026 Krust | matched |  |
| food | 48 | PLESCAVITA | 1741,622 | plescavita | nib-163 Republica Pljeskavica | matched |  |
| food | 49 | 5 TO GO | 2508,994 | 5-to-go | nib-029 5 to Go | matched | Poster shows THREE "49" markers; data has two 5 to Go stands. Third marker (poster ~2623,854) sits on nib-046 Altos building area: not in data. |
| food | 49 | 5 TO GO | 2864,827 | 5-to-go-2 | nib-256 5 to Go | matched | Poster shows THREE "49" markers; data has two 5 to Go stands. Third marker (poster ~2623,854) sits on nib-046 Altos building area: not in data. |
| food | 49 | 5 TO GO | 2623,854 | - | - | not_in_data | Poster shows THREE "49" markers; data has two 5 to Go stands. Third marker (poster ~2623,854) sits on nib-046 Altos building area: not in data. |
| food | 50 | PICK UP COFFEE | 2997,1043 | pick-up-coffee | nib-273 Pick Up Coffee | matched |  |
| food | 51 | TANZ | 2806,896 | tanz-coffee | nib-244 Tanz Coffee | matched |  |
| food | 52 | KAF | 2277,758 | kaf | nib-059 KAF | matched |  |
| food | 53 | DAIANA DINES | 2839,836 | miniaturi | nib-255 Daiana Dines | matched | Entity public_id "miniaturi" named Daiana Dines; README notes its description is of a miniatures exhibit. |
| food | 54 | BOOK ZONE + CAFENEA | 2522,785 | book-zone-plus-cafenea | nib-211 Book Zone | matched |  |
| food | 55 | DOMENIILE OSTROV | 2587,965 | domeniile-ostrov | nib-235 Domeniile Ostrov | matched |  |
| food | 56 | ALTOS BAR | 2625,885 | nuba-2 | nib-046 Altos | matched | Entity public_id "nuba-2" (Altos Bar) - id is a legacy name. |
| fashion | 1 | PORC | 2432,761 | porc | nib-224 PORC | matched | PORC entity category is food in data; poster lists it under Fashion Street. |
| fashion | 2 | BOGAS | 2340,897 | bogas | nib-283 Bogas | matched |  |
| fashion | 3 | NEOVISTA | 2876,864 | neovista | nib-260 Neovista | matched |  |
| fashion | 4 | MADE BY SOCIETY | 3100,1182 | mae-by-society | nib-016 Made by Society | matched |  |
| fashion | 5 | NORIEL | 3272,1212 | noriel | nib-079 Noriel | matched |  |
| fashion | 6 | YOUNG RICH WHITE | 2531,960 | yrw | nib-228 YRW | matched |  |
| fashion | 7 | ICE CONCEPT | 2559,960 | ice-concept | nib-229 ICE Concept | matched |  |
| fashion | 8 | EAU DUBAI | 2610,958 | eau-dubai | nib-230 Eau Dubai | matched |  |
| fashion | 9 | FLASH ART | 2628,958 | - | nib-231 Flash Art | building_only | building nib-231 is linked to entity secret-fashion-society (wrong); DATA BUG: building nib-231 is named "Flash Art" but is linked to entity secret-fashion-society. No Flash Art entity except dummy ent-flash-art-nibiru. |
| fashion | 10 | SECRET FASHION SOCIETY | 2647,958 | secret-fashion-society | nib-232 Secret Fashion Society | matched_with_issues | entity does not link to this building (links ['nib-231']); building links to entity secret-fashion-society-2; DATA BUG: building nib-232 named "Secret Fashion Society" is linked to entity secret-fashion-society-2 (named "Signature by G"). Correct link per poster: secret-fashion-society -> nib-232. |
| fashion | 11 | SIGNATURE BY G | 2668,958 | secret-fashion-society-2 | nib-030 Signature by G | matched_with_issues | entity does not link to this building (links ['nib-232']); building links to entity None; DATA BUG: building nib-030 "Signature by G" has no entity link; entity secret-fashion-society-2 ("Signature by G") points at nib-232 instead. |
| fashion | 12 | MODISH | 2691,970 | ent-dubai-modish | nib-233 Modish | matched | Two Modish entities: ent-dubai-modish (linked, nib-233) and modish (no geometry, same coords). |
| fashion | 13 | LAINER | 2705,950 | lainer | nib-236 Lainer | matched |  |
| fashion | 14 | FDA | 2715,972 | fda | nib-237 FDA | matched |  |
| fashion | 15 | PARTY SHOP | 2731,950 | party-shop | nib-234 Party Shop | matched |  |
| fashion | 16 | URBAN BRANDS | 2750,949 | urban-brands | nib-238 Urban Braids | matched | Legend URBAN BRANDS; data name "Urban Braids" (entity urban-brands). |
| fashion | 17 | MAWS SHOP | 2761,972 | maws-shop | nib-239 Maws Shop | matched |  |
| fashion | 18 | WAVES | 2813,967 | - | nib-241 Waves | building_only | Building nib-241 "Waves" has no entity. |
| fashion | 19 | GIRL CODE | 2838,967 | girl-code | nib-242 Girl Code | matched |  |
| fashion | 20 | HAMZA | 2835,896 | hamza | nib-243 Hamza | matched |  |
| fashion | 21 | MINISO | 2760,901 | kamalion | nib-246 Kamalion | matched_with_issues | poster label MINISO vs data name Kamalion; Poster says MINISO, data has building nib-246 + entity "kamalion" at that slot. Name conflict: unresolved. |
| fashion | 22 | DAHLIA | 2737,901 | dahlia | nib-247 Florăria Dahlia | matched |  |
| fashion | 23 | ART AREA | 2712,901 | art-area | nib-091 Art Area | matched |  |
| fashion | 24 | SOUTHSIDE | 2691,891 | southside | nib-037 Southside | matched |  |
| fashion | 25 | BARNER | 2669,901 | barner | nib-248 Barner | matched |  |
| fashion | 26 | GRIM | 2658,921 | grm | nib-249 GRM | matched | Two Grim entities: grm (linked nib-249, building named GRM) and grim (no geometry, same coords). |
| fashion | 27 | MINISO | 2782,901 | - | nib-406 Miniso | building_only | Building nib-406 "Miniso" has no entity and no class/height. |
| experience | A | NIBIRU ARENA | 2585,1625 | nibiru-arena | nib-155 Nibiru Arena | matched | Area/venue. Also entity "beach-please-hub" is named "Nibiru Arena" with coords 44.05549,28.63298 (~10 km north): wrong. |
| experience | B | NIBIRU CENTRAL STAGE | 3108,705 | center-stage | nib-350 Center Stage | matched | Building nib-350 "Center Stage". |
| experience | C | BERARIA NIBIRU by URSUS | 1773,730 | beer-garden | nib-162 Beer Garden | matched |  |
| experience | D | THE FOOL STAND-UP COMEDY | 2940,1302 | the-fool | nib-075 The Fool | matched |  |
| experience | E | HYPE PLAY | 3035,1405 | hype-play | nib-002 Hype Play | matched_with_issues | entity point 15.6 m from building centroid; Entity hype-play point 16 m from building nib-002 centroid. locations.json has Cluj coordinates for Hype Play (bug). |
| experience | F | PARC DE DISTRACTII | 2070,550 | pista-cu-masinute | nib-157 Parc de distracții | matched | Area marker. nib-157 building is named "Parc de distracții" but linked to entity pista-cu-masinute. Rides nearby: nib-318 Pendul, nib-319 Fly Tower, nib-320 Enterprise, nib-160 Rebound Island, nib-204..210 games. |
| experience | G | MUZEUL PLANETELOR | 2238,1350 | muzeul-planetelor | - | entity_only | Area marker: Muzeul Planetelor is the planets park (grass surfaces, SW). Entity muzeul-planetelor has no geometry; its point (43.9646,28.6417) differs from the poster marker estimate. |
| experience | H | ROATA PANORAMICA | 2010,893 | ferris-wheel | nib-006 Ferris Wheel | matched | Building nib-006 named "Ferris Wheel"; entity ferris-wheel "Roata Panoramică". |
| experience | I | NIBIRU SPACE THEATRE | 2870,1075 | space-theater | nib-405 Nibiru Space Theater | matched_with_issues | entity point 16.8 m from building centroid; Entity space-theater point 17 m from building nib-405 centroid; nib-405 has no class/height. |
| experience | J | TIROLIANA LIDL | 2368,1168 | - | - | not_in_data | Zipline (two lines drawn on poster: Lidl Tower #2 nib-005 <-> Lidl Tower #1 nib-003, and a second line near Central Stage/Lidl store). No zipline entity; towers are lidl/lidl-tower entities. |
| experience | K | INTERNET CAFE: ARYO GAMING / NO NAME LOUNGE | 3035,1045 | aryo-gaming | nib-274 Aryo Gaming | matched |  |
| experience | L | EXPO REPTILE | 1977,1100 | - | - | not_in_data | Expo Reptile: not in data. Poster marker in the planets park next to BT/Bus area. |
| experience | M | SOUNDWAVES TATTOO | 3102,1085 | sound-waves | nib-280 Sound Waves | matched |  |
| experience | N | CODITE AFRO by NAZRA | 2787,975 | codite-nazra | nib-240 Codite Afro by Nazra | matched |  |
| experience | O | TEREN DE BASKET by BT | 2312,823 | basketball-court | nib-145 Basketball Court | matched | Legend court = nib-145 Basketball Court. Separate entities basketball/basketball-2 (nib-204/210) are fairground games, not the court. |
| experience | P | TERENURI DE PADEL by LIDL | 2415,829 | padel-court | nib-146 Padel Court | matched | Two padel courts nib-146, nib-147 (padel-court, padel-court-2). |
| experience | P | TERENURI DE PADEL by LIDL | 2415,829 | padel-court-2 | nib-147 Padel Court | matched | Two padel courts nib-146, nib-147 (padel-court, padel-court-2). |
| experience | Q | ROLLER RINK by ENERGY GAMES | 1747,1013 | energy-games-roller-rink | nib-140 Energy Games Roller Rink | matched |  |
| experience | R | ECLIPSE MUSIC SPOT | 2643,906 | eclipse-music | - | entity_only | Entity eclipse-music has no geometry. Poster marker beside nib-046 Altos. |
| experience | S | DOMENIILE MITROI | 2250,618 | domeniile-mitroi | nib-122 Domeniile Mitroi | matched |  |
| experience | T | THE BUS | 2098,1010 | the-bus | nib-149 BAR 07 | matched_with_issues | entity point 20.0 m from building centroid; Entity the-bus linked to nib-149, whose building name is "BAR 07"; entity point 20 m from centroid. |
| experience | V | PIATETA NIBIRU | 2802,1128 | - | - | not_in_data | Piațeta Nibiru: no entity/building; it is the open plaza with the half-dome stage beside Space Theatre (surface surf-071 beton / Mina Square nib-004 area). |
| experience | 17 | PIZZA MAFIA (music spot) | 2409,891 | pizza-mafia | nib-041 Pizza Mafia | matched |  |
| partner | A | URSUS COOLER | 2232,763 | ursus-cooler | nib-142 Ursus Cooler | matched |  |
| partner | B | URSUS SPORTS BAR | 2347,763 | ursus-sport-bar | nib-144 BAR 06 | matched |  |
| partner | C | URSUS REMIX | 3271,1043 | ursus-remix | nib-152 Ursus Remix | matched |  |
| partner | D | LIDL | 2147,980 | lidl | nib-005 LIDL Tower #2 | matched | Partner LIDL marker sits on the zipline tower; entity "lidl" is named "LIDL Tower #2" (nib-005). |
| partner | E | MAGAZIN LIDL | 3340,862 | lidl-2 | nib-053 LIDL | matched | Magazin Lidl = Lidl store: entity lidl-2 / nib-053. |
| partner | F | COCA COLA | 1843,977 | - | - | not_in_data | Coca Cola: not in data. |
| partner | G | GLO HILO JOIN THE CIRCLE | 2402,1508 | house-of-glo | nib-011 House of Glo | matched | House of Glo nib-011. |
| partner | H | BT | 1993,1003 | bt | nib-148 BT | matched |  |
| partner | J | EMAG | 2005,797 | emag | nib-310 Emag | matched |  |
| partner | K | ESSENCE | 1988,838 | essence | nib-309 Essence | matched |  |
| partner | L | SPRITE | 2040,828 | sprite | nib-311 Sprite | matched |  |
| partner | M | BUMP APP | 2070,857 | bump | nib-312 Bump | matched |  |
| partner | N | TAKIS | 2081,893 | takis | nib-314 Takis | matched |  |
| partner | O | BUMBU | 2153,902 | bumbu | nib-316 Bumbu | matched |  |
| partner | P | OPPO | 2206,905 | oppo | nib-317 Oppo | matched |  |
| partner | Q | VELO | 2169,793 | velo | nib-141 Velo | matched |  |
| partner | R | HEAD & SHOULDERS + OLD SPICE | 2218,820 | pandg | nib-143 Head&Shoulders + Old Spice | matched | Entity pandg. |
| partner | S | JAGERMEISTER | 2412,1135 | jagermeister | nib-193 Jagermeister | matched |  |
| partner | T | STAY FIT | 2427,1182 | hama | nib-192 StayFit | matched | Stay Fit: entity public_id "hama" (name Stay Fit), building nib-192 "StayFit". |
| partner | U | RED BULL | 2069,775 | - | nib-304 B10 · Redbull | building_only | Three Red Bull markers: nib-304 "B10 · Redbull" (no entity), nib-191 red-bull, nib-153 redbull. |
| partner | U | RED BULL | 2420,1280 | red-bull | nib-191 Red Bull | matched | Three Red Bull markers: nib-304 "B10 · Redbull" (no entity), nib-191 red-bull, nib-153 redbull. |
| partner | U | RED BULL | 3271,1140 | redbull | nib-153 RedBull | matched | Three Red Bull markers: nib-304 "B10 · Redbull" (no entity), nib-191 red-bull, nib-153 redbull. |
| partner | V | KENT | 2847,1190 | - | nib-404 Kent | building_only | Kent: building nib-404 (no entity, no class/height). |
| partner | Y | PROMOTORS | 2923,882 | - | - | not_in_data | Promotors: not in data. |
| partner | I(unlegended) | (magenta 'I' on map, no legend entry) | 1855,905 | - | - | not_in_data | Magenta "I" on poster with no legend entry: unknown partner. |
| partner | W(unlegended) | (magenta 'W' on map, no legend entry) | 1858,1052 | - | - | not_in_data | Magenta "W" on poster with no legend entry: unknown partner. |
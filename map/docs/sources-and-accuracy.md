# Sources and accuracy

This page covers how accurate every position on the map is, where each one comes from, and what we found while checking. It was last checked on 2026-12-12.

The full research reports are in [`research/`](research/):
- [`geo-validation.md`](research/geo-validation.md): NIBIRU geometry vs OpenStreetMap and satellite imagery.
- [`nibiru-2026.md`](research/nibiru-2026.md) and [`nibiru-2026-web-facts.md`](research/nibiru-2026-web-facts.md): the official map, a legend audit, and 2026 facts.
- [`beach-please-2026.md`](research/beach-please-2026.md): the Beach, Please! 2026 layout, with cited sources and verdicts on older claims.
- [`nibiru-2026-operations.md`](research/nibiru-2026-operations.md) and [`beach-please-2026-operations.md`](research/beach-please-2026-operations.md): tickets, hours, capacities, the BP 2026 timetable and attendance.

## TL;DR

| Layer | Source | Accuracy |
|---|---|---|
| NIBIRU buildings, paths, lawns, plazas (749 features) | NIBIRU's own map geometry, from the nibiru.net/en/map bundle. It is identical to the live site on 2026-12-12. | **About 3 m** in absolute position, with no rotation (under 0.6°) and no scale error. |
| Place names | The official map's own label table, compiled into its bundle (`map/tools/bundle_extract.py`). All **182** stands it lists are on our map, and so is every other named building. | Exact names as shown on nibiru.net/harta |
| Places linked to a building | The building's footprint centroid | Same as above |
| Places from OMNIS pins only (no building) | OMNIS lat/lng | About 15 m (we stored `err_m: 15`) |
| NIBIRU facilities shown only on the official poster (ATMs, lockers, check-in, extra first-aid) | Poster legend, local fit to the nearest stands | 6 m inside the park (leave-one-out p90). Outside the park it is rough (`err_m: 40`). |
| Surroundings (roads, rail, coast, town, parking, camping) | OpenStreetMap, snapshot 2026-12-12 | OSM quality, a few metres |
| Beach, Please! 2026 structures (Main Stage, catwalk, gates, poster facilities) | The BP 2026 site poster (its provenance is untraced; we treat it as official on the organiser's word), georeferenced onto NIBIRU geometry | **About 10 m** (leave-one-out RMS 9.5 m). Every point carries its own `err_m`. |
| BP VIP platform | NIBIRU geometry `surf-126`, confirmed by the poster | The traced poster outline lands **2.4 m** from it |
| Site fence and the two outer gates | OpenStreetMap way 1366545872, mapped on site 2026-07-28 and edited 2026-08-21 | OSM survey quality, a few metres |
| Arena and Beer Garden walls | The official map's `perimeter` models | Same as the NIBIRU geometry |
| Entrances of stands (`entry`) | The official map's facing tables, checked against the geometry | The side is right for 57 of 59 checked stands; the point is the middle of that side |

Every place in `map/data/built/*.json` has a `src`:
- `nibiru-geojson`: NIBIRU's geometry.
- `nibiru-entity`: an OMNIS pin.
- `poster-fit`: read off a poster. These always carry `err_m`.
- `osm`: an OpenStreetMap footprint (the festival car parks).
- `nibiru-sketch`: only NIBIRU's hand-drawn position is known (the NIBIRU Bus Stop, `err_m: 150`; Beach, Please! uses its own poster's bus station instead).
- `inferred`: rebuilt from an older source onto 2026 geometry (the BP Golden Circle, from 2025). Always flagged `inferred: true`, with `err_m`.

The map's **Accuracy** layer draws that error as a ring around each place.

## How we know the NIBIRU geometry is in the right place

We compared it with OpenStreetMap, whose data was current to 2026-12-12T12:42Z:
- **Railway:** the geometry's rail strip and the OSM main line differ by 0.59° over 1.6 km. The strip's centre sits 1.7 m from the OSM track.
- **Footpaths:** OSM has the 2026 NIBIRU pedestrian network (21 ways). Without any adjustment, the median distance to the geometry's path polygons is 0 m. The best rigid fit improves things by only about 0.1 m, so there is no systematic offset to correct.
- **Satellite imagery:** Esri imagery from 2025-04-16 shows the site under construction. The graded promenade arc, the loop road, the rail corridor and the container yard all line up within a few metres. Most 2026 buildings aren't in the image yet, so they can't be checked this way.

**Verdict:** use the geometry as it is, with no shift.

## Things the posters get wrong (and the map does not)

- **The park does not touch the sea.** Its nearest point is **170 m** from the coastline, with Str. Emil Costinescu and a row of houses in between. Both posters squeeze that gap away.
- **Parking.** NIBIRU's own geometry has hand-drawn parking and bus polygons (`nib-401/402/403`, noted "adaugat vizual v143", i.e. added by hand). They are **200–650 m** from the real NIBIRU car parks, which OSM maps (ways 1300278466 and 1300278467) and which match marked lots in the imagery. The map uses OSM's. The hand-drawn polygons are flagged `sketch` and not drawn.
- **There is no heliport near the site.** Both posters draw one. The nearest helipads in OSM are at Tuzla airport, about 3 km away.
- **DN39 is about 2.7 km west.** The posters draw it next to the car park.
- **Orientation.** The real railway runs about 22–24° east of north.
  - The **NIBIRU poster is rotated** so the railway runs straight down the page.
  - The **Beach, Please! poster is roughly north-up**: its railway sits within a few degrees of the real one.
  - Neither poster has a uniform scale. Never place either one with a single overall transform.

## NIBIRU data fixes (legend audit)

We matched all 127 entries in the official poster legend against our data:
- 109 matched cleanly and 6 matched with issues.
- 5 exist only as a building, 2 only as an entity, and 7 are not in the data at all.

What `map/tools/build.py` corrects:
- **Three fashion stands were linked one building off in OMNIS.** Secret Fashion Society now points to `nib-232`, and Signature by G (`secret-fashion-society-2`) to `nib-030`. `nib-231` is Flash Art, which has no entity.
- **`beach-please-hub`** is named "Nibiru Arena" but its pin is **10 km** from the site, so it is dropped.
- **Pin vs building.** `space-theater` and `the-bus` OMNIS pins sit 17–20 m from their buildings. The building is used.
- **OMNIS agent twins.** Agent entities that duplicate a real stand are dropped, and so are `is_dummy` entries.
- **Legend labels.** Places get the official legend label (letter or number) where the poster names them.
- **Placeholder pins.** OMNIS `ent-*` records with no building sit on a placeholder grid, so their coordinates mean nothing. They are dropped (e.g. `ent-texas-bbq`; Texas BBQ itself is on the map through its building).
- **Generic or duplicate entities dropped:** `poarta-acces` (a generic pin; the real gates are `nib-156` and `nib-008`), `modish` (a duplicate of `ent-dubai-modish`, which is on `nib-233`), `grim` (a duplicate of `grm`), and `hub-nibiru-selly` (a person, not a place).
- **"Buzz Over"** is filed under health in OMNIS but is a shop, not first aid.
- **Pins inside buildings.** An unlinked pin inside an unlinked building adopts that building, e.g. "Scena" becomes `nib-189` "Scena 02".
- **English display names** for facilities: Poarta Acces N → Entrance N, Cort Medical → Medical tent, WC → Toilets, MAI → Police (MAI), Receptie → Reception.

### The official map's own labels (nibiru.net/harta)

The official map does **not** label buildings from the OMNIS entity API. It labels them from tables compiled into its JS bundle, which `map/tools/bundle_extract.py` writes to `map/data/src/nibiru-bundle-labels.json`. The tables are:
- 177 building labels with name, description and category;
- 5 facility names (2 gates, 2 WC, the medical tent);
- the category of each building;
- building → OMNIS id links;
- search aliases;
- two 3D models that are **not** in `venue-geometry.geojson`.

The bundle uses exactly our projection (origin 43.964672 N, 28.643956 E, 111320 m/deg). The copy in `nibiru-data/raw/map-bundle.js` is the same size as the live chunk on 2026-12-12.

What this changed:
- **Every one of the 182 stands** in the official "Explorează" list is now on the map, and a test enforces it (`test_every_official_label_is_a_place`).
  - Before this we were missing **Modish**: its agent record was skipped as a "twin" of a record we had dropped. That is fixed.
  - We were also missing the two models below and the parking/bus labels.
- **Official names win.** Where OMNIS and the official map disagree, we show the official label and keep the OMNIS name as `aka`, so search still finds it:

  | Building | Official map | OMNIS |
  |---|---|---|
  | `nib-144` | BAR 06 | Ursus Sports Bar |
  | `nib-166` | BBQ Mafia | Pizza Mafia |
  | `nib-157` | Parc de distracții (alias VMax) | Pista cu mașinute |
  | `nib-009` | VIP Zone | Ultra VIP |

- **Two bundle-only 3D models** are added as footprints, with the box size, position and rotation taken from the bundle:
  - `nib-407` **Trenuleț**, the park train: 15.5 × 3.4 × 3.4 m, rotated 40°;
  - `nib-planet` **Muzeul Planetelor**: 16 × 16 × 12 m.
- **Upper tiers.** 21 buildings have a `stack` (a P+1 block with its own footprint). They are kept as `tiers` and drawn in 2D and 3D.
- **Staff buildings** (Backstage 01–03, Tehnic 01–11, Depozitare, Birou) are labelled as "Staff only" places. Every named building now has a label, and a test enforces this too (`test_every_named_building_is_labelled`).
- **Parking 1 / Parking 2 / Bus Stop.** The official map lists these, but its polygons are hand-drawn (see above).
  - The two parking labels go on the real OSM "Parcare NIBIRU" lots. Which lot is "1" and which is "2" is inferred by minimum total distance to the sketches.
  - The Bus Stop stays at the sketch position with `err_m: 150` and the source shown as "hand-drawn" in the place card. We have no verified stop location yet; Overpass was refusing queries when this was built.

What is still unknown or missing:
- No water points are drawn on either poster.
- The "I" and "W" letters on the NIBIRU poster have no legend entry.
- The live NIBIRU site now shows the 2027 season. There is no newer geometry than ours (checked: same bundle and the same `harta-oficiala-2026-v2.webp`).

## Fan-facing names and text (2026-12-13)

- **One place per cluster.** The posters draw some facilities as several icons: NIBIRU's check-in row (6), lockers in banks of 3 and 2, the Ursus Beer Garden bar as 5 counters, 2 ticket booths 6 m apart. Each is now one place with a `count`. The ids they replace are listed in `merged` and in `place-id-changes-2026-12-13.json`.
- **The Arena is one stage pin.** The official map labels the Arena (`nib-155`, "Nibiru Arena") and its stage (`nib-189`, "Scena 02") separately, which gave two overlapping stage pins. `scena` is merged into `nibiru-arena`, which takes the stage's crowd point; "Scena 02" stays in `aka`. Beach, Please! keeps its own `bp-arena-stage` ("NIBIRU Arena"): S2 names it as one of BP's three 2026 stages.
- **No two places share a name.** Repeats get the nearest landmark, a side, or a number for side-by-side courts (`data-format.md`, "Fan names").
- **One base name per kind.** NIBIRU has 5 separate first-aid points (the medical tent, the Medical building and 3 poster-only icons, one a medical caravan), 3 separate toilet places and 3 separate Red Bull stands. None is within 40 m of another of its kind, so none is merged. They were named "Medical", "Medical tent", "First aid" and "B10 · Redbull"; now each is "First aid · …", "Toilets · …" or "Red Bull · …" with its area, and the old label stays in `aka`.
- **Water points.** No NIBIRU source (entities, the official map's labels, the poster legend) has a drinking-water point, so there is no `water` place in either edition. It is listed in `ops.unknown` for both.
- **Police (MAI).** The official-label pass had set NIBIRU's two police points back to "MAI". The display name now wins, and "MAI" stays in `aka`.
- **English descriptions.** NIBIRU's CMS text is Romanian without diacritics. It is translated into plain English (`map/data/src/desc-en.json`), with diacritics on Romanian names. While translating we found five OMNIS texts that describe a different place: "Altos" carries Nuba's text, "Daiana Dines" a miniatures exhibition, "Florăria Dahlia" a boutique, "Stay Fit" Hama gadgets, and "Signature by G" repeats Secret Fashion Society. Those five now show no description. 66 places have no description in the source.
- **Not fan destinations.** The poster's "Promotors" point (the promoters' station) is dropped. Staff buildings (Tehnic, Backstage, Depozitare, Birou) are in `staffPlaces`, not `places`.
- **Unplaced vendors.** Ten real OMNIS vendors sit on a placeholder grid with no building (Burgers Mafia, Little New York, Pizza Bonita, Treevi Pizza, Amid Kebap, Bossman, Krantz, Churros by Pokka, Texas Bar B Q, Troll Escape Rooms; Shaormeria Băneasă, named in the 13 Dec audit, is placed). They are not drawn, and are listed in `unplaced` so search can say "location not published".

## Beach, Please! 2026: what is sourced and what is inferred

The press confirms (citations in [`research/beach-please-2026.md`](research/beach-please-2026.md)):
- **Three stages:** Main Stage, The Essence Stage and NIBIRU Arena.
- **Size and crowds:** the site is about 21 ha. The peak was 155,000 people on Saturday 11 July. The festival used **the same land in 2025**.

The poster shows:
- **The Main Stage**, a temporary build on the "planets" lawn by the railway, facing north-north-east, with a catwalk to a round B-stage.
- **The VIP platform** beside it, with its own WC and 2 bars.
- **Two entrances**, both with Fast Lane: the main one by the railway crossing, and the south-east one by Str. Henri Coandă.
- **About 19 bars, 4 WC blocks and 3 medical points.**
- **The Museum of Planets spheres and the Berăria complex** are drawn as lawn, so the BP edition hides them.
- **The bus station** with parked buses by the railway, north-west of the site, and **a row of about 6 check-in points** next to it. The map places one `bp-bus-station` and one `bp-checkin` (`count: 6`) there, from the poster (about 13 m). The official BP bus page gives a festival bus station at 43.943937, 28.601967, 2–3 km south-west; that may be a different terminal, so it is not used.
- **NIBIRU's permanent attractions:** the funfair with the Ferris wheel, the basketball and padel courts, the Space Theatre dome, Hype Play and the zipline. The BP edition keeps these (`keep_places` in `bp-overlay.json`), without NIBIRU's descriptions.

**NIBIRU's tenants are not shown in Beach, Please!** NIBIRU's food stands, shops, cafés, sponsor stands and help desk are its 2026 tenants, and NIBIRU opened after Beach, Please! (S2; NIBIRU's season starts 16 July, BP ran 8–12 July). No source lists BP's vendors or where they stood, so the BP edition leaves out all 138 of them rather than guess. The stand buildings stay drawn, because the poster draws them. The research table's "48 food vendors / 27 fashion shops / 8 cafés" are NIBIRU legend counts, not BP 2026 figures.

Inferred (flagged `inferred: true`):
- **The Essence Stage** at the NIBIRU Center Stage structure. Three stages, three stage structures on the poster, but no source says so outright.

**Golden Circle (inferred, `err_m` about 21 m).** Its 2026 outline is not published. 2026 sources confirm only that it is in front of the stage and sold with Ultra VIP. The organiser says it is almost the same as in 2025, so the map rebuilds it from 2025 sources ([`research/beach-please-2025.md`](research/beach-please-2025.md)):
- **Arrangement, from 2025:** the official 2025 festival map and the 2025 promo render show a fenced pen in front of the stage, on **both sides of the catwalk** (the render shows its fence on the far side too). It reaches out to about the catwalk tip and is entered at the crowd-side corner of the VIP platform ("Golden Circle gate access").
- **Sizes, from 2026:** the 2026 stage, catwalk and VIP platform differ in size from 2025, so the 2025 drawings are not scaled.
  - The depth runs from the 2026 stage front to the catwalk tip: 35 m.
  - On the VIP side it reaches the platform's corner: 56 m from the catwalk. The far side is **assumed** to be as wide.
  - Total about 112 × 35 m, about 3,600 m².
- **Routing:** it is a `block` zone, closed to general admission. `bp-golden-circle-gate` is its entrance. The Main Stage `crowdX/crowdY` (where general admission heads) is the centre of the audience field **outside** the pen.
- **Not settled:** the exact width of the far side, and whether the pen is deeper there. The render suggests it may be.

2025 sources are used only where the 2026 layout plausibly stayed the same: the Main Stage lawn, the Golden Circle and the stage setup. The 2025 promenade and park interior are superseded by the 2026 geometry and are not used.

**Main Stage audience field.** It is NIBIRU's own lawn polygon in front of the stage (`surf-125`), cut at the stage front.
- Free standing room is about **15,400 m²**, after the stage, the VIP platform and the Golden Circle are blocked on top of it.
- The earlier field (7,219 m²) traced only the poster's light beams. The 2025 render and photos show the crowd filling the whole lawn.
- The lawns across the loop path (`surf-069`, `surf-070`, about 12,000 m²) are listed as `overflow`, not included.
- No 2026 source gives the crowd area. The often-quoted "120,000 in front of the stage" is a 2025 design figure.

**Camping access.** OSM maps no path from the camping to the Parcare gate, so by default every camper walks to the Faleza side: 1,710 m to the Parcare gate, 995 m to Faleza. The 2025 official map shows camping access converging on the railway-crossing gate. The map adds that link as `connector-camping-parcare`: 167 m from the camping's west end to the street outside the gate, with `status: "unverified"`, closed unless you ask for unverified features. With it, camping to the Parcare gate is 485 m. Separately, the unverified fence gap on the service road by Lidl (`osm-1539057623-6`) also shortens camping routes when opened; whether it is open to the public at night is unknown. Both decide the main exit bottleneck, so a 2026 photo or survey of the camping access and that gap would be worth a lot.

**Fixed:** NIBIRU's bundle-only Museum of Planets box (`nib-planet`) stood on the Main Stage lawn, inside the crowd. The BP poster draws lawn there, so the BP edition now hides it, along with the planet spheres.

Not published, so **not drawn** (also listed in `ops.unknown`):
- Water points. The press says free water from taps and hydration stations; neither poster draws one.
- Lockers. The BP poster draws no locker icon.
- Toilet capacity. The poster draws 4 WC icons for up to 155,000 people a day; real block counts are not published.
- Food and shop vendors (above).
- Golden Circle capacity and ticket count.
- Delay towers, the FOH (front-of-house) position, and stage capacities.
- The eMAG Genius gate's location.

### How the poster is georeferenced

1. **Matching points.** 15 landmarks appear clearly in both the poster and NIBIRU's geometry: the rail foot crossing, the hospital tent, the roller rink, WCs, the lawn roundabouts, the zipline tower, sports courts, the Center Stage, the Lidl store, and the Arena's stage and VIP boxes. They are listed in [`../data/src/bp-landmarks.json`](../data/src/bp-landmarks.json).
2. **Fit.** A moving-least-squares affine (each poster point gets its own Gaussian-weighted fit, σ = 250 poster px) copes with the poster being stretched unevenly.
3. **Error estimate.** Each landmark is predicted from the others (leave-one-out): **RMS 9.5 m**, from 0.5 m at the lawn roundabout to 18 m at the Center Stage. A point's `err_m` blends the nearby landmark errors and grows with distance from the nearest landmark.
4. **Snapping.** A poster facility icon within its error radius (at least 12 m) of a matching NIBIRU facility building snaps to that building (`src: nibiru-geojson`, `seen_on: bp-poster`). Otherwise it is kept as a `poster-fit` point.
5. **Independent check.** The VIP platform was traced from the poster but not used to build the fit. It lands 2.4 m from NIBIRU's own `surf-126` rectangle, so the map uses `surf-126`.
6. **Pairs left out**, with reasons, are listed under `excluded` in the landmarks file. For example, the poster's big funfair wheel is not the Ferris wheel `nib-006`.

## Claims from the earlier (Gemini) map that were removed

None of these have a source:
- the "104 m chevron" stage with 152 m wings;
- "4 delay towers";
- "2-story FOH", "8 trailers" and the "4.5 m moat";
- per-stage capacities;
- the "4,032 m²" Golden Circle;
- "5 gates";
- "6 fence sectors / 17 corridors";
- the "0.77 m RMS calibration".

These were wrong:
- The "23 m turnstile plaza" is a permanent NIBIRU dome.
- "Beach, Please! moved here starting in 2026": 2025 was on the same land.

Gemini's "BP poster is north-up" was roughly right, contrary to what we first assumed.

## Fences, gates and entrances

Routing needs to know where people **cannot** walk, not only where they can. `map/tools/access.py` adds this from two sources.

**The site fence (OpenStreetMap).** Way 1366545872 ("Nibiru", also "Beach Please") outlines the fenced venue. It was mapped on site on 2026-07-28 (changeset 186531116, aerial imagery) and refined on 2026-08-21 (changeset 187809512: Esri imagery, Strava heatmap, local knowledge). Two entrance nodes sit on it:
- **General Access Parcare** (node 12974139141), on the car-park side;
- **General Access Faleza** (node 12974139140), on the seafront side.

Both are `access=customers`. NIBIRU's own gate buildings (`nib-156`, `nib-008`) are 38–46 m further in, and the OSM footpaths lead from the outer gates to them. The fence is drawn as a barrier with these two gates open.

Three more OSM paths cross the fence without a mapped gate. They are kept **closed** (`status: "unverified"`): they may be staff or emergency gates. Ask for them explicitly (`include_unverified`) if you want to model those.

**The railway** is a barrier along its whole length. It can be crossed only at the two crossings OSM maps (node 14056681224, the foot crossing by the car park, and level crossing 2406320011).

**Walled areas inside the park.** The official map draws the NIBIRU Arena (`nib-155`) and the Beer Garden (`nib-162`) as walled outlines (`model: "perimeter"`). They are barriers.
- The Arena has 5 openings, where mapped OSM paths cross its wall.
- No path crosses the Beer Garden wall, so its official front side (face E) is opened instead and marked `inferred`.
- During Beach, Please! the Beer Garden is hidden (the poster draws it as lawn), so only the Arena wall remains.

**Station to gate.** With these rules the walk from Costinești station to the Parcare gate is **1,008 m** (927 m straight line), over the foot crossing.

**Stand entrances.** The official map knows which side each stand faces: face letters for 82 stands, facing vectors for 20, camera defaults for the stages. We checked each against the geometry by comparing how much walkable ground lies in front of the chosen side and the opposite one:
- **official face letters:** front more open in 44, back more open in 2;
- **official facing vectors:** front more open in 11, back in 0;
- **camera defaults:** weak, so used only for the two stages (`nib-189`, `nib-350`).

Stands with no official facing get their most open side (`inferred-path-side`). The entry is the middle of that side, 1.5 m out. Three NIBIRU poster facilities in fenced pockets were moved 4.7, 8.4 and 12.0 m to the nearest reachable cell; every move is recorded in `entry_moved_m`.

**Beach, Please! gate discrepancy.** The BP poster's main entrance (`bp-gate-west`, `err_m` 10 m), georeferenced, lands **54 m** from the OSM Parcare gate. The south-east entrance lands **127 m** from the OSM Faleza gate. Both pairs are kept: the poster gates as the festival's own Fast Lane entrances, and the OSM gates as the surveyed openings in the fence that routing uses. The gap is larger than the poster's error, so BP 2026 may have used gates further along the same fence. That can't be settled without a 2026 photo or survey of the BP entrances.

**Still unknown:** ticket checkpoint and bag-check positions inside the gates, the Golden Circle outline, ride throughput, and the bus stop (only the hand-drawn ±150 m position).

## Operations

`ops` in each edition carries what is published about how the site runs. Every value has a source in the research reports.
- **NIBIRU:** season 2026-07-16 to 2026-09-06. The promenade is ticketed: 25 RON online (a drinks voucher) or 35 RON at the gate, open 18:00–03:00. The Arena (capacity 30,000) and the Beer Garden are ticketed separately. Visitors: about 42,000 a day on average, 50,000 at peak.
- **Beach, Please! 2026 (8–12 July):** doors 16:00; 136 sets across the three stages. Only start times are published, so `end` is `null`; one set has no published stage. Attendance is given by day, peaking at 155,000 on Saturday.

## Licences

- **NIBIRU geometry and entities:** © NIBIRU / OMNIS, used as prototype data (`nibiru-data/README.md`).
- **Surroundings:** © OpenStreetMap contributors, ODbL 1.0.
- **Official posters** (`map/assets/`): © NIBIRU and Beach, Please!. Used only as local reference for the alignment check, never hotlinked.

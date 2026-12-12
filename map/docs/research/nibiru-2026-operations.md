# NIBIRU 2026 operations: access, capacity, hours, rides, accessibility, transport, flows

Researched 2026-12-12. Companion data file: [`map/data/src/nibiru-operations.json`](../../data/src/nibiru-operations.json).

This report adds to [`nibiru-2026.md`](nibiru-2026.md), [`nibiru-2026-web-facts.md`](nibiru-2026-web-facts.md) and [`../sources-and-accuracy.md`](../sources-and-accuracy.md), and does not repeat what they cover.

**Labels used below:**
- **confirmed 2026**: a source dated in the 2026 season, or a nibiru.net page that names 2026.
- **2027 rule (2026 likely same)**: nibiru.net now serves 2027 copy. The FAQ, the regulament (art. 3.3: "24 iunie – 5 septembrie 2027") and the bus page are 2027 pages.
- **unverified**: one weak source, or an inference.
- **not found**: we searched and nothing was published.

**How sources were read:**
- nibiru.net pages were downloaded on 2026-12-12. Their text was decoded from the Next.js RSC payload, which includes the full FAQ JSON (question/answer pairs with ids). That makes the quotes exact.
- Instagram, Facebook and TikTok were **not checked**: they sit behind a login wall for automated fetches.
- OpenStreetMap was queried live through Overpass on 2026-12-12.

---

## 1. Access and perimeter

### Entry model by area

| Area | Access | Detail | Label | Source |
|---|---|---|---|---|
| **Promenada (The Walk)** | Paid ticket, marketed as "free with a minimum drinks spend" | 25 RON online, which includes a 25 RON drinks voucher if bought before 00:00 of the visit day. 35 RON at the gate, access only. The regulament allows a price range of 25–100 RON, varying by day or time slot "în funcție de fluxul de Participanți/gradul de aglomerare". | 2026 prices confirmed (HotNews 2026-08-18, ProTV 2026-07-15). Range: 2027 rule. | [FAQ](https://nibiru.net/intrebari-frecvente) ids 94/96; [regulament art. 3.1](https://nibiru.net/legal/regulament); [HotNews](https://hotnews.ro/o-ciocnire-dintre-generatii-care-nu-a-mai-avut-loc-reportaj-de-la-nibiru-noua-statiune-de-pe-litoralul-romanesc-2323207) |
| Promenada: free groups | Free | Children up to 5 (inclusive). Students at Romanian schools, via studenti.nibiru.net (2026). Holders of a festival or event ticket for that day. | confirmed 2026 | [ProTV 2026-07-15](https://stirileprotv.ro/stiri/travel/cum-poti-vizita-nibiru-noua-statiune-de-pe-litoralul-romanesc-cum-ajungi-care-sunt-preturile-si-ce-poti-face-aici.html); [Ancheta Online 2026-07-15](https://anchetaonline.ro/costa-accesul-cine-intra-gratis-pana-este-deschis-nibiru-costinesti-anuntul-facut-selly-331236/) |
| Promenada: capacity cap | — | "accesul este permis în limita capacității disponibile". The regulament also lets the organiser "opri temporar accesul la anumite zone" once a zone reaches maximum capacity. | 2027 rule (2026 likely same) | FAQ id 112; regulament art. 2.42 |
| Center Stage, Muzeul Planetelor, MINA, Galeria Suprainfinit, street shows, **tiroliană**, basketball court | Included in the Promenade ticket | FAQ id 97 lists exactly these as "acces gratuit la atracții". | 2027 rule | FAQ id 97 |
| **Hype Play, Taranterra expo, Roata panoramică, padel, photo corner** | Paid separately, inside the Promenade | "anumite activități din interior rămân contra cost (Hype Play, expoziția Taranterra, roata panoramică, terenurile de padel și photo corner-ul)". Rides are paid "separat … bilet dedicat, jetoane sau plată directă". | 2027 FAQ; 2026 press agrees | FAQ id 97; [Ancheta Online](https://anchetaonline.ro/costa-accesul-cine-intra-gratis-pana-este-deschis-nibiru-costinesti-anuntul-facut-selly-331236/) |
| **NIBIRU Arena** | Ticketed, fenced zone | Entry only with a ticket for that event and time slot. Holders get a wristband. Access only "prin zonele special desemnate pentru tipul de bilet". | 2027 rule; 2026 confirmed by press (festival tickets required) | regulament art. 5.1, 5.2, 2.54 |
| **Berăria (Beer Garden)** | Ticket or invitation per date, event or time slot; paid or free depending on the event | All Access holders enter free, subject to capacity. A concert ticket cost 99 lei in 2026. | rule: 2027; price: confirmed 2026 | regulament art. 4.1–4.2; HotNews |
| **The Fool** | Ticketed per show | 9.9 to 49.99 lei per show | confirmed 2026 | [ZdN 2026-07-03](https://zilesinopti.ro/2026/07/03/cat-costa-experienta-completa-la-nibiru/) |

The regulament defines **three legal zones**: NIBIRU Arena, NIBIRU Promenade – The Walk, and Berăria, which sits *inside* the Promenade (art. 1.1). The Fool, Hype Play and the amusement park are not separate legal zones.

### Gates

There are two public gates (poster "ACCES RAPID", geometry nib-156 and nib-008). OSM now names them, and the official navigation pin points at the SE one.

| Gate | OSM entrance node | Position | Notes | Label |
|---|---|---|---|---|
| Poarta Acces 1 (NW) | [12974139141](https://www.openstreetmap.org/node/12974139141) "General Access Parcare" | 43.966781, 28.641100. About 97 m from the nib-156 centroid, next to the OSM railway crossing node 14056681224 (43.966897, 28.640796). | Car-park / DN39 side. HotNews: "intrarea de pe DN39 duce direct într-o parcare privată, care blochează traficul". | OSM tags: current. HotNews: confirmed 2026. |
| Poarta Acces 2 (SE) | [12974139140](https://www.openstreetmap.org/node/12974139140) "General Access Faleza" | 43.961816, 28.645696. About 126 m from the nib-008 centroid. | Town / Str. Henri Coandă side. HotNews: the Costinești approach via Henri Coandă was easier. The official **Waze** link (geohash `sxu65fgpy` → 43.96177, 28.64576) and **Google Maps** place "NIBIRU Costinesti" (43.9618116, 28.645624) on [/cum-ajungi](https://nibiru.net/cum-ajungi) both land here, so this is the organiser's default arrival point. | confirmed (live links) |

- HotNews (2026-08-18) also describes the landmarks: "o fântână sferică roz" at one entrance and a giant inflatable astronaut at the other. It does not say which is which.
- **Which gate is for what: not found.** No source assigns entry-only or exit-only roles, separate ticket types, or VIP lanes to a specific gate. The JSON therefore marks both gates as `entry`, which is all that is evidenced.
- Exit through the same gates is the obvious assumption, but nothing publishes it.

### Other access points

- **Arena VIP has a separate entrance.** Galaxia 2026 VIP copy reads "intrare separată fără coadă" and "intrare dedicată". Its location is not published. Label: confirmed 2026 (ticket copy).
- **Fast Lane** tickets give "Acces prioritar la intrare, fără coadă", so a separate queue lane exists. Its location is not published.
- **The Lidl store (lidl-2, 1,024 m²) has two doors.** One faces Str. Emil Costinescu, outside the perimeter. The other opens from inside NIBIRU. Hours are in §3. Source: [wall-street.ro 2026-07-07](https://www.wall-street.ro/articol/retail/lidl-costinesti-beach-please-nibiru-2026.html), confirmed 2026. For the walking graph, this building is a perimeter object with a town-side door, not a park gate.

### Security, bag checks and re-entry

- **All areas:** "Accesul se realizează exclusiv prin puncte de control dedicate, cu verificări la intrare". The FAQ also promises "sute de agenți de securitate" and a 24/7 video control room. Source: FAQ id 70.
- **Promenade:** "Accesul … este permis numai prin zonele special desemnate" (art. 3.6).
  - Not allowed in: outside food and drink, bikes, scooters, skates and skateboards (wheelchairs and other disability aids are exempt), balls, pets, and flags. Source: art. 3.8 (i)–(m).
  - No bag-size limit is published for the Promenade.
- **Arena and Berăria:**
  - Daily body and bag searches before entry (art. 5.54, 4.28). Refusing a search means no entry.
  - **No backpacks or bags larger than 29 × 21 × 12 cm** (art. 5.45 b, 4.22 b).
- **Re-entry** (art. 2.57) is allowed the same day with an intact wristband or ticket. It happens "exclusiv prin zonele special desemnate", with a fresh security check each time. Re-entry can be suspended when capacity is reached or "de fluxul de public".
- **Smoking** only in marked areas (art. 2.34 f / 3.9 c).
- **Cashless** site-wide (art. 2.51). **No cars** inside the site (art. 2.48).

### Age rules

| Area | Rule | Source |
|---|---|---|
| Promenade | No age limit. Under 5 free. **Under 12 must be accompanied**; 12+ may come alone. | art. 3.4–3.5 (2027); FAQ id 90 |
| Arena / Berăria / festivals | No minimum age. **Up to 15 inclusive** must be accompanied by a parent, who also needs a ticket. 16–18 may come alone with a signed parental consent form. | art. 5.30–5.33, 4.13. Event pages on nibiru.net give the cut-off as "15 și 18". |
| 18+ zones | "Accesul minorilor sub 18 ani este strict interzis în anumite Zone" (art. 2.8) and in "anumite zone ale NIBIRU Arena" (art. 5.36). **The regulament never names those zones.** | regulament |
| Kent stand (nib-404), alcohol and tobacco | Selling alcohol or tobacco to under-18s is banned everywhere (art. 2.46), and ID can be requested. **No published adults-only rule for the Kent stand itself**, so 18+ is unverified. | regulament |

---

## 2. Capacity and attendance

| Item | Figure | Label | Source |
|---|---|---|---|
| **NIBIRU Arena capacity** | **30,000** | Organiser copy, best available | "Nibiru Arena – capacitate declarată 30.000" ([nibiru.net article](https://nibiru.net/article/everything-you-need-to-know-about-nibiru)). Galaxia 2026 ticket copy on nibiru.net: "main stage-ul de 30,000 capacitate". The location page says only "Zeci de mii de participanți". Older nibiru.net copy has "Spațiu de 150,000 capacitate", a pre-launch claim (see web-facts). |
| Berăria | **1,000 seats** (seated, not total standing capacity) | confirmed | [nibiru.net/location/the-beer-garden](https://nibiru.net/location/the-beer-garden) |
| The Fool | not found ("locuri limitate") | — | nibiru.net The Fool copy |
| Center Stage | not found | — | — |
| Piațeta NIBIRU | About 5,000 people watched the World Cup final on a 33 m screen. This is an observed crowd, not a rating. | confirmed 2026 | [ZdN 2026-07-20](https://zilesinopti.ro/2026/07/20/nibiru-vizitatori-primele-zile-deschide/) |
| Promenade area | 6 ha | Organiser copy | nibiru.net article |
| Hype Play area | 3,500 m² (nibiru.net) vs about 5,000 m² (press and the nibiru.net article). The figures conflict. | — | nibiru.net / ZdN |
| Season total | "peste 2.000.000 de vizitatori"; 2.6 M visits including Beach, Please!. Income Magazine (2026-08-27) said "peste un milion" before the season ended. | Organiser claim | [ZdN 2026-09-01](https://zilesinopti.ro/2026/09/01/primul-sezon-nibiru-vizitatori/) |
| Daily average | 42,000 (season). About 70,000 per day across the first 4 days (282,000 cumulative). | Organiser claim, 2026 | ZdN 2026-09-01, 2026-07-20 |
| Peaks | "perioadele de vârf … aproximativ 50.000 de persoane" (ZdN 2026-09-08). Galaxia day 1, 18 Jul: 70,000 "în prima zi". 19 Jul: **82,000** "au umplut stațiunea". These are resort-wide figures; no Arena-only count exists. The 82k contradicts the "~50k peaks" summary. | Organiser/press, 2026 | [ZdN 07-18](https://zilesinopti.ro/2026/07/18/galaxia-70-000-de-oameni-nibiru-litoral/), [ZdN 07-19](https://zilesinopti.ro/2026/07/19/o-noua-zi-sold-out-la-nibiru-show-hugel/), [ZdN 09-08](https://zilesinopti.ro/2026/09/08/nibiru-incheie-primul-sezon-2026/) |
| Arena, specific shows | HUGEL "a început cu arena plină" (19 Jul). No headcounts. | — | ZdN 07-19 |
| Other crowds | Dumitru Prunariu talk: "aproximativ 30.000 de oameni". National Anthem Day: "peste 25.000". | Organiser, 2026 | ZdN 09-08 |
| Town context | The mayor puts Costinești's capacity at about 50,000 tourists, about 70,000 at weekends | 2026 | HotNews |
| Daily site capacity | **not found** | — | — |

---

## 3. Season and opening hours

**Season 2026:**
- Opened **2026-07-16**.
- Planned to close 30 or 31 August (sources differ); **extended to 2026-09-06** ("Christmas in September"), 53 days in total. Confirmed 2026 (see web-facts).
- The 2027 season runs 24 Jun – 5 Sep.

| Area | Hours | Label | Source |
|---|---|---|---|
| Promenade, normal days | **18:00–03:00** daily | confirmed 2026 | ProTV 2026-07-15; ZdN 2026-07-03, 07-20; Ancheta Online |
| Promenade, Galaxia weekend (17–19 Jul 2026) | Promenade and Center Stage **18:00–04:00** | confirmed 2026 | ProTV 2026-07-15 |
| Promenade, 2027 rule | FAQ id 92: gates open 17:00; 17:00–21:00 street shows; Center Stage concerts from 21:00; open until 03:00. The regulament art. 3.3 still says "18 – 03". The two conflict. | 2027 | FAQ; regulament |
| Daytime | "Activitățile principale din Promenadă încep în fiecare zi de la ora 17:00". Not open in the daytime. | 2027 | FAQ id 76 |
| Center Stage | Concerts from 21:00 | confirmed 2026 | ProTV, ZdN |
| Restaurants, terraces | Until 03:00 | confirmed 2026 | ProTV |
| Arena | Per event. Galaxia 2026: **17:00–03:00**. The organiser publishes entry times per event on the site (art. 5.2). | confirmed 2026 | ProTV |
| Berăria | **18:00–03:00** | 2027 rule (2026 likely same) | regulament art. 4.1 |
| Lidl store, inside access | Sun–Thu **21:30–02:00**; Fri–Sat **21:00–03:00**. From Str. Emil Costinescu: Sun–Thu 08:00–20:00, Fri–Sat 08:00–19:30. Open 16 Jul – 30 Aug 2026. | confirmed 2026 | wall-street.ro |
| Hype Play, rides, The Fool | **not found** (Hype Play: "Zilnic", no hours) | — | — |
| Family days | Mondays and Tuesdays "dedicate familiilor cu copii mici" | confirmed 2026 (one source) | ZdN 2026-07-20 |

---

## 4. Ride data for queue simulation

Nothing operational is published. We found no throughput, ride duration, minimum height, minimum age or price for any ride in official pages or press. We searched nibiru.net (FAQ, /promenada, /location/parc-de-distractii, /location/hype-play), ZdN, ProTV, HotNews, Ancheta Online, webcamromania and wall-street.ro. Treat every ride parameter as a model assumption.

What is published:
- **Roata Panoramică:** "Roata Panoramică de 40m" (nibiru.net copy). Paid separately (FAQ id 97). The geojson `height_m` 9.6 is a placeholder.
- **Ride list:** the amusement park has "carusele pentru toate vârstele, Fly Tour, pendul și mașinuțe electrice" (nibiru.net). The entities add Enterprise, Rebound Island, Pista cu mașinuțe, Energy Games Roller Rink, Blockbuster Line and Lobster Pot Line (walk-through attractions).
- **Tiroliana LIDL:**
  - Listed as included in Promenade access (FAQ id 97, 2027).
  - Lidl (2026) described it as "amplasată în unul dintre cele mai înalte puncte din festival", with a view of the Main Stage, and riders get a video.
  - A "Lidl tiroliana experience" was also offered as a prize, which suggests a queue or quota.
  - Source: wall-street.ro 2026-07-07.
- **Hype Play:** arcade and VR "funcționează pe bază de tokenuri" (ZdN 2026-07-03). Hype Play also has its own zipline, ninja course and trampolines (entity description).
- **Payment:** bank card, or the NIBIRU cashless card topped up at Top-up points (FAQ id 57).

---

## 5. Accessibility

- **[/pers-dizabilitati](https://nibiru.net/pers-dizabilitati) is not an information page.** It redirects to a Google Form titled "Formular pentru eliberare bilet la Nibiru 2026! pentru persoane cu dizabilități", now closed: "Biletele destinate persoanelor cu dizabilități au fost epuizate". People with disabilities got **free tickets** from a limited quota, with a 7-working-day turnaround (FAQ id 84). Label: confirmed 2026.
- **Strollers:** "Promenada este concepută pentru a putea fi parcursă confortabil de familiile cu copii" (FAQ id 102).
- **Wheelchairs and mobility aids:** exempt from the ban on wheeled devices on the Promenade (art. 3.8 j, 3.9 i).
- **Medical:** first-aid points, medical teams and mobile hospitals (FAQ id 109). People with medical conditions should register at the nearest first-aid point, or at help@nibiru.net for Berăria, and must attend with a companion (art. 5.58, 4.33).
- **Lost child:** security staff, information points and "proceduri dedicate" (FAQ id 110).
- **VIP / Ultra VIP** ticket types include "toalete private" (regulament, ticket types section).
- **Not found:**
  - step-free routes, ramps or surface gradients
  - accessible toilets: the poster legend has only "Toaletă"
  - accessible viewing platforms in the Arena
  - hearing loops and quiet areas
  - wheelchair access to rides

---

## 6. Transport

### Official NIBIRU buses ([nibiru.net/bus-transport](https://nibiru.net/bus-transport))

The page is current; its season is not stated. The FAQ confirms the fare.
- **Routes:** five round-trip routes.
  - Constanța (coach).
  - Eforie Nord, Olimp, Venus / Cap Aurora / Jupiter / Neptun, and Mangalia / Saturn / 23 August (minibuses).
- **Fare:** 20 RON; under-6s free.
- **To NIBIRU:** first departures 16:30–17:45 depending on the route. Then every 30 or 45 minutes until 22:30, and hourly (1 h to 1 h 15) from 22:30 to 02:00.
- **From NIBIRU:** first departure 18:00 or 18:30, then "în funcție de gradul de ocupare, cu o frecvență de maximum o oră". **Last bus 03:00**, later on special-event days.
- **Conflicting 2026 figures:** ProTV (2026-07-15) gave about one bus every 30 minutes with the last around 00:00. Label: confirmed 2026 (pre-season announcement).
- **Airport coach** from OTP and Băneasa: stops in Fetești, Cernavodă, Medgidia, Constanța, Eforie Nord and Eforie Sud, then drops "direct la intrarea în festival" (nibiru.net strings).

### Where the NIBIRU bus stop is

**Not published.**
- Every boarding stop on /bus-transport has a Google Maps link. The final stop "NIBIRU" has none: in the data it is just `{"name":"NIBIRU","variant":"final"}`.
- OSM has no bus stop at or near the site (Overpass, 2026-12-12). The nearest OSM bus stops are in Costinești town, at 43.9465, 28.6285 and 43.9472, 28.6252.
- Our only position is still the poster or sketch: "STAȚIE AUTOBUZ" west of the railway by the NW gate, next to the 6 check-in kiosks. That matches nib-401, which is hand-drawn and flagged `err_m 150`.
- The bus page's hero image is a stylised promotional photo of a coach on gravel at sunset. It is not evidence of a location.
- **Do not confuse it with the Beach, Please! bus station.** [beach-please.ro/buses](https://beach-please.ro/buses) puts the Beach, Please! terminal at **43.943937, 28.601967**. Its map tile shows a field on the east side of DN39, about **4 km SW of NIBIRU**. That is a festival-only terminal (season not stated), not the NIBIRU stop.

### Train

- **Costinești station:** CFR, OSM node [2411903743](https://www.openstreetmap.org/node/2411903743), at 43.959243, 28.636187.
- Straight-line distances: about **814 m to the SE gate** and **927 m to the NW gate**.
- The organiser's "aproximativ 3 minute de mers pe jos" (nibiru.net article, Income Magazine) **is not credible for those distances.** Model it as at least 10–12 minutes.
- Costinești Tabără halt (43.947399, 28.631478) is farther away.
- No official walking route is published. /cum-ajungi only says the train is "cea mai bună opțiune în zilele aglomerate".

### Parking

- **Official copy** (/cum-ajungi, FAQ id 87/107): "Parcări și zone de drop-off dedicate", "acces facil direct din DN39, cu zone ample". The nibiru.net article says "zeci de hectare de parcare".
- **Price, capacity and exact lots: not found.** Ancheta Online says spaces were limited ("în limita locurilor disponibile").
- **OSM** has two lots tagged `operator=Nibiru Parking`, `operator:type=private`: ways 1300278466 and 1300278467. Their centroids are about 890 m and 625 m from the NW gate. This matches HotNews's "parcare privată" at the DN39 entrance.
- **Drop-off zones:** locations not published.

### Camping

Operated by Lun.R Camp and booked together with a festival ticket (nibiru.net strings). For its distance from the gate, see beach-please.ro (in web-facts).

---

## 7. Flows, one-way routes and evacuation

- **No published one-way routes, exit-only gates, evacuation map or assembly points.** The regulament refers to them without locating them:
  - Art. 2.29: evacuation spaces may be entered "numai în caz de urgență".
  - Art. 2.30: no blocking of "căilor de evacuare, a ieșirilor de urgență, a coridoarelor de circulație".
  - Art. 2.32: follow the posted evacuation signs.
  - Art. 2.33 c: "utiliza căile de evacuare marcate și a se deplasa către zonele de adunare indicate".
- **Weather surges:** "în condiții meteorologice extreme … ieșirile din perimetrul oricărei Zone NIBIRU … pot fi aglomerate" (art. 2.43). This is the only explicit statement about exit crowding.
- **Capacity control:** temporary closure of zones at capacity (art. 2.42), and suspension of re-entry for capacity or "fluxul de public" (art. 2.57). These are the levers a simulation should model as gate throttling.
- **Evening flow pattern** (FAQ id 92, 2027):
  1. Promenade fills from opening, with street shows from 17:00.
  2. Center Stage peak from 21:00.
  3. Festival-ticket holders then move into the Arena ("Distracția se mută în NIBIRU Arena"), while the Promenade stays open to 03:00.
  4. Last return buses run until 03:00.
- **Traffic:** DN39 access through the private car park "blochează traficul" (HotNews 2026-08-18). The organiser advises "evită drumul cu mașina târziu" and arriving early (/cum-ajungi).
- **Incidents:** "zero incidente majore" across 53 days (ZdN 2026-09-08, organiser claim).

---

## Gaps (not found anywhere)

- Daily site capacity; capacities of Center Stage, The Fool and Arena sub-zones.
- Which gate is entry, exit or VIP. Arena and Berăria control-point positions.
- Exact NIBIRU bus stop and drop-off positions; parking price and capacity.
- Every ride parameter (throughput, duration, height or age limit, price).
- Accessible toilets, step-free routes and ramps.
- Evacuation routes and assembly points.
- Which zones are 18+.
- Hype Play, ride and The Fool hours.

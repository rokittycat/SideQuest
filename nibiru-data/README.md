# NIBIRU: date extrase pentru hackathon

Sursă: https://nibiru.net/en/map (+ /calendar, /locations), extrase pe 2026-12-12.
Locul: parcul de distracții NIBIRU din Costinești (litoral), centrul hărții e la circa **43.965 N, 28.643 E**.

> Datele sunt publice, dar aparțin NIBIRU / OMNIS. Folosește-le ca date demo/prototip; pentru producție cere acord.

## Fișiere

| Fișier | Ce conține |
|---|---|
| `entities.json` / `.csv` | **218 locații/standuri** (175 reale, 43 `is_dummy`): nume, categorie, lat/lng, descriere RO (196 au descriere), logo, ID-uri de clădire legate |
| `entities-points.geojson` | Aceleași locații ca puncte GeoJSON (se încarcă direct în Leaflet/MapLibre/Mapbox/kepler.gl) |
| `venue-geometry.geojson` | **749 feature-uri ale hărții 3D**: 221 clădiri (poligoane cu `height_m`, `class` gen P+2), 159 suprafețe (iarbă, alei etc.), 369 obiecte 3D (`prop3d`). 145 de clădiri sunt legate de un stand prin `entity_public_id` + `category` |
| `events.json` / `.csv` | **145 de evenimente** (2026–2027): titlu, start/end, locație (Beer Garden 72, Promenade 57, Arena 13, The Fool 3), tag-uri, preț minim, poster, URL bilet |
| `locations.json` | Cele 7 zone mari: Promenade (+Center Stage), Beer Garden, Hype Play, Amusement Park, Arena, The Fool, Museum of Planets |
| `promenade-activities.json` | Texte de marketing pe categorii: atracții (roată 40 m, zipline, VR, padel…), concerte, mâncare, atmosferă |
| `raw/` | Răspunsurile API originale, bundle-ul JS al hărții, payload-urile RSC (pentru re-procesare) |

### Categorii de standuri
food 99 · shopping 28 · entertainment 26 · activities 25 · nightlife 15 · beauty 11 · coffee 8 · health 2 · events/financial/government/transport câte 1

**Activități:** Hype Play (zipline, ninja, trambuline), Energy Games Roller Rink, Basketball Court, 2× Padel Court, Rebound Island, Colours Islands, Pista cu mașinuțe, Hook a Duck, Ring Toss, Aryo Gaming, Stay Fit, Ursus Sports Bar
**Entertainment:** Roata Panoramică, Fly Tower, Enterprise, Pendul, Troll Escape Rooms, Blockbuster Line, Lobster Pot Line, Muzeul Planetelor, Space Theater, The Fool (stand-up), Nibiru Arena, Center Stage, Velo, The Bus

## Tehnologie (ce poți refolosi)

**Site-ul:** Next.js (App Router + Turbopack, React Server Components), NextAuth (`/api/auth/session`), Cloudflare, Cookiebot + GTM, CDN de imagini `cdn.nibiru.net`.

**Harta:** *nu* folosește MapLibre/Mapbox. E o hartă custom în **Three.js** (comutare 3D/2D), cu atribuire OpenStreetMap. Clădirile sunt extrudate din poligoane GeoJSON după `height_m`. Toată geometria (`venue-geometry.geojson`) e inclusă direct în bundle-ul JS. Are filtre pe categorii, căutare, „My location” și panou de detalii.

**Backend de date: OMNIS (myomni.ai)**, o platformă de tip „entități + agent AI” pentru locuri. Site-ul o accesează prin proxy-ul `nibiru.net/omni/...` (sau direct `api.myomni.ai`):

| Endpoint | Auth | Ce dă |
|---|---|---|
| `GET /omni/api/entities/{public_id}` | **public** | detaliile unui stand (descriere, logo, `open_now`, `links`, `actions`, `allow_public_chat`) |
| `GET /omni/api/entities?page=&per_page=` | public | ⚠️ catalogul **global** OMNIS (alți clienți, ex. instituții din București), nu doar NIBIRU |
| `GET /omni/api/widget/entities?page=&per_page=100` | header `X-Omni-Api-Key` | lista de standuri NIBIRU (3 pagini) |
| `GET /omni/api/widget/customer-events?window=relevant&entity_id=&category=&limit=` | cheie | evenimente „live” cu `status`, `seconds_until_start/end`, `stage_feature_id` (leagă evenimentul de o clădire de pe hartă) |
| `POST /omni/api/widget/events` | cheie | telemetrie (`surface`, `kiosk_id`, `client_id`), deci widget-ul e gândit și pentru **kiosk-uri** fizice |

Câmpul `type` al entităților: `private` (stand), `hub` (zonă), `agent` (entitate cu agent AI OMNIS; au `conversation_count`, `allow_public_chat`).

## Idei de hackathon pe baza datelor
- **„Ce fac acum?”**: recomandări în funcție de oră, combinând `events.json` (start/end) cu standurile din apropiere (lat/lng).
- **Rute/itinerarii**: graf de alei din `surface` + clădiri, pentru drum optim spre scenă, toalete sau medical.
- **Asistent AI / chatbot** peste descrieri + program (RAG: 196 de descrieri RO + 145 de evenimente).
- **Planificator pentru familii**: filtru pe `activities` + `Activități Copii` + Hype Play.
- **Hartă 3D proprie**: `venue-geometry.geojson` (cu `height_m`) intră direct în deck.gl `PolygonLayer` (extruded) sau MapLibre `fill-extrusion`.

## Probleme de calitate a datelor (de știut)
- Există duplicate: intrările `ent-*` de tip `agent` (multe `is_dummy: true`, cu logo de pe clearbit) dublează standurile reale. Filtrează cu `is_dummy == false`.
- Câteva descrieri conțin note interne („Entitate de confirmat: …”) sau nu se potrivesc cu standul (ex. „Daiana Dines” are descrierea unei expoziții de miniaturi).
- Hype Play are în `locations.json` coordonatele 46.77, 23.62 (Cluj), deci greșite. Folosește coordonatele din `entities.json`.
- Câmpurile `links`, `actions`, `address` și `open_now` sunt aproape mereu goale.
- Orele din `events.json` sunt locale (Europe/Bucharest); API-ul OMNIS dă orele în UTC.

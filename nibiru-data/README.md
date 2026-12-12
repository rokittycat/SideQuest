# NIBIRU: data extracted for the hackathon

Source: https://nibiru.net/en/map (plus /calendar and /locations), extracted on 2026-12-12.
Place: the NIBIRU amusement park in Costinești, on the Black Sea coast. The centre of the map is around **43.965 N, 28.643 E**.

> The data is public, but it belongs to NIBIRU / OMNIS. Use it as demo or prototype data; production use needs their permission.

This folder is the raw extraction and is not edited. The app and its database load a small demo selection from [demo-data/](../demo-data/), built by `node scripts/build-demo-data.mjs`.

## Files

| File | Contents |
| --- | --- |
| `entities.json` / `.csv` | **218 places and stands** (175 real, 43 `is_dummy`): name, category, lat/lng, Romanian description (196 have one), logo, linked building ids |
| `entities-points.geojson` | The same places as GeoJSON points (loads directly into Leaflet, MapLibre, Mapbox or kepler.gl) |
| `venue-geometry.geojson` | **749 features of the 3D map**: 221 buildings (polygons with `height_m` and a `class` such as P+2), 159 surfaces (grass, paths and so on), 369 3D objects (`prop3d`). 145 buildings are linked to a stand through `entity_public_id` and `category` |
| `events.json` / `.csv` | **145 events** (2026–2027): title, start/end, location (Beer Garden 72, Promenade 57, Arena 13, The Fool 3), tags, minimum price, poster, ticket URL |
| `locations.json` | The 7 big areas: Promenade (with Center Stage), Beer Garden, Hype Play, Amusement Park, Arena, The Fool, Museum of Planets |
| `promenade-activities.json` | Marketing texts by category: attractions (40 m wheel, zipline, VR, padel and so on), concerts, food, atmosphere |
| `raw/` | The original API responses, the map's JS bundle and the RSC payloads (for reprocessing) |

### Stand categories

All 218 entries, including dummies: food 99 · shopping 28 · entertainment 26 · activities 25 · nightlife 15 · beauty 11 · coffee 8 · health 2 · events, financial, government and transport 1 each.

**Activities:** Hype Play (zipline, ninja course, trampolines), Energy Games Roller Rink, Basketball Court, 2× Padel Court, Rebound Island, Colours Islands, the toy car track, Hook a Duck, Ring Toss, Aryo Gaming, Stay Fit, Ursus Sports Bar.

**Entertainment:** Panoramic Wheel (Roata Panoramică), Fly Tower, Enterprise, Pendulum, Troll Escape Rooms, Blockbuster Line, Lobster Pot Line, Museum of Planets, Space Theater, The Fool (stand-up), Nibiru Arena, Center Stage, Velo, The Bus.

## Connections and insights

The figures below are calculated from the files here. "Stands" means the real ones (`is_dummy = false`).

### How the data connects

```mermaid
flowchart LR
  E["Events: 145<br/>events.json"] -->|"location_id: all 145"| A["Big areas: 7 + Center Stage<br/>locations.json"]
  S["Real stands: 175<br/>entities.json"] <-->|"venue_feature_ids and entity_public_id: 145"| B["Buildings: 221<br/>venue-geometry.geojson"]
  S -.->|"parents, by name only"| A
  E -.-x|"no link"| S
```

| Link | How good it is |
| --- | --- |
| Event → area | Complete: all have a `location_id`; 46 also have a `sublocation_id` (Center Stage) |
| Stand ↔ building on the map | Good: 145 of 175 stands; 76 buildings have no stand |
| Stand → area | Weak: 151 name a parent, but for 133 it is only "Nibiru" (the whole park); 15 "Promenada NIBIRU", 2 "Fashion Street Nibiru", 1 "Hype Play" |
| Event → stand | Missing |

### Where the events are

```mermaid
pie showData
  title Events by area (145)
  "Beer Garden" : 72
  "Promenade" : 57
  "Arena" : 13
  "The Fool" : 3
```

### What kind of events

The data has no type field: this grouping is inferred from titles and areas.

```mermaid
pie showData
  title Event types
  "Concerts and parties, Beer Garden" : 72
  "Concerts, Center Stage" : 51
  "Festivals and special nights" : 10
  "Kids' activities" : 4
  "Stand-up" : 3
  "Balkan Fire, Arena" : 3
  "Film and other" : 2
```

### When

```mermaid
%%{init: {'themeVariables': {'xyChart': {'plotColorPalette': '#ff3d8b'}}}}%%
xychart-beta
  title "Events per month"
  x-axis ["Aug 26", "Sep 26", "Jun 27", "Jul 27", "Aug 27", "Sep 27"]
  y-axis "events" 0 --> 50
  bar [27, 20, 9, 35, 48, 6]
```

```mermaid
%%{init: {'themeVariables': {'xyChart': {'plotColorPalette': '#ff3d8b'}}}}%%
xychart-beta
  title "Start hour"
  x-axis ["15", "16", "17", "18", "19", "20", "21", "22", "23", "00", "01", "02"]
  y-axis "events" 0 --> 100
  bar [1, 2, 4, 14, 3, 5, 9, 90, 9, 1, 5, 2]
```

### What the stands are

```mermaid
pie showData
  title Real stands by category (175)
  "food" : 72
  "shopping" : 26
  "entertainment" : 21
  "activities" : 16
  "nightlife" : 15
  "beauty" : 11
  "coffee" : 8
  "other" : 6
```

### What stands out

- **The evening is concentrated:** 90 of 145 events (62%) start at 22:00. Expect crowds to move around programme changes then.
- **Two areas carry the programme:** the Beer Garden and the Promenade hold 89% of events.
- **Almost everything has a price:** 133 events have a `min_price` above 0 (between 84.99 and 2000), 12 do not.
- **Winter is empty:** there are no events in the data between 6 September 2026 and June 2027.
- **Food dominates the stands:** 72 of 175.
- **For "what is happening near me"**, events have to be linked to stands by hand, or matched by position. The big areas are single points with no outline, and Hype Play's point is wrong.

## Technology (what you can reuse)

**The site:** Next.js (App Router with Turbopack, React Server Components), NextAuth (`/api/auth/session`), Cloudflare, Cookiebot and GTM, image CDN `cdn.nibiru.net`.

**The map:** it does *not* use MapLibre or Mapbox. It is a custom map in **Three.js** (3D/2D switch), with OpenStreetMap attribution. Buildings are extruded from GeoJSON polygons by `height_m`. All the geometry (`venue-geometry.geojson`) is included directly in the JS bundle. It has category filters, search, "My location" and a details panel.

**Data backend: OMNIS (myomni.ai)**, an "entities plus AI agent" platform for places. The site reaches it through the `nibiru.net/omni/...` proxy (or directly at `api.myomni.ai`):

| Endpoint | Auth | What it returns |
| --- | --- | --- |
| `GET /omni/api/entities/{public_id}` | **public** | details of one stand (description, logo, `open_now`, `links`, `actions`, `allow_public_chat`) |
| `GET /omni/api/entities?page=&per_page=` | public | ⚠️ the **global** OMNIS catalogue (other customers, for example institutions in Bucharest), not only NIBIRU |
| `GET /omni/api/widget/entities?page=&per_page=100` | `X-Omni-Api-Key` header | the list of NIBIRU stands (3 pages) |
| `GET /omni/api/widget/customer-events?window=relevant&entity_id=&category=&limit=` | key | "live" events with `status`, `seconds_until_start/end`, `stage_feature_id` (links the event to a building on the map) |
| `POST /omni/api/widget/events` | key | telemetry (`surface`, `kiosk_id`, `client_id`), so the widget is also meant for physical **kiosks** |

The `type` field of entities: `private` (stand), `hub` (area), `agent` (an entity with an OMNIS AI agent; these have `conversation_count` and `allow_public_chat`).

## Hackathon ideas based on the data

- **"What do I do now?"**: recommendations by time of day, combining `events.json` (start/end) with nearby stands (lat/lng).
- **Routes and itineraries**: a path graph from `surface` features and buildings, for the best way to the stage, toilets or medical point.
- **AI assistant or chatbot** over the descriptions and programme (RAG: 196 Romanian descriptions and 145 events).
- **Family planner**: filter on `activities`, the kids' activities events ("Activități Copii") and Hype Play.
- **Your own 3D map**: `venue-geometry.geojson` (with `height_m`) goes straight into a deck.gl `PolygonLayer` (extruded) or MapLibre `fill-extrusion`.

## Known data quality problems

- There are duplicates: `ent-*` entries of type `agent` (many `is_dummy: true`, with a clearbit logo) duplicate the real stands. Filter with `is_dummy == false`.
- Some descriptions contain internal notes ("Entitate de confirmat: …", meaning "entity to be confirmed") or do not match the stand (for example, "Daiana Dines" has the description of a miniatures exhibition).
- Hype Play's coordinates in `locations.json` are 46.77, 23.62 (Cluj), which is wrong. Use the coordinates in `entities.json`.
- The `links`, `actions`, `address` and `open_now` fields are almost always empty.
- Times in `events.json` are local (Europe/Bucharest); the OMNIS API gives times in UTC.

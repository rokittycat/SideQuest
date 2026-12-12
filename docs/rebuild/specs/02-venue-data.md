# QUESTLINE: Venue data spec

**Last updated:** 2026-12-12

## 1. Purpose

Turn `nibiru-data/` plus one zone configuration into everything the app and database read. Generated files are never edited by hand.

## 2. Inputs

`entities.json` (218; drop `is_dummy`, leaving 175), `events.json` (145, local Europe/Bucharest times), `locations.json` (nested tree), `venue-geometry.geojson` (749 features), `supabase/zones.config.json`. See `nibiru-data/README.md` for data faults (Hype Play's location coordinates are wrong; use the entity's).

## 3. Zone configuration

`scenario`: `headliner_event_id` 298, `headliner_zone` `center-stage`, `hot_bar_zone` `ursus-beer-station`, `quiet_zone` `aryo-gaming`, `minutes_before_headliner_end` 7.

| id | kind | capacity | service_rate | label | quest_allowed |
| --- | --- | --- | --- | --- | --- |
| `center-stage` | stage | 3000 | | right | no |
| `nibiru-arena` | stage | 30000 | | below | no |
| `the-fool` | stage | 300 | | below | no |
| `ursus-beer-station` | bar | 250 | 8 | above | yes |
| `ursus-remix` | bar | 200 | 8 | below | yes |
| `ursus-cooler` | bar | 200 | 8 | above | yes |
| `beer-garden` | bar | 400 | 8 | left | yes |
| `aryo-gaming` | activation | 600 | | right | yes |
| `hype-play` | activation | 500 | | below | yes |
| `energy-games-roller-rink` | activation | 300 | | left | yes |
| `ferris-wheel` | activation | 200 | | above | yes |

`nibiru-arena` also sets `idle_fill` 0.05 (share of capacity when nothing is on; a column of `zones`).

Each id is an entity `public_id`. `short` names: Center Stage, Arena, The Fool, Ursus Beer Station, Ursus Remix, Ursus Cooler, Beer Garden, Aryo Gaming, Hype Play, Roller Rink, Ferris Wheel. `aryo-gaming` also sets `name` to Aryo Gaming.

## 4. Projection

Origin `lat0 43.964672`, `lng0 28.643956`; `x = (lng-lng0)·111320·cos(lat0)`, `y = -(lat-lat0)·111320` (metres, y down).

## 5. Outputs

| File | Content |
| --- | --- |
| `supabase/seed.sql` | Idempotent upserts for locations, entities, events, zones, `zone_state`, scenario; deletes reference rows gone from the source. Never touches live tables |
| `src/data/zones.json` | `{projection, bounds, zones[]}` with `x`, `y`, `polygon` (SVG path; 8 m circle if no footprint) |
| `src/data/scenario.json` | `headliner_event`, three zone ids, `headliner_end_clock` 1425, `start_clock` 1418 |
| `public/site-map.json` | `{bounds, surfaces:[{t,p}], buildings:[{id,p,e?}]}`, simplified at 0.35 m |

`bounds` is the zone extent plus 45 m; shapes within a further 40 m are kept.

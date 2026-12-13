# Demo data

The small data set that loads the database and the in-browser mock: 26 places at NIBIRU, two evenings of events, and invented fans, campaigns and history.

## What is real and what is invented

| Data | Source |
| --- | --- |
| Places, brands, coordinates, events, locations | Copied from the raw extraction in `nibiru-data/` |
| Which places are used, their kind, capacity and queue settings | Set by hand in `settings.json` for the demo |
| Fans, campaigns, results, crowd history | Generated, not real |

The brands are real; their campaigns and results are not. Screens mark mocked campaigns "Demo data, not a real offer".

## Files

| File | Records | Content | Edit by hand? |
| --- | --- | --- | --- |
| `settings.json` | 26 places, 1 scenario | The demo selection and demo night | Yes |
| `entities.json` | 26 | Details of each selected place | No, built |
| `events.json` | 8 | Shows on 4 and 5 September 2026 | No, built |
| `locations.json` | 7 (plus 1 child) | Site areas | No, built |
| `mocks/fans.json` | 200 | Anonymous fans | No, generated |
| `mocks/campaigns.json` | 34 | Campaigns for the 15 brands | No, generated |
| `mocks/history.json` | 544 + 416 | Campaign results and crowd levels | No, generated |

## Places (`settings.json`)

| Kind | Count | Capacity each | Places |
| --- | --- | --- | --- |
| Stage | 3 | 300 to 30,000 | Nibiru Central Stage, Nibiru Arena, The Fool |
| Bar | 4 | 200 to 400 | Ursus Beer Station, Ursus Remix, Ursus Cooler, Beer Garden |
| Activation | 4 | 200 to 600 | Aryo Gaming, Hype Play, Energy Games Roller Rink, Roata Panoramică (Ferris Wheel) |
| Stand | 15 | 120 | Treevi/Bao House, Burgr Factory, Cartofisserie, LIDL, Girl Code, Noriel, Enterprise, Scena, Stay Fit, Padel Court, Altos Bar, Soundwaves Tattoo, KAF, Buzz Over, BT |

The first 11 are the game places; the 15 stands are the brands. Each entry in `settings.json` picks an entity by `public_id`; the database and the app refer to it by its UUID (`id` in `entities.json`).

| Field | Meaning |
| --- | --- |
| `public_id` | Picks the entity from `entities.json` |
| `kind` | `stage`, `bar`, `activation` or `stand` |
| `capacity` | People the place holds (a demo assumption) |
| `quest_allowed` | `false` means no quest sends people from or to it (the stages) |
| `service_rate` | Bars only: used to turn a wait into a queue length |
| `idle_fill` | How full the place is when nothing is happening |
| `wave` | Stands only: how the simulated crowd rises and falls |
| `name`, `short`, `label` | Display name overrides and map label position |

**Scenario:** the headliner is event 298 (Smiley) on the Central Stage, the crowded bar is Ursus Beer Station, the quiet place is Aryo Gaming, and the night starts 7 minutes before the headliner ends.

## Place details (`entities.json`)

The fields most useful here are `public_id`, `name`, `description` (in Romanian), `category`, `lat`, `lng`, `logo_url` and `venue_feature_ids` (the link to map buildings). All 26 have coordinates; 23 have a logo.

| Category | Places |
| --- | --- |
| entertainment | 6 |
| nightlife | 5 |
| activities | 5 |
| food | 3 |
| shopping | 3 |
| beauty, coffee, financial, health | 1 each |

## Events (`events.json`)

Times are local Bucharest time.

| Start | End | Show | Where |
| --- | --- | --- | --- |
| 4 Sep 21:00 | 22:00 | Pia Ioana | Central Stage |
| 4 Sep 23:00 | 23:45 | Smiley | Central Stage |
| 4 Sep 23:30 | 01:00 | Jean de la Craiova | Beer Garden |
| 5 Sep 02:00 | 04:00 | Luis Gabriel | Beer Garden |
| 5 Sep 21:00 | 00:00 | Carla's Dreams | Central Stage |
| 5 Sep 21:30 | 23:30 | Vanilla | Beer Garden |
| 5 Sep 22:00 | 23:00 | Euphoria Cabaret | Central Stage |
| 5 Sep 23:00 | 01:00 | Costel Biju | Beer Garden |

Each event also has a link, a short description, a poster and a minimum price. The four Beer Garden shows list ticket categories with prices in `products`.

## Locations (`locations.json`)

Nibiru Promenade (with the Center Stage inside it), The Beer Garden, Hype Play, Amusement Park, Nibiru Arena, The Fool and Museum of Planets. Each has a title, descriptions, images and tags.

Do not use the coordinates in this file. Only Hype Play has them, and they point to Cluj, not to the site. Use `entities.json` for positions.

## Mocks

The same seed is used every time, so every machine gets the same numbers.

**`fans.json`**

| Field | Values |
| --- | --- |
| `band_id` | Anonymous ID |
| `age_band` | `14-15` (20 fans), `16-17` (40), `18+` (140) |
| `interests` | One or two of: hip-hop, trap, edm, rock, k-pop, gaming, sports, art, rides, comedy |
| `language` | `ro` or `en` |
| `partner_offers` | Opted in to brand offers: 97 fans, all 18+ |
| `entity_id` | UUID of the entity where the fan is (never a stage) |

**`campaigns.json`:** two or three per brand, with English and Romanian copy. Every language. The three the scripted night promotes have an audience: KAF sample for anyone, Enterprise challenge for gaming, rides or sports, Burgr Factory merch for EDM, hip-hop or trap; the others are for anyone. Brand categories and alcohol are in `src/lib/sponsors.ts`.

| Type | Count | Reward | Cap |
| --- | --- | --- | --- |
| `merch` | 15 | Merch | 150 |
| `challenge` | 13 | Fast Lane | 400 |
| `sample` | 6 | Sample | 400 |

**`history.json`:** the evenings of 2 and 3 September, hourly from 18:00 to 01:00.

- `history`: per campaign and hour, `offered`, `accepted`, `declined`, `completed`.
- `crowds`: per place and hour, `fill` from 0 to 1.

## Updating the data

| Command | Effect |
| --- | --- |
| `node scripts/build-demo-data.mjs` | Rebuilds `entities.json`, `events.json` and `locations.json` from `nibiru-data/` and `settings.json` |
| `node scripts/generate-mocks.mjs` | Regenerates `mocks/` |
| `npm run db:generate` | Writes `supabase/seed.sql` and the app's data files from this folder |

To change which places are used, edit `settings.json` and run all three in that order. None of them writes to the database.

Do not edit `nibiru-data/`.

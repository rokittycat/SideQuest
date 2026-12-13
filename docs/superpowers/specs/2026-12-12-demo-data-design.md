# QUESTLINE: Demo data design

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

**Last updated:** 2026-12-12

## 1. Intent

Keep the extracted NIBIRU data untouched, and load the databases from a small demo set with invented fans, campaigns and history that survives a reset.

## 2. Folders

| Folder | Content |
| --- | --- |
| `nibiru-data/` | Raw extraction, as it is now. Never edited |
| `demo-data/` | `entities.json`, `events.json` (4 and 5 September), `locations.json`, `zones.json` (the 11 game places), `mocks/` |

`npm run db:generate` reads `demo-data/`, plus the map geometry from `nibiru-data/`. The in-browser mock loads the same data. David's map tools keep reading `nibiru-data/`.

## 3. Brands

Entities are the 11 game places plus these 15 brands, spread across the map. Each is a tap point with its own crowd numbers. Categories are the ones in the raw data.

| Category | Brands |
| --- | --- |
| food | Treevi/Bao House, Burgr Factory, Cartofisserie |
| shopping | LIDL, Girl Code, Noriel |
| entertainment | Enterprise, Scena |
| activities | Stay Fit, Padel Court |
| nightlife | Altos Bar |
| beauty | Soundwaves Tattoo |
| coffee | KAF |
| health | Buzz Over |
| financial | BT |

Not used: `government` (a help desk), `events` (one misplaced entry) and `transport` (an entrance gate).

## 4. Campaigns

Each brand has 2 or 3, of these types:

| Type | Reward | Limit |
| --- | --- | --- |
| Free sample | Sample | Stock |
| Merch giveaway | Merch | Stock |
| Challenge | Fast Lane | Cap |

- **Enabled means waiting.** An enabled campaign goes live (LED screens and app pop-up) only when conditions are right, and pauses when they stop being right. It has no end time.
- **Conditions are right** when a place is crowded and the brand's stand, within a 5-minute walk, has room. Any of the 26 places can be the crowded one: a game zone or a brand.
- **Crowded** is the red level of the existing status scale: 80% full or more, a wait of 12 minutes or more, or a forecast bottleneck.
- **Room** means the stand itself is under 60% full.
- Stages are the exception: front-of-stage never sends or receives a quest, however full.
- **The partner enables and disables** each of its campaigns on `/partner`. Disabling withdraws it at once.
- A campaign a partner writes is approved by ops once. The mocked ones are already approved.
- Emergencies stop everything. A stand with a game zone at 80% full or more within 150 m waits.

## 5. Accepting and arriving

- Accepting shows the way to the stand. **It reserves nothing.**
- Arriving is a tap on the brand's stand. Stock and caps count arrivals, not accepts.
- If the campaign is disabled or out of stock when the fan arrives, the tap is logged, no reward is given, and the phone says it ran out. An exhausted campaign stops going live.
- Simulated fans who accept walk towards the stand. Some reach it and tap it, some do not.

## 6. Mocked data

All deterministic, so every reset gives the same numbers.

| Data | Content |
| --- | --- |
| Fans | 200 anonymous band ids with mixed ages, interests, languages and consent |
| History | The evenings of 2 and 3 September: per campaign and hour, offered, accepted, completed |
| Brand crowds | Each brand has a capacity and a simulated fill that rises and falls, so it can be crowded or have room |
| Crowd history | Fill of every place over the same evenings |
| Results | Totals that `/partner` and `/ops` show from the start |

Screens mark every mocked campaign and number "Demo data, not a real offer": the brands are real, the campaigns and results are invented. Counts under 50 stay hidden, so history is sized to show real figures.

## 7. Reset

Reset clears live play, then restores the mocked fans, campaigns (all enabled) and history.

## 8. Rewards

- **Crowd quests** reward Hype stars. The point of the quest is the shorter queue.
- **Partner quests** reward a sample, merch or Fast Lane.
- `/tap` shows Hype stars.

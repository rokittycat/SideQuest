# QUESTLINE: Entities only (removing zones)

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

**Last updated:** 2026-12-12 · **Status:** built on `feat/entities-only`, not yet released

## 1. Intent

A wristband is read at an entity. The separate "zone" layer goes away, and every concept tied to a zone moves directly onto the entity.

## 2. Goals and limits

- **Goal:** no zone in the database, the tap message, the code, the screens or the living docs.
- **Goal:** the demo behaves as it does today: same quests, thresholds, scenario and numbers.
- **Not included:** new crowd rules, new entities, or any change from the raw extraction. Database content comes from `demo-data/` only.
- **Failure:** the live database and the web app end up on different versions.

## 3. Approaches

| Approach | Trade-off | Choice |
| --- | --- | --- |
| Settings become columns on `entities`; live numbers move to `entity_state` | Largest rename, simplest model | **Chosen:** maps each concept directly to the entity |
| Keep a separate settings table under a new name | Less work, but the zone layer survives renamed | Rejected |
| Rename in the app only, leave the database | Cheapest, but the two disagree | Rejected |

## 4. Mapping

### 4.1 Settings

| Today (`zones`) | Becomes |
| --- | --- |
| `zone_id`, `entity_public_id` | `entities.public_id` (the same value today) |
| `kind`, `capacity`, `service_rate`, `idle_fill`, `quest_allowed`, `polygon`, `sort_order`, `short_name` | Columns on `entities` |
| `name` | `entities.name`; a nullable `display_name` keeps the one override (Aryo Gaming) |
| `lat`, `lng` | Already on `entities` |
| `linked_activation` | Dropped: it repeats the entity name (builder's call) |

### 4.2 Database and tap message

| Today | Becomes |
| --- | --- |
| `zone_state`, `zone_history` | `entity_state`, `entity_history` |
| `taps.zone_id`, `demo_fans.zone_id`, `place_history.zone_id` | `entity_id` |
| `quests.from_zone`, `to_zone` | `from_entity`, `to_entity` |
| `scenario.headliner_zone`, `hot_bar_zone`, `quiet_zone` | `headliner_entity`, `hot_bar_entity`, `quiet_entity` |
| `zone_name()`, `zone_fill()` | `entity_name()`, `entity_fill()` |
| `p_zone_id` | `p_entity_id` |
| `unknown_zone` | `unknown_entity` |
| `reward_pending_zone_full` | `reward_pending_entity_full` |
| `zone`, `zones` in replies and snapshots | `entity`, `entities` |

`entity_id` carries the entity's UUID (`entities.id`, stored as text), not the `public_id` slug.

Approving a campaign no longer creates a row for the stand: the entity already exists.

### 4.3 Code and docs

- Types, files and functions are renamed to match (`src/data/zones.json` becomes `entities.json`, `ZONE_BY_ID` becomes `ENTITY_BY_ID`).
- `demo-data/zones.json` becomes `demo-data/settings.json`: which entities are in the demo, their crowd settings and the scenario.
- Screens say **"entity"**, like the code.
- Saved browser data gets new keys, so old demo state and queued taps are discarded.
- `algorithms/engine/` is updated with the app.
- Updated docs: README, `docs/ai-engine.md`, `database.md`, `simulation.md`, `tap-contract.md`, `crowd-and-activations.md`, `demo-data/README.md`.
- Left as history: old migrations, `docs/superpowers/`, `docs/rebuild/`, research notes, `nibiru-data/`.

## 5. Database change

One new migration adds the columns, copies the current zone values onto the entities, renames the tables and columns, redefines the affected functions from their latest versions, and drops `zones`. Tests are written first, following `supabase/SQL.md`.

## 6. Fan app (`app/`)

Left out for now. It calls the same database with the old names, so it stops working against the new one.

## 7. Release

The old apps stop working against the new database, and the new apps against the old one.

1. Build and test on a feature branch, with the mock and the in-memory database.
2. With your approval, update the live database and deploy the web app together.
3. Reload any open `/ops`, `/led` and phone tabs.

## 8. Done when

- `npm run check` passes.
- A search for "zone" finds it only in the files left as history and in the new migration.
- The demo night runs in the mock: a bottleneck, an approval, a tap, a completed quest, a partner quest.

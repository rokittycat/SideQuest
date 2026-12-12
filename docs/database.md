# QUESTLINE: Database (Supabase)

**Last updated:** 2026-12-12

Postgres on Supabase holds all live activity. It loads the demo set in `demo-data/`: 11 game places, 15 brands and the events of 4 and 5 September, copied from the raw extraction in `nibiru-data/`.

## 1. Setup in one minute

```mermaid
flowchart LR
  A["demo-data/*.json"] -->|"npm run db:generate"| B["supabase/seed.sql<br/>src/data/zones.json, scenario.json<br/>public/site-map.json"]
  B -->|"npm run db:setup (first time)<br/>npm run db:update (later)"| C[("Supabase project")]
  M["supabase/migrations/*.sql"] -->|db:setup| C
  C --> D["/tap /ops /led<br/>VITE_SUPABASE_URL + ANON_KEY"]
```

1. Copy `.env.example` to `.env.local` and fill in `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD`. Run `npx supabase login` once, or set `SUPABASE_ACCESS_TOKEN`.
2. `npm run db:setup` links the project, applies the migrations and loads the seed.
3. In the Supabase SQL editor run `select set_ops_passcode('your-passcode');`. There is no default: the passcode is a secret, set in the database and never stored in the repo.
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` and in Vercel, then `npm run dev`.
5. When `nibiru-data/` or `demo-data/zones.json` changes: `npm run db:update`. It pushes new migrations, then runs `seed.sql` itself (the CLI's own seeding skips a file it has loaded before) and asks you to confirm the write. It syncs reference data, including removals; quests that point at a removed place go with it.

Without the two `VITE_` variables the app runs on the in-browser mock.

The schema and calls follow [tap-contract.md](tap-contract.md). Where the build goes beyond the spec it is listed under "Beyond the spec" below.

## 2. What is imported

| Source file | Table | Rows | Notes |
| --- | --- | --- | --- |
| `locations.json` | `locations` | 8 | Center Stage sits under Promenade |
| `entities.json` | `entities` | 26 | 11 game places and 15 brands |
| `events.json` | `events` | 8 | Bucharest local times converted to `timestamptz` |
| `venue-geometry.geojson` | not in the database | | Kept as a static file; `public/site-map.json` is a slim projected copy for the SVG map |
| `demo-data/zones.json` | `zones`, `scenario` | 26 zones | Game zones are real entities; the scenario names the real headliner (event 298) |

## 3. Tables

```mermaid
erDiagram
  locations ||--o{ events : hosts
  entities ||--o| zones : "is a"
  zones ||--|| zone_state : "live numbers"
  zones ||--o{ taps : "tapped at"
  zones ||--o{ quests : "from / to"
  quests ||--o{ quest_offers : offers
  bands ||--o{ quest_offers : receives
  bands ||--o{ taps : makes
  scenario }o--|| events : headliner
  campaigns ||--o{ quests : launches
  zones ||--o{ zone_history : sampled
```

| Group | Tables |
| --- | --- |
| Reference (seeded) | `locations`, `entities`, `events`, `zones`, `scenario`, `game_config` |
| Live (written only by functions) | `taps`, `bands`, `quests`, `quest_offers`, `zone_state`, `alerts`, `sim_history`, `sim_state` |
| Demo set (seeded, functions only) | `demo_fans`, `demo_campaigns`, `campaign_history`, `place_history`; `restore_demo()` copies them into the live tables on every reset |
| Partner (live, functions only) | `profiles`, `consent_log`, `campaigns`, `partner_estimates`, `zone_history`, `partner_secret` (kept on reset) |
| Private | `sim_host` (host lock row), `ops_config` (passcode hash) |

Columns use the spec names: `zones` (`zone_id`, `kind`, `capacity`, `service_rate`, `linked_activation`, `quest_allowed`, `polygon`), `zone_state` (`occupancy`, `queue_len`, `wait_min`, `forecast_wait_10`, `flag`), `bands` (`hype_level`, `last_interrupt_at`), `taps` (`event_id` unique, `ts_client`, `received_at`, `outcome`, `quest_id`), `quests` (`title`, `body`, `copy`, `accepts`, `status`, `risk_tier`, `expires_at`), `quest_offers` (`state`, `shown_at`, `accepted_at`, `completed_at`, `deadline_at`). Ids for bands and events are uuids. Zone ids are the real entity ids (for example `ursus-beer-station`) instead of the spec's examples such as `bar_b`.

## 4. Calls

```mermaid
flowchart TD
  subgraph Phone["/tap (anon key)"]
    t["tap()"]
    a["quest_accept() / quest_decline()"]
    s["public_snapshot()"]
  end
  subgraph Ops["/ops (anon key + ops passcode)"]
    o["ops_approve, ops_close_quest<br/>ops_set_emergency, ops_set_speed, ops_set_running<br/>ops_reset, ops_claim_host, ops_snapshot"]
    p["sim_write_state(batch)"]
  end
  t & a & o & p --> DB[("Tables")]
  DB --> s
  p --> L["run_quest_lifecycle()<br/>expiry, cap, density"]
```

Profile and partner calls are listed in [tap-contract.md](tap-contract.md), section 16. They ship in migrations `0005_partner.sql` to `0013_demo_mocks.sql` (`0007` adds `zones.idle_fill`); on a project set up earlier, apply them with `npm run db:update`, before deploying the app that needs them.

The decision order inside `tap()` and the reply shapes are in [ai-engine.md](ai-engine.md). Other rules:

| Rule | Where |
| --- | --- |
| De-duplicate by `event_id`; a resend returns the stored reply with `duplicate: true` | `tap()` |
| Phone clock within 10 min of the server; at most 5 taps per band in 10 s | `tap()` (`clock_skew`, `rate_limited`) |
| 1 interrupt per band per 3 min, one offer per band per quest | `tap()` |
| Quest cap, counted in the same transaction as the accept | `quest_accept()` |
| Destination density below 80% | proposal, `ops_approve`, `tap()`, every `sim_write_state` |
| No quests to or from `quest_allowed = false` zones | proposal, `ops_approve`, `tap()` |
| Proposals expire after 2 min unapproved | lifecycle |
| Emergency: no interrupts, and the kill switch closes every quest | `ops_set_emergency()`, `tap()` |
| Times always come from the server clock (the phone's `ts` is only used for the skew check) | every function |

## 5. Security

- Row Level Security is on for every table. The anon key can read `zone_state` and `quests` (and so receive them over Realtime), call `tap`, `quest_accept` and `quest_decline`, and nothing else on the tables. It cannot read `taps`, `bands`, `quest_offers`, the host lock or the passcode hash, and cannot write any table.
- Ops calls check the passcode inside the database. `set_ops_passcode()` is not callable from the browser.
- Realtime publishes only `zone_state` and `quests`. Phones poll and never open a Realtime connection. The sim host writes at most once per second.

### 5.1 Beyond the spec

These go past the spec's list of anonymous calls and are kept as small as possible:
- `public_snapshot(band_id)` returns what a screen needs and the spec leaves open: the sim clock, the emergency message (phones must see it), and the caller's own band and offers. It never returns other bands. `ops_snapshot(passcode)` adds the alert feed, impact history and hashed audience dots.
- `ops_*` helpers for emergency, speed, pause, reset and the host lock.
- Extra columns, each marked `(extra)` in `0001_schema.sql`: `quests.sim_accepts` (simulated agents), `quests.closed_reason`, `taps.result` (the stored reply), `zone_state.confidence`, `zones.lat/lng`.
- `tap()` ignores a tap older than 2 minutes for interrupts, so an offline replay never shows a late quest (spec test 9).
- Duplicate check runs before the clock check, so a late resend of an accepted tap is still just a duplicate.

## 6. Resetting live data

A reset returns the game to the start of the scripted night without touching the venue data.

| Wiped (live) | Kept (static) |
| --- | --- |
| `taps`, `bands`, `quests`, `quest_offers`, `alerts`, `sim_history`, profiles, consent log and partner campaigns | `entities` (stands, partners, activities), `events`, `locations`, `zones` |
| Live numbers in `zone_state` (wait, density, flags, audience counts) | `scenario` (headliner, hot bar, quiet zone), `game_config` (safety limits) |
| `sim_state`: clock back to the start (23:38), speed 1×, running, no emergency, impact zeroed | `ops_config` (the passcode) and the `sim_host` lock |

Three ways to do it, all calling the same SQL (`reset_live_data()`):

| Way | When |
| --- | --- |
| **Reset** button on `/ops` | Between rehearsals. Asks for confirmation and says what it wipes |
| `npm run db:reset` | From a laptop, without opening the app. Needs `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and the ops passcode (`OPS_PASSCODE` or it asks). Type `RESET` to confirm, or pass `-- --yes` |
| `select reset_live_data();` in the SQL editor | No passcode needed because the SQL editor is already privileged. Not callable from the browser |

Every reset bumps `sim_state.epoch`. The sim-host tab sees the new value and restarts from the database, so it cannot write stale impact numbers back. Phones keep their anonymous band id and simply start a fresh band record on their next tap; unsent taps older than 10 minutes are rejected as `clock_skew`.

Do **not** use `supabase db reset` for this: it drops and rebuilds the whole database, including the venue data. If you ever need to reload the venue data itself, use `npm run db:update`.

The reset arrived in migration `0004_reset.sql`. On a project set up earlier, apply it with `npm run db:update`.

## 7. Tests

`supabase/tests/partner.test.sql` covers profiles and partner campaigns, and `npm run db:test` runs both files.

`supabase/tests/questline.test.sql` covers the spec's acceptance tests 1 to 11 (test 12, the 200-client load test, is not scripted yet), plus the seed, passcode, host lock, clock skew, rate limit, approval expiry, kill switch, snapshot privacy and anon permissions. It rolls back when done. Run it against a scratch database:

```bash
TEST_DB_URL=postgresql://... npm run db:test
```

Later migrations: new functions are executable by `anon` by default on Supabase. Revoke that in the same migration unless the browser should call them (see the end of `0003_security.sql`).

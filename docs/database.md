# SideQuest (QUESTLINE): Database (Supabase)

**Last updated:** 2026-12-12

Postgres on Supabase holds all live activity. It loads the demo set in `demo-data/`: 11 game places, 15 brands and the events of 4 and 5 September, copied from the raw extraction in `nibiru-data/`.

## 1. Setup in one minute

```mermaid
flowchart LR
  A["demo-data/*.json"] -->|"npm run db:generate"| B["supabase/seed.sql<br/>src/data/entities.json, scenario.json<br/>public/site-map.json"]
  B -->|"npm run db:setup (first time)<br/>npm run db:update (later)"| C[("Supabase project")]
  M["supabase/migrations/*.sql"] -->|db:setup| C
  C --> D["/tap /ops /led<br/>VITE_SUPABASE_URL + ANON_KEY"]
```

1. Copy `.env.example` to `.env.local` and fill in `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD`. Run `npx supabase login` once, or set `SUPABASE_ACCESS_TOKEN`.
2. `npm run db:setup` links the project, applies the migrations and loads the seed.
3. In the Supabase SQL editor run `select set_ops_passcode('your-passcode');`. There is no default: the passcode is a secret, set in the database and never stored in the repo.
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` and in Vercel, then `npm run dev`.
5. When `nibiru-data/` or `demo-data/settings.json` changes: `npm run db:update`. It pushes new migrations, then runs `seed.sql` itself (the CLI's own seeding skips a file it has loaded before) and asks you to confirm the write. It syncs reference data, including removals; quests that point at a removed place go with it.

Without the two `VITE_` variables the app runs on the in-browser mock.

The schema and calls follow [tap-contract.md](tap-contract.md). Where the build goes beyond the spec it is listed under "Beyond the spec" below.

## 2. What is imported

| Source file | Table | Rows | Notes |
| --- | --- | --- | --- |
| `locations.json` | `locations` | 8 | Center Stage sits under Promenade |
| `entities.json` | `entities` | 26 | 11 game places and 15 brands |
| `events.json` | `events` | 8 | Bucharest local times converted to `timestamptz` |
| `venue-geometry.geojson` | not in the database | | Kept as a static file; `public/site-map.json` is a slim projected copy for the SVG map |
| `demo-data/settings.json` | `entities`, `scenario` | 26 entities | Game settings per entity; the scenario names the real headliner (event 298) |

## 3. Tables

```mermaid
erDiagram
  locations ||--o{ events : hosts
  entities ||--|| entity_state : "live numbers"
  entities ||--o{ taps : "tapped at"
  entities ||--o{ quests : "from / to"
  quests ||--o{ quest_offers : offers
  bands ||--o{ quest_offers : receives
  bands ||--o{ taps : makes
  scenario }o--|| events : headliner
  campaigns ||--o{ quests : launches
  entities ||--o{ entity_history : sampled
```

| Group | Tables |
| --- | --- |
| Reference (seeded) | `locations`, `entities`, `events`, `scenario`, `game_config` |
| Live (written only by functions) | `taps`, `bands`, `quests`, `quest_offers`, `entity_state`, `alerts`, `sim_history`, `sim_state` |
| Demo set (seeded, functions only) | `demo_fans`, `demo_campaigns`, `campaign_history`, `place_history`; `restore_demo()` copies them into the live tables on every reset |
| Partner (live, functions only) | `profiles`, `consent_log`, `campaigns`, `partner_estimates`, `entity_history`, `partner_secret` (kept on reset) |
| Private | `sim_host` (host lock row), `ops_config` (passcode hash) |

`entities` holds both the venue details and the game settings (`kind`, `capacity`, `service_rate`, `quest_allowed`, `polygon`, `short_name`, `display_name`, `sort_order`, `idle_fill`). `entity_state` holds the live numbers (`occupancy`, `queue_len`, `wait_min`, `forecast_wait_10`, `flag`). Everywhere else, `entity_id`, `from_entity` and `to_entity` hold the entity's UUID (`entities.id`, stored as text). `public_id` is a readable slug and is never sent as an `entity_id`.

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

Profile and partner calls are listed in [tap-contract.md](tap-contract.md), section 16. They ship in migrations `0005_partner.sql` to `0013_demo_mocks.sql` (`0016_entities_only.sql` merges the game settings into `entities`); on a project set up earlier, apply them with `npm run db:update`, before deploying the app that needs them.

The decision order inside `tap()` and the reply shapes are in [ai-engine.md](ai-engine.md). Other rules:

| Rule | Where |
| --- | --- |
| De-duplicate by `event_id`; a resend returns the stored reply with `duplicate: true` | `tap()` |
| Phone clock within 10 min of the server; at most 5 taps per band in 10 s | `tap()` (`clock_skew`, `rate_limited`) |
| 1 interrupt per band per 3 min, one offer per band per quest | `tap()` |
| Quest cap, counted in the same transaction as the accept | `quest_accept()` |
| Destination density below 80% | proposal, `ops_approve`, `tap()`, every `sim_write_state` |
| No quests to or from `quest_allowed = false` entities | proposal, `ops_approve`, `tap()` |
| Proposals expire after 2 min unapproved | lifecycle |
| Emergency: no interrupts, and the kill switch closes every quest | `ops_set_emergency()`, `tap()` |
| Times always come from the server clock (the phone's `ts` is only used for the clock check and, for a late tap, its capture time) | every function |

## 5. Security

- Row Level Security is on for every table. The anon key can read `entity_state` and `quests` (and so receive them over Realtime), call `tap`, `quest_accept` and `quest_decline`, and nothing else on the tables. It cannot read `taps`, `bands`, `quest_offers`, the host lock or the passcode hash, and cannot write any table.
- Ops calls check the passcode inside the database. `set_ops_passcode()` is not callable from the browser.
- `/ops` and `/led` get an empty Realtime Broadcast ping (`questline-live`, `changed`) when the published picture changes, and poll every 4 s as backup. Phones poll and never open a Realtime connection. The sim host writes at most once per second.
- `public_snapshot` serves the copy the host publishes (`live_cache`) plus the caller's own offers, and works it out live when that copy is older than 5 s.

### 5.0 Demo-grade access, and what production needs

This access design is good enough for a demo on a public link. It is **not** production-grade, and these are the known gaps:

- **Partner functions trust public IDs.**
  - `partner_campaigns(p_stand_id)` and `partner_set_enabled(p_stand_id, …)` are callable by `anon` and keyed on the stand's public entity id.
  - So anyone with the publishable key (it is in the bundle) can read any brand's results and switch any brand's campaign off.
  - The `/partner` login is a demo picker, not authentication.
- **The ops passcode is weak.**
  - It is stored as unsalted SHA-256, with a minimum of 4 characters.
  - `ops_verify` is callable by `anon` with no attempt limit.
  - That passcode gates the emergency broadcast to every phone and LED wall.
- **Profiles are keyed only by `band_id`.**
  - That is fine for the demo's random virtual band.
  - If the band id ever becomes the physical wristband's NFC UID, anyone with a reader could read or delete a stranger's profile.
- **Small abuse paths.**
  - The estimate rate limit is keyed on a `partner_id` the client chooses.
  - `partner_submit` lets anyone fill the ops approval queue.

What is already right and stays:
- RLS is on every table.
- The browser never writes a table.
- No personal data is readable.
- `public_snapshot` returns only the caller's own band.
- Location is write-only and is deleted when its switch goes off.

What production needs:
1. **Supabase Auth with roles.**
   - Roles: `ops` staff, and one `partner` account per brand.
   - Every ops and partner function checks `auth.uid()` and the role, not a passcode or a public id. A partner may only see and switch its own brand's campaigns.
2. **Ops sign-in with lockout**, instead of the shared passcode. At minimum: a salted slow hash, a passcode of at least 16 characters, and a lockout after failed attempts in `ops_check`.
3. **Wristband binding.**
   - A profile is bound to a band through a signed link: the wristband provider's token, or a one-time code printed with the band.
   - It is never keyed by the raw NFC UID.
4. **Readers authenticated as devices.**
   - Each wristband reader gets its own key and is rate-limited per device.
   - Reader taps carry `p_sent_at` (see the late taps rule above).
5. **Rate limits** for submissions and estimates, keyed on the signed-in account.

### 5.1 Beyond the spec

These go past the spec's list of anonymous calls and are kept as small as possible:
- `public_snapshot(band_id)` returns what a screen needs and the spec leaves open: the sim clock, the emergency message (phones must see it), and the caller's own band and offers. It never returns other bands. `ops_snapshot(passcode)` adds the alert feed, impact history and hashed audience dots.
- `ops_*` helpers for emergency, speed, pause, reset and the host lock.
- Extra columns, each marked `(extra)` in `0001_schema.sql`: `quests.sim_accepts` (simulated agents), `quests.closed_reason`, `taps.result` (the stored reply), `entity_state.confidence`, `entities.sort_order`.
- `tap()` ignores a tap older than 2 minutes for interrupts, so an offline replay never shows a late quest (spec test 9).
- Late taps (0024): with `p_sent_at` (the sender's clock when that attempt went out) the clock check is on `p_sent_at`. A tap kept offline (a phone without signal, a wristband reader without Wi-Fi) is accepted up to 12 hours late (`game_config.max_late_s`). It is logged with its capture time on the server clock (`taps.ts_client`), it can complete a quest accepted in time, but it never starts a quest or counts as presence. Without `p_sent_at` the old 10-minute rule on `ts` stays.
- Replays and late completions (0026): a tap with `p_sent_at` counts towards the rate limit by its capture time, so a replayed offline backlog is not cut. A late tap completes an offer only if it was made between the accept and the deadline, and its capture time is never later than its receipt. The capture time still comes from the sender: in production only a reader's `ts` should be trusted (see 5.0).
- Duplicate check runs before the clock check, so a late resend of an accepted tap is still just a duplicate.
- Live mode matches the mock (0028): a quest the planner closes (queue back to normal, a better destination) is closed with `host_close_quest`, recorded as `closed_expired` with the planner's reason; `ops_close_quest` stays the ops action (`closed_by_ops`). Every snapshot's offers carry `ended`, why a card ended early. `sim_moves` returns arrivals per crowd quest (fans with the app plus the simulated crowd, `completed + sim_completed`), the count the /ops impact card shows; queue minutes saved is credited once per arrival (`src/engine/distill.ts`). Partner campaigns are not crowd moves.

## 6. Resetting live data

A reset returns the game to the start of the scripted night without touching the venue data.

| Wiped (live) | Kept (static) |
| --- | --- |
| `taps`, `bands`, `quests`, `quest_offers`, `alerts`, `sim_history`, profiles, consent log and partner campaigns | `entities` (stands, partners, activities), `events`, `locations` |
| Live numbers in `entity_state` (wait, density, flags, audience counts) | `scenario` (headliner, hot bar, quiet entity), `game_config` (safety limits) |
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

## Location share

`location_share(p_band_id, p_lat, p_lon, p_accuracy_m, p_ts)` keeps the latest position per wristband in `band_locations`.
It needs a saved profile with the location switch on (never under 16), keeps no history, and forgets the position when the
switch is turned off or the profile is deleted. Nothing reads it yet. Reply: `ok`, or `rejected` with `bad_request`,
`no_profile`, `no_consent` or `clock_skew`. In the app: `partner.shareLocation(band, { lat, lon, accuracy_m, ts })`.

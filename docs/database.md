# Database (Supabase)

Postgres on Supabase holds all live activity. The place names, stands and schedule are the real NIBIRU data from `nibiru-data/`.

## Setup in one minute

```mermaid
flowchart LR
  A["nibiru-data/*.json<br/>supabase/zones.config.json"] -->|"npm run db:generate"| B["supabase/seed.sql<br/>src/data/zones.json, scenario.json<br/>public/site-map.json"]
  B -->|"npm run db:setup (first time)<br/>npm run db:update (later)"| C[("Supabase project")]
  M["supabase/migrations/*.sql"] -->|db:setup| C
  C --> D["/tap /ops /led<br/>VITE_SUPABASE_URL + ANON_KEY"]
```

1. Copy `.env.example` to `.env.local` and fill in `SUPABASE_PROJECT_REF` and `SUPABASE_DB_PASSWORD`. Run `npx supabase login` once, or set `SUPABASE_ACCESS_TOKEN`.
2. `npm run db:setup` links the project, applies the migrations and loads the seed.
3. In the Supabase SQL editor run `select set_ops_pin('your-pin');`. The default PIN is `questline`.
4. Put `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` and in Vercel, then `npm run dev`.
5. When `nibiru-data/` or `supabase/zones.config.json` changes: `npm run db:update`. It syncs reference data (including removals) and never touches taps, bands or quests.

Without the two `VITE_` variables the app runs on the in-browser mock.

## What is imported

| Source file | Table | Rows | Notes |
|---|---|---|---|
| `locations.json` | `locations` | 8 | Center Stage sits under Promenade |
| `entities.json` | `entities` | 175 | Real stands only (`is_dummy = false`) |
| `events.json` | `events` | 145 | Bucharest local times converted to `timestamptz` |
| `venue-geometry.geojson` | not in the database | | Kept as a static file; `public/site-map.json` is a slim projected copy for the SVG map |
| `supabase/zones.config.json` | `zones`, `scenario` | 11 zones | Game zones are real entities; the scenario names the real headliner (event 298) |

## Tables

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
```

| Group | Tables |
|---|---|
| Reference (seeded) | `locations`, `entities`, `events`, `zones`, `scenario`, `game_config` |
| Live (written only by functions) | `taps`, `bands`, `quests`, `quest_offers`, `zone_state`, `alerts`, `sim_history`, `sim_state` |
| Private | `sim_host` (host lock token), `ops_config` (PIN hash) |

`taps.event_id` is the primary key, so a replay from the offline outbox can never double count.

## Functions (all server logic)

```mermaid
flowchart TD
  subgraph Phone["/tap (anon key)"]
    t["tap()"]
    r["respond_to_offer()"]
    s["live_snapshot()"]
  end
  subgraph Ops["/ops (anon key + ops PIN)"]
    o["approve / reject / end_quest<br/>set_emergency, set_speed, set_running<br/>reset_scenario, claim_sim_host"]
    p["sim_publish(token, batch)"]
  end
  t & r & o & p --> DB[("Tables")]
  DB --> s
  p --> L["run_quest_lifecycle()<br/>expiry, cap, density"]
```

| Rule | Where |
|---|---|
| De-duplicate by `event_id` | `tap()` |
| 1 interrupt per band per 3 min, once per quest | `tap()` (`game_config.cooldown_s`) |
| Quest cap, enforced with a row lock | `tap()`, `respond_to_offer()`, lifecycle |
| Destination density cap 80% | proposal, approval, every publish, `tap()` |
| Proposals expire after 2 min unapproved | lifecycle |
| Emergency overrides every tap and closes all quests | `set_emergency()`, `tap()` |
| Times always come from the server clock | every function (`now()`) |

## Security

- Row Level Security is on for every table. The anon key can read public state (zones, zone state, quests, alerts, events, entities) and run the functions above. It cannot read `taps`, `bands`, `quest_offers`, the host token or the PIN hash, and cannot write any table.
- `live_snapshot()` returns only the caller's own band and offers. Other phones appear as hashed dots.
- Ops functions check the PIN inside the database. `set_ops_pin()` is not callable from the browser.
- Realtime publishes only `zone_state`, `quests`, `alerts`, `sim_state`. Phones poll and never open a Realtime connection. The sim host writes at most once per second (about a dozen messages), well under the Free limit of 100 per second.

## Tests

`supabase/tests/questline.test.sql` covers the seed, the PIN, the host lock, cooldown, dedupe, cap, density block, approval expiry, kill switch, snapshot privacy and anon permissions. It rolls back when done. Run it against a scratch database:

```
TEST_DB_URL=postgresql://... npm run db:test
```

Later migrations: new functions are executable by `anon` by default on Supabase. Revoke that in the same migration unless the browser should call them (see the end of `0003_security.sql`).

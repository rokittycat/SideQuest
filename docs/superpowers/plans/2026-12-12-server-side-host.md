# Server-side Host and Live Data Implementation Plan

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the crowd engine out of the browser, count real fan taps, serve one shared crowd picture, and signal changes over Realtime Broadcast.

**Architecture:** A Vercel Function in the main (root) deployment runs the existing TypeScript engine against the existing SQL functions once a second; Supabase Cron starts it while the simulation runs. After each tick it publishes the public snapshot into a one-row cache; phones read that copy plus their own offers. Ops and LED get a Broadcast ping and re-read, with polling as backup.

**Tech Stack:** TypeScript, Vite SSR build (no new dependencies), Vercel Functions (Hobby: 300 s maximum), Supabase (Postgres, Realtime, pg_cron, pg_net), React.

**Spec:** the architecture review in chat, points 1–4. Point 5 (history recording for AI) is out of scope by the user's choice.

## Global Constraints

- No new history storage. The existing `sim_history` (300 rows, wait chart) stays as it is.
- No new dependencies.
- No new test files unless the user asks. Verify with the commands in each task; throwaway SQL checks live outside the repo.
- Read `supabase/SQL.md` before each migration. Never edit an applied migration. Revoke every new function from `public, anon, authenticated`, then grant only what the app calls. `delete`/`update` inside functions need a `where`.
- The mock in `src/mock/` holds the same rules as the database: change both.
- Do not edit `app/src/vendor/questline/`. Signatures of `public_snapshot` and `ops_snapshot` stay, so the fan app keeps working.
- Commit to `main`, no branches. Stage only this plan's files (`.gitignore` already has an unrelated change).
- Ask before any live database write or deploy.

## Review Focus

- Function and an old `/ops` tab both running: exactly one writes; the other stands by.
- A new function run takes over mid-night: quests keep working; the forecast and v2 planner warm up again without duplicate quests.
- Function stops: phones must not keep showing a frozen crowd picture (cache older than 5 s is ignored).
- One band tapping at several places: counted once, at the latest. The demo fans' real taps count too.
- A stranger sending Broadcast messages with the public key: at most one extra read per 200 ms, no content shown from the message.

---

### Task 1: Host loop that runs anywhere

**Files:**
- Create: `src/host/snapshot.ts`, `src/host/hostLoop.ts`
- Modify: `src/backend/supabase.ts`, `src/engine/pick.ts`

**Interfaces (produces):**
- `fromSnapshot(raw: any, now?: number): { state: LiveState; offset: number }` — the body of today's `fromSnapshot`, `shiftQuest`, `shiftOffer`, with no module state.
- `type Rpc = <T = any>(fn: string, args: Record<string, unknown>) => Promise<T>`
- `createHost(o: { rpc: Rpc; passcode: () => string | null; tabId: string; decide: Decide }): { tick(): Promise<'hosting' | 'standby'>; claim(force: boolean): Promise<boolean> }`
- `createDecider(engine: 'v1' | 'v2'): Decide` in `pick.ts`, where `type Decide = (d: LiveState, now: number) => ReturnType<typeof proposeV2>`; `decide` and `ENGINE` stay exported.

`hostLoop.ts` imports nothing that touches `localStorage`, `location` or `import.meta.env`.

- [ ] **Step 1:** Move the snapshot parsing into `snapshot.ts`; `supabase.ts` sets its `serverOffset` from the returned `offset`.
- [ ] **Step 2:** Move the body of `hostTick` into `createHost().tick()`. Differences from today: it reads `ops_snapshot` itself (no browser state), calls `partner_tick` through `rpc` (not awaited, errors logged), and lets errors throw to the caller. `trend` and `isHost` live inside the instance.
- [ ] **Step 3:** `supabase.ts` `hostTick` becomes a wrapper around one `createHost` instance, keeping the `ticking` guard, the silent `catch` and the `refresh()` after a tick.
- [ ] **Step 4:** Verify: `npm run check` passes.
- [ ] **Step 5:** Commit `host: the sim host loop no longer depends on the browser`.

### Task 2: The host runs on Vercel; Ops only views and approves

**Files:**
- Create: `worker/host.ts`, `api/host.js`, `tsconfig.worker.json`, `supabase/host-cron.sql`
- Modify: `tsconfig.json` (reference it), `package.json`, `vercel.json`, `scripts/deploy.mjs`, `.env.example`, `.gitignore` (`dist-host`), `src/backend/types.ts`, `src/backend/mock.ts`, `src/backend/supabase.ts`, `src/lib/api.ts`, `src/pages/OpsPage.tsx`, `docs/deploy.md`

**Interfaces:**
- Consumes: `createHost`, `createDecider`.
- Produces: `runHost(env: NodeJS.ProcessEnv, maxMs: number): Promise<'done' | 'standby'>` in `worker/host.ts`; `POST /api/host` with header `x-host-secret`; `Backend.hostsInBrowser: boolean` (mock `true`; Supabase `true` only with `?host=browser`, the fallback).

- [ ] **Step 1:** `runHost`: client with `persistSession: false`, `tabId` = `vercel_<random>`, claim without force; return `standby` at once if another host is live. Otherwise `tick()` every 1000 ms until `maxMs`, a lost lock, or (read after each tick) the simulation is stopped and `crowd_source` is not `fans`.
- [ ] **Step 2:** `api/host.js`: Node handler. 401 unless `x-host-secret` equals `HOST_SECRET`; 500 naming any missing one of `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `OPS_PASSCODE`, `HOST_SECRET`; else `await runHost(process.env, 280_000)` imported from `../dist-host/host.js`. `vercel.json`: `"functions": { "api/host.js": { "maxDuration": 300 } }`. The import goes through a bundle because `src/` uses extensionless and JSON imports that plain Node cannot load.
- [ ] **Step 3:** `package.json`: `"host:build": "vite build --ssr worker/host.ts --outDir dist-host"`; `build` becomes `tsc -b && vite build && npm run host:build`; add `worker` to the oxlint paths. `tsconfig.worker.json`: `tsconfig.app.json` options, `types: ["node", "vite/client"]`, `include: ["worker"]`.
- [ ] **Step 4:** `deploy.mjs`: push `OPS_PASSCODE` and `HOST_SECRET` to Vercel with the other variables. They have no `VITE_` prefix, so they never reach the browser. Add both to `.env.example`.
- [ ] **Step 5:** `supabase/host-cron.sql` (run by hand in the SQL editor, not a migration: the test database has no `pg_cron`). Enable `pg_cron` and `pg_net`; the URL and secret come from Vault (`host_url`, `host_secret`):

```sql
select cron.schedule('questline-host', '5 seconds', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'host_url'),
    headers := jsonb_build_object('x-host-secret',
      (select decrypted_secret from vault.decrypted_secrets where name = 'host_secret')),
    timeout_milliseconds := 290000)
  from sim_state s, game_config c
  where s.id = 1 and c.id = 1 and (s.running or c.crowd_source = 'fans')
$$);
```

`crowd_source` comes from Task 3; run this file after both migrations.

- [ ] **Step 6:** Ops: without `hostsInBrowser`, start no tick interval and hide "Take over"; the badge reads `HOST LIVE` when the heartbeat is under 10000 ms old, else `HOST IDLE` if the simulation is stopped, else `HOST DOWN`.
- [ ] **Step 7:** `docs/deploy.md`: the two new variables, the Vault secrets, the cron file, and `select cron.unschedule('questline-host');` to turn it off.
- [ ] **Step 8:** Verify: `npm run check` passes and `dist-host/host.js` exists. After Task 3, on a preview deployment (ask first): `POST /api/host` without the header returns 401, not the app page.
- [ ] **Step 9:** Commit `host: a Vercel function runs the crowd engine; ops views and approves`.

### Task 3: Real fan taps in the crowd estimate

**Files:**
- Create: `supabase/migrations/0019_fan_counts.sql`
- Modify: `src/engine/crowd.ts`, `src/host/hostLoop.ts`, `src/mock/simulation.ts`, `docs/simulation.md`

**Interfaces (produces):**
- `fan_counts(p_passcode text) returns jsonb` → `{ "source": "sim"|"fans", "people_per_fan": n, "counts": { entity_id: bands } }`
- `interface FanCounts { source: 'sim' | 'fans'; people_per_fan: number; counts: Record<string, number> }`
- `fromTaps(d: LiveState, taps: TapCounts, trend: Trend, fans?: FanCounts)`

**Rule:** one fan counts as 10 people for 10 festival minutes: a band counts once, at its latest accepted non-sim tap inside that window. With the simulation, 10 festival minutes are `10 / (0.5 * speed)` real seconds (20 s at 1x, 2 s at 10x); in `fans` mode they are 600 s.
`sim` (default): `occupancy = simTaps * TAP_PEOPLE + fans * people_per_fan`, only for places with a sim count (as today).
`fans` (real event): `occupancy = fans * people_per_fan` for every place, no simulated counts.

- [ ] **Step 1:** Migration: add to `game_config` `people_per_fan real not null default 10`, `fan_window_min real not null default 10`, `crowd_source text not null default 'sim' check (crowd_source in ('sim','fans'))`. Add `fan_counts` (`security definer`, calls `ops_check`, grant to `anon, authenticated`), counting with:

```sql
select entity_id, count(*) from (
  select distinct on (band_id) band_id, entity_id from taps
   where source <> 'sim' and outcome <> 'rejected'
     and received_at > now() - make_interval(secs => v_window_s)
   order by band_id, received_at desc) latest
 group by entity_id
```

  where `v_window_s = cfg.fan_window_min * 60` in `fans` mode, else `cfg.fan_window_min / (0.5 * sim_state.speed)`.

- [ ] **Step 2:** `fromTaps`: apply the rule, round occupancy.
- [ ] **Step 3:** `hostLoop`: call `fan_counts`; work out the crowd when `source === 'fans'` or there are sim counts. In `fans` mode no `/admin` moves the clock, so send `clock = previous + real minutes since the last tick` in the `sim_write_state` payload, otherwise forecast, history and planner stand still.
- [ ] **Step 4:** Mock `step()`: build `FanCounts` (`source: 'sim'`, 10 per fan, window `10 / (SIM_MIN_PER_SEC * speed)` seconds) from `d.bands[*].last_tap` and pass it to `fromTaps`. `fans` mode is database only; say so in `docs/simulation.md`.
- [ ] **Step 5:** Verify: `npm run check`; then a throwaway SQL file in the scratchpad (one band tapping two places, one `sim` tap) run with `npm run test:db -- <file>`, asserting the band counts only at the second place.
- [ ] **Step 6:** Commit `crowd: real fan taps count towards occupancy`.

### Task 4: One shared snapshot

**Files:**
- Create: `supabase/migrations/0020_live_cache.sql`
- Modify: `src/host/hostLoop.ts`

**Interfaces (produces):** `publish_snapshot(p_passcode text) returns void`; `public_snapshot` unchanged in name and reply shape.

- [ ] **Step 1:** Migration: table `live_cache (id int primary key check (id = 1), body jsonb not null, sig text not null default '', built_at timestamptz not null default now())`, RLS on, all revoked from `anon, authenticated`.
  - `publish_snapshot`: `ops_check`, upsert `snapshot_core(null)`; grant to `anon, authenticated`.
  - `my_snapshot(p_band uuid, p_body jsonb) returns jsonb` (not granted): `offers` and `bands` with the expressions from `snapshot_core` in `0016`; `quests` = the cached ones plus quests offered to this band in the last 30 minutes that are not among them, ordered by `created_at`.
  - `public_snapshot` (still `stable security definer`, same bad-UUID handling): if a row with `built_at > now() - interval '5 seconds'` exists, return `body || {server_now: ms(now())}` and, with a band, `|| my_snapshot(...)`; otherwise `snapshot_core(v_band)` as today.
- [ ] **Step 2:** `hostLoop`: call `publish_snapshot` after `sim_write_state` succeeds.
- [ ] **Step 3:** Verify: `npm run check`; throwaway SQL: with an offered quest, `public_snapshot(band)` minus `server_now` is the same before and after `publish_snapshot`, and a `built_at` 6 s old falls back to live data.
- [ ] **Step 4:** Commit `db: phones read one cached crowd picture plus their own offers`.

### Task 5: Broadcast ping, slow polling

**Files:**
- Create: `supabase/migrations/0021_broadcast.sql`
- Modify: `src/backend/supabase.ts` (`start()` and the header comment), `docs/database.md`

**Interfaces:** channel `questline-live`, event `changed`, empty payload, public. No data in the message, because anyone with the public key can send on a public channel.

- [ ] **Step 1:** Migration: redefine `publish_snapshot` so `sig = md5((body - 'server_now')::text)`; when it differs from the stored one and `to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null` (absent in the test database), `perform realtime.send('{}'::jsonb, 'changed', 'questline-live', false)`.
- [ ] **Step 2:** `start()`: replace the `postgres_changes` subscriptions with the broadcast one. Throttle, not debounce: if no refresh is scheduled, schedule one in 200 ms, so a flood cannot postpone it forever. Poll every 4000 ms on `/ops` (keeps the host badge honest while nothing changes), 10000 ms on `/led`; phones stay at 4000 ms without Realtime.
- [ ] **Step 3:** Verify: `npm run check`.
- [ ] **Step 4:** Commit `live: ops and LED refresh on a broadcast ping`.

---

## Rollout (each step needs a yes)

1. Apply migrations 0019–0021 to the live project. They work with the old client.
2. Close old `/ops` tabs, then `npm run deploy` (client and function together).
3. Add the two Vault secrets and run `supabase/host-cron.sql`.
4. On the live site: press START and see `HOST LIVE` within 5 s; tap from a phone and see the place's count rise; approve a quest and see it on `/led` within 2 s; stop the simulation and see `HOST IDLE`.

Deploying before the migrations breaks the host (`fan_counts` missing).

## Hosting limits (Vercel Hobby, checked in Vercel's docs through web search)

- 360 GB-hours of memory a month at 2 GB per function: about 180 hours of host running. Fine for demos, not for running all month, so the cron only calls while the simulation runs.
- 4 active CPU-hours a month. CPU per tick is not measured; watch the usage page after the first runs.
- Vercel's own cron runs once a day on Hobby, hence Supabase Cron.
- Partner offers are only delivered while the host runs, so not while the simulation is stopped.

## Not covered

- Load testing the phone polling.
- Signed wristband IDs and per-user ops logins.

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# SideQuest (QUESTLINE)

A festival game and crowd-steering demo on the NIBIRU site: React, Supabase, Vercel.

## Commands

| Command | Use |
| --- | --- |
| `npm run dev` | Main app on http://localhost:5173 |
| `npm run check` | Typecheck, lint, unit tests, database tests, build. Run before saying a change works |
| `npm test` | Unit tests (`scripts/*.test.mjs`, `node --test`), including the static SQL checks |
| `node --test scripts/partnerMock.test.mjs` | One unit test file |
| `npm run test:db` | Every migration + seed applied to in-memory Postgres (PGlite), then `supabase/tests/*.test.sql` |
| `npm run test:db -- supabase/tests/partner.test.sql` | One SQL test file |
| `npm run db:generate` | Rebuild `supabase/seed.sql`, `src/data/*.json`, `public/site-map.json` from `demo-data/` |
| `cd app && npm test` | Fan app (vitest). Not part of the root `check` |

`.env.local` may point at the live Supabase project. To try the app without it, set `VITE_USE_MOCK=1`.
Ask before anything that writes to the live project (`db:setup`, `db:update`, `db:reset`), and before deploying.

## Git

Commit and deploy straight to `main`; no feature branches. Keep testing light: run only what the change needs, once.

## SQL

Read [supabase/SQL.md](supabase/SQL.md) before writing or changing a migration.
The in-browser mock (`src/mock/`) holds the same rules as the database: change both, with tests.
New functions are executable by everyone by default: every migration revokes its own, then grants only what the browser calls.

## Architecture

**Screens** (`src/pages/`, routes in `src/App.tsx`): `/tap` fan phone, `/admin` runs the simulated crowd (sends taps), `/ops` control room (passcode), `/led` projector, `/profile` consent, `/partner` brand campaigns (demo login).

**One backend seam.** Screens import only from `src/lib/api.ts`, which picks `src/backend/supabase.ts` (when `VITE_SUPABASE_URL` + key are set) or `src/backend/mock.ts` (in-browser, `src/mock/`). Both implement `Backend` in `src/backend/types.ts`. Partner calls have the same split (`partnerSupabase.ts` / `mock/partner.ts`).

**All rules live in SQL.** The browser never writes tables: RLS denies them, and every write is a `security definer` function in `supabase/migrations/` (tap contract: `docs/tap-contract.md`). Ops functions take `p_passcode` and call `ops_check`. Phones poll `public_snapshot`; `/ops` and `/led` re-read on a Realtime broadcast ping.

**The sim host loop** (`src/host/hostLoop.ts`): one host at a time (lease via `ops_claim_host`) reads taps, rebuilds crowd numbers (`engine/crowd.ts`), forecasts (`engine/engine.ts`), decides quests (`engine/pick.ts`: v1 rules or v2 planner in `engine/v2/`, chosen with `?engine=v2` / `HOST_ENGINE`), then writes via `sim_write_state` and `publish_snapshot`. It runs on Vercel (`api/host.js` loads `dist-host/host.js`, built from `worker/host.ts` by `npm run host:build`, triggered every 5 s by Supabase Cron in `supabase/host-cron.sql`), or in an `/ops` tab with `?host=browser`.

**Taps go through an offline outbox** (`src/lib/outbox.ts`, IndexedDB): saved first, replayed in order; the server dedupes on `event_id`.

**Data flow:** `nibiru-data/` (raw extraction) → `scripts/build-demo-data.mjs` → `demo-data/` → `db:generate` → seed + `src/data/`. Database work uses `demo-data/` only. Places are "entities" (the old "zone" names map onto them).

**Other projects in the repo** (separate tooling, not built by the root app):
- `app/`: the fan PWA (own `package.json`, vitest). `app/src/vendor/questline/` is a copy of `src/{lib,backend,mock,engine,host,data}`: do not edit it; re-copy after changing `src/`.
- `map/`: vanilla-JS 2D/3D site map plus Python build tools; serve the repo root with `python -m http.server 8770` and open `/map/web/app.html?edition=nibiru`.
- `algorithms/`: research docs, Python simulator/tuner, and the TS planner that `src/engine/v2/` ports (the copies have drifted).

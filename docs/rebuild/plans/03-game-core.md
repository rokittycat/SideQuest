# Game Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The contract, enforced by the database and mirrored by a mock.

**Spec:** [../specs/03-game-core.md](../specs/03-game-core.md)

## Global Constraints

Values come from spec section 3. Every rule is tested in SQL and in the mock.

## Review Focus

Two accepts for the last place; the same `event_id` sent concurrently; an offline tap replayed after its quest ended; a destination filling between approval and tap; a second `/ops` tab.

---

### Task 1: Contract, types and limits

**Files:** `docs/tap-contract.md` (from spec 2 to 8), `src/rules/game.ts`, `src/lib/types.ts`, `src/lib/zones.ts`, `src/backend/types.ts`.

**Interfaces:** `GAME` (spec 3, camelCase); `TapEvent`, `TapReply`, `OfferReply`, `OpsApproveReply`, `Quest`, `QuestOffer`, `Band`, `ZoneState`, `LiveState`; `zoneLevel(s): 'ok'|'busy'|'bad'` (busy: wait ≥ 7 or fill ≥ 0.6; bad: wait ≥ 12, fill ≥ 0.8 or bottleneck); `walkMinutes(a, b)` = max(1, round(metres/80)); `formatClock(minutes)`; `Backend` with `useLiveState`, `tap`, `questAccept`, `questDecline`, the ops calls, `hostTick(tabId, seconds)`, `takeOverHost`, `TICK_MS`, `HOST_STALE_MS`.

- [ ] Tests for `zoneLevel` boundaries, `walkMinutes`, `formatClock(1418) === '23:38'`. Fail, implement, pass, commit.

### Task 2: Schema and security

**Files:** `supabase/migrations/0001_schema.sql`, `0004_security.sql`, `supabase/tests/security.test.sql`.

- [ ] Test: anon cannot select from `taps`, `bands`, `quest_offers`, `ops_config`, cannot insert anywhere, can read `zone_state` and `quests`. Fail, write tables (spec 4) and table grants (spec 8), pass, commit. Function grants go into `0004_security.sql` in Task 3, with the functions.

### Task 3: Server functions

**Files:** `supabase/migrations/0002_game.sql`, `supabase/tests/game.test.sql`.

- [ ] Write one assertion block per case, rolled back at the end: duplicate id → one row, `duplicate`; flagged zone with approved quest → card; again within 3 min → `ok`; cap reached → `closed/full`, never exceeded; destination ≥ 80% → no card, approve refused; no-quest zone → never; accept then tap in time → `quest_complete`; late → `ok`, offer expired; bad input → nothing stored; skew; rate limit; approval expiry; kill switch; non-host write → `ok:false`; reset keeps venue data and bumps `epoch`.
- [ ] Run, fail. Implement spec 5 to 7 in the order of spec 6. Pass, commit.

### Task 4: Mock backend

**Files:** `src/mock/{store,tapRules}.ts`, `src/backend/mock.ts`, `src/mock/tapRules.test.ts`.

**Interfaces:** state in `localStorage` key `questline:state`, synced with `BroadcastChannel('questline')`; `update(fn)` is read-modify-write.

- [ ] Port every case of Task 3 as a Vitest test. Fail, implement, pass, commit.

### Task 5: Supabase adapter

**Files:** `src/lib/{supabase,api,band}.ts`, `src/backend/supabase.ts`.

**Interfaces:** `api.ts` exports the chosen `Backend`; `getVirtualBand()` stores a UUID under `questline:band`.

- [ ] Correct server clock offset from `server_now`. `/tap` polls every 4 s without Realtime; `/ops` and `/led` poll every 2 s and subscribe to `zone_state` and `quests`, debounced 200 ms. Passcode in `sessionStorage`.
- [ ] Test `uuid()` without `crypto.randomUUID`, and the time conversion. Commit.

### Task 6: Parity and reset tools

**Files:** `src/rules/parity.test.ts`, `scripts/db.mjs`, `scripts/reset-live.mjs`.

- [ ] Test: load migrations in PGlite, read `game_config`, assert it equals `GAME`. Commit.
- [ ] `db.mjs generate|setup|update` wraps `npx supabase@latest`; `reset-live.mjs` calls `ops_reset` after the user types `RESET` (or `--yes`). Never run against a live project without asking. Commit.

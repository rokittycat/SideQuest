# QUESTLINE: Game core spec

**Last updated:** 2026-12-12

## 1. Purpose

The tap and quest contract, the database that enforces it, and an in-browser mock with identical behaviour.

## 2. Principles

One tap path for phones, simulation and readers. The server decides. Safety is enforced in one database transaction. `event_id` makes resends harmless. No identity beyond a random band id. A tap works with no quest.

## 3. Limits

| Name (`game_config` / `src/rules/game.ts`) | Value |
| --- | --- |
| `cooldown_s` | 180 |
| `density_cap` | 0.8 |
| `approval_s` | 120 |
| `quest_duration_s` | 600 (default; a proposal may set its own) |
| `skew_s` | 600 |
| `rate_limit_n` / `rate_window_s` | 5 / 10 |
| `late_tap_s` | 120 |
| `host_stale_s` | 5 |

## 4. Tables

Reference: `locations`, `entities`, `events`, `zones`, `scenario`, `game_config`. Live: `bands`, `taps`, `quests`, `quest_offers`, `zone_state`, `alerts`, `sim_history`, `sim_state` (with `epoch`). Private: `sim_host`, `ops_config` (SHA-256 passcode hash).

| Table | Key fields |
| --- | --- |
| `zones` | `zone_id`, `name`, `short_name`, `kind` bar/stage/gate/activation/rest, `capacity`, `service_rate`, `quest_allowed`, `polygon`, `lat`, `lng` |
| `zone_state` | `occupancy`, `queue_len`, `wait_min`, `forecast_wait_10`, `flag` none/bottleneck/quiet, `confidence`, `audience_taps` |
| `bands` | `band_id`, `hype_level` 0-5, `last_interrupt_at` |
| `taps` | `tap_id`, `event_id` unique, `band_id`, `zone_id`, `type` pos/gate/totem/redeem, `source` audience/sim/nfc, `ts_client`, `received_at`, `outcome` ok/interrupted/rejected, `result` |
| `quests` | `from_zone`, `to_zone`, `title`, `body`, `copy {en,ro}`, `reward_lei`, `window_min`, `cap`, `accepts`, `sim_accepts`, `completed`, `declined`, `status` proposed/approved/closed_full/closed_expired/closed_by_ops, `risk_tier`, `expires_at`, `closed_reason` |
| `quest_offers` | unique `(quest_id, band_id)`, `state` shown/accepted/declined/completed/expired, `deadline_at`, `expires_at` |

## 5. Calls

| Call | Reply |
| --- | --- |
| `tap(p_event_id, p_band_id, p_zone_id, p_type, p_ts, p_source)` | `ok {tap_id, zone{zone_id,wait_min}, note?}`, `quest {tap_id, offer_id, quest}`, `quest_complete {tap_id, quest_id, reward_lei, hype_level}`, `rejected {reason: unknown_zone\|bad_request\|clock_skew\|rate_limited}`; resend adds `duplicate: true` |
| `quest_accept(p_offer_id, p_band_id)` | `accepted {offer_id, reward_lei, deadline_at}`, `closed {reason: full\|expired\|ops}`, `already_done {state}`, `rejected` |
| `quest_decline(...)` | `declined {offer_id}`, `already_done`, `rejected` |
| `public_snapshot(p_band_id)` | `server_now`, `sim{clock,speed,running,agents,epoch}`, `emergency`, `zones` (with `fill`), last 30 `quests`, the caller's `offers` (30 min) and `bands` |
| `ops_snapshot(p_passcode, p_band_id)` | the above plus `host`, `impact`, 60 `alerts`, hashed `audience` (90 s, 400), 120 `history` |
| `ops_approve(p_passcode, p_quest_id)` | `approved` or `refused {not_proposed\|expired\|density}` |
| `ops_close_quest`, `ops_set_emergency`, `ops_set_speed` (1 or 10), `ops_set_running`, `ops_reset`, `ops_verify`, `ops_claim_host(p_passcode, p_tab_id, p_force)` | |
| `sim_write_state(p_passcode, p_tab_id, p_payload)` | `{ok}`; payload `{clock, impact, zones[], history, quest_progress[], proposals[], alerts[], close[]}` |

Ids and timestamps arrive as text, so bad input returns `bad_request`, not a database error. Snapshot times are epoch milliseconds; `tap` replies use ISO 8601.

## 6. Order inside `tap()`

1. Validate; unknown zone or bad field is rejected and not stored.
2. Known `event_id`: return the stored reply.
3. Clock differs by more than `skew_s` (sim exempt): store as rejected.
4. 5 accepted taps from the band in 10 s (sim exempt): store as rejected.
5. Insert; lock the band.
6. Accepted offer for this zone before its deadline: if fill ≥ cap, `ok` with `note: reward_pending_zone_full`; else complete it, hype +1.
7. Offer a quest only if: source audience or sim, no emergency, zone allows quests, tap not late, an approved unexpired quest from here, destination allowed and below the cap, quest not full (else close it), band not interrupted within `cooldown_s`, never offered this quest.
8. Plain `ok`.

## 7. Lifecycle and safety

Proposed quests expire after `approval_s`; low risk is auto-approved; high risk is never approved. Approved quests close when the destination reaches the cap, accepts reach `cap`, or time ends. Accepted offers stay valid until their deadline. The cap check and increment happen under a row lock. An emergency closes every open quest and blocks new offers. A proposal is refused for a disallowed or full zone, or if that source had a quest open or created in the last 60 s.

## 8. Security

Row Level Security on every table. The anon key reads only `zone_state` and `quests` (also published to Realtime) and executes only the calls in section 5. `set_ops_passcode` (minimum 4 characters) and `reset_live_data` are SQL editor only. A reset wipes live tables, bumps `epoch`, and keeps venue data, limits, passcode and host lock.

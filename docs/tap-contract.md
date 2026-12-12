# QUESTLINE: technical spec, tap and quest contract (v0.2, 2026-12-12)

Status: **implemented** in `supabase/migrations/` (schema, `tap()` and the other calls) and in the app (`src/backend/`, `src/mock/`). v0.2 records what was built; changes from v0.1 are marked **(built)**. The decisions in section 14 are settled. Run `npm run db:test` for the acceptance tests in section 13 (test 12, the load test, is not scripted yet). Plan doc (source of truth for scope): https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn. Items marked **(assumption)** are proposals, not facts from the plan.

## 1. Purpose and scope

Defines the one action the whole demo rests on: **a simulated wristband tap**, and what the system sends back. It covers the data model, the calls, the decision rules inside `tap()`, the quest lifecycle, the offline behavior and the acceptance tests.

Out of scope: the simulation and engine internals (separate brief), screen layouts (separate brief), real Banca Transilvania / Event Platform Systems integration, real NFC readers beyond the stretch note in section 12.

## 2. Principles

1. **One tap path.** Audience phones, the simulation and (stretch) a USB NFC reader all send the same event to the same function. Only `source` differs.
2. **The server decides.** The phone never decides whether to show a quest, whether a quest is full, or whether a reward is granted.
3. **Safety lives in the database function.** Cooldowns, quest caps and the full-zone block are enforced inside `tap()` in one transaction, never only in the UI.
4. **Idempotent by design.** The same `event_id` can be sent any number of times and counts once.
5. **No identity.** `band_id` is an anonymous random ID. No name, email, login or location trail.
6. **Wristband-first.** A tap works with no quest; a quest is an interrupt on top, never a requirement.

## 3. Components and where each runs

| Component | Runs on | Role |
| --- | --- | --- |
| `/tap`, `/ops`, `/led` | Vercel (React + Vite + Tailwind, in this repo) | The three screens |
| `tap()` and the other calls in section 5 | Supabase (Postgres functions, called over RPC) | All rules and state changes |
| Simulation and engine | `/ops` tab on the presenter laptop ("sim host") | Generates simulated taps, writes zone state, proposes quests |
| Live updates | Supabase Realtime | `/ops` and `/led` subscribe; audience phones do not |

Audience phones do not open Realtime: the quest arrives as the reply to the tap. Reason: Supabase Realtime allows 200 concurrent connections and 100 messages per second on Free, 500 and 500 on Pro ([Supabase](https://supabase.com/docs/guides/realtime/limits)).

## 4. Data model

Tables are described by purpose and fields. Types are indicative; exact SQL is written during the build.

### 4.1 `zones` (static, seeded from the zone map)

| Field | Type | Notes |
| --- | --- | --- |
| `zone_id` | text, primary key | **(built)** The real NIBIRU entity id, e.g. `ursus-beer-station`, `aryo-gaming`, `center-stage`. The 11 zones are listed in `supabase/zones.config.json`. Examples elsewhere in this spec (`bar_b`, `gaming`) are illustrative |
| `name` | text | Display name |
| `kind` | enum | `bar`, `stage`, `gate`, `activation`, `rest` (the build uses `bar`, `stage`, `activation`) |
| `capacity` | integer | People the zone holds comfortably |
| `service_rate` | number | People served per minute (bars, gates); null otherwise |
| `linked_activation` | text | Name of the real on-site activity this zone represents |
| `quest_allowed` | boolean | False for front-of-stage and other no-quest zones. **(built)** False for every `stage`: such a zone never sends or receives a quest |
| `polygon` | text | SVG path for the map. **(built)** The building footprint from `venue-geometry.geojson`, in site-map metres |
| `short_name`, `lat`, `lng`, `entity_public_id`, `sort_order` | | **(built, extra)** Map label, real coordinates and the link to `entities` |

### 4.2 `bands` (virtual bands)

| Field | Type | Notes |
| --- | --- | --- |
| `band_id` | uuid, primary key | Created on the phone, stored in browser storage |
| `created_at` | timestamp | Server time |
| `source` | enum | `audience`, `sim` |
| `hype_level` | integer 0–5 | Cosmetic. Starts at 0 |
| `last_interrupt_at` | timestamp | For the cooldown rule |

### 4.3 `taps` (append-only log)

| Field | Type | Notes |
| --- | --- | --- |
| `event_id` | uuid, unique | Idempotency key; set by the sender |
| `band_id` | uuid | |
| `zone_id` | text | |
| `type` | enum | `pos`, `gate`, `totem`, `redeem` |
| `source` | enum | `audience`, `sim`, `nfc` |
| `ts_client` | timestamp | When the sender says the tap happened |
| `received_at` | timestamp | Server time; **the ordering truth (assumption)** |
| `outcome` | enum | `ok`, `interrupted`, `rejected` |
| `tap_id` | uuid, primary key | **(built)** Returned in every reply. `event_id` stays unique |
| `result` | jsonb | **(built, extra)** The reply, returned again with `duplicate: true` on a resend |
| `quest_id` | uuid, nullable | Quest shown, if interrupted |

### 4.4 `zone_state` (live numbers, one row per zone)

| Field | Type | Notes |
| --- | --- | --- |
| `zone_id` | text | |
| `occupancy` | integer | People currently in the zone |
| `queue_len` | integer | People waiting |
| `wait_min` | number | Estimated wait (Little's Law: people in line ÷ service rate) |
| `forecast_wait_10` | number | 10-minute forecast |
| `flag` | enum | `none`, `bottleneck`, `quiet` |
| `confidence`, `audience_taps` | | **(built, extra)** Flag confidence and taps from real phones, for the ops table |
| `updated_at` | timestamp | |

Density is `occupancy / capacity`. **(built)** Neither `wait_min` nor `queue_len` is estimated from real taps yet. With the v2 engine they come from the demo crowd model (`queue_len` = people queuing, `wait_min` = `queue_len ÷ service rate`, and a bar's `occupancy` is its queue scaled so `occupancy / capacity` is the queue's share of the bar's capacity). With the scripted v1 night `wait_min` is scripted and `queue_len` is `wait_min × service_rate`. See [simulation.md](simulation.md).

### 4.5 `quests`

| Field | Type | Notes |
| --- | --- | --- |
| `quest_id` | uuid | |
| `from_zone` | text | Zone whose taps get interrupted |
| `to_zone` | text | Destination zone |
| `title`, `body` | text | RO and EN variants stored in `copy` (JSON); template fallback |
| `reward_lei` | integer | **(built)** Activation credit shown in the card (demo value only). `0` means information only: the card shows no reward |
| `window_min` | integer | Minutes to reach the destination after accepting |
| `cap` | integer | Maximum accepts before the quest closes |
| `accepts` | integer | Counter, updated inside the same transaction |
| `status` | enum | `proposed`, `approved`, `closed_full`, `closed_expired`, `closed_by_ops` |
| `risk_tier` | enum | `low`, `medium`, `high` (from the plan). **(built)** `low` only for a `cap` below 50 (section 7) |
| `expires_at` | timestamp | **(built)** Proposed: the approval deadline (2 minutes). Approved: the end of the quest (10 minutes after approval) |
| `sim_accepts`, `completed`, `declined`, `closed_reason`, `closed_at` | | **(built, extra)** Accepts by simulated agents (the cap counts `accepts + sim_accepts`), ops counters, and the text shown on `/ops` and `/led` |
| `kind` | enum, nullable | **(built, extra)** `substitute` (another bar now) or `time_shift` (an activation now, the bar after the surge). Set by the v2 engine; null for v1 quests |
| `created_clock`, `live_from_clock` | number | **(built, extra)** Sim clock when the quest was created and when it went live (approved). The v2 engine plans in sim minutes |

### 4.6 `quest_offers` (one per band per quest shown)

| Field | Type | Notes |
| --- | --- | --- |
| `offer_id` | uuid | |
| `quest_id`, `band_id` | uuid | Unique pair: one offer per band per quest |
| `state` | enum | `shown`, `accepted`, `declined`, `completed`, `expired` |
| `shown_at`, `accepted_at`, `completed_at` | timestamp | |
| `deadline_at` | timestamp | `accepted_at` + `window_min` |
| `expires_at` | timestamp | **(built, extra)** How long the card can be answered: the smaller of `shown_at + window_min` and the quest's `expires_at` |

## 5. Calls

All calls are Supabase RPC: `POST /rest/v1/rpc/<name>` with a JSON body, using the project's anonymous key. Writes to tables are blocked for that key (section 10).

**(built)** Parameters are prefixed `p_` and ids and `ts` are sent as text (uuid and ISO 8601 strings), so that a malformed value comes back as `rejected` / `bad_request` instead of a database error. For example `tap(p_event_id, p_band_id, p_zone_id, p_type, p_ts, p_source)`. Timestamps in replies are ISO 8601 strings.

| Call | Caller | Purpose |
| --- | --- | --- |
| `tap` | `/tap`, sim host, (stretch) USB reader | Record a tap; maybe return a quest |
| `quest_accept` | `/tap` | Accept a shown quest |
| `quest_decline` | `/tap` | Decline a shown quest |
| `ops_approve` | `/ops` | Approve a proposed quest. **(built)** Returns `approved`, or `refused` with a reason (`not_proposed`, `expired`, `density`) |
| `ops_close_quest` | `/ops` | Kill switch for one quest. **(built)** Also used to reject a proposal |
| `sim_write_state` | sim host | Write `zone_state` rows and propose quests. **(built)** One batched call per second. Also takes `close: [{quest_id, reason}]`: quests the engine ends itself, closed as `closed_expired` with that reason before the new proposals in the same transaction |
| Read `zone_state`, `quests` | `/ops`, `/led` | Via table reads and Realtime |
| `public_snapshot` | all screens | **(built, extra)** One read for what the spec leaves open: sim clock, the emergency message, and the caller's own band, offers and rewards. Never other bands |
| `ops_snapshot`, `ops_verify`, `ops_claim_host`, `ops_set_emergency`, `ops_set_speed`, `ops_set_running`, `ops_reset`, `ops_set_mode` | `/ops` | **(built, extra)** Passcode-protected: alert feed and impact history, passcode check, the sim-host lock, the emergency broadcast, speed and pause, the reset between rehearsals, and the switch between demo nights and engines (NIBIRU or Beach, Please!; v2 or the scripted v1, which is NIBIRU only) |

### 5.1 `tap` request

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `event_id` | uuid | yes | Generated once per tap, reused on every resend |
| `band_id` | uuid | yes | Created by the phone on first visit |
| `zone_id` | text | yes | Must exist in `zones` |
| `type` | enum | yes | `pos`, `gate`, `totem`, `redeem`; audience map taps use `totem` **(assumption)** |
| `ts` | ISO 8601 string | yes | Sender's clock; may be wrong |
| `source` | enum | yes | `audience`, `sim`, `nfc` |

Example:

```json
{
  "event_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "band_id": "3b241101-e2bb-4255-8caf-4136c566a962",
  "zone_id": "bar_b",
  "type": "totem",
  "ts": "2026-12-12T23:41:07Z",
  "source": "audience"
}
```

### 5.2 `tap` response

Always HTTP 200 for a valid request; the body says what happened.

**Variant A: plain tap**

```json
{ "result": "ok", "tap_id": "…", "zone": { "zone_id": "bar_b", "wait_min": 6 } }
```

**Variant B: quest interrupt**

```json
{
  "result": "quest",
  "tap_id": "…",
  "offer_id": "…",
  "quest": {
    "quest_id": "…",
    "title": "Skip the queue",
    "body": "Bar B: ~18 min wait. Bar 12 is 3 min away and much shorter: tap there within 7 min for 10 lei activation credit.",
    "from_zone": "bar_b",
    "to_zone": "bar_12",
    "reward_lei": 10,
    "window_min": 7,
    "expires_at": "2026-12-12T23:46:07Z"
  }
}
```

**Variant C: duplicate event**: the stored result of the first call, plus `"duplicate": true`. It never re-runs the rules and never counts again.

**Variant E: quest complete** (see 5.4): `{ "result": "quest_complete", "tap_id": "…", "quest_id": "…", "reward_lei": 10, "hype_level": 1 }`.

**(built)** Variant A can carry `"note": "reward_pending_zone_full"` when a band taps the destination of an accepted offer while that zone is over density: the tap is plain, the reward stays pending. Variant B also carries `quest.copy` (`{ en: {title, body}, ro: {title, body} }`) next to `title` and `body`, and its `expires_at` is the card's deadline.

**Variant D: rejected**

```json
{ "result": "rejected", "reason": "unknown_zone" }
```

Reasons: `unknown_zone`, `bad_request`, `clock_skew`, `rate_limited`. The tap is not stored for `bad_request` and `unknown_zone`. **(built)** It is stored with outcome `rejected` for `clock_skew` and `rate_limited`, and a resend returns that stored rejection.

### 5.3 `quest_accept` and `quest_decline`

Request: `{ "offer_id": "…", "band_id": "…" }` (sent as `p_offer_id`, `p_band_id`). **(built)** `accepted` returns `{ offer_id, reward_lei, deadline_at }`.

| Result | Meaning |
| --- | --- |
| `accepted` | Offer moves to `accepted`; deadline set; reward is **pending**, not paid |
| `declined` | Offer moves to `declined`; the original tap stays logged; the engine records the ignore |
| `closed` with `reason` `full` | The quest reached its cap (or its destination filled up) before the accept; shows "Aryo Gaming is full now" |
| `closed` with `reason` `expired` | Past `expires_at` |
| `closed` with `reason` `ops` | **(built)** Ops closed the quest, or the kill switch was used |
| `rejected` with `reason` `bad_request` | **(built)** Malformed ids, or no such offer for that band |
| `already_done` | Offer was already accepted, declined or completed (idempotent) |

### 5.4 Completion

There is no separate call. When a band with an `accepted` offer taps the quest's `to_zone` before `deadline_at`, `tap()` moves the offer to `completed`, returns `{ "result": "quest_complete", "reward_lei": 10 }`, and raises `hype_level` by one (max 5).

## 6. Decision logic inside `tap()`

Runs as one transaction. Steps in order; the first matching step decides.

1. **Validate** fields and that `zone_id` exists. Else `rejected`.
2. **Deduplicate** on `event_id`. If it exists, return the stored result with `duplicate: true`. **(built)** This runs before the clock check, so a late resend of an accepted tap is still just a duplicate, never a `clock_skew`.
3. **Clock check:** if `ts` is more than 10 minutes from server time, reject with `clock_skew` unless `source` is `sim`.
4. **Rate limit:** more than 5 taps from one band in 10 seconds returns `rate_limited`. Rejected taps do not count towards the limit; `sim` is exempt.
5. **Insert** the tap with `received_at = now()`.
6. **Completion check:** if the band has an `accepted` offer whose `to_zone` equals this zone and the deadline has not passed, complete it and return `quest_complete`. Accepted offers past their deadline become `expired` here. **(built)** If the destination is at or above 80% density the offer is not completed: the reply is a plain `ok` with `note: reward_pending_zone_full`.
7. **Interrupt check.** Return a quest only if all of these hold:
   - an `approved` quest exists with `from_zone` equal to this zone;
   - the quest is not expired and `accepts < cap`;
   - the band's `last_interrupt_at` is more than 3 minutes ago;
   - the band has no existing offer for this quest;
   - the destination zone is allowed (`quest_allowed`) and its density is below 80% of capacity;
   - the source is `audience` or `sim`;
   - **(built)** no emergency message is active, the tapped zone itself has `quest_allowed`, and the tap is not older than 2 minutes (so an offline replay never shows a late quest, test 9).
8. If the interrupt check passes: create the offer (`shown`), set `last_interrupt_at`, return Variant B. Otherwise return Variant A.

`accepts` is incremented in `quest_accept`, in the same transaction that checks `accepts < cap`, so two simultaneous accepts cannot exceed the cap. **(built)** The check runs under a row lock on the quest and counts simulated accepts too.

## 7. Quest lifecycle

```
proposed ──(ops approves)──> approved ──> closed_full      (accepts reached cap)
    │                            ├──────> closed_expired   (expires_at passed)
    │                            └──────> closed_by_ops    (kill switch)
    └──(ops ignores / times out) ─────> closed_expired
```

- The engine creates `proposed` quests when a zone flag is `bottleneck` and a destination with spare capacity exists. **(built)** The v2 engine also closes its own quests (planned window done, queue back to normal, better destination found) through `sim_write_state`'s `close` list; they end as `closed_expired` with that reason.
- **(built)** `ops_approve` refuses a high-risk quest, a destination at or above 80% density and a no-quest destination, closes the quest as `closed_by_ops` and raises a critical alert. A quest that fills up or whose destination fills up closes as `closed_full` with the reason text ("cap reached", "Aryo Gaming is full now"). Rejecting a proposal and the kill switch close it as `closed_by_ops`. The database enforces expiry, cap and density on every `sim_write_state` call and every `tap`.
- Risk tiers: **low** (a quest for fewer than 50 people) auto-approves; **medium** (50 people or more) needs one-click approval and expires after 2 minutes if not approved; **high** (anything near a zone above 80% density) is never approved and only raises an alert. **(built)** The 50-person limit is `game_config.auto_approve_cap`; `sim_write_state` downgrades a `low` proposal with a larger `cap` to `medium`. The v1 engine's 600-person quests are always medium.
- **(built)** No new quest from a zone within half a sim minute of the last one (sim clock, `created_clock`), on top of the "one open quest per source zone" rule.
- Closing a quest does not cancel offers already `accepted`; those can still complete until their deadline unless the destination is over density (then the reward stays pending and the card says so) **(assumption)**.

## 8. Safety rules (hard-coded, not tunable at runtime except the kill switch)

| Rule | Value | Where enforced |
| --- | --- | --- |
| Interrupts per band | 1 per 3 minutes | `tap()` step 7 |
| Quest cap | `cap` accepts, then closes | `quest_accept` |
| Auto-approval | Only for fewer than 50 people | `sim_write_state` |
| Destination density | Below 80% of capacity | `tap()` step 7 and `ops_approve` |
| No-quest zones | `quest_allowed = false` | `tap()` step 7 |
| Emergency override | Any emergency message replaces every quest on every screen | `/led`, `/tap` UI |
| Kill switch | `ops_close_quest` closes a quest at once | `/ops` |

Not modeled in the demo: age gating (the audience is anonymous). Rewards are activation credit, never drink credit, so no quest offers alcohol. In the real system partner-targeted quests still need age checks for under-18 bands; flag that as out of scope in the pitch.

## 9. Offline behavior (the `/tap` outbox)

- Each tap is written to the browser's local storage (IndexedDB) with its `event_id` **before** any network call.
- When offline (a real drop, or the demo's offline switch), taps stay in the outbox and the UI shows "Saved, will sync" and a pending count.
- On reconnect, the outbox sends taps in order through the same `tap` call, one at a time, with exponential backoff and random jitter. The retry delay starts at 1 second and doubles up to 30 seconds. **(built)** The demo's offline switch also makes the first two replays fail half the time, so the backoff is visible.
- Replayed taps use the original `ts`. The rules in section 6 run against server time, so a tap replayed after its quest expired is logged as a plain tap and returns Variant A, never a late quest.
- A quest accepted offline is not possible in the demo: accept and decline need the network. The quest card shows "Connecting…" and retries until the card expires. **(built; the plan's offline accept applies to the real app, not this demo.)**
- Rewards show **pending** until the destination tap is confirmed by the server.

## 10. Security and access

| Item | Rule |
| --- | --- |
| Anonymous key | Can call `tap`, `quest_accept`, `quest_decline`, and read `zone_state` and `quests`. **(built)** Plus `public_snapshot` and the passcode-protected `ops_*` calls from section 5. It cannot read `taps`, `bands`, `quest_offers`, the host lock or the passcode hash |
| Direct table writes | Blocked by Row Level Security for the anonymous key |
| `ops_approve`, `ops_close_quest`, `sim_write_state` | Require an ops passcode sent in the request, checked inside the function. **(built)** The hash lives in `ops_config` and is set once with `select set_ops_passcode('…')` in the SQL editor; there is no default and nothing in the repo |
| Sim host | One at a time; a lock row (`sim_host`) in the database, taken with `ops_claim_host`; a second `/ops` tab opens read-only and takes over if the host stops for 5 seconds |
| Data | No names, emails or accounts; `band_id` is random; raw taps wiped by `ops_reset` between rehearsals. **(built)** `ops_reset` calls `reset_live_data()`, which clears taps, bands, quests, offers, alerts and the live numbers and restarts the simulation, and keeps all venue data, the safety limits and the passcode (see `docs/database.md`) |

## 11. Limits and performance targets

| Item | Target |
| --- | --- |
| `tap` response time | Under 300 ms at ~200 concurrent audience clients **(assumption; verify in the load test)** |
| Sim host updates | At most 2 batched `zone_state` writes per second |
| Audience concurrency | About 150 phones on Supabase Free; upgrade to Pro for demo day if more are expected |
| `/tap` page weight | Under 200 KB, no map tiles (map is an inline SVG) |

## 12. Stretch: real USB NFC reader

A local script on the laptop reads the card UID, hashes it, and calls `tap` with `source: "nfc"` and `type: "pos"` or `"totem"`. No change to the function. The hashed UID replaces `band_id`.

## 13. Acceptance tests

| # | Test | Expected |
| --- | --- | --- |
| 1 | Send the same `event_id` twice | One row in `taps`; second reply has `duplicate: true` |
| 2 | Tap a flagged zone with an approved quest | Quest card returned; offer `shown` |
| 3 | Tap the same flagged zone again within 3 minutes | Plain `ok` |
| 4 | Fill the quest to `cap`, then one more accept | `closed` with `full`; counter never exceeds `cap` |
| 5 | Destination density above 80% | No quest returned; `/ops` approval refused |
| 6 | Tap a zone with `quest_allowed = false` | Never a quest |
| 7 | Accept, then tap the destination in time | `quest_complete`; hype level +1 |
| 8 | Accept, then tap after the deadline | Plain `ok`; offer `expired` |
| 9 | Go offline, tap twice, go online | Both taps arrive in order; one row each; no late quest |
| 10 | Send with a missing field or unknown zone | `rejected`; nothing stored |
| 11 | Direct insert into `taps` with the anonymous key | Refused |
| 12 | 200 scripted clients tap for 2 minutes | No error above 1%, cap never exceeded, no duplicate rows |

## 14. Decisions (settled)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Final zone list and ids | 11 real NIBIRU zones in `supabase/zones.config.json`; ids are entity ids (for example `ursus-beer-station`). Two demo nights: "Smiley @ NIBIRU Center Stage" ending at 23:45, and Beach, Please! 2026 with Future ending on the Main Stage at 02:20 (`src/engine/scenarios.ts`) |
| 2 | Audience tap `type` | Always `totem` |
| 3 | Clock-skew and rate limits | 10 minutes; 5 taps in 10 seconds (both in `game_config`) |
| 4 | Reward display | Lei activation credit in the card (demo value only); no drink credit. `0` lei = information only |
| 7 | Auto-approval | Only quests for fewer than 50 people (2026-12-12) |
| 5 | Ops passcode | A shared secret, hashed in the database and set from the SQL editor |
| 6 | Accepted offers after the quest closes | Still honoured until their deadline; if the destination is then over 80% the reward stays pending |

## 15. Not done yet

- Test 12: the 200-client load test (k6) is not written.
- `wait_min` and the forecast come from the demo crowd model (v2) or the script (v1), not from real taps. Feeding real `pos` and queue-entrance `totem` rates into the planner is a change to the join-rate input only (`algorithms/04-sensing-and-forecasting.md`).
- The stretch items in section 12 (USB NFC reader) and squads.

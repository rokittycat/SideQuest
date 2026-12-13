# QUESTLINE: Tap and quest contract

**Last updated:** 2026-12-12 · **Version:** 0.2

Status: **implemented** in `supabase/migrations/` (schema, `tap()` and the other calls) and in the app (`src/backend/`, `src/mock/`). v0.2 records what was built; changes from v0.1 are marked **(built)**. The decisions in section 14 are settled. Run `npm run db:test` for the acceptance tests in section 13 (test 12, the load test, is not scripted yet). Plan doc (source of truth for scope): https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn. Items marked **(assumption)** are proposals, not facts from the plan.

## 1. Purpose and scope

Defines the one action the whole demo rests on: **a simulated wristband tap**, and what the system sends back. It covers the data model, the calls, the decision rules inside `tap()`, the quest lifecycle, the offline behavior and the acceptance tests.

Out of scope: the simulation and engine internals (separate brief), screen layouts (separate brief), real Banca Transilvania / Event Platform Systems integration, real NFC readers beyond the stretch note in section 12.

## 2. Principles

1. **One tap path.** Audience phones, the simulation and (stretch) a USB NFC reader all send the same event to the same function. Only `source` differs.
2. **The server decides.** The phone never decides whether to show a quest, whether a quest is full, or whether a reward is granted.
3. **Safety lives in the database function.** Cooldowns, quest caps and the full-entity block are enforced inside `tap()` in one transaction, never only in the UI.
4. **Idempotent by design.** The same `event_id` can be sent any number of times and counts once.
5. **No identity.** `band_id` is an anonymous random ID. No name, email, login or location trail.
6. **Wristband-first.** A tap works with no quest; a quest is an interrupt on top, never a requirement.

## 3. Components and where each runs

| Component | Runs on | Role |
| --- | --- | --- |
| `/tap`, `/ops`, `/led` | Vercel (React + Vite + Tailwind, in this repo) | The three screens |
| `tap()` and the other calls in section 5 | Supabase (Postgres functions, called over RPC) | All rules and state changes |
| Simulation and engine | `/ops` tab on the presenter laptop ("sim host") | Generates simulated taps, writes entity state, proposes quests |
| Live updates | Supabase Realtime Broadcast | `/ops` and `/led` subscribe; audience phones do not |

Audience phones do not open Realtime: the quest arrives as the reply to the tap. Reason: Supabase Realtime allows 200 concurrent connections and 100 messages per second on Free, 500 and 500 on Pro ([Supabase](https://supabase.com/docs/guides/realtime/limits)).

## 4. Data model

Tables are described by purpose and fields. Types are indicative; exact SQL is written during the build.

### 4.1 `entities` (static, seeded from `demo-data/`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | text, primary key | **(built)** The entity's UUID. This is what every `entity_id` carries, for example `22dd1d5b-a9d1-4863-925a-a94d0a3254db` for Aryo Gaming |
| `public_id` | text, unique | Readable slug, such as `aryo-gaming`. Sending it as an `entity_id` is rejected |
| `name` | text | Display name |
| `kind` | enum | `bar`, `stage`, `gate`, `activation`, `rest` (the build uses `bar`, `stage`, `activation`) |
| `capacity` | integer | People the entity holds comfortably |
| `service_rate` | number | People served per minute (bars, gates); null otherwise |
| `quest_allowed` | boolean | False for front-of-stage and other no-quest entities. **(built)** False for every `stage`: such an entity never sends or receives a quest |
| `polygon` | text | SVG path for the map. **(built)** The building footprint from `venue-geometry.geojson`, in site-map metres |
| `short_name`, `display_name`, `lat`, `lng`, `sort_order` | | **(built, extra)** Map label, screen name and real coordinates |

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
| `entity_id` | text | |
| `type` | enum | `pos`, `gate`, `totem`, `redeem` |
| `source` | enum | `audience`, `sim`, `nfc` |
| `ts_client` | timestamp | When the sender says the tap happened |
| `received_at` | timestamp | Server time; **the ordering truth (assumption)** |
| `outcome` | enum | `ok`, `interrupted`, `rejected` |
| `tap_id` | uuid, primary key | **(built)** Returned in every reply. `event_id` stays unique |
| `result` | jsonb | **(built, extra)** The reply, returned again with `duplicate: true` on a resend |
| `quest_id` | uuid, nullable | Quest shown, if interrupted |

### 4.4 `entity_state` (live numbers, one row per entity)

| Field | Type | Notes |
| --- | --- | --- |
| `entity_id` | text | |
| `occupancy` | integer | People currently in the entity |
| `queue_len` | integer | People waiting |
| `wait_min` | number | Estimated wait (Little's Law: people in line ÷ service rate) |
| `forecast_wait_10` | number | 10-minute forecast |
| `flag` | enum | `none`, `bottleneck`, `quiet` |
| `confidence`, `audience_taps` | | **(built, extra)** Flag confidence and taps from real phones, for the ops table |
| `updated_at` | timestamp | |

Density is `occupancy / capacity`. **(built)** `wait_min` is scripted by the demo engine, and `queue_len` is `wait_min × service_rate`; neither is estimated from taps yet.

### 4.5 `quests`

| Field | Type | Notes |
| --- | --- | --- |
| `quest_id` | uuid | |
| `from_entity` | text | Entity whose taps get interrupted |
| `to_entity` | text | Destination entity |
| `title`, `body` | text | RO and EN variants stored in `copy` (JSON); template fallback |
| `window_min` | integer | Minutes to reach the destination after accepting |
| `cap` | integer | Maximum accepts before the quest closes |
| `accepts` | integer | Counter, updated inside the same transaction |
| `status` | enum | `proposed`, `approved`, `closed_full`, `closed_expired`, `closed_by_ops` |
| `risk_tier` | enum | `low`, `medium`, `high` (from the plan) |
| `expires_at` | timestamp | **(built)** Proposed: the approval deadline (2 minutes). Approved: the end of the quest (10 minutes after approval) |
| `sim_accepts`, `completed`, `declined`, `closed_reason`, `closed_at` | | **(built, extra)** Accepts by simulated agents (the cap counts `accepts + sim_accepts`), ops counters, and the text shown on `/ops` and `/led` |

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

**(built)** Parameters are prefixed `p_` and ids and `ts` are sent as text (uuid and ISO 8601 strings), so that a malformed value comes back as `rejected` / `bad_request` instead of a database error. For example `tap(p_event_id, p_band_id, p_entity_id, p_type, p_ts, p_source)`. Timestamps in replies are ISO 8601 strings.

| Call | Caller | Purpose |
| --- | --- | --- |
| `tap` | `/tap`, sim host, (stretch) USB reader | Record a tap; maybe return a quest |
| `quest_accept` | `/tap` | Accept a shown quest |
| `quest_decline` | `/tap` | Decline a shown quest |
| `ops_approve` | `/ops` | Approve a proposed quest. **(built)** Returns `approved`, or `refused` with a reason (`not_proposed`, `expired`, `density`) |
| `ops_close_quest` | `/ops` | Kill switch for one quest. **(built)** Also used to reject a proposal |
| `host_close_quest` | sim host | The planner's own close (queue back to normal, better destination): `closed_expired`, not an ops action. **(built, 0028)** |
| `sim_write_state` | sim host | Write `entity_state` rows and propose quests. **(built)** One batched call per second |
| Read `entity_state`, `quests` | `/ops`, `/led` | Via snapshot reads and a Broadcast ping |
| `public_snapshot` | all screens | **(built, extra)** One read for what the spec leaves open: sim clock, the emergency message, and the caller's own band, offers and rewards. Never other bands |
| `ops_snapshot`, `ops_verify`, `ops_claim_host`, `ops_set_emergency`, `ops_set_speed`, `ops_set_running`, `ops_reset` | `/ops` | **(built, extra)** Passcode-protected: alert feed and impact history, passcode check, the sim-host lock, the emergency broadcast, speed and pause, and the reset between rehearsals |

### 5.1 `tap` request

| Field | Type | Required | Rules |
| --- | --- | --- | --- |
| `event_id` | uuid | yes | Generated once per tap, reused on every resend |
| `band_id` | uuid | yes | Created by the phone on first visit |
| `entity_id` | text | yes | The `id` (UUID) of an entity in `entities` |
| `type` | enum | yes | `pos`, `gate`, `totem`, `redeem`; audience map taps use `totem` **(assumption)** |
| `ts` | ISO 8601 string | yes | Sender's clock; may be wrong |
| `source` | enum | yes | `audience`, `sim`, `nfc` |

Example:

```json
{
  "event_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "band_id": "3b241101-e2bb-4255-8caf-4136c566a962",
  "entity_id": "8f0c2a1e-5b7d-4c39-9a44-2d6f1b3e7a10",
  "type": "totem",
  "ts": "2026-12-12T23:41:07Z",
  "source": "audience"
}
```

### 5.2 `tap` response

Always HTTP 200 for a valid request; the body says what happened.

**Variant A: plain tap**

```json
{ "result": "ok", "tap_id": "…", "entity": { "entity_id": "8f0c2a1e-5b7d-4c39-9a44-2d6f1b3e7a10", "wait_min": 6 } }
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
    "body": "Bar B: ~18 min wait. The gaming entity bar is 2 min away: tap there within 5 min.",
    "from_entity": "bar_b",
    "to_entity": "gaming",
    "window_min": 5,
    "expires_at": "2026-12-12T23:46:07Z"
  }
}
```

**Variant C: duplicate event**: the stored result of the first call, plus `"duplicate": true`. It never re-runs the rules and never counts again.

**Variant E: quest complete** (see 5.4): `{ "result": "quest_complete", "tap_id": "…", "quest_id": "…", "hype_level": 1 }`.

**(built)** Variant A can carry `"note": "reward_pending_entity_full"` when a band taps the destination of an accepted offer while that entity is over density: the tap is plain, the reward stays pending. Variant B also carries `quest.copy` (`{ en: {title, body}, ro: {title, body} }`) next to `title` and `body`, and its `expires_at` is the card's deadline.

**Variant D: rejected**

```json
{ "result": "rejected", "reason": "unknown_entity" }
```

Reasons: `unknown_entity`, `bad_request`, `clock_skew`, `rate_limited`. The tap is not stored for `bad_request` and `unknown_entity`. **(built)** It is stored with outcome `rejected` for `clock_skew` and `rate_limited`, and a resend returns that stored rejection.

### 5.3 `quest_accept` and `quest_decline`

Request: `{ "offer_id": "…", "band_id": "…" }` (sent as `p_offer_id`, `p_band_id`). **(built)** `accepted` returns `{ offer_id, deadline_at }`.

| Result | Meaning |
| --- | --- |
| `accepted` | Offer moves to `accepted`; deadline set; reward is **pending** |
| `declined` | Offer moves to `declined`; the original tap stays logged; the engine records the ignore |
| `closed` with `reason` `full` | The quest reached its cap (or its destination filled up) before the accept; shows "Aryo Gaming is full now" |
| `closed` with `reason` `expired` | Past `expires_at` |
| `closed` with `reason` `ops` | **(built)** Ops closed the quest, or the kill switch was used |
| `rejected` with `reason` `bad_request` | **(built)** Malformed ids, or no such offer for that band |
| `already_done` | Offer was already accepted, declined or completed (idempotent) |

### 5.4 Completion

There is no separate call. When a band with an `accepted` offer taps the quest's `to_entity` before `deadline_at`, `tap()` moves the offer to `completed`, returns `{ "result": "quest_complete" }`, and raises `hype_level` by one (max 5).

## 6. Decision logic inside `tap()`

Runs as one transaction. Steps in order; the first matching step decides.

1. **Validate** fields and that `entity_id` exists. Else `rejected`.
2. **Deduplicate** on `event_id`. If it exists, return the stored result with `duplicate: true`. **(built)** This runs before the clock check, so a late resend of an accepted tap is still just a duplicate, never a `clock_skew`.
3. **Clock check:** if `ts` is more than 10 minutes from server time, reject with `clock_skew` unless `source` is `sim`.
4. **Rate limit:** more than 5 taps from one band in 10 seconds returns `rate_limited`. Rejected taps do not count towards the limit; `sim` is exempt. **(built, 0026)** A tap sent with `sent_at` is counted by when it was made (its capture time), not when it arrived, so an outbox replaying a backlog queued offline loses none of it.
5. **Insert** the tap with `received_at = now()`.
6. **Completion check:** if the band has an `accepted` offer whose `to_entity` equals this entity and the deadline has not passed, complete it and return `quest_complete`. Accepted offers past their deadline become `expired` here. **(built)** If the destination is at or above 80% density the offer is not completed: the reply is a plain `ok` with `note: reward_pending_entity_full`.
7. **Interrupt check.** Return a quest only if all of these hold:
   - an `approved` quest exists with `from_entity` equal to this entity;
   - the quest is not expired and `accepts < cap`;
   - the band's `last_interrupt_at` is more than 3 minutes ago;
   - the band has no existing offer for this quest;
   - the destination entity is allowed (`quest_allowed`) and its density is below 80% of capacity;
   - the source is `audience` or `sim`;
   - **(built)** no emergency message is active, the tapped entity itself has `quest_allowed`, and the tap is not older than 2 minutes (so an offline replay never shows a late quest, test 9).
8. If the interrupt check passes: create the offer (`shown`), set `last_interrupt_at`, return Variant B. Otherwise return Variant A.

`accepts` is incremented in `quest_accept`, in the same transaction that checks `accepts < cap`, so two simultaneous accepts cannot exceed the cap. **(built)** The check runs under a row lock on the quest and counts simulated accepts too.

## 7. Quest lifecycle

```text
proposed ──(ops approves)──> approved ──> closed_full      (accepts reached cap)
    │                            ├──────> closed_expired   (expires_at passed)
    │                            └──────> closed_by_ops    (kill switch)
    └──(ops ignores / times out) ─────> closed_expired
```

- The engine creates `proposed` quests when an entity flag is `bottleneck` and a destination with spare capacity exists.
- **(built)** `ops_approve` refuses a high-risk quest, a destination at or above 80% density and a no-quest destination, closes the quest as `closed_by_ops` and raises a critical alert. A quest that fills up or whose destination fills up closes as `closed_full` with the reason text ("cap reached", "Aryo Gaming is full now"). Rejecting a proposal and the kill switch close it as `closed_by_ops`. The database enforces expiry, cap and density on every `sim_write_state` call and every `tap`.
- Risk tiers from the plan: **low** auto-approves; **medium** (a quest that could move more than 500 people) needs one-click approval and expires after 2 minutes if not approved; **high** (anything near an entity above 80% density) is never approved and only raises an alert. For the demo the presenter approves on `/ops`.
- Closing a quest does not cancel offers already `accepted`; those can still complete until their deadline unless the destination is over density (then the reward stays pending and the card says so) **(assumption)**.

## 8. Safety rules (hard-coded, not tunable at runtime except the kill switch)

| Rule | Value | Where enforced |
| --- | --- | --- |
| Interrupts per band | 1 per 3 minutes | `tap()` step 7 |
| Quest cap | `cap` accepts, then closes | `quest_accept` |
| Destination density | Below 80% of capacity | `tap()` step 7 and `ops_approve` |
| No-quest entities | `quest_allowed = false` | `tap()` step 7 |
| Emergency override | Any emergency message replaces every quest on every screen | `/led`, `/tap` UI |
| Kill switch | `ops_close_quest` closes a quest at once | `/ops` |

Not modeled in the demo: age gating (the audience is anonymous). In the real system under-18 bands never get alcohol rewards.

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
| Anonymous key | Can call `tap`, `quest_accept`, `quest_decline`, and read `entity_state` and `quests`. **(built)** Plus `public_snapshot` and the passcode-protected `ops_*` calls from section 5. It cannot read `taps`, `bands`, `quest_offers`, the host lock or the passcode hash |
| Direct table writes | Blocked by Row Level Security for the anonymous key |
| `ops_approve`, `ops_close_quest`, `sim_write_state` | Require an ops passcode sent in the request, checked inside the function. **(built)** The hash lives in `ops_config` and is set once with `select set_ops_passcode('…')` in the SQL editor; there is no default and nothing in the repo |
| Sim host | One at a time; a lock row (`sim_host`) in the database, taken with `ops_claim_host`; a second `/ops` tab opens read-only and takes over if the host stops for 5 seconds |
| Data | No names, emails or accounts; `band_id` is random; raw taps wiped by `ops_reset` between rehearsals. **(built)** `ops_reset` calls `reset_live_data()`, which clears taps, bands, quests, offers, alerts and the live numbers and restarts the simulation, and keeps all venue data, the safety limits and the passcode (see [database.md](database.md)) |

## 11. Limits and performance targets

| Item | Target |
| --- | --- |
| `tap` response time | Under 300 ms at ~200 concurrent audience clients **(assumption; verify in the load test)** |
| Sim host updates | At most 2 batched `entity_state` writes per second |
| Audience concurrency | About 150 phones on Supabase Free; upgrade to Pro for demo day if more are expected |
| `/tap` page weight | Under 200 KB, no map tiles (map is an inline SVG) |

## 12. Stretch: real USB NFC reader

A local script on the laptop reads the card UID, hashes it, and calls `tap` with `source: "nfc"` and `type: "pos"` or `"totem"`. No change to the function. The hashed UID replaces `band_id`.

## 13. Acceptance tests

| # | Test | Expected |
| --- | --- | --- |
| 1 | Send the same `event_id` twice | One row in `taps`; second reply has `duplicate: true` |
| 2 | Tap a flagged entity with an approved quest | Quest card returned; offer `shown` |
| 3 | Tap the same flagged entity again within 3 minutes | Plain `ok` |
| 4 | Fill the quest to `cap`, then one more accept | `closed` with `full`; counter never exceeds `cap` |
| 5 | Destination density above 80% | No quest returned; `/ops` approval refused |
| 6 | Tap an entity with `quest_allowed = false` | Never a quest |
| 7 | Accept, then tap the destination in time | `quest_complete`; hype level +1 |
| 8 | Accept, then tap after the deadline | Plain `ok`; offer `expired` |
| 9 | Go offline, tap twice, go online | Both taps arrive in order; one row each; no late quest |
| 10 | Send with a missing field or unknown entity | `rejected`; nothing stored |
| 11 | Direct insert into `taps` with the anonymous key | Refused |
| 12 | 200 scripted clients tap for 2 minutes | No error above 1%, cap never exceeded, no duplicate rows |

## 14. Decisions (settled)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Final entity list and ids | 11 game places (plus 15 brands) in `demo-data/settings.json`; `entity_id` is the entity's UUID. The demo scenario is "Smiley @ NIBIRU Center Stage" ending at 23:45, a clogged Ursus Beer Station and a quiet Aryo Gaming |
| 2 | Audience tap `type` | Always `totem` |
| 3 | Clock-skew and rate limits | 10 minutes; 5 taps in 10 seconds (both in `game_config`) |
| 4 | Reward display | Hype stars for crowd quests; the partner's reward for partner quests |
| 5 | Ops passcode | A shared secret, hashed in the database and set from the SQL editor |
| 6 | Accepted offers after the quest closes | Still honoured until their deadline; if the destination is then over 80% the reward stays pending |

## 15. Not done yet

- Test 12: the 200-client load test (k6) is not written.
- `wait_min` and the forecast are scripted by the demo engine, not estimated from taps.
- The stretch items in section 12 (USB NFC reader) and squads.

## 16. Profiles and partner quests

Added by `0005` to `0013`. Rules: [the demo data design](superpowers/specs/2026-12-12-demo-data-design.md); `src/lib/partnerRules.ts` holds the same values for the app and the mock.

A partner is one of the 15 demo brands, a permanent entity of kind `stand` with its own simulated crowd. Each campaign (sample, merch or challenge) is switched on or off by the brand. It launches as a quest from any crowded place (80% full, wait 12 min or bottleneck; never a stage) to a stand within 5 min walk and under 60% full, with no game place within 150 m at 80% and no emergency. A launched quest holds until the source drops below 70% or the stand reaches 70%.

In `tap()` step 7 an eligible partner quest (fewest arrivals first) comes before the crowd quest. Eligible: 18+, partner offers on, interests and language match. One offer per band per campaign. Accepting reserves nothing: stock counts arrivals, and a tap after the campaign is off or out of stock replies `ok` with `note: ran_out`.

| Call | Caller | Purpose |
| --- | --- | --- |
| `profile_get`, `profile_save`, `profile_delete` | `/profile` | The band's own profile and consent log |
| `partner_pop` | `/tap` | The app pop-up: an eligible fan near a launched quest, without a new tap |
| `partner_submit`, `partner_estimate`, `partner_campaigns`, `partner_patterns`, `partner_set_enabled` | `/partner` | Brief, audience estimate (once per 10 s), results, crowd around the stand, on/off. Demo login: no password |
| `ops_campaigns`, `ops_campaign_decide` | `/ops` (passcode) | Approve a new brief, reject or end |
| `partner_tick` | sim host (passcode) | Launch, pause, move the simulated fans, sample crowd history |

Partner counts under 50 are hidden. Invented campaigns and numbers are marked as demo data.

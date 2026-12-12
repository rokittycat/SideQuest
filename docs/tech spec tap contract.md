# QUESTLINE: technical spec, tap and quest contract (v0.1, 2026-12-12)

Status: draft for the hour-0 schema freeze. Plan doc (source of truth for scope): https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn. Items marked **(assumption)** are my proposals, not facts from the plan; decide them at hour 0.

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
| `/tap`, `/ops`, `/led` | Vercel (built in Lovable) | The three screens |
| `tap()` and the other calls in section 5 | Supabase (Postgres functions, called over RPC) | All rules and state changes |
| Simulation and engine | `/ops` tab on the presenter laptop ("sim host") | Generates simulated taps, writes zone state, proposes quests |
| Live updates | Supabase Realtime | `/ops` and `/led` subscribe; audience phones do not |

Audience phones do not open Realtime: the quest arrives as the reply to the tap. Reason: Supabase Realtime allows 200 concurrent connections and 100 messages per second on Free, 500 and 500 on Pro ([Supabase](https://supabase.com/docs/guides/realtime/limits)).

## 4. Data model

Tables are described by purpose and fields. Types are indicative; exact SQL is written during the build.

### 4.1 `zones` (static, seeded from the zone map)

| Field | Type | Notes |
| --- | --- | --- |
| `zone_id` | text, primary key | e.g. `bar_b`, `gaming`, `stage_main` (examples; frozen with the zone map brief) |
| `name` | text | Display name |
| `kind` | enum | `bar`, `stage`, `gate`, `activation`, `rest` |
| `capacity` | integer | People the zone holds comfortably |
| `service_rate` | number | People served per minute (bars, gates); null otherwise |
| `linked_activation` | text | Name of the real on-site activity this zone represents |
| `quest_allowed` | boolean | False for front-of-stage and other no-quest zones |
| `polygon` | text | SVG path for the map |

### 4.2 `bands` (virtual bands)

| Field | Type | Notes |
| --- | --- | --- |
| `band_id` | uuid, primary key | Created on the phone, stored in browser storage |
| `created_at` | timestamp | Server time |
| `source` | enum | `audience`, `sim` |
| `hype_level` | integer 0–5 | Cosmetic |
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
| `updated_at` | timestamp | |

Density is `occupancy / capacity`.

### 4.5 `quests`

| Field | Type | Notes |
| --- | --- | --- |
| `quest_id` | uuid | |
| `from_zone` | text | Zone whose taps get interrupted |
| `to_zone` | text | Destination zone |
| `title`, `body` | text | RO and EN variants stored in `copy` (JSON); template fallback |
| `reward_lei` | integer | Drink credit shown in the card (demo value only) |
| `window_min` | integer | Minutes to reach the destination after accepting |
| `cap` | integer | Maximum accepts before the quest closes |
| `accepts` | integer | Counter, updated inside the same transaction |
| `status` | enum | `proposed`, `approved`, `closed_full`, `closed_expired`, `closed_by_ops` |
| `risk_tier` | enum | `low`, `medium`, `high` (from the plan) |
| `expires_at` | timestamp | |

### 4.6 `quest_offers` (one per band per quest shown)

| Field | Type | Notes |
| --- | --- | --- |
| `offer_id` | uuid | |
| `quest_id`, `band_id` | uuid | Unique pair: one offer per band per quest |
| `state` | enum | `shown`, `accepted`, `declined`, `completed`, `expired` |
| `shown_at`, `accepted_at`, `completed_at` | timestamp | |
| `deadline_at` | timestamp | `accepted_at` + `window_min` |

## 5. Calls

All calls are Supabase RPC: `POST /rest/v1/rpc/<name>` with a JSON body, using the project's anonymous key. Writes to tables are blocked for that key (section 10).

| Call | Caller | Purpose |
| --- | --- | --- |
| `tap` | `/tap`, sim host, (stretch) USB reader | Record a tap; maybe return a quest |
| `quest_accept` | `/tap` | Accept a shown quest |
| `quest_decline` | `/tap` | Decline a shown quest |
| `ops_approve` | `/ops` | Approve a proposed quest |
| `ops_close_quest` | `/ops` | Kill switch for one quest |
| `sim_write_state` | sim host | Write `zone_state` rows and propose quests |
| Read `zone_state`, `quests` | `/ops`, `/led` | Via table reads and Realtime |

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
    "body": "Bar B: ~18 min wait. The gaming zone bar is 2 min away: tap there within 5 min for 10 lei credit.",
    "from_zone": "bar_b",
    "to_zone": "gaming",
    "reward_lei": 10,
    "window_min": 5,
    "expires_at": "2026-12-12T23:46:07Z"
  }
}
```

**Variant C: duplicate event**: the stored result of the first call, plus `"duplicate": true`. It never re-runs the rules and never counts again.

**Variant D: rejected**

```json
{ "result": "rejected", "reason": "unknown_zone" }
```

Reasons: `unknown_zone`, `bad_request`, `clock_skew`, `rate_limited`. The tap is not stored for `bad_request` and `unknown_zone`.

### 5.3 `quest_accept` and `quest_decline`

Request: `{ "offer_id": "…", "band_id": "…" }`.

| Result | Meaning |
| --- | --- |
| `accepted` | Offer moves to `accepted`; deadline set; reward is **pending**, not paid |
| `declined` | Offer moves to `declined`; the original tap stays logged; the engine records the ignore |
| `closed` with `reason` `full` | The quest reached its cap before the accept; shows "Gaming zone is full now" |
| `closed` with `reason` `expired` | Past `expires_at` |
| `already_done` | Offer was already accepted, declined or completed (idempotent) |

### 5.4 Completion

There is no separate call. When a band with an `accepted` offer taps the quest's `to_zone` before `deadline_at`, `tap()` moves the offer to `completed`, returns `{ "result": "quest_complete", "reward_lei": 10 }`, and raises `hype_level` by one (max 5).

## 6. Decision logic inside `tap()`

Runs as one transaction. Steps in order; the first matching step decides.

1. **Validate** fields and that `zone_id` exists. Else `rejected`.
2. **Clock check:** if `ts` is more than 10 minutes from server time, reject with `clock_skew` unless `source` is `sim` **(assumption; value to confirm)**.
3. **Deduplicate** on `event_id`. If it exists, return the stored result with `duplicate: true`.
4. **Rate limit:** more than 5 taps from one band in 10 seconds returns `rate_limited` **(assumption)**.
5. **Insert** the tap with `received_at = now()`.
6. **Completion check:** if the band has an `accepted` offer whose `to_zone` equals this zone and the deadline has not passed, complete it and return `quest_complete`.
7. **Interrupt check.** Return a quest only if all of these hold:
   - an `approved` quest exists with `from_zone` equal to this zone;
   - the quest is not expired and `accepts < cap`;
   - the band's `last_interrupt_at` is more than 3 minutes ago;
   - the band has no existing offer for this quest;
   - the destination zone is allowed (`quest_allowed`) and its density is below 80% of capacity;
   - the source is `audience` or `sim`.
8. If the interrupt check passes: create the offer (`shown`), set `last_interrupt_at`, return Variant B. Otherwise return Variant A.

`accepts` is incremented in `quest_accept`, in the same transaction that checks `accepts < cap`, so two simultaneous accepts cannot exceed the cap.

## 7. Quest lifecycle

```
proposed ──(ops approves)──> approved ──> closed_full      (accepts reached cap)
    │                            ├──────> closed_expired   (expires_at passed)
    │                            └──────> closed_by_ops    (kill switch)
    └──(ops ignores / times out) ─────> closed_expired
```

- The engine creates `proposed` quests when a zone flag is `bottleneck` and a destination with spare capacity exists.
- Risk tiers from the plan: **low** auto-approves; **medium** (a quest that could move more than 500 people) needs one-click approval and expires after 2 minutes if not approved; **high** (anything near a zone above 80% density) is never approved and only raises an alert. For the demo the presenter approves on `/ops`.
- Closing a quest does not cancel offers already `accepted`; those can still complete until their deadline unless the destination is over density (then the reward stays pending and the card says so) **(assumption)**.

## 8. Safety rules (hard-coded, not tunable at runtime except the kill switch)

| Rule | Value | Where enforced |
| --- | --- | --- |
| Interrupts per band | 1 per 3 minutes | `tap()` step 7 |
| Quest cap | `cap` accepts, then closes | `quest_accept` |
| Destination density | Below 80% of capacity | `tap()` step 7 and `ops_approve` |
| No-quest zones | `quest_allowed = false` | `tap()` step 7 |
| Emergency override | Any emergency message replaces every quest on every screen | `/led`, `/tap` UI |
| Kill switch | `ops_close_quest` closes a quest at once | `/ops` |

Not modeled in the demo: age gating (the audience is anonymous). In the real system under-18 bands never get alcohol rewards; the demo reward is "drink credit" for display only, so flag it as out of scope in the pitch.

## 9. Offline behavior (the `/tap` outbox)

- Each tap is written to the browser's local storage (IndexedDB) with its `event_id` **before** any network call.
- When offline (a real drop, or the demo's offline switch), taps stay in the outbox and the UI shows "Saved, will sync" and a pending count.
- On reconnect, the outbox sends taps in order through the same `tap` call, one at a time, with exponential backoff and random jitter. The retry delay starts at 1 second and doubles up to 30 seconds **(assumption)**.
- Replayed taps use the original `ts`. The rules in section 6 run against server time, so a tap replayed after its quest expired is logged as a plain tap and returns Variant A, never a late quest.
- A quest accepted offline is not possible in the demo: accept and decline need the network. The quest card shows "Connecting…" and retries. **(assumption; the plan's offline accept applies to the real app, not this demo.)**
- Rewards show **pending** until the destination tap is confirmed by the server.

## 10. Security and access

| Item | Rule |
| --- | --- |
| Anonymous key | Can call only `tap`, `quest_accept`, `quest_decline`, and read `zone_state` and `quests` |
| Direct table writes | Blocked by Row Level Security for the anonymous key |
| `ops_approve`, `ops_close_quest`, `sim_write_state` | Require an ops passcode sent in the request, checked inside the function **(assumption)**; the passcode is set as a secret, not stored in the repo |
| Sim host | One at a time; a lock row in the database; a second `/ops` tab opens read-only |
| Data | No names, emails or accounts; `band_id` is random; raw taps wiped by a reset call between rehearsals |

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

## 14. Open decisions for hour 0

1. Final zone list and ids (zone map brief).
2. Is the audience tap `type` always `totem`, or does the map offer `pos` for bars?
3. Clock-skew limit (10 minutes proposed) and rate limit (5 taps in 10 seconds proposed).
4. Reward display: lei credit in the card, or a generic "reward"?
5. Ops passcode approach: shared secret, or Supabase auth for the `/ops` user?
6. Are accepted offers still honored after the quest closes full?

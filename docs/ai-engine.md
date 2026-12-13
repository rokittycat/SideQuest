# SideQuest: the first rule engine (v1, now the baseline)

> This page documents **v1, the simple rule** that the planner is compared against (still reachable with `?engine=v1`). The running engine is the tuned planner (`src/engine/v2/`, see [how-it-works.md](how-it-works.md), [algorithms/](../algorithms/README.md) and [algorithms/WHAT-IS-AI.md](../algorithms/WHAT-IS-AI.md)), with Overwatch ([overwatch.md](overwatch.md)) and per-person targeting with a holdout ([targeting.md](targeting.md)). The "Not built yet" list at the end describes v1 as it was on 12 Dec; most of it has since been built.

**Last updated:** 2026-12-12

The engine is **rule-based**. It follows the plan's sense → predict → decide → act → measure loop. There is no LLM at runtime: quest copy comes from a template (RO/EN), and the plan has an LLM write cached variants ahead of the demo. Code: `src/engine/engine.ts` (predict + decide, runs in the `/ops` tab) and the SQL functions in `supabase/migrations/0002_functions.sql` (act + all safety rules). The in-browser mock mirrors the same rules in `src/mock/tapRules.ts`.

## 1. The loop

```mermaid
flowchart LR
  SENSE["Sense<br/>entity wait, fill"] --> PREDICT["Predict<br/>10-min forecast + flag"]
  PREDICT --> DECIDE["Decide<br/>pick destination, build quest"]
  DECIDE --> GATE{"Ops approval<br/>(2 min)"}
  GATE -->|approve| ACT["Act<br/>quest live: LED + phone interrupts"]
  GATE -->|reject / expire| X(["Closed"])
  ACT --> MEASURE["Measure<br/>people moved, minutes saved"]
  MEASURE --> SENSE
```

## 2. Flags (predict)

Run on every entity every tick.

```mermaid
flowchart TD
  Z[Entity state] --> Q1{"10-min forecast ≥ 17 min?"}
  Q1 -->|yes| B["bottleneck<br/>confidence = 0.5 + (forecast-17)/20, max 0.95"]
  Q1 -->|no| Q3{"stage or activation<br/>and density < 30%?"}
  Q3 -->|yes| QU["quiet (0.7)"]
  Q3 -->|no| N["none"]
```

Flag values follow the spec: `none`, `bottleneck`, `quiet`. Density is `occupancy / capacity`, and `queue_len` is `wait × service_rate` (Little's Law).

## 3. Proposing a quest (decide)

A quest is proposed only for a `bottleneck` entity, and only if:
- no quest from that entity is still open (proposed or approved), and
- no quest from that entity was created in the last 60 s.

```mermaid
flowchart TD
  F["Entity flagged bottleneck"] --> D["Candidates = activation entities, quest_allowed, density < 50%"]
  D -->|none| W["Warn alert: no safe destination<br/>(no quest)"]
  D -->|some| P["Pick the emptiest"]
  P --> C["Create quest:<br/>cap 600 people,<br/>risk = medium, 5 min to tap in"]
  C --> AP["Status: proposed<br/>expires in 2 min if not approved"]
```

The destination is chosen by the optimizer rule above. Text only fills in the template (walking time comes from the real coordinates) and never chooses where people go. The engine only *proposes*: the database re-checks the density cap and refuses a proposal into a full entity.

## 4. Human in the loop

| Risk tier | Rule (spec section 7) | In the build |
| --- | --- | --- |
| Low | Auto-approves | Implemented in the engine and database, but no rule produces it yet |
| Medium (could move >500 people) | One-click approve, expires in 2 min | **Every proposed quest** (cap 600) |
| High | Never approved, only an alert | `ops_approve` refuses it. It also refuses a destination at ≥ 80% density or a no-quest entity, and closes the quest with a critical alert |

On approve the quest becomes `approved` for 10 minutes. Statuses: `proposed`, `approved`, `closed_full` (cap reached or destination full), `closed_expired`, `closed_by_ops` (reject, end, kill switch).

## 5. What a phone tap does: `tap()`

This is the order of the `tap()` SQL function (spec section 6). It runs in one transaction and locks the quest row, so two phones cannot push a quest past its cap. A tap always gets an HTTP 200 reply whose `result` says what happened.

```mermaid
flowchart TD
  T["tap(event_id, band_id, entity_id, type, ts, source)"] --> V{"Valid fields and known entity?"}
  V -->|no| R0["rejected: bad_request / unknown_entity<br/>(not stored)"]
  V -->|yes| D1{"event_id seen before?"}
  D1 -->|yes| DUP["stored reply + duplicate: true"]
  D1 -->|no| CK{"ts within 10 min of server time?<br/>(sim exempt)"}
  CK -->|no| R1["rejected: clock_skew (stored)"]
  CK -->|yes| RL{"More than 5 taps from this band<br/>in 10 s?"}
  RL -->|yes| R2["rejected: rate_limited (stored)"]
  RL -->|no| LOG["Store tap"]
  LOG --> ACC{"Accepted offer for this entity<br/>and before its deadline?"}
  ACC -->|yes| DEN{"Entity ≥ 80% full?"}
  DEN -->|no| DONE["quest_complete: +reward, hype +1 (max 5)"]
  DEN -->|yes| PEND["ok + note: reward stays pending"]
  ACC -->|no| AQ{"Approved quest from this entity,<br/>no emergency, quest_allowed,<br/>tap not older than 2 min?"}
  AQ -->|no| OK["ok + wait time"]
  AQ -->|yes| G1{"Destination full, not allowed,<br/>or cap reached?"}
  G1 -->|yes| CL["Close quest (closed_full)"] --> OK
  G1 -->|no| G3{"Band interrupted in last 3 min,<br/>or already offered this quest?"}
  G3 -->|yes| OK
  G3 -->|no| OFFER["quest: card + offer_id"]
```

After the offer, the phone calls:
- **`quest_accept`**: checks the cap and the increment in one transaction. The reward shows as *pending* and is earned only after a tap at the destination within `window_min`. Replies: `accepted`, `closed` (`full`, `expired`, `ops`), `already_done`.
- **`quest_decline`**: counts the decline and keeps the original tap logged.
- Accept and decline need the network. The card shows "Connecting…" and retries until the card expires.

## 6. Safety rules (hard-coded, not learned)

| Guard | Value |
| --- | --- |
| Density cap at destination | 80% fill |
| Interrupts per band | 1 per 3 min, and once per quest |
| Taps per band | At most 5 in 10 s (`rate_limited`) |
| Phone clock | Within 10 min of the server (`clock_skew`), sim exempt |
| No-quest entities | `quest_allowed = false`: stages never send or receive quests |
| People per quest | 600 |
| Approval window | 2 min, then auto-closes |
| Quest duration | 10 min |
| Kill switch | Closes all quests, broadcasts an emergency message on `/tap`, `/led` and `/ops`, and blocks new quests |

The density check runs four times: when a quest is proposed, at approval, every tick, and on each interrupt. Ops calls need the ops passcode (set in the database, never in the repo); the browser can never write to a table directly.

## 7. Measure

- `people_moved` is the total `accepts` for quests from the hot bar.
- `queue_min_saved` is people moved times the wait gap between the hot bar and Aryo Gaming.
- The impact card compares the actual wait at the hot bar with the no-quest baseline. A holdout comparison is a stretch goal.

## 8. Not built yet

- Real forecasting (the plan suggests gradient-boosted trees). Waits are scripted, not estimated from taps.
- An LLM that writes quest copy (currently a template).
- Age-gated rewards.

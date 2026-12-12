# How the "AI" is triggered

The engine is **rule-based**. It follows the plan's sense → predict → decide → act → measure loop. There is no LLM at runtime: quest copy comes from a template (RO/EN), and the plan has an LLM write cached variants ahead of the demo. Code: `src/engine/engine.ts` (predict + decide, runs in the `/ops` tab) and the SQL functions in `supabase/migrations/0002_functions.sql` (act + all safety rules). The in-browser mock mirrors the same rules in `src/mock/tapRules.ts`.

## The loop

```mermaid
flowchart LR
  SENSE["Sense<br/>zone wait, fill"] --> PREDICT["Predict<br/>10-min forecast + flag"]
  PREDICT --> DECIDE["Decide<br/>pick destination, build quest"]
  DECIDE --> GATE{"Ops approval<br/>(2 min)"}
  GATE -->|approve| ACT["Act<br/>quest live: LED + phone interrupts"]
  GATE -->|reject / expire| X(["Closed"])
  ACT --> MEASURE["Measure<br/>people moved, minutes saved"]
  MEASURE --> SENSE
```

## 1. Flags (predict)

Run on every zone every tick.

```mermaid
flowchart TD
  Z[Zone state] --> Q1{"forecast ≥ 17 min?"}
  Q1 -->|yes| B["bottleneck<br/>confidence = 0.5 + (forecast-17)/20, max 0.95"]
  Q1 -->|no| Q2{"Center Stage and 7 ≤ t < 15?"}
  Q2 -->|yes| E["exit_surge (0.8)"]
  Q2 -->|no| Q3{"stage or activation<br/>and fill < 30%?"}
  Q3 -->|yes| QU["quiet (0.7)"]
  Q3 -->|no| N["no flag"]
```

## 2. Proposing a quest (decide)

A quest is proposed only for a `bottleneck` zone, and only if:
- no quest from that zone is still open (proposed or active), and
- no quest from that zone was created in the last 60 s.

```mermaid
flowchart TD
  F["Zone flagged bottleneck"] --> D["Candidates = activation zones with fill < 50%"]
  D -->|none| W["Warn alert: no safe destination<br/>(no quest)"]
  D -->|some| P["Pick the emptiest"]
  P --> C["Create quest:<br/>10 lei drink credit, cap 600 people,<br/>risk = medium, 5 min to tap in"]
  C --> AP["Status: proposed<br/>auto-expires in 2 min"]
```

The destination is chosen by the optimizer rule above. Text only fills in the template (walking time comes from the real coordinates) and never chooses where people go. The engine only *proposes*: the database re-checks the density cap and refuses a proposal into a full zone.

## 3. Human in the loop

| Risk tier | Rule in the plan | In the build |
|---|---|---|
| Low | Auto | Not used yet |
| Medium (>500 people) | One-click approve, expires in 2 min | **Every proposed quest** (cap 600) |
| High | Blocked, alert only | If the destination is at ≥ 80% fill, approve is refused and a critical alert is logged |

On approve the quest becomes `active` for 10 minutes.

## 4. What a phone tap does: `tap()`

This is the order of the `tap()` SQL function. It runs in one transaction and locks the quest row, so two phones cannot push a quest past its cap.

```mermaid
flowchart TD
  T["tap(event)"] --> D1{"event_id seen before?"}
  D1 -->|yes| DUP["duplicate (ignored)"]
  D1 -->|no| LOG["Record tap and audience dot"]
  LOG --> EM{"Emergency on?"}
  EM -->|yes| EMR["Reply: emergency message"]
  EM -->|no| ACC{"Band has an accepted quest<br/>and this is its destination?"}
  ACC -->|yes| DONE["Complete: +reward, hype +1 (max 5)"]
  ACC -->|no| AQ{"Active quest from this zone?"}
  AQ -->|no| OK["Reply: ok + wait time"]
  AQ -->|yes| G1{"Destination ≥ 80% full?"}
  G1 -->|yes| CL1["Close quest: 'full now'"] --> OK
  G1 -->|no| G2{"sent ≥ cap?"}
  G2 -->|yes| CL2["Close quest: 'cap reached'"] --> OK
  G2 -->|no| G3{"Band offered in last 3 min,<br/>or already offered this quest?"}
  G3 -->|yes| OK
  G3 -->|no| OFFER["Reply: quest card"]
```

After the offer:
- **Accept** adds to `sent`, and the reward shows as *pending*. It becomes credit only after a tap at the destination.
- **Decline** adds to `declined`, and the original tap stays logged.
- An offer expires after 5 min.

## 5. Safety rules (hard-coded, not learned)

| Guard | Value |
|---|---|
| Density cap at destination | 80% fill |
| Interrupts per band | 1 per 3 min, and once per quest |
| People per quest | 600 |
| Approval window | 2 min, then auto-closes |
| Quest duration | 10 min |
| Kill switch | Closes all quests, broadcasts an emergency message on `/tap`, `/led` and `/ops`, and blocks new quests |

The density check runs four times: when a quest is proposed, at approval, every tick, and on each interrupt. Ops actions need the ops PIN; the browser can never write to a table directly.

## 6. Measure

- `people_moved` is the total `sent` for quests from the hot bar.
- `queue_min_saved` is people moved times the wait gap between the hot bar and the Aryo Gaming.
- The impact card compares the actual the hot bar wait with the no-quest baseline. A holdout comparison is a stretch goal.

## Not built yet

- Real forecasting (the plan suggests gradient-boosted trees) and Little's Law wait estimates.
- A bandit that tunes reward size (currently a fixed 10 lei).
- An LLM that writes quest copy (currently a template).
- Low-risk auto-approval and age-gated rewards.

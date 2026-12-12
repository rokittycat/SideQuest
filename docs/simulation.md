# QUESTLINE: Simulation

**Last updated:** 2026-12-12

Code: the engine is `src/engine/engine.ts`. It runs in the `/ops` tab (the "sim host"), either against the in-browser mock (`src/mock/`) or against Supabase (`src/backend/supabase.ts`). The places, names and the headliner are real NIBIRU data (see [database.md](database.md)); the crowd numbers are scripted. There is no LLM.

## 1. Big picture

```mermaid
flowchart LR
  subgraph Laptop["Presenter laptop: /ops tab (sim host)"]
    T["hostTick(): 1 s with Supabase, 0.5 s with the mock"] --> S["advance(): clock, entities, flags, impact"]
  end
  S -->|"sim_write_state(): one batched write"| ST[("Supabase Postgres<br/>(mock: localStorage + BroadcastChannel)")]
  ST -->|live updates| OPS["/ops"]
  ST -->|live updates| LED["/led"]
  PH["/tap phones"] -->|tap()| ST
  ST -->|reply: ok or quest| PH
```

- **One writer.** Only the `/ops` tab that holds the host lock runs the simulation (`ops_claim_host()` takes a lock row in `sim_host`). It sends a heartbeat on every tick. If the heartbeat is older than 5 s, another `/ops` tab can take over. Other tabs are read-only.
- **Phones never run the simulation.** A phone sends `tap()` and gets a reply.

## 2. Time

| Setting | Simulated time per real second |
| --- | --- |
| 1× | 0.1 sim minutes (1 sim minute = 10 s) |
| 10× | 1 sim minute |

The scenario starts at **23:38**, 7 minutes before the real headliner **Smiley @ NIBIRU Center Stage** ends (23:45, event 298 in `events.json`). Let `t` = minutes since start.

```mermaid
timeline
  title Scripted headliner night (t = sim minutes from 23:38)
  t=0  : Center Stage at 92% full, Ursus Beer Station at ~4 min
  t=2  : Ursus Beer Station queue starts to grow (+2.2 min per min)
  t=7  : Headliner ends (23:45). Center Stage empties
  t=10 : Hot bar growth stops at ~22 min
  t=25 : Queue slowly drains even without a quest
```

## 3. What happens in one tick

```mermaid
flowchart TD
  A[Advance clock] --> B["Send simulated agents along an approved quest<br/>(60 per sim minute)"]
  B --> C[Compute the hot bar wait, forecast, Gaming fill]
  C --> D[Update every entity: wait, fill, forecast]
  D --> E[Set flags per entity]
  E --> F[Update impact + history]
  F --> G["Propose quests for new bottlenecks<br/>(see ai-engine.md)"]
  G --> H["Publish to the database"]
  H --> I["Database closes expired, full or capped quests<br/>and expires stale offers"]
```

## 4. The scripted numbers

| Entity | Rule |
| --- | --- |
| **Ursus Beer Station** (the hot bar) | Baseline wait = `4 + clamp((t-2)·2.2, 0..18) - clamp((t-25)·0.8, 0..14)`. People moved by a quest cut it by `0.03` min each (floor 3 min). |
| **Hot bar forecast (10 min)** | `wait + slope·10`. Slope is 2.2 while `2 ≤ t < 10.2`, ramping in over 3 min. An approved quest cuts the projected growth to 30%. |
| **Aryo Gaming** (the quiet entity) | `fill = 0.22 + people_moved/900`. Starts quiet and fills as the quest works. |
| **Center Stage** (headliner entity) | 92% full until `t=7`, then drops 5 points per minute. |
| **Other bars** (Ursus Remix, Cooler, Beer Garden) | Wait rises slightly after the headliner, plus small wobble. |
| **NIBIRU Arena** | About 5% full (`idle_fill`): nothing is on there that night. |
| **Other stages and activations** | About 45% full with wobble. |
| **Brands** | Each rises and falls on its own wave (`demo-data/settings.json`), so different ones get crowded or have room. |

## 5. Agents and impact

- The "~5,000 agents" figure is a label. Crowd behaviour is modelled as rates, not as 5,000 individual objects.
- While a quest from the hot bar is approved, **60 simulated people per sim minute** are added to `quest.accepts`. 85% of them complete.
- **Impact card:** `queue_min_saved += new_people_moved × (the hot bar wait − Gaming wait)`.
- The dashed "forecast without quest" line is the baseline formula. The solid line is the actual wait.
- Audience phones add to `quest.accepts` and to the audience dots. They don't change entity fill, which is simulation-only.

## 6. Expected demo timing (at 1×)

| Real time | Event |
| --- | --- |
| ~0:34 | The hot bar forecast crosses 17 min and the quest is proposed |
| on approval | Quest goes live, route animates on `/ops` and `/led` |
| ~2:00 | Aryo Gaming hits 80% and the quest closes: "Aryo Gaming is full now" |

## 7. State and sync

| | Supabase (default when configured) | Mock (no env vars) |
| --- | --- | --- |
| Storage | Postgres tables, see [database.md](database.md) | One `LiveState` in `localStorage` |
| Sync | `/ops` and `/led` listen to Realtime and re-read; phones poll every 4 s | `BroadcastChannel` between tabs |
| Works across devices | Yes | No, one browser only |

`src/lib/api.ts` picks the backend. The screens never know which one they use.

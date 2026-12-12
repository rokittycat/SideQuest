# How the simulation works

Code: `src/mock/simulation.ts` and `src/mock/store.ts`. This is a stand-in for the real sim host engine (`src/engine/`, owned by Person A). Nothing here uses real data or an LLM.

## Big picture

```mermaid
flowchart LR
  subgraph Laptop["Presenter laptop: /ops tab (sim host)"]
    T["hostTick() every 500 ms"] --> S["step(): advance clock, update zones, flags, quests"]
  end
  S -->|write| ST[("Shared store<br/>localStorage + BroadcastChannel<br/>(Supabase later)")]
  ST -->|live updates| OPS["/ops"]
  ST -->|live updates| LED["/led"]
  PH["/tap phones"] -->|tap()| ST
  ST -->|reply: ok or quest| PH
```

- **One writer.** Only the `/ops` tab that holds the host lock runs the simulation. It writes a heartbeat on every tick. If the heartbeat is older than 5 s, another `/ops` tab can take over. Other tabs are read-only.
- **Phones never run the simulation.** A phone sends `tap()` and gets a reply.

## Time

| Setting | Simulated time per real second |
|---|---|
| 1× | 0.1 sim minutes (1 sim minute = 10 s) |
| 10× | 1 sim minute |

The scenario starts at **23:38**. Let `t` = minutes since start.

```mermaid
timeline
  title Scripted headliner night (t = sim minutes from 23:38)
  t=0  : Main Stage at 92% full, Bar B at ~4 min
  t=2  : Bar B queue starts to grow (+2.2 min per min)
  t=7  : Headliner ends (23:45). Main Stage empties, exit_surge flag
  t=10 : Bar B growth stops at ~22 min
  t=25 : Queue slowly drains even without a quest
```

## What happens in one tick

```mermaid
flowchart TD
  A[Advance clock] --> B["Send simulated agents along active quest<br/>(60 per sim minute)"]
  B --> C[Compute Bar B wait, forecast, Gaming fill]
  C --> D[Update every zone: wait, fill, forecast]
  D --> E[Set flags per zone]
  E --> F[Update impact + history]
  F --> G["Quest lifecycle:<br/>expire, close if full or capped"]
  G --> H["Expire stale offers"]
  H --> I["Propose quests for new bottlenecks<br/>(see ai-engine.md)"]
```

## The scripted numbers

| Zone | Rule |
|---|---|
| **Bar B** | Baseline wait = `4 + clamp((t-2)·2.2, 0..18) - clamp((t-25)·0.8, 0..14)`. People moved by a quest cut it by `0.03` min each (floor 3 min). |
| **Bar B forecast (10 min)** | `wait + slope·10`. Slope is 2.2 while `2 ≤ t < 10.2`, ramping in over 3 min. An active quest cuts the projected growth to 30%. |
| **Gaming Zone** | `fill = 0.22 + people_moved/900`. Starts quiet and fills as the quest works. |
| **Main Stage** | 92% full until `t=7`, then drops 5 points per minute. |
| **Bar A, toilets** | Rise slightly after the headliner, plus small wobble. |
| **Others** | About 45% full with wobble. |

## Agents and impact

- The "~5,000 agents" figure is a label. Crowd behaviour is modelled as rates, not as 5,000 individual objects.
- While a quest from Bar B is active, **60 simulated people per sim minute** are added to `quest.sent`. 85% of them complete.
- **Impact card:** `queue_min_saved += new_people_moved × (Bar B wait − Gaming wait)`.
- The dashed "forecast without quest" line is the baseline formula. The solid line is the actual wait.
- Audience phones add to `quest.sent` and to the audience dots. They don't change zone fill, which is simulation-only.

## Expected demo timing (at 1×)

| Real time | Event |
|---|---|
| ~0:34 | Bar B forecast crosses 17 min and the quest is proposed |
| on approval | Quest goes live, route animates on `/ops` and `/led` |
| ~2:00 | Gaming Zone hits 80% and the quest closes: "Gaming Zone is full now" |

## State and sync

- All state is one `LiveState` object, saved to `localStorage` under `questline:state:v1`.
- Every write is read, modify, write. Other tabs are told through `BroadcastChannel`.
- This only works across tabs in one browser. Multi-device needs the Supabase swap in `src/lib/api.ts`.

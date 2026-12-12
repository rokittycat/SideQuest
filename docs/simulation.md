# How the simulation works

Code: `src/engine/index.ts` runs one step of the chosen engine in the `/ops` tab (the "sim host"), either against the in-browser mock (`src/mock/`) or against Supabase (`src/backend/supabase.ts`). The places, names and set times are real (see `database.md`). There is no LLM.

## Demo nights and engines

The `/ops` header has a picker. Switching restarts the night and wipes live data, like **Reset**.

| Pick | Night | Crowd | Engine |
|---|---|---|---|
| NIBIRU night · QUESTLINE v2 (default) | Smiley @ NIBIRU Center Stage ends 23:45; starts 23:38 | Crowd model (below), 3,000 at Center Stage | v2 planner |
| NIBIRU night · current rule (scripted) | Same night | Hand-written curves ("The scripted night" below) | v1 rule |
| Beach, Please! 2026 · QUESTLINE v2 | Future ends on the Main Stage Sat 11 Jul 02:20; starts 02:13 | Crowd model, ~100k at the Main Stage + 20k at the Arena (Stage 3) | v2 planner |

The nights are defined in `src/engine/scenarios.ts`; the crowd numbers per night are the event profiles in `src/engine/v2/profiles.ts` (same as `algorithms/sim/profiles.py`, sources in `algorithms/10-parameters.md`). The Main Stage is not an app zone: it only exists as a crowd source on the SW lawn in the walk matrix.

## Big picture

```mermaid
flowchart LR
  subgraph Laptop["Presenter laptop: /ops tab (sim host)"]
    T["hostTick(): 1 s with Supabase, 0.5 s with the mock"] --> S["hostStep(): clock, zones, flags, impact, quests to open and close"]
  end
  S -->|"sim_write_state(): one batched write"| ST[("Supabase Postgres<br/>(mock: localStorage + BroadcastChannel)")]
  ST -->|live updates| OPS["/ops"]
  ST -->|live updates| LED["/led"]
  PH["/tap phones"] -->|tap()| ST
  ST -->|reply: ok or quest| PH
```

- **One writer.** Only the `/ops` tab that holds the host lock runs the simulation (`ops_claim_host()` takes a lock row in `sim_host`). It sends a heartbeat on every tick. If the heartbeat is older than 5 s, another `/ops` tab can take over. Other tabs are read-only.
- **Phones never run the simulation.** A phone sends `tap()` and gets a reply.

## Time

| Setting | Simulated time per real second |
|---|---|
| 1× | 0.1 sim minutes (1 sim minute = 10 s) |
| 10× | 1 sim minute |

## The v2 crowd model

`src/engine/v2/world.ts` is a TypeScript port of the simulator's `World` (`algorithms/sim/sim.py`), with the crowd's behaviour fixed at the middle of the ranges the simulator draws and no sensor noise, so every run of a night is the same.

| Part | Rule |
|---|---|
| Bars (4) | Fluid queues. Service = the profile's rate (NIBIRU 8/min, Beach, Please! 14 POS × 1.45/min). Background demand keeps them at 75–78% load; people leave a queue slowly once the wait passes 8 min |
| Set end | A share of the stage crowd leaves over 16 min (ramp, plateau, decay); a share of them walk to a bar chosen by walk time and visible queues |
| Quests | People joining a bar with a live quest see it (50% tap the queue-entrance reader) and accept with the research-fitted logit (reward, walk, time saved), up to the cap. 83.5% of accepters go |
| Time-shift | Movers stay ~17.5 min at the activation; about two thirds come back to the bar |
| Stages | The stage whose set ends empties by its leave share; the others sit around 45% |
| Activations | Their fill counts quest visitors on top of a base fill |

The planner never reads this state: it gets per-minute observations (waits, queue-join rates, activation fill), the same inputs real taps would give. A second copy of the same night runs **without quests**; it gives the dashed line on the impact card and the "queue min saved" figure.

A bar's `occupancy` is its queue scaled to the zone's `capacity`, so the database's density check (`occupancy / capacity`) sees the same fill as the planner. If another `/ops` tab takes over mid-night, the model resumes from the published waits and fills (people walking at that moment are not carried over).

## The scripted night (v1)

The scenario starts at **23:38**, 7 minutes before the real headliner **Smiley @ NIBIRU Center Stage** ends (23:45, event 298 in `events.json`). Let `t` = minutes since start.

```mermaid
timeline
  title Scripted headliner night (t = sim minutes from 23:38)
  t=0  : Center Stage at 92% full, Ursus Beer Station at ~4 min
  t=2  : Ursus Beer Station queue starts to grow (+2.2 min per min)
  t=7  : Headliner ends (23:45). Center Stage empties
  t=10 : the hot bar growth stops at ~22 min
  t=25 : Queue slowly drains even without a quest
```

## What happens in one tick

```mermaid
flowchart TD
  A[Advance clock] --> B["Send simulated agents along an approved quest<br/>(60 per sim minute)"]
  B --> C[Compute the hot bar wait, forecast, Gaming fill]
  C --> D[Update every zone: wait, fill, forecast]
  D --> E[Set flags per zone]
  E --> F[Update impact + history]
  F --> G["Propose quests for new bottlenecks<br/>(see ai-engine.md)"]
  G --> H["Publish to the database"]
  H --> I["Database closes expired, full or capped quests<br/>and expires stale offers"]
```

## The scripted numbers

| Zone | Rule |
|---|---|
| **Ursus Beer Station** (the hot bar) | Baseline wait = `4 + clamp((t-2)·2.2, 0..18) - clamp((t-25)·0.8, 0..14)`. People moved by a quest cut it by `0.03` min each (floor 3 min). |
| **Hot bar forecast (10 min)** | `wait + slope·10`. Slope is 2.2 while `2 ≤ t < 10.2`, ramping in over 3 min. An approved quest cuts the projected growth to 30%. |
| **Aryo Gaming** (the quiet zone) | `fill = 0.22 + people_moved/900`. Starts quiet and fills as the quest works. |
| **Center Stage** (headliner zone) | 92% full until `t=7`, then drops 5 points per minute. |
| **Other bars** (Ursus Remix, Cooler, Beer Garden) | Wait rises slightly after the headliner, plus small wobble. |
| **Other stages and activations** | About 45% full with wobble. |

## Agents and impact (v1)

- The "~5,000 agents" figure is a label. Crowd behaviour is modelled as rates, not as 5,000 individual objects.
- While a quest from the hot bar is approved, **60 simulated people per sim minute** are added to `quest.accepts`. 85% of them complete.
- **Impact card:** `queue_min_saved += new_people_moved × (the hot bar wait − Gaming wait)`.
- The dashed "forecast without quest" line is the baseline formula. The solid line is the actual wait.
- Audience phones add to `quest.accepts` and to the audience dots. They don't change zone fill, which is simulation-only.

## Expected demo timing (v2, at 1×; divide by 10 at 10×)

Both nights start 7 sim minutes before the set ends.

| Real time | Sim minute | Event |
|---|---|---|
| ~0:50 | 5–6 | The first bar is flagged `bottleneck`: the forecast sees the surge before it arrives |
| ~2:40 | 16 | The first quests. Earlier ones would bring time-shifters back into the peak, so the planner waits until a return lands after it |
| ~3:40 | 21–22 | Busiest bar peaks at ~14–15 min (quests shorten the tail, not the peak) |
| ~9:30 | 55–60 | Flags clear; quests close themselves ("queue back to normal") |

Expect 15–20 small quests per night, most under 50 people (auto-approved), the rest waiting for one click on `/ops`.

## Expected demo timing (v1, at 1×)

| Real time | Event |
|---|---|
| ~0:34 | the hot bar forecast crosses 17 min and the quest is proposed |
| on approval | Quest goes live, route animates on `/ops` and `/led` |
| ~2:00 | Aryo Gaming hits 80% and the quest closes: "Aryo Gaming is full now" |

## State and sync

| | Supabase (default when configured) | Mock (no env vars) |
|---|---|---|
| Storage | Postgres tables, see `database.md` | One `LiveState` in `localStorage` |
| Sync | `/ops` and `/led` listen to Realtime and re-read; phones poll every 4 s | `BroadcastChannel` between tabs |
| Works across devices | Yes | No, one browser only |

`src/lib/api.ts` picks the backend. The screens never know which one they use.

# SideQuest: Simulation

**Last updated:** 2026-12-12

The simulation stands in for the live crowd. It sends taps, SideQuest Ops works from what it reads in the database, and the engine decides what to promote. The places, names and headliner are real NIBIRU data ([database.md](database.md)); the crowd is scripted. There is no LLM.

## 1. Who does what

```mermaid
flowchart LR
  ADM["/admin<br/>runs the scripted night"] -->|"crowd tap batches + demo fan tap()"| DB[("Supabase<br/>(mock: this browser)")]
  PH["/tap phones"] -->|"tap()"| DB
  DB -->|"latest taps, live and past data"| OPS["/ops<br/>works out the crowd, runs the engine"]
  OPS -->|"crowd numbers, quests, promotions"| DB
  DB --> LED["/led"]
  DB --> PH
```

Keep `/admin` open and visible: without it no taps arrive. On the database the host runs on the server ([deploy.md](deploy.md)); in the mock, or with `/ops?host=browser`, keep `/ops` open too. Only one tab of each is active at a time.

## 2. A run

- Stopped until **START** is pressed on `/admin`; opening `/admin` stops it.
- From **21:58 to 22:58** festival time: a 60-minute night (`RUN_MIN` and `SIM_MIN_PER_SEC` in `src/engine/engine.ts`). At 1×, 1 real minute is 30 festival minutes, so the night takes 2 real minutes; the presenter pace (0.5×) stretches it to 4. The headliner's set ends at 22:00, the Ursus queue builds from 22:02, peaks around 22:10 and drains by about 22:42. A night the presenter drives stops on "Night over". How one tab runs the night is in [demo-director.md](demo-director.md).
- **Reset** wipes what the run and the phones created, keeps the seed data, and leaves the run stopped.

The table below is from the earlier 30-minute night (22:00 to 22:30) and is kept for the seed campaigns it names; the hour-long night follows the curve above. Each entity category takes a turn to get crowded, and `/admin` switches on one seed campaign for it:

| Festival time | Crowded | Campaign |
| --- | --- | --- |
| 22:00–22:10 | A stand (Cartofisserie) | KAF sample |
| 22:10–22:20 | An activation (Ferris Wheel) | Enterprise challenge |
| 22:20–22:30 | The bar (Ursus Beer Station, up to about 22 min) | Burgr Factory merch |

The Main Stage stays full throughout; stages never send people.

## 3. The two kinds of tap

| | Crowd taps | Demo fan taps |
| --- | --- | --- |
| Stands for | How many people are at each place (1 tap = 5 people) | One fan's phone |
| Stored as | One row per place per batch (`sim_taps`) | One row per tap (`taps`), through `tap()` |
| Effect | Fill, wait and queue on `/ops` | Offer, accept, completion |

**Demo fans.** While a run is on, `/admin` sends one fan a second to each promoted campaign's crowded place. About half of those offered accept, then tap the stand after the walk. There is no declining: an unwanted offer runs out. Code: `src/engine/fans.ts`.

A run uses three seed campaigns, one at a time, and switches the other demo campaigns off.

## 4. What the engine does

On every `/ops` tick:

1. **Crowd.** Latest batch → fill, wait and queue. Forecast = wait now plus the last minute's rise over 10 minutes (`src/engine/crowd.ts`).
2. **Crowd quests.** The planner by default, the old v1 rule with `/ops?engine=v1` ([crowd-and-activations.md](crowd-and-activations.md)). A v1 quest waits for an ops click; a small v2 quest starts by itself.
3. **Campaign promotions.** Ops approves a campaign once. After that the engine **promotes it by itself** (no second click) when a nearby place is crowded and the stand has room: 10 real minutes on the LED wall and a one-time pop-up.

## 5. What `/ops` shows

| Data | Where | Source |
| --- | --- | --- |
| Live | Heatmap, quests, alerts, campaign counts and Promoted / Active | Taps and engine |
| Tonight | Wait chart and impact card | Distilled from the taps by `/ops` (`src/engine/distill.ts`): the wait from crowd taps; people moved are fans whose tap completed a quest; the "without quests" line adds them back to the hot bar's queue. Simulated followers of a crowd quest leave no tap, so they are not counted |
| Past nights | Offered and completed per campaign | Seed data (`campaign_history`) |

## 6. Known limits

- Quest, offer and promotion timers are real minutes, so they outlast a 1-minute run.
- Each phone (and demo fan) tap counts as 10 people at that place for 10 festival minutes: 20 real seconds at 1×, 2 at 10×. A band counts once, at its latest tap. `game_config.crowd_source = 'fans'` (database only) drops the simulated crowd for a real event.
- Demo fans show on the map as live phones, because only phone taps get campaign offers.
- The mock works in one browser only; Supabase works across devices.

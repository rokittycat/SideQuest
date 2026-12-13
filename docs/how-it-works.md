# How SideQuest works

One page for a judge or a new engineer. For the details, follow the links.

## The problem

When a set ends, thousands of people want the same bar at the same moment, and the phone network gives out. Queues spike, nearby places stay empty, and nobody can tell the crowd in time.

## The loop

SideQuest runs one loop, every minute of the night:

| Step | What happens | Where it lives |
| --- | --- | --- |
| 1. See it coming | It reads the line-up, the wristband taps at bars and gates, and the position of phones whose owners turned on location sharing. It flags a bar before the queue exists, because it knows when the set ends. | `src/engine/crowd.ts`, `src/engine/engine.ts` |
| 2. Plan | The planner forecasts each queue a few minutes ahead. It picks how many people to move, where to, and for which partner reward. It caps each quest so the destination stays under 80% of its capacity. | `src/engine/v2/` (ported from `algorithms/`) |
| 3. Approve | Overwatch, a copilot in the ops room, explains the plan in plain words from the engine's numbers. A person presses Approve or Dismiss. Nothing goes out without that. | `src/overwatch/`, `/ops` |
| 4. Reach the right fans | Targeting picks who gets the offer, one person at a time: near that queue, a good fit, most to gain, not offered anything recently. The offer reaches their phones, and a capped quest with a countdown goes on the bar screens. | `src/lib/targeting.ts`, `/led` |
| 5. Measure | An arrival is a wristband tap at the destination. Ops sees people moved and queue minutes saved. Partners see verified arrivals, compared with a random holdout. | impact card in `/ops`, `/partner` |

Quests are nudges. Stewards and the safety officer stay in charge, and the ops emergency message overrides every screen and phone.

## Which screen does what

| Screen | Who uses it | What it does |
| --- | --- | --- |
| `/nibiru/` | Fans | The fan app (PWA): wristband linking, consent switches, live map with quiet and busy places, walking routes in 2D and 3D, quest cards, offline mode. |
| `/ops` | The ops room | Crowd heat, queue forecasts, the proposed quest with the Overwatch briefing, Approve / Dismiss, the impact of each quest, the emergency message. |
| `/led` | Bar and plaza screens | The approved quest with spots left and a countdown, in English and Romanian. Never alcohol. |
| `/partner` | Brand partners | Campaign briefs, the crowd near their stand, verified arrivals against the holdout. Counts only. Demo login. |
| `/tap` | A tap point | Simulates a wristband tap at a reader. |
| `/admin` | The presenter | Runs the simulated night: start, pace, hold. |
| `/profile` | Fans | The optional profile and consent switches. |
| `/demo/` | The presenter | The fan app, the ops room and a bar screen side by side, with the 5-minute script. See [demo-script.md](demo-script.md). |
| `/intro/`, `/engine/` | Judges | The project intro and the planner's simulation results. |

## Architecture

```mermaid
flowchart LR
  subgraph Fans
    PWA["Fan app /nibiru/<br/>(PWA, offline outbox)"]
    Band["Wristband reader<br/>(store and forward)"]
  end
  subgraph Screens["Ops side (src/pages)"]
    OPS["/ops + Overwatch"]
    LED["/led bar screens"]
    PART["/partner"]
  end
  API["src/lib/api.ts<br/>one backend seam"]
  MOCK["In-browser mock<br/>src/mock/ (the demo)"]
  SB["Supabase<br/>SQL functions + RLS"]
  HOST["Night host<br/>crowd → forecast → plan<br/>src/host, src/engine"]
  PROXY["/api/overwatch<br/>server proxy → Gemini"]

  PWA -- taps, location, accepts --> API
  Band -- taps --> API
  OPS -- approve --> API
  LED & PART --> API
  API --> MOCK
  API --> SB
  HOST <--> API
  OPS -- briefing request --> PROXY
```

The parts:

- **Fan PWA** (`app/`). A Vite + React app served at `/nibiru/`. It carries a copy of the ops side's shared code in `app/src/vendor/questline/`, so in Local mode it runs the same mock and engine as `/ops`. See [app/README.md](../app/README.md).
- **Ops, LED, partner, tap, profile, admin** (`src/pages/`). One React app. Screens import only from `src/lib/api.ts`.
- **One backend seam.** `src/lib/api.ts` picks the Supabase backend when it is configured, and the in-browser mock otherwise. Both implement the same interface (`src/backend/types.ts`). The demo runs on the mock.
- **All rules in SQL, mirrored in the mock.** In Supabase mode the browser never writes tables: every write is a database function, and row-level security denies the rest. The mock holds the same rules, and tests cover both. See [database.md](database.md) and [tap-contract.md](tap-contract.md).
- **The engine and the planner.** The night host rebuilds the crowd from taps (`engine/crowd.ts`), forecasts queues, and decides quests. The default is the tuned planner (`engine/v2/`, model-predictive control, re-planning every minute). The simple rule is still there for comparison (`?engine=v1`). The research, simulator and tuning are in [algorithms/](../algorithms/README.md).
- **One tab runs the night.** In the demo, one browser tab hosts the night and the others send it commands. If that tab closes, another takes over in about 2 s. See [demo-director.md](demo-director.md).
- **Offline sync.** Wristband readers keep their taps and forward them when they have a connection. The fan app saves each action to an outbox in IndexedDB first and replays it in order. The server dedupes on the event id and accepts a tap kept offline up to 12 hours late. A late tap can still complete a quest the fan accepted in time, but it never starts a new quest or counts as being near a queue now.
- **Targeting.** Per-person offers with hard rules (consent, 18+, never alcohol to minors, cooldown) and a ranking. See [targeting.md](targeting.md).
- **Overwatch.** Gemini writes a short briefing from the engine's numbers. The call goes through a server proxy at `/api/overwatch`, so the key never reaches the browser. The proxy is rate-limited. If the call fails or the reply cites a number the engine didn't compute, a deterministic template is shown instead. See [overwatch.md](overwatch.md) and [app/deploy/overwatch-nginx.md](../app/deploy/overwatch-nginx.md).

## What's real and what's simulated

| Real (built and running) | Simulated |
| --- | --- |
| The fan app, its consent switches, quests, routes and offline outbox | The crowd. Every person on the ops map is simulated, and so are their taps. |
| SideQuest Ops, the LED wall, the tap point and the partner panel, on one shared state (within one browser) | The demo night. It follows a script so every run is the same; the engine still decides from the taps. |
| The planner and its capacity cap | The planner's results. They come from simulated nights on the real site map, not from a festival. |
| Per-person targeting and the holdout | No NFC reader is involved. The tap in the demo is a button. |
| Overwatch with Gemini, its checks and its template fallback | On a laptop the browser's real location is off the festival site; the demo uses "Move me here". |
| The site maps for NIBIRU and Beach, Please! | |

**Not used yet:** real festival data. Nothing has been learned from a real night. The first pilot night would fit the acceptance model, and the holdout would measure the real effect.

**The database.** The Supabase migrations hold the same rules as the mock. They are written and tested in memory (`npm run test:db`). Applying the newest ones to the live project is Alexa's call.

## Results, in one line

On 100 simulated nights the planner never saw, it cut bar queueing by 12.9% against 9.8% for a simple rule, and did better on 81 of them, for 14% more partner reward cost (3,210 lei a night). With information alone and no rewards it saves 1.6% (2.1% at NIBIRU). It sent people into a full area on 0 of 2,400 nights. With noisy sensors the simple rule does better; the planner wins the other five scenarios. Source: [algorithms/RANGES.md](../algorithms/RANGES.md).

## Further reading

- [decisions.md](decisions.md): why it is built this way.
- [review-log.md](review-log.md): how it was checked, and its known limits.
- [product-plan.md](product-plan.md): the product, the festival integration and the pilot.
- [algorithms/WHAT-IS-AI.md](../algorithms/WHAT-IS-AI.md): is it real AI, or rules?

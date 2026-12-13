# SideQuest

**Live demo: [sidequest.davidpetrea.ro](https://sidequest.davidpetrea.ro)**. Start with the [project intro](https://sidequest.davidpetrea.ro/intro/) or the [presenter view](https://sidequest.davidpetrea.ro/demo/).

Watch the loop in 80 seconds: [app/public/img/loop.mp4](app/public/img/loop.mp4)

Narrated 3-minute demo: [demo-video/sidequest-demo.mp4](demo-video/sidequest-demo.mp4) (subtitles: [sidequest-demo.srt](demo-video/sidequest-demo.srt); script: [docs/demo-video-script.md](docs/demo-video-script.md))

HACKSTAGE 2026 · Live & Festivals · table G180 · built for NIBIRU and Beach, Please!

When a set ends, everyone wants the same bar, just as the phone network gives out.
SideQuest sees the queue coming from the line-up and the wristband taps, plans a small response, and once a person approves, offers the right fans a partner-funded quest to go somewhere quieter.
The next taps measure who moved and how much queue time it saved. For partner campaigns, they're compared with a holdout: a random 10% of eligible fans who get nothing, so the effect can be measured.

<p align="center"><img src="app/public/intro/img/fan-quest.png" alt="The fan app at phone size: a quest card with a walking route to a partner stand" width="300"></p>

## How it works

1. **It sees it coming.** It reads the line-up, the wristband taps at bars and gates, and the position of phones whose owners turned on location sharing. Wristband readers store taps and forward them when they have a connection. Phones do the same.
2. **It plans a small, sized response.** A planner forecasts each queue a few minutes ahead. It picks how many people to move, where to and for which partner reward. An 80% guard keeps it from sending people to a place forecast to pass 80% full: 0 of 2,400 simulated nights sent people into a full area.
3. **A person approves.** Overwatch, a copilot in SideQuest Ops, explains the plan in plain words and uses only the engine's numbers. The ops person presses Approve or Dismiss.
4. **The right fans get it.** A targeting step picks who gets the offer, one person at a time: near that queue, interested in the partner, most to gain, and not offered anything recently. For partner campaigns, about 10% of eligible fans are held back at random, so the effect can be measured. Crowd quests that ops approves go to everyone picked. The offer reaches their phones. A quest capped at a set number of people appears on the bar screens.
5. **The taps measure it.** An arrival is a wristband tap at the destination. Ops sees people moved and queue minutes saved. The partner sees verified arrivals, compared with the holdout.

Quests are nudges. Stewards and the safety officer stay in charge, and the emergency message from ops overrides every screen and phone.

## Three sides

| Who | Screen | What they get |
| --- | --- | --- |
| Fans | [`/nibiru/`](https://sidequest.davidpetrea.ro/nibiru/) | A live map with quiet and busy places, walking routes, quests with partner perks, and offline mode. Fast Lane on the partner's own ride or activation queue. |
| Organizers | [`/ops`](https://sidequest.davidpetrea.ro/ops), [`/led`](https://sidequest.davidpetrea.ro/led), [`/tap`](https://sidequest.davidpetrea.ro/tap) | Crowd heat, queue forecasts, quests to approve with the Overwatch briefing, and the impact of each quest. The LED wall is a browser page the video team can route to the bar and plaza screens between sets. |
| Brand partners | [`/partner`](https://sidequest.davidpetrea.ro/partner) | Campaign briefs, the crowd near their stand, and arrivals verified by wristband taps. Counts only, never names. |

The planner's simulation results are at [`/engine/`](https://sidequest.davidpetrea.ro/engine/), and the 2D/3D site map is at [`/map/web/app.html`](https://sidequest.davidpetrea.ro/map/web/app.html).

## Built, simulated, next

**Built and running on the live site**
- The fan app: wristband linking, a separate switch for each purpose, quests, routes, and an offline outbox that syncs later.
- SideQuest Ops, the LED wall, the tap point and the partner panel, all on one shared state (within one browser; each browser runs its own simulated night).
- The planner, with an 80% guard: 0 of 2,400 simulated nights sent people into a full area.
- Per-person targeting, with a random holdout on partner campaigns.
- Overwatch, the briefing copilot (Gemini). It only explains numbers the engine computed, and it falls back to a plain template when there is no network.
- Phone location, off by default. The fan turns it on; only the latest position is kept, and it is deleted when the switch goes off.
- The site maps for NIBIRU and Beach, Please!.

**Simulated**
- The crowd. Every person on the ops map is simulated, and so are their taps. No NFC reader is involved.
- The demo night. It follows a script so every run is the same. The engine decides from the taps; nothing tells it what to pick.
- The planner results. They come from simulated nights on the real site map, not from a festival.

**Next**
- A live holdout test on a real night.
- Real taps from the festival's cashless wristbands.
- Wristband credit as a reward, redeemed by a tap at the stand.
- Secret sets for fans who finish quests.
- Learning the acceptance model from real nights.

### Is it AI?

It is a forecasting and optimisation engine (model-predictive control) that re-plans every minute. Its parameters were tuned in a simulator on the real site map, and it acts before a queue exists because it reads the line-up. Overwatch, a Gemini copilot, explains each plan from the engine's numbers. Nothing has been learned from festival data yet. The first real nights would fit the acceptance model, and the holdout would measure the real effect.

## Results (simulated)

On 100 simulated nights at Beach, Please! that the planner never saw during tuning (Main Stage changeover, normal crowd). Mean, with the middle 80% of nights in brackets. The comparison is the simple rule our app used first: when a bar's 10-minute forecast passes 17 minutes, send people to the emptiest activation. It forecasts too, and the planner still does better on 81 of 100 nights.

| | Planner | Simple rule |
| --- | --- | --- |
| Queue time saved against no quests | **12.9%** (8.9–17.1) | 9.8% (5.7–14.7) |
| Nights where it did better on the same crowd | **81 of 100** | |
| Partner reward cost a night, in lei (RON) | 3,210 lei (+14%) | 2,806 lei |
| Busy/quiet flag flips a night (how often a bar flips between busy and quiet; fewer means steadier alerts) | 5.5 | 29.1 |
| Nights with a density breach (2,400 nights, both events, crowds up to 1.5×) | 0 | 0 |

What these numbers don't say:
- **The gain needs partner rewards.** With information alone, the planner saves 1.6% (2.1% at NIBIRU).
- **Peak waits don't drop.** They stay at about 16 minutes either way. The gain is a shorter tail.
- **Noisy sensors favour the simple rule.** With ±35% sensor noise the rule saves more (12.2% vs 9.4% at Beach, Please!), because it reacts to the queue it sees. The planner wins the other five scenarios.
- **Set times matter.** If a set ends up to 5 minutes off the published time, the planner's lead shrinks to 1.3 points at Beach, Please! and to none at NIBIRU.
- **It's a simulation**, and the simulator shares some structure with the planner. The real test is the holdout on a live night.

Sources: [algorithms/RANGES.md](algorithms/RANGES.md), [algorithms/data/ranges.json](algorithms/data/ranges.json), [algorithms/WHAT-IS-AI.md](algorithms/WHAT-IS-AI.md), and the results page at [`/engine/`](https://sidequest.davidpetrea.ro/engine/).

## How it plugs into what a festival already runs

- **No new wristbands.** The sensor is the cashless band the festival already sells. The forecast uses the bars' POS taps; the offers assume a cheap NFC reader at each bar queue's entrance (the simulation assumes half of joiners tap it).
- **EPS (Event Platform Systems, the ticketing platform)** supplies the link from band to ticket, plus the age and consent flags. At the festival, fans link through their ticket account. The tap in the demo is simulated.
- **Banca Transilvania cashless taps** at the bars give the service rate at each bar, which is what the queue forecast needs.
- **Readers store and forward.** A reader keeps its taps and forwards them over the site Wi-Fi or the internet when it has a connection. The server accepts a tap kept offline up to 12 hours late. A late tap can still complete a quest the fan accepted in time, but it never starts a new quest.
- **LED screens.** `/led` is a page the video team routes to any screen, like a sponsor loop.

The details are in [docs/product-plan.md](docs/product-plan.md), section 2.1.

## The pilot we're asking for

One NIBIRU night in 2027.
- **From the festival:** a batch of EPS band-to-ticket links with consent flags, an export of the BT (Banca Transilvania) cashless taps, two bar screens, reader points at two bar queues, and one seat in the ops room.
- **In return:** verified arrivals for each partner and queue minutes saved, measured against a holdout group on the same night.

## Repo map

QUESTLINE is the internal code name for the ops side; you'll see it in code and docs.

| Folder | What's in it | Built by |
| --- | --- | --- |
| `app/` | The fan app (served at `/nibiru/`), the main menu (`/`), the project intro (`/intro/`) and the presenter view (`/demo/`). See [app/README.md](app/README.md). | David |
| `src/` | The ops room, LED wall, tap point, partner panel, profile and the simulated night (React). Includes the engine (`src/engine/`), the in-browser mock (`src/mock/`) and Overwatch (`src/overwatch/`). | Alexandra (Alexa) |
| `algorithms/` | The planner, the simulator, the tuning runs and the results page. See [algorithms/README.md](algorithms/README.md). | David |
| `map/` | Site data for NIBIRU and Beach, Please!, the build tools and the 2D/3D renderer. | David |
| `supabase/` | Database migrations and SQL tests. The same rules as the mock. | Alexandra (Alexa) |
| `api/`, `worker/` | The night host for Supabase mode (`api/host.js`, `worker/host.ts`). Overwatch's Gemini call goes through an nginx proxy at `/api/overwatch` ([app/deploy/overwatch-nginx.md](app/deploy/overwatch-nginx.md)); its code is in `src/overwatch/`. | Alexandra (Alexa) |
| `docs/` | The product plan, the tap contract, the campaign flow and the database notes, plus how it works, the decisions, the review log and the demo script. | Alexandra (Alexa) |
| `scripts/`, `nibiru-data/`, `demo-data/` | The data pipeline (raw NIBIRU data → demo data → seed) and the unit tests. | Alexandra (Alexa) |
| `docs/superpowers/`, `docs/rebuild/`, `CLAUDE.md` | The specs and plans we gave our AI coding agents. | Both |
| `nibiru-map.html` | Legacy: an early generated site map, superseded by `map/web`. Kept for reference. | |

## Docs

| Read this | For |
| --- | --- |
| [docs/how-it-works.md](docs/how-it-works.md) | The loop, the screens, the architecture, and what's real and what's simulated, on one page |
| [docs/decisions.md](docs/decisions.md) | The key design decisions: why, what we rejected, what it costs |
| [docs/review-log.md](docs/review-log.md) | How the work was checked: audits, verification rounds, tests, known limits |
| [docs/demo-script.md](docs/demo-script.md) | The 5- and 8-minute demo scripts and likely questions |
| [algorithms/README.md](algorithms/README.md) | The planner, the simulator and the results ([RANGES.md](algorithms/RANGES.md), [WHAT-IS-AI.md](algorithms/WHAT-IS-AI.md)) |
| [app/README.md](app/README.md), [app/docs/](app/docs/) | The fan app: design, quests, routing, the simulated crowd, performance |
| [docs/targeting.md](docs/targeting.md), [docs/overwatch.md](docs/overwatch.md), [docs/tap-contract.md](docs/tap-contract.md), [docs/database.md](docs/database.md) | Targeting, the Overwatch copilot, the tap contract, the database |
| [map/README.md](map/README.md) | The site maps and their build tools |

## How we built it

Two people, in 24 hours. We wrote the product plan, the contracts and the acceptance tests, and split the work across several AI coding agents running in parallel: one each for the fan app, the ops screens, the map, the planner and this page. Each agent worked on its own branch and folder. We reviewed and merged their work, and threw away what didn't meet the bar. The specs we gave them are in `docs/superpowers/` and `docs/rebuild/`.

## Team

- **David Petrea**, captain: the fan app, the site maps, the planner and simulator, the deploy.
- **Alexandra (Alexa) Petrea**: the ops side (SideQuest Ops, LED wall, partner panel), the database and its rules, the data pipeline.

AI coding agents (Claude Code, orchestrated with Orca) did much of the work, under our specs and review. The record of what they did and how it was checked is in the docs, especially [docs/review-log.md](docs/review-log.md).

## Developer notes

### Run it locally

```
npm install
npm run dev        # http://localhost:5173
```

Screens: `/tap` (tap point), `/admin` (start and stop the simulation, which sends taps), `/ops` (SideQuest Ops, works out the crowd from the taps; keep both open), `/led` (LED wall, with a QR code), `/profile` (optional fan profile and consent), `/partner` (campaign briefs and on/off switches, demo login).

The root serves the ops screens only. `app/` serves the main menu, the intro, the presenter view and the fan app, with its own build (`cd app && npm install && npm run dev -- --port 5174`, so it doesn't clash with the root). The full site with every route together is the live link.

`npm run check` runs typecheck, lint, unit tests, database tests and the build.

### Data

Demo data lives in `demo-data/`: `node scripts/build-demo-data.mjs` picks it from `nibiru-data/`, `node scripts/generate-mocks.mjs` invents fans, campaigns and history, and `npm run db:generate` builds the seed.

### Supabase

With no configuration the app uses an in-browser mock. To use Supabase, see [docs/database.md](docs/database.md):

```
cp .env.example .env.local   # fill in the values
npm run db:setup             # migrations + NIBIRU data
npm run db:update            # re-sync after changing nibiru-data/
npm run db:reset             # wipe live data + restart the simulation, keep stands/events/entities
```


Deploy notes: [docs/deploy.md](docs/deploy.md). More: [docs/simulation.md](docs/simulation.md), [the simple rule (v1), the baseline](docs/ai-engine.md), [docs/crowd-and-activations.md](docs/crowd-and-activations.md).

## Licence

The code is under the [Apache-2.0 licence](LICENSE). Third-party material is not covered by it: `nibiru-data/` and `map/assets/` hold the festivals' own data, maps and renders (© NIBIRU / OMNIS and Beach, Please!) and press photos (© G4Media), used here as prototype references. See [NOTICE](NOTICE).

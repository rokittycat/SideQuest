# algorithms/

Research, design, the simulator and the tuned planner behind the QUESTLINE v2 engine (now in the app at `src/engine/v2/`): the part that decides when to send people where, and how to prove it helped. Everything here works on the real NIBIRU / Beach, Please! site (`map/`, including the 2026 overhaul with the SW Main Stage), not the fictional demo layout. Beach, Please! is the primary (worst) case.

## TL;DR

1. **Result (simulated, held-out seeds, `11-simulation-results.md`).** Tuned V2 cuts Beach, Please! bar queue time by **11.5%** on a nominal night (current rule: 7.9%). It stays ahead in 4 of 5 stress scenarios, with ~5× fewer flag flips and **zero density breaches**. The current rule and untuned V2 are both slightly *worse than sending no quests* once lei and flicker are counted.
2. **Peak wait does not drop.** It stays ~15 min with any policy. Quests shorten the tail, not the peak. Pitch "less queue time", not "no long queues".
3. **Physics first, ML later.** There's no historical tap data, so V2 uses a schedule-driven fluid queue with walk times from the real map, corrected online from taps (`pos` = service rate, queue-entrance reader = join rate).
4. **Quest size is computed, not fixed.** Equalisation sizing plus an in-flight ledger. Two quest kinds:
   - **substitute**: go to another bar now;
   - **time-shift**: do an activation now, then come back after the surge. Time-shift turns out to be the stronger lever after a set ends.
5. **Safety is a hard constraint.** A pessimistic surge forecast over arrival … +10 min, and a choice model that knows people spill to short queues on their own. Any breach disqualifies a configuration during tuning.
6. **It runs in the app.** `src/engine/v2/` holds the planner, the crowd model the demo runs on, and the adapter; `/ops` switches between the NIBIRU night and Beach, Please! 2026 (`docs/ai-engine.md`, `docs/simulation.md`). Quests for fewer than 50 people auto-approve (product rule, 2026-12-12); the tuner treats that as fixed.

## Files

| File | Content |
|---|---|
| [01-context-and-data.md](01-context-and-data.md) | The product, data audit, contradictions found (and which are resolved) |
| [02-problem-decomposition.md](02-problem-decomposition.md) | The algorithmic problems, objective, metrics |
| [03-routing.md](03-routing.md) | Walking graph from the real geometry, density-dependent speed |
| [04-sensing-and-forecasting.md](04-sensing-and-forecasting.md) | Queue estimation from bracelet taps, schedule-driven forecast |
| [05-quest-decision.md](05-quest-decision.md) | **Core:** quest kinds, how many to move, MPC loop, risk tiers |
| [06-offer-and-reward.md](06-offer-and-reward.md) | Offer targeting, reward choice/bandit, holdout |
| [07-measurement.md](07-measurement.md) | Holdout, switchback, honest "minutes saved" |
| [08-simulator-and-tuning.md](08-simulator-and-tuning.md) | Simulator and tuning design |
| [09-roadmap-and-research.md](09-roadmap-and-research.md) | Tiers 0–3, research prompts |
| [10-parameters.md](10-parameters.md) | Every model number with its research source |
| [11-simulation-results.md](11-simulation-results.md) | **Held-out results, bugs found, caveats** |
| `*.txt` | Gemini Deep Research reports (inputs) |
| `prototypes/walkgraph.py` | Walking graph + Dijkstra → `data/walk-matrix.json`, `src/data/zone-walk.json` (used by the app and the simulator) |
| `sim/` | Simulator (`sim.py`), policies (`policy.py`), tuner, held-out eval, charts, fixture exporter |
| `../src/engine/v2/` | TypeScript planner (`planner.ts`), crowd model (`world.ts`), app adapter, profiles, generated `tuned.ts`, parity test. How it runs: `docs/ai-engine.md` |
| `data/` | Generated: walk matrices, tuning/holdout results, parity fixtures, `chart-*.svg` |

## Reproduce (Python 3, stdlib only, from the repo root)

```bash
python -I -X utf8 algorithms/prototypes/walkgraph.py 3     # walk matrices (~5 s)
python -I -X utf8 algorithms/sim/tune.py 80 6              # random search (~15 min)
python -I -X utf8 algorithms/sim/export_fixtures.py        # src/engine/v2/tuned.ts + parity fixtures
python -I -X utf8 algorithms/sim/holdout.py 12             # held-out table
python -I -X utf8 algorithms/sim/chart.py beach-please 10  # pitch chart
npm run test:engine                                        # TS == Python (320 steps)
```

## Status

| Piece | State |
|---|---|
| Walking graph on real geometry | Done; Main Stage re-anchored to the 2026 SW lawn |
| Simulator + tuning + held-out eval | Done; tuned V2 +0.052 vs current rule −0.012 (re-tuned with auto-approval below 50 people) |
| TS planner + adapter | Done and wired into the app (`src/engine/v2/`, default engine on `/ops`); parity 0/320 mismatches; type-checked by `npm run build` |
| Demo crowd model | Done: TypeScript port of `sim.py`'s `World` at the midpoint of its ranges (`src/engine/v2/world.ts`); both nights |
| Reward bandit, causal holdout | Designed (06, 07); needs live data |
| Needs outside confirmation | Drink share after a set, reader placement at queue entry, acceptance rates. Beer garden open during Beach, Please!: confirmed (2026-12-12) |

# algorithms/

Research, design, a tuned planner, and a TypeScript port for the QUESTLINE engine: the part that decides when to send people where, and how to prove it helped. Everything here works on the real NIBIRU / Beach, Please! site (`map/`, including the 2026 overhaul with the SW Main Stage), not the fictional demo layout. Beach, Please! is the primary (worst) case.

## TL;DR

1. **Result (simulated, held-out seeds, `11-simulation-results.md`).** Tuned V2 cuts Beach, Please! bar queue time by **12%** on a nominal night (current rule: 7.9%). It stays ahead in 4 of 5 stress scenarios, with 4–6× fewer flag flips and **zero density breaches**. The current rule and untuned V2 are both slightly *worse than sending no quests* once lei and flicker are counted.
2. **Peak wait does not drop.** It stays ~15 min with any policy. Quests shorten the tail, not the peak. Pitch "less queue time", not "no long queues".
3. **Physics first, ML later.** There's no historical tap data, so V2 uses a schedule-driven fluid queue with walk times from the real map, corrected online from taps (`pos` = service rate, queue-entrance reader = join rate).
4. **Quest size is computed, not fixed.** Equalisation sizing plus an in-flight ledger. Two quest kinds:
   - **substitute**: go to another bar now;
   - **time-shift**: do an activation now, then come back after the surge. Time-shift turns out to be the stronger lever after a set ends.
5. **Safety is a hard constraint.** A pessimistic surge forecast over arrival … +10 min, and a choice model that knows people spill to short queues on their own. Any breach disqualifies a configuration during tuning.
6. **It fits the current DB contract** (`docs/tech spec tap contract.md`): fixed cap, global quest life, closing via `ops_close_quest`. The gaps are listed in `engine/README.md`.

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
| `prototypes/walkgraph.py` | Walking graph + Dijkstra → `data/walk-matrix.json`, `data/zone-walk.json` |
| `sim/` | Simulator (`sim.py`), policies (`policy.py`), tuner, held-out eval, charts, fixture exporter |
| `engine/` | TypeScript planner (`planner.ts`), app adapter, generated `tuned.ts`, parity test. **Integration guide in `engine/README.md`** |
| `data/` | Generated: walk matrices, tuning/holdout results, parity fixtures, `chart-*.svg` |

## Reproduce (Python 3, stdlib only, from the repo root)

```bash
python -I -X utf8 algorithms/prototypes/walkgraph.py 3     # walk matrices (~5 s)
python -I -X utf8 algorithms/sim/tune.py 80 6              # random search (~15 min)
python -I -X utf8 algorithms/sim/export_fixtures.py        # engine/tuned.ts + parity fixtures
python -I -X utf8 algorithms/sim/holdout.py 12             # held-out table
python -I -X utf8 algorithms/sim/chart.py beach-please 10  # pitch chart
npx tsx algorithms/engine/parity.test.ts                   # TS == Python (320 steps)
```

## Status

| Piece | State |
|---|---|
| Walking graph on real geometry | Done; Main Stage re-anchored to the 2026 SW lawn |
| Simulator + tuning + held-out eval | Done; tuned V2 +0.055 vs current rule −0.012 |
| TS planner + adapter | Done; parity 0/320 mismatches (run with Node 24). **Not yet type-checked with `tsc`, not wired into `src/`** (left to the app owner; one call site, see `engine/README.md`) |
| Reward bandit, causal holdout | Designed (06, 07); needs live data |
| Needs outside confirmation | Drink share after a set, beer garden open during Beach, Please!, reader placement at queue entry, acceptance rates |

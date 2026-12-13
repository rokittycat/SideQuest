# algorithms/

Research, design, a tuned planner, and a TypeScript port for the SideQuest engine: the part that decides when to send people where, and how to prove it helped. Everything here runs on the rebuilt map (`map/data/built/`, commit 8d78c4c): fence, gates, walls, rail crossings, stand entries and the Beach, Please! Golden Circle. Beach, Please! is the primary (worst) case.

## TL;DR

1. **Result (simulated, held-out seeds, `11-simulation-results.md`).**
   - Tuned planner (V2) cuts Beach, Please! bar queue time by **12.9%** (middle 80% of nights 8.9–17.1%) on a nominal night, against 9.8% for the simple rule, and is better on **81 of 100** simulated nights. Flag flips are about 5× fewer (5.5 vs 29.1); **0 density breaches in 2,400 planner nights**. Numbers with ranges: `RANGES.md`.
   - It costs more in partner items on a nominal night (3,210 vs 2,806 lei) and **the gain depends on those rewards**: information only saves 1.6% at Beach, Please! and 2.1% at NIBIRU. If a set ends up to 5 min off the published time, the lead shrinks to +1.3 points at Beach, Please! and to zero at NIBIRU. Is it AI? See `WHAT-IS-AI.md`.
   - Caveats. The gap moves with the map (an earlier map version gave a smaller gap), so don't read one number as a measurement. The current rule wins queue time on noisy sensors. And the exit bottleneck is one gate (67% through Faleza) unless the unverified camping connector or Lidl gap is real (doc 03).
2. **Peak wait does not drop.** It stays about 16 min with any policy. Quests shorten the tail, not the peak. Pitch "less queue time", not "no long queues".
3. **Physics first, ML later.** There's no historical tap data, so V2 uses a schedule-driven fluid queue with walk times from the real map, corrected online from taps (`pos` = service rate, queue-entrance reader = join rate).
4. **Quest size is computed, not fixed.** Equalisation sizing plus an in-flight ledger. Two quest kinds:
   - **substitute**: go to another bar now;
   - **time-shift**: do an activation now, then come back after the surge. Time-shift turns out to be the stronger lever after a set ends.
5. **Safety is a hard constraint.** A pessimistic surge forecast over arrival … +10 min, and a choice model that knows people spill to short queues on their own. Any breach disqualifies a configuration during tuning.
6. **It fits the current DB contract** (`docs/tap-contract.md`): fixed cap, global quest life, closing via `ops_close_quest`. The gaps are listed in `engine/README.md`.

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
| `prototypes/fields.py` | Distance fields on the map's walk grid (typed arrays, early stop), downhill step, enclosure rule |
| `prototypes/walkgraph.py` | Planner and reference walk matrices + app distance fields, cached on `gridCheck` |
| `prototypes/flowmap.py` | End-of-night exit flow: people through each gate / rail crossing / Arena gap, `data/flow-*.png` |
| `prototypes/test_walk.py` | Correctness checks (gridCheck, reachability, barriers/block zones/enclosures, 1,008 m) and speed budgets |
| `web/engine.html` | **Public Engine page** (static, self-contained, no build step, styled like the fan app: light Seaglass, system fonts): what the planner decides, what it reads, how it was tested, held-out numbers, honest limits. Built by `web/build_engine.py` from `data/holdout-results.json`; link it from the app menu |
| `sim/` | Simulator (`sim.py`), policies (`policy.py`), tuner, held-out eval, charts, fixture exporter |
| `engine/` | TypeScript planner (`planner.ts`), app adapter, generated `tuned.ts`, parity test with a timing assertion, `fields.ts` (distance-field lookups for the phone) + test. **Integration guide in `engine/README.md`** |
| `data/` | Generated: walk matrices, `fields/` (app distance fields), `flow-*` (exit flow), tuning/holdout results, parity fixtures, `chart-*.svg` |

## Reproduce (Python 3, stdlib only, from the repo root; times on this machine)

```bash
python -I -X utf8 algorithms/prototypes/walkgraph.py       # matrices + app fields: 63 s, cached on gridCheck (0.3 s)
python -I -X utf8 algorithms/prototypes/test_walk.py       # 6 checks, 49 s
python -I -X utf8 algorithms/prototypes/flowmap.py         # exit flow (4 variants), 55 s
python -I -X utf8 algorithms/sim/tune.py 120 8             # random search (parallel), 6 scenarios, set jitter, 100-night safety gate, ~11 min
python -I -X utf8 algorithms/sim/export_fixtures.py        # engine/tuned.ts + parity fixtures, 1 s
python -I -X utf8 algorithms/sim/holdout.py 100 0 5        # 100 held-out nights, p10-p90, jitter 0 and 5 min, ~4 min (12 cores)
python -I -X utf8 algorithms/sim/chart.py beach-please 10  # pitch chart, 4 s
python -I -X utf8 algorithms/web/build_engine.py           # public Engine page + RANGES.md + data/ranges.json (after holdout.py)
(cd app && npm ci && npm test)                            # runs the TS tests below with the app's own: TS == Python (320 steps) + plan() timing
                                                          # fields.test.ts: app fields == Python matrix + phone timings
```

## Status

| Piece | State |
|---|---|
| Walking graph on the rebuilt map | Done (8d78c4c); gridCheck matched; 6 correctness checks pass |
| `WHAT-IS-AI.md`, `RANGES.md`, `data/decision-card.*` | Is it AI? The honest answer; headline numbers with ranges; real decisions from a held-out night |
| Simulator + tuning + held-out eval | Done; 100 held-out nights per scenario, p10–p90 ranges, 0 breaches in 2,400 planner nights (`RANGES.md`) |
| TS planner + adapter | Done; parity 0/320 mismatches, plan() p99 4–7 ms (Node 24). vendored into `src/engine/v2/` and the default engine (`src/engine/pick.ts`; `?engine=v1` keeps the old rule); type-checked by the app build |
| Reward bandit, causal holdout | Bandit designed (06, 07), needs live data. The random 10% holdout is built for partner campaigns (`src/lib/targeting.ts`) |
| Needs outside confirmation | Drink share after a set, beer garden open during Beach, Please!, reader placement at queue entry, acceptance rates |

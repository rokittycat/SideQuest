# 11 · Simulation results: current rule vs QUESTLINE v2

## Setup

**Site.** The rebuilt map (`map/data/built/`, commit 8d78c4c: Golden Circle on both sides of the catwalk; Main Stage crowd point on the audience lawn surf-125; the map's own enclosure mask), with walk times from `data/entity-walk.json` (doc 03): fence, gates, walls, rail crossings, routing to each stand's entry, and no shortcuts through the Arena.
- **NIBIRU** uses the app's 11 entities.
- **Beach, Please!** uses its own places: the Main Stage crowd point and 6 poster bars, 0.1–3.4 min from the crowd (2 of them inside the Arena). The same 4 activations serve as time-shift destinations.

**Night.** A set ends at minute 20. Leavers walk to bars, chosen by a logit on walk time plus the queues they can see. Background demand keeps the bars at 75–78% utilisation before the surge. Runs last 80 min.

| Event | Surge source | Bars |
|---|---|---|
| NIBIRU | 3,000 at Center Stage, 65% leave, 30% of them want a drink | 5.5 POS each (app's 8/min) |
| Beach, Please! (Sat 11 Jul, 155k on site) | ~81,500 at the Main Stage at the Future → Che changeover (02:50). This is an ASSUMPTION from the mapped area × density: lawn 15,436 m² × 3 + overflow 12,184 m² × 2 + Golden Circle 3,609 m² × 3 p/m². The 2025 "100k in front" figure is not used. 35% leave, 15% want a drink. The Arena (03:00) and Essence (04:00) change over later, so they are not in this surge | 14 POS each; the 6 modelled bars get 56% of the drinkers (logit on walk over all 19 poster bars) |

**Truth vs engine (`sim/sim.py`).** The simulated crowd draws its own parameters every night:
- crowd ±20%
- drink share ±30%
- logit sensitivity 0.2–0.4
- wait/walk ratio 0.85–1.4
- acceptance ×0.6–1.4
- reneging
- dwell time 10–25 min and return share 0.5–0.85 for time-shift quests

The engine only sees noisy per-minute observations (±15%) and plans with fixed nominal beliefs. It is never graded against its own assumptions.

**Quest response.** An offer goes to people *as they join* a source queue (a tap at the queue-entrance reader; `reach` = 50% tap it). Acceptance follows the research-fitted logit in `10-parameters.md`. Accepters walk to the destination. Time-shifters spend the dwell time there, then a share comes back to the bar.

**Database rules enforced in the simulator (`Quest.tick`).** Cap, expiry, and closing when the destination is at ≥ 80%. V2 runs in `db_compat` mode: a fixed cap and reward per quest, no per-minute offer budget. That is exactly what `tap()` supports today.

**Policies:**
- *No quests*: the reference.
- *Current rule*: `engine.ts` as built. Forecast `W + slope·10 ≥ 17` → emptiest activation below 50%, cap 600, 10 lei, one-minute approval, 10-minute quest.
- *V2*: docs 04–05.
  - Forecast: schedule-aware fluid queue, queue-aware choice model, online residual correction, in-flight ledger.
  - Flag: hysteresis.
  - Destinations: substitute bars (sized by equalisation) and time-shift activations (sized so the bar is below `T_off` when people return).
  - Guard: a pessimistic forecast (surge × `guard_mult`) over arrival + 10 min.
  - Choice: destination and reward picked together by expected queue-minutes saved minus lei.

**Objective (per night).** `J = queue person-minutes + lei paid + 2 × reneged + 20 × flag flips`, plus 1000 per minute of density breach. A breach is a zone at ≥ 80% that received quest movers in the last 10 min.

**Score** = mean relative J improvement over "no quests" across 2 events × 5 scenarios, plus the worst scenario (robustness). Any breach disqualifies a configuration.

**Scenarios:** nominal, big crowd (×1.3, unknown to the engine), low acceptance (×0.4), noisy sensors (±35%), low reach (25% tap the queue reader while the engine assumes 50%).

**Tuning (`sim/tune.py`).** Random search with common random numbers on seeds 100–105. **Results below are on held-out seeds 500+** (`sim/holdout.py`).

## Bugs and model fixes found by the simulator (all fixed)

| Found | Effect | Fix |
|---|---|---|
| Python `id()` reused after garbage collection | V2's accepts ledger attached new quests to old ones, and the parity recorder missed quests | Stable per-quest `uid` |
| Destination guard checked only the arrival instant | Movers sent to a bar that filled 5 min later | Guard over arrival … +10 min |
| Engine's choice model ignored queues | It missed that people spill over to emptier bars on their own, then sent movers there right before the spill (Ursus Cooler, 160/200) | Choice logit on walk + r·0.4·posted wait; pessimistic guard |
| Substitute-only V2 moved ~10 people | Near-stage bars clog together; the free ones are 5–7 min away | Time-shift quests (doc 05 correction) |
| Reward valued at mover gain + W/2 | Under-valued removing someone from a busy queue | Value = mover gain + remaining busy period (the time saved for everyone behind) |
| Main Stage anchored on nib-189 (the Arena) | Beach, Please! walk times were wrong: the "nearest" bars were beer-station/remix | Re-anchored on the SW lawn per the 2026 map overhaul. Beer garden and Ursus Cooler are now nearest; everything was re-tuned |
| Routes cut through the Arena (rebuilt map) | 57% of the Beach, Please! exit flow, and some planner routes, used the walled, separately ticketed Arena as a shortcut | Enclosures are usable only by routes that start or end inside (doc 03) |
| TS `surgeModel` recomputed the choice logit at every forecast point | `plan()` p99 20 ms with 6 Beach, Please! bars (the new timing assertion caught it) | Shares cached per plan() call, as in Python: p99 4–7 ms, parity unchanged |

## Held-out results (map 8d78c4c, seeds 500–511, `python -I -X utf8 algorithms/sim/holdout.py 12`)

Robustness score (mean relative J gain + worst scenario; > 0 beats sending no quests; any density breach disqualifies):

| Policy | Score |
|---|---|
| Current rule (`engine.ts`) | **disqualified**: 0.9 breach-minutes (Beach, Please!, noisy sensors) |
| V2, hand-set defaults | −0.015 |
| V2, tuned (`engine/tuned.ts`) | **+0.056**, zero breaches in all 144 nights |

**Beach, Please!** (Sat 11 Jul, Main Stage changeover; ~81,500 at the stage, an area × density ASSUMPTION; values per night over the 6 modelled bars):

| Scenario | Saved, current | Saved, **V2 tuned** | Lei, current | Lei, V2 | Flips, current | Flips, V2 | Breach, current | Breach, V2 | Peak wait, current | Peak wait, V2 |
|---|---|---|---|---|---|---|---|---|---|---|
| nominal | 8.0% | **12.0%** | 2501 | 2975 | 28 | 6 | 0.0 | 0.0 | 15.2 | 15.5 |
| big crowd | 6.0% | **10.4%** | 3105 | 3129 | 30 | 6 | 0.0 | 0.0 | 17.9 | 18.3 |
| huge crowd | 5.3% | **9.6%** | 3429 | 3160 | 30 | 6 | 0.0 | 0.0 | 19.6 | 20.0 |
| low acceptance | 3.4% | **6.0%** | 1079 | 1609 | 30 | 6 | 0.0 | 0.0 | 15.4 | 15.5 |
| noisy sensors | 10.6% | **7.6%** | 3220 | 2567 | 49 | 9 | 0.9 | 0.0 | 15.1 | 15.4 |
| low reach | 4.2% | **7.3%** | 1325 | 1885 | 30 | 6 | 0.0 | 0.0 | 15.4 | 15.5 |

- V2 saves more queue time than the current rule in 5 of 6 Beach, Please! scenarios (12.0% vs 8.0% nominal) with ~5× fewer flag flips, and has no breach on any night. It pays *more* than the current rule in the nominal, low-acceptance and low-reach scenarios (nominal 2,975 vs 2,501 lei), and less in the big-crowd, huge-crowd and noisy ones.
- **The current rule wins on noisy sensors** (10.6% vs 7.6%) but breaches density there (0.9 min). It does so by firing ~5× the flips. It is not a better policy.
- **No quest lowers the peak wait.** It is ~15 min with any policy (V2 is ~0.3 min higher).

**NIBIRU:** nominal 12.1% (V2 tuned) vs 9.2% (current rule); 733 vs 722 lei; 3 vs 14 flips. V2 wins every scenario except noisy sensors (8.7% vs 12.5%).

The full table is in `data/holdout-results.json`.

**Tuned parameters** (80 configs × 8 seeds × 6 scenarios, `data/tuning-results.json`): `T_on` 12.4, `T_off` 4.0 min, `h` 3.3 min, `pace` 6.5 min quest life, `stick` 1.50, `auto_low` 197, `guard_mult` 1.14, rewards {0, 5, 10, 15} lei.

**The numbers move with the map.** The same method gave +9.1% vs 8.3% (zero breaches for both) on map a8858bb and +12.0% vs 8.0% on 8d78c4c, where closing the rink, courts and Hype Play and re-picking one poster bar changed walk times. Treat any single headline number as one draw from the model, not a measurement. Run history, in order: a first setting tuned on 6 seeds breached 0.1 min on held-out big-crowd nights, so the tuner got a 1.5× crowd scenario and 8 seeds.

### Versus before the map rebuild

| | Old map (centroids, no fence; BP: 4 NIBIRU bars, 2 stages ending together) | Rebuilt map (8d78c4c) |
|---|---|---|
| BP nominal, V2 tuned vs current rule | 12.0% vs 7.9% | 12.0% vs 8.0% |
| BP peak wait (no quests) | ~15 min | ~15.7 min |
| NIBIRU nominal, V2 tuned vs current rule | 12.3% vs 9.3% | 12.1% vs 9.2% |
| Density breaches | none for any policy | current rule breaches (noisy sensors); tuned V2 does not |
| Score (tuned / current rule) | +0.055 / −0.012 | +0.056 / disqualified |

Why Beach, Please! got harder: on the real map two poster bars sit 0.1–0.3 min from the Main Stage crowd, so the 6 modelled bars catch 54% of drinkers (27% on the old map), queues build faster than a quest can drain them, and the substitutes are Arena bars (3–5 min, inside the wall) or further. The edge over the current rule shrank; the reward saving and the stability (6 flips against 27) did not.

## What this does and does not show

- **Tuned V2 beats the current rule in 5 of 6 Beach, Please! scenarios** with ~5× fewer flag flips, and has no breach on any held-out night; the current rule breaches on noisy sensors. Its reward spend is not always lower (nominal: 2,975 vs 2,501 lei).
- **Neither policy lowers the *peak* wait.** It stays ~15 min at Beach, Please!. The surge arrives within ~10 minutes, and a quest only catches people as they join a queue, so the peak is already locked in. The saving is a shorter tail (`data/chart-beach-please.svg`). Pitch "less queue time", not "no long queues".
- **The current rule "wins" on noisy sensors** (10.6% vs 7.6%), and breaches density there. Don't hide it; it is not a better policy.
- **All of V2's gain comes from tuning, in this model.** If the real drink share or acceptance rate differ, re-tune from the first night's tap logs (doc 07).
- **Main Stage crowd is an assumption.** ~81,500 = mapped area × assumed density (doc 10). No 2026 capacity is published; the 2025 "100k in front" figure is not used. The surge size scales every Beach, Please! number here.
- **This is a model, not a measurement.** The biggest unknown is still the share of a set-end crowd that heads for a bar (15% assumed).

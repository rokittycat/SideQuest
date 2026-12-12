# 11 · Simulation results: current rule vs QUESTLINE v2

## Setup

**Site.** The app's 4 bars and 4 activations, plus the stages, on the real walking graph (`src/data/zone-walk.json`, from `map/data/nibiru-official-geojson.json`). Beach, Please! adds the Main Stage crowd. It is anchored on the SW lawn between the Golden Circle and GA (map x −179, z −15) per the overhauled `map/docs/beach-please-layout.json`. From there the nearest bars are the beer garden (2.5 min) and Ursus Cooler (3.0 min); beer-station and remix are 5.3–6.5 min.

**Night.** A set ends at minute 20. Leavers walk to bars, chosen by a logit on walk time plus the queues they can see. Background demand keeps the bars at 75–78% utilisation before the surge. Runs last 80 min.

| Event | Surge source | Bars |
|---|---|---|
| NIBIRU | 3,000 at Center Stage, 65% leave, 30% of them want a drink | 5.5 POS each (app's 8/min) |
| Beach, Please! | ~100k at the Main Stage (35% leave) + 20k at the Arena (25% leave), 15% want a drink | 14 POS each; the 4 modelled bars get 4/15 of the drinkers |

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
  - Approval: a quest for fewer than 50 people starts at once (auto-approved, product rule of 2026-12-12); a bigger one waits one minute for the ops click.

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

## Held-out results (seeds 500–511, `python -I -X utf8 algorithms/sim/holdout.py 12`)

Robustness score (mean relative J gain + worst scenario; > 0 beats sending no quests):

| Policy | Score |
|---|---|
| Current rule (`engine.ts`) | **−0.012** |
| V2, hand-set defaults | **−0.010** |
| V2, tuned (`src/engine/v2/tuned.ts`) | **+0.052** |

Re-tuned on 2026-12-12 after auto-approval was fixed at fewer than 50 people (it was a tuned parameter, 197, before). The score moved from +0.055 to +0.052.

**Beach, Please!** (the worst case). Values per night, over the 4 modelled bars:

| Scenario | Policy | Queue time saved | Peak wait (min) | Moved | Lei | Flag flips | Breach |
|---|---|---|---|---|---|---|---|
| nominal | current rule | 7.9% | 14.6 | 176 | 1758 | 18.5 | 0 |
| nominal | **V2 tuned** | **11.5%** | 15.0 | 149 | 1994 | **3.8** | 0 |
| big crowd (×1.3) | current rule | 6.4% | 17.3 | 236 | 2357 | 18.8 | 0 |
| big crowd (×1.3) | **V2 tuned** | **9.8%** | 17.8 | 152 | 2045 | **4.0** | 0 |
| low acceptance | current rule | 3.5% | 14.8 | 77 | 774 | 19.5 | 0 |
| low acceptance | **V2 tuned** | **5.4%** | 15.0 | 74 | 1024 | **3.8** | 0 |
| noisy sensors | current rule | **11.6%** | 14.5 | 235 | 2347 | 31.8 | 0 |
| noisy sensors | V2 tuned | 7.2% | 14.9 | 124 | 1704 | **6.4** | 0 |
| low reach | current rule | 4.3% | 14.8 | 95 | 952 | 19.4 | 0 |
| low reach | **V2 tuned** | **6.6%** | 15.0 | 89 | 1215 | **3.8** | 0 |

The NIBIRU pattern is the same: nominal 12.9% vs 9.3%, flips 3.6 vs 14.6, zero breaches; the current rule again wins only on noisy sensors (12.2% vs 10.7%). The full table is in `data/holdout-results.json`.

**Tuned parameters** (cfg60 of 80, `data/tuning-results.json`):
- `T_on` 10.9, `T_off` 4.0 min
- `h` 1.8 min
- `pace` 4.0 min quest life
- `stick` 1.98
- `guard_mult` 1.49
- rewards {0, 5, 10, 15} lei
- `auto_low` 49 (fixed: auto-approve below 50 people)

## What this does and does not show

- **V2 tuned saves more queue time than the current rule in 4 of 5 scenarios**, with ~5× fewer flag flips (the flag doesn't flicker on the ops screen) and zero density breaches. It does so with ~19 small quests a night instead of 8–9 large ones.
- **Neither policy lowers the *peak* wait.** It stays ~15 min. The surge arrives in ~10 minutes and a quest can only catch people as they join the queue, so the peak is already locked in. The saving comes from a shorter, lower tail: the queue drains minutes sooner (`data/chart-beach-please.svg`). Pitch it as "shorter queue time for everyone", not "no more 15-minute waits".
- **The current rule wins on noisy sensors** (11.6% vs 7.2%). It fires far more often (14 quests, 32 flips, 2,347 lei) and noise happens to trigger it more. That costs it in J; it isn't a better policy, but don't hide it.
- **The untuned V2 is no better than the current rule.** All of the gain is from tuning, and it is tuned *in this model*. If the real drink share or acceptance differ a lot, re-tune from the first night's tap logs (doc 07).
- **Low reach (25% tap the queue reader) keeps ~55–60% of the gain.** Reader placement at queue entry matters as much as the algorithm.
- **This is a model, not a measurement.** The biggest unknown is the share of a set-end crowd that heads for a bar (no report has it; 15% assumed for Beach, Please!). The beer garden is confirmed open during Beach, Please! (product owner, 2026-12-12), so the model keeps it.
- **The hottest bar is not the one the scripted demo uses.** On the real geometry the NIBIRU surge peaks at Ursus Remix, not Ursus Beer Station (the v1 script's hot bar). The v2 demo shows whichever bar the model says.

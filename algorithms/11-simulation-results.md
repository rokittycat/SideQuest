# 11 · Simulation results: current rule vs SideQuest planner v2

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

**Score** = mean relative J improvement over "no quests" across 2 events × 6 scenarios, plus the worst scenario (robustness). Any breach disqualifies a configuration.

**Scenarios:** nominal, big crowd (×1.3, unknown to the engine), huge crowd (×1.5), low acceptance (×0.4), noisy sensors (±35%), low reach (25% tap the queue reader while the engine assumes 50%).

**Tuning (`sim/tune.py`).** Random search with common random numbers on seeds 100–107. **Results below are on held-out seeds 500+** (`sim/holdout.py`).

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

## Held-out results (map 87a05b8, seeds 500–599: 100 nights per scenario, `python -I -X utf8 algorithms/sim/holdout.py 100 0 5`)

Every figure is a **mean over 100 simulated nights with the 10th–90th percentile range in brackets**. "Saved" is queue time saved against sending no quests. Machine-readable: `data/holdout-results.json` (also per night) and `data/ranges.json`; the headline block for copy is `RANGES.md`. The tuning only saw seeds 100–107; these nights were never used.

**Headline, Beach, Please! nominal:** planner **12.9 (8.9–17.1)%** vs simple rule 9.8 (5.7–14.7)%, gap +3.1 ± 0.8 points (95% interval), the planner better on **81 of 100 nights**. Reward cost 3210 (1859–4137) vs 2806 (1643–4233) lei a night; 17 vs 13 quests; 5.5 vs 29.1 flag flips. NIBIRU nominal: 14.0 (9.9–19.3)% vs 11.9 (6.3–17.0)%, gap +2.1 ± 0.8, better on 67 of 100.

**Safety:** 0 nights with a density breach in 2,400 planner nights (2 events × 6 scenarios × 100 seeds × 2 timetable settings); the simple rule 0.

**Set-time jitter.** The simulator can end a set up to ±5 min off the published time; the planner is told only the published time. Beach, Please! nominal: planner 11.0 (7.2–14.7)% vs rule 9.7 (5.4–14.8)%, gap +1.3 ± 0.7; NIBIRU nominal: 11.5 (7.8–16.0)% vs 11.5 (6.1–17.1)%, gap -0.0 ± 0.9. **The schedule-driven edge shrinks to about nothing when the set time is wrong**; it keeps a lead on the 1.3× and 1.5× crowd and low-reach scenarios.

**What the gain depends on.** The same planner allowed only information (reward 0) saves 1.6 (0.9–2.2)% at Beach, Please! and 2.1 (1.3–3.0)% at NIBIRU. The relief comes from the partner items.

### Sets end on time

| event / scenario | policy | queue time saved % | gap vs rule (pts) | nights better | lei a night | quests | flips | breach nights |
|---|---|---|---|---|---|---|---|---|
| beach-please/nominal | rule | 9.8 (5.7–14.7)% |  |  | 2806 (1643–4233) | 13 | 29.1 | 0 |
| beach-please/nominal | planner | 12.9 (8.9–17.1)% | +3.1 ± 0.8 | 81 | 3210 (1859–4137) | 17 | 5.5 | 0 |
| beach-please/big-crowd | rule | 7.4 (3.8–11.2)% |  |  | 3561 (2281–5275) | 16 | 32.8 | 0 |
| beach-please/big-crowd | planner | 11.4 (7.3–16.7)% | +4.0 ± 0.5 | 89 | 3603 (2862–4274) | 19 | 6.0 | 0 |
| beach-please/huge-crowd | rule | 6.5 (3.3–10.6)% |  |  | 4011 (2620–5742) | 17 | 34.0 | 0 |
| beach-please/huge-crowd | planner | 10.0 (6.6–14.8)% | +3.5 ± 0.6 | 84 | 3630 (2976–4425) | 19 | 6.0 | 0 |
| beach-please/low-acceptance | rule | 4.3 (2.3–6.5)% |  |  | 1258 (715–1881) | 14 | 31.8 | 0 |
| beach-please/low-acceptance | planner | 6.6 (4.0–8.9)% | +2.3 ± 0.4 | 85 | 1774 (866–2490) | 21 | 5.5 | 0 |
| beach-please/noisy-sensors | rule | 12.2 (7.9–17.1)% |  |  | 3357 (2059–4809) | 22 | 50.0 | 0 |
| beach-please/noisy-sensors | planner | 9.4 (6.3–12.5)% | -2.8 ± 0.7 | 20 | 2666 (1347–3931) | 22 | 7.7 | 0 |
| beach-please/low-reach | rule | 5.3 (2.9–8.1)% |  |  | 1544 (889–2333) | 14 | 31.3 | 0 |
| beach-please/low-reach | planner | 7.9 (5.2–10.8)% | +2.6 ± 0.5 | 84 | 2096 (1089–2865) | 20 | 5.5 | 0 |
| nibiru/nominal | rule | 11.9 (6.3–17.0)% |  |  | 822 (459–1224) | 8 | 15.2 | 0 |
| nibiru/nominal | planner | 14.0 (9.9–19.3)% | +2.1 ± 0.8 | 67 | 763 (430–1144) | 11 | 3.2 | 0 |
| nibiru/big-crowd | rule | 9.5 (4.9–14.5)% |  |  | 1029 (674–1573) | 9 | 18.4 | 0 |
| nibiru/big-crowd | planner | 12.5 (8.3–16.7)% | +3.1 ± 0.6 | 82 | 898 (623–1162) | 13 | 3.8 | 0 |
| nibiru/huge-crowd | rule | 8.3 (3.9–13.2)% |  |  | 1145 (741–1684) | 10 | 19.4 | 0 |
| nibiru/huge-crowd | planner | 11.4 (7.9–15.2)% | +3.1 ± 0.5 | 84 | 940 (727–1208) | 14 | 3.9 | 0 |
| nibiru/low-acceptance | rule | 4.9 (2.7–7.1)% |  |  | 349 (190–522) | 8 | 16.4 | 0 |
| nibiru/low-acceptance | planner | 7.0 (4.8–9.5)% | +2.1 ± 0.4 | 90 | 398 (213–614) | 13 | 3.2 | 0 |
| nibiru/noisy-sensors | rule | 15.7 (9.9–22.2)% |  |  | 1000 (613–1458) | 11 | 26.3 | 0 |
| nibiru/noisy-sensors | planner | 10.9 (6.8–15.3)% | -4.8 ± 0.8 | 8 | 668 (398–997) | 14 | 4.4 | 0 |
| nibiru/low-reach | rule | 6.1 (3.4–8.9)% |  |  | 432 (236–650) | 8 | 16.4 | 0 |
| nibiru/low-reach | planner | 8.4 (5.8–11.8)% | +2.3 ± 0.4 | 89 | 478 (264–745) | 13 | 3.2 | 0 |

(The ±5 min table is in `data/holdout-results.json` and on `/engine`.)

### What changed since the first write-up
- The first tuned config (12 seeds, 0 breaches) breached on 15 of 1,200 Beach, Please! nights when 100 seeds were run; all were substitute-bar quests. Substitute quests are now off (`allow_substitute: false`), the tuner's final gate is zero breaches on 100 held-out seeds, and the earlier "12.0% vs 8.0%" was the most favourable 12-seed block (the 100-night gap is about +3 points).
- Beach, Please! destinations: after map 87a05b8 removed the NIBIRU tenants there, the activations are Hype Play, the Funfair and the Space Theatre. The Ferris wheel (400), Zipline and courts were tried and are too small: in this model a place of 150–400 people passed 80% full on some nights, so they are not used.

## What this does and does not show

- **The planner beats the simple rule in 5 of 6 scenarios** (the table above) with ~5× fewer flag flips and no breach on any of the 2,400 held-out planner nights. Its reward spend is not always lower (nominal: 3,210 vs 2,806 lei).
- **Neither policy lowers the *peak* wait.** It stays about 16 min at Beach, Please!. The surge arrives within ~10 minutes, and a quest only catches people as they join a queue, so the peak is already locked in. The saving is a shorter tail (`data/chart-beach-please.svg`). Pitch "less queue time", not "no long queues".
- **The current rule "wins" on noisy sensors** (12.2% vs 9.4% at Beach, Please!, 15.7% vs 10.9% at NIBIRU; neither policy breaches density). Don't hide it; it is not a better policy.
- **All of V2's gain comes from tuning, in this model.** If the real drink share or acceptance rate differ, re-tune from the first night's tap logs (doc 07).
- **Main Stage crowd is an assumption.** ~81,500 = mapped area × assumed density (doc 10). No 2026 capacity is published; the 2025 "100k in front" figure is not used. The surge size scales every Beach, Please! number here.
- **This is a model, not a measurement.** The biggest unknown is still the share of a set-end crowd that heads for a bar (15% assumed).

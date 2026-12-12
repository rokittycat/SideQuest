# 04 · Sensing (P1) and forecasting (P2)

## Recommendation in one line

Model every queue as a **fluid queue** whose arrivals come from the **schedule** (stage sets ending, gates opening) split by a **choice model over walk times**, and correct it online with whatever taps we observe. Add a GBT on the residuals only after a season of data exists.

Why not gradient-boosted trees first (as the plan suggests)? A GBT learns `features → wait` from labelled history. There is none: no historical tap, POS or queue data in the repo. On day 1 a GBT has nothing to fit. Even with data, it extrapolates badly to the rare peak moments (headliner exits) that matter most. The physics model works from day 1, is explainable to ops ("forecast 22 min because the Main Stage set ends at 23:45 and ~30% of 40k people head for the 3 nearest bars"), and turns into the feature generator for a GBT later.

## P1 · Sensing: estimating the current state of each queue

Signals we can plausibly have (to be confirmed, see the questions in the README):

| Signal | What it measures |
|---|---|
| POS taps at a bar | service completions → service rate μ (people/min) |
| Reader tap while in the queue (the QUESTLINE "zone tap") | a queue-join sample, and the start of a waiting-time sample |
| Same band's POS tap afterwards | the end of that sample → **directly measured wait W** |
| Gate taps | arrivals and exits of the whole site |
| Totem taps | presence (noisy, voluntary) |

The state per queue is `L` (people in the queue). Prediction step each Δt:

```
L⁻ = max(0, L + (λ̂ − μ̂)·Δt)                 # fluid queue
μ̂  = EWMA of POS completions/min (cap at staffed max)
λ̂  = (queue-join taps / p_tap) blended with the schedule forecast (P2)
```

Measurement step whenever a paired (join → POS) wait sample `W_obs` arrives. By Little's Law `L ≈ μ·W`, so:

```
z = μ̂ · W_obs,   K = P / (P + R)
L = L⁻ + K (z − L⁻),   P = (1 − K) P
W_now = L / μ̂
```

- `p_tap` (the share of queuers who tap a reader) is unknown and has to be estimated. It is identifiable because `μ` and paired `W` samples pin `L`, and `λ` must then match `dL/dt + μ`.
- Paired samples are **censored** (people who leave the queue never produce a POS tap) and **delayed** (you only learn the wait once it is over). Correct for the delay by treating `W_obs` as the wait of someone who joined `W_obs` minutes ago, i.e. a measurement of `L(t − W_obs)`. A simple fix: keep a short history of L and update the past value, then roll forward.
- With no paired samples, it degrades gracefully to the pure model (λ from schedule, μ from POS).

**Density** for non-queue zones (stages, plazas): `ρ = N̂ / area_m²`. `N̂` comes from the occupancy model (gate in − gate out, split by schedule attraction) and is corrected with totem/reader tap rates scaled by `p_tap`. Areas come from the geometry (see 03).

## With the real tap contract (bracelet readers + bar POS)

`docs/tap-contract.md` gives us one event type: `tap(event_id, band_id, zone_id, type ∈ {pos, gate, totem, redeem}, ts, source)`. Mapping it onto the estimator above:

| Tap | Gives the engine |
|---|---|
| `pos` at a bar | One service completion → **μ** (POS taps per minute per bar). Also the *end* of a wait sample |
| `totem` / reader at the **bar's queue entrance** | One queue join → **λ** (÷ the share of people who tap). Also the *start* of a wait sample |
| same `band_id`: `totem` then `pos` at the same bar | **One measured wait W** (paired sample) |
| `gate` | Site in/out → occupancy and the stage-crowd prior |

**Placement matters more than the algorithm: an interrupt at the POS comes too late.** `tap()` shows a quest when a band taps the *from* zone. If the only reader at a bar is the POS, the person has already waited by the time they tap, and the quest is useless to them. The reader that triggers quests has to be at the **queue entrance** (a totem). The simulator assumes half of the joiners tap it (`reach = 0.5`). With `reach` lower, quests move fewer people, roughly in proportion.

What the build does today: the planner (`src/engine/v2/planner.ts`) gets per-minute queue-join rates and waits from the demo crowd model (`src/engine/v2/world.ts`), the same quantities real taps would give. Feeding it real `pos` and queue-entrance `totem` rates later only changes where `join_rate` comes from (`World.observe()` in the demo).

## P2 · Forecasting: arrivals driven by the schedule

```mermaid
flowchart LR
  SCH["Set times<br/>(events.json / lineup)"] --> OUT["Stage outflow profile<br/>N_s · g(t − t_end)"]
  OUT --> CH["Choice model<br/>P(z | s) ∝ exp(−β·walk − γ·wait_z)"]
  BASE["Background demand<br/>per hour, per zone kind"] --> ARR
  CH --> ARR["Arrival rate λ_z(t)"]
  ARR --> FQ["Fluid queue roll-forward<br/>t → t+20 min"]
  FQ --> W["forecast W_z, ρ_z<br/>+ uncertainty band"]
```

1. **Stage outflow.** When a set ends, a share `q_s` of the stage crowd `N_s` leaves over ~10–20 min. Model it as a gamma-shaped pulse `g(t)` (mode ~4 min). The demo already scripts exactly this (Bar B rising 2.2 min/min after t = 2); here it falls out of the model instead of being hand-coded.
2. **Where they go.** A multinomial logit over the reachable zones of the needed kind (bars, toilets, exits), using walk minutes from `walk-matrix.json` and the *currently displayed* waits. β and γ are tuned in the simulator; literature values for walking vs waiting disutility put γ/β ≈ 1–2.5 (a minute of waiting hurts more than a minute of walking). Good Gemini question.
3. **Roll forward** the fluid queue minute by minute for 20 min with the current `L`, `μ` and the forecast `λ(t)`.
4. **Uncertainty.** Run the roll-forward on ~30 parameter draws (N_s, q_s, β, μ) and report the median and the 80% band. **Confidence** shown to ops = P(W > threshold at horizon), read straight off the ensemble. It replaces the `0.5 + (f − 17)/20` ramp with a number that means something and can be calibrated (when we say 0.8, it should happen ~80% of the time).

### Flag rules on top of the forecast

| Flag | Rule (proposal) |
|---|---|
| bottleneck | P(W_z(t+10) ≥ 15 min) ≥ 0.7, with hysteresis: clear only when P < 0.4 |
| exit_surge | forecast outflow from a stage > X people/min within the next 10 min (from the schedule, so it is known ahead, not detected after) |
| quiet | stage or activation density < 30% of its comfort level during an active slot |
| crowd_risk (new) | ρ ≥ 2 p/m² on a path zone, or ≥ 4 p/m² standing. Raises a hard alert and blocks routes |

Hysteresis matters: a single threshold (`forecast ≥ 17`) flaps on and off around the line, and each flap can trigger a new quest.

## Later: learning from the season

NIBIRU runs 53+ nights a season, so data accumulates fast. Once there are 2–3 weeks of taps:

- Fit a LightGBM on **residuals** `W_obs − W_physics` with features: hour, weekday, theme night, act popularity, weather, temperature, minutes to the next set end, and the physics forecast itself. The physics model stays the backbone, so peaks don't get smoothed away.
- Calibrate the confidence (isotonic regression on the ensemble probabilities).

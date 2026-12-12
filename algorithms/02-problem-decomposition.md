# 02 · Problem decomposition

"The AI" is really six separate problems. Each has its own inputs, best-fit algorithm family, and way of failing. Treating them as one blob is how the current demo ended up with a fixed 600-person cap and a 10 lei reward.

```mermaid
flowchart LR
  T[(taps: POS, gate,<br/>totem, reader)] --> S["P1 Sense<br/>state estimation"]
  SCH[(set times<br/>events.json)] --> F
  G[(walk graph<br/>geometry)] --> F
  S --> F["P2 Forecast<br/>10–20 min"]
  F --> D["P3 Decide<br/>where, how many"]
  G --> D
  D --> O["P4 Offer<br/>who, what reward"]
  O --> M["P5 Measure<br/>causal lift"]
  M -. tunes .-> O
  M -. calibrates .-> F
  SIM["P6 Simulator<br/>offline tuning + tests"] -. tunes .-> D
  SIM -. tunes .-> F
```

| # | Problem | Question it answers | Recommended family | Not recommended (yet) and why |
|---|---|---|---|---|
| P1 | Sense | How long is the wait and how dense is the crowd **now**? | Fluid queue state + Kalman/EWMA fusion of tap signals (Little's Law) | Computer vision: no cameras in scope |
| P2 | Forecast | What will it be in 10–20 min? | Schedule-driven arrival model (stage exits → logit choice over walk times) → fluid queue roll-forward. Later, a GBT on the residuals | GBT/LSTM first: no training data exists |
| P3 | Decide | Which zone sheds load, to where, how many people? | Convex min-cost allocation, greedy in chunks (optimal for separable convex costs), inside a receding-horizon (MPC) loop with in-flight accounting | Full RL: unsafe, data-hungry, unexplainable to ops |
| P4 | Offer | Which bands get the interrupt, with what reward? | Eligibility rules + Thompson-sampling bandit over reward arms, with hard safety constraints outside the learner | Personalised deep models: privacy, minors, no data |
| P5 | Measure | Did it work, and by how much? | Band-level randomised holdout; zone-level comparison against the forecast is secondary | "Actual vs forecast-without-quest" alone: biased by our own forecast error |
| P6 | Simulate | How do we tune thresholds before a real night? | Cohort-based (meso) simulator on the real walk graph, driven by set times; parameter sweeps with common random numbers | 155k individual agents in-browser: needless for tuning |

## Objective (what "best" means)

We need one scalar to tune against. Proposal, per night:

```
J = total queue-minutes (all zones, all people)
  + λ_d · Σ max(0, density − d_safe)²      # density pressure, soft
  + λ_r · reward lei paid out
  + λ_o · oscillation count                 # bottleneck flips back and forth
subject to (HARD, never traded off):
  density at destination and along route ≤ d_cap at forecast horizon
  interrupts ≤ 1 / band / 3 min, ≤ 1 per quest
  no alcohol rewards to under-18s, no partner quests to minors
  kill switch overrides everything
```

The hard constraints stay as code (`tapRules.ts` already does this). The soft terms are what tuning optimises. Values for λ are a product decision. Starting point: 1 lei ≈ 1 queue-minute (the reward should not cost more than the time it saves).

## Success metrics per persona

| Persona | Metric | Algorithm that moves it |
|---|---|---|
| Ops lead | Peak wait, time-to-clear, density breaches = 0, false-alarm rate of flags | P1, P2, P3 |
| Fan | Minutes saved per accepted quest; quest completion rate | P3, P4 |
| Activation | Footfall lift vs holdout | P4, P5 |
| Artist | Fill in the first 15 min of a set | P3 (a "fill" quest is the same allocator with a negative-cost destination) |
| Squad | Regroup time | Out of scope here (minimax meeting point on the walk graph; trivial once the graph exists) |

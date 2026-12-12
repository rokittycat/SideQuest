# 05 · Deciding the quest (P3): where to, and how many people

This is the heart of QUESTLINE and the part of the current build that is weakest. Today: pick the emptiest activation with fill < 50% and move up to 600 people. That has three failure modes:

1. **Overshoot and herding.** 600 is not derived from anything. Moving too many people just moves the bottleneck (the demo even scripts it: the Gaming Zone fills to 80% and the quest has to close).
2. **No substitution logic.** Bar queuers get sent to a gaming activation (see 01, red flag 3).
3. **Ignores in-flight people.** People who accepted but have not arrived are invisible to the density check, so the check passes while 300 people are already walking there. This is the classic cause of oscillation in route-guidance systems.

> **Correction after simulating (see 11):** I first argued that sending a bar queue to an activation "doesn't serve the need". On the real geometry that is wrong for set-end surges. The bars near a stage clog *together*, and the free bars are 5–7 min away, so the walk eats the gain from a substitute bar. Deferring demand by ~20 min to the far side of a 15-min surge is the bigger lever. What was wrong with the current rule is everything around the destination: a cap of 600 with no basis, no check that the bar will be quieter when people come back, no hysteresis (the flag flips 10–30 times a night), and a flat 10 lei. V2 keeps both quest types and lets the forecast choose.

## Two quest types

| Type | Destination | Removes load from source by | Reward makes sense as |
|---|---|---|---|
| **Substitute** | another outlet of the **same kind** (bar → bar, WC → WC) | serving the person elsewhere | activation credit (never drink credit), or information only |
| **Time-shift** | any attractive zone with spare room (activation, quiet stage, secret set) | moving the person's demand to a later, quieter time | Fast Lane token for the source, valid after T_return. Also useful as a "be there for the opener" quest |

A time-shift only helps if the source is quieter at `T_return`. The forecast tells us whether it will be. If the source stays busy past the horizon, don't offer time-shifts (they would just stack Fast Lane tokens onto the peak).

## How many: the equalisation rule

For one source `z` and destination `d` (fluid queues; `L` people in queue, `μ` people/min served):

```
W_z = L_z / μ_z           W_d = L_d / μ_d          walk = t(z→d)
```

Moving `n` people helps while the person who moves is still better off, i.e. until

```
(L_z − n)/μ_z  ≥  (L_d + n)/μ_d + walk + h        (h = hassle margin, ~2 min)
⇒ n* = (L_z/μ_z − L_d/μ_d − walk − h) / (1/μ_z + 1/μ_d)
```

Worked example: Bar B `L = 220, μ = 10/min` (22 min); Bar 12 `L = 20, μ = 8/min` (2.5 min); walk 3 min; h = 2:
`n* = (22 − 2.5 − 3 − 2) / (0.1 + 0.125) ≈ 64 people`. That is an order of magnitude below the hard-coded 600. Moving 600 would make Bar 12's wait ~77 min.

Then apply the hard constraints:

```
n = min(n*,
        headroom_d(horizon)   # people d can absorb before ρ_d hits ρ_cap, counting in-flight arrivals
        route_ok ? ∞ : 0,     # route crosses no zone above ρ_route_max (see 03)
        safety_cap)           # 600, as today; one-click approval from 50 people
```

## Many sources, many destinations: greedy marginal allocation

Several zones can clog at once (all bars near the Main Stage after the headliner). The total cost is separable and convex in the moves (each queue's total wait grows ~L²/μ), so this **greedy algorithm is optimal** for the fluid model and fits in ~60 lines:

```
plan = {}
repeat:
  for each (z, d) with z flagged, d same kind (or time-shift), route ok:
      gain(z,d) = marginal queue-minutes saved by moving the next chunk of k people (k = 10)
                  given everything already in `plan` and in flight
  pick the (z,d) with the largest gain
  if gain ≤ reward_cost(k) or no feasible pair: stop
  plan[z,d] += k
```

It is equivalent to a min-cost flow and it gives ops something explainable: "64 from Bar B to Bar 12, 30 from Bar B to Bar 05, because…". If convexity breaks (e.g. fixed costs per quest), a small MILP is ~30 variables. Not needed now.

## Receding horizon (MPC) loop

```mermaid
flowchart LR
  A["Every 60 s: state + forecast"] --> B["Greedy plan<br/>for the next 15 min"]
  B --> C["Commit only this minute's slice:<br/>open / resize / close quests"]
  C --> D["Offers go out at a paced rate<br/>(n per minute, not all at once)"]
  D --> E["In-flight ledger:<br/>accepted − arrived − expired"]
  E --> A
```

- **Re-plan every minute, commit little.** Quests get a *target* `n` that is re-sized every minute. One that has done its job closes early ("Bar B is back to 8 min, thanks!").
- **Pace the offers.** Spread the `n` acceptances over the window (e.g. n/5 per minute) so arrivals at the destination don't spike.
- **In-flight ledger.** Every accepted offer counts as load at the destination from acceptance until arrival or expiry. Both the density guard and `headroom_d` use `L_d + in_flight_d`.
- **Hysteresis + minimum dwell.** Don't reverse a decision within 3 min. Don't open a quest *into* a zone that had a quest *out of* it in the last 10 min.

## Risk tier follows the computed size

Because `n` is now computed, most quests will be well under 500, which is the plan's low-risk auto-approve tier. Proposal:

| n | Destination ρ at horizon | Tier |
|---|---|---|
| ≤ 150 | < 60% of cap | low: auto, shown to ops with a 30 s undo |
| ≤ 500 | < 80% of cap | medium: one click, expires in 2 min (as now) |
| > 500 or route near crowd_risk | any | high: blocked, alert only |

**Decided (2026-12-12):** auto-approve only below 50 people; 50 or more needs the one click (medium); high stays blocked. The 30 s undo is not built yet (ops can end any quest at once). The simulator and tuner use this rule as fixed (`auto_low` = 49).

## Quest window and copy come from the graph

`window_min = ceil(walk(z→d) · 1.5) + 2`, so a 3-min walk gets a 7-min window and a 7-min walk gets 13. The copy uses the real walk time ("Bar 12 is 3 min away"). It must never promise "2 min" when the graph says 7.

## Tunable parameters (for the simulator, see 08)

`h` (hassle margin), chunk size `k`, pacing rate, ρ_cap, ρ_route_max, hysteresis thresholds, re-plan interval, time-shift `T_return`.

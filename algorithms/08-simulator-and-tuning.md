# 08 · Simulator and tuning (P6)

"Fine-tune the algorithms" needs something to tune *against*. There is no real data, so the first deliverable is a simulator of the real site. It is also how we show ops that the policy is safe before it touches a real crowd.

## Design: cohort-based meso simulation

| Choice | Why |
|---|---|
| Space = the POI graph from `walk-matrix.json` (+ zone areas) | Real distances, cheap |
| People = **cohorts** (groups of ~10–50 with the same origin, target and departure minute), not 155k agents | Fast enough in pure Python for thousands of runs; individual behaviour doesn't matter for queue totals |
| Time step = 15 s | Resolves short walks and queue dynamics |
| Queues = discrete-time fluid queues with staffed μ and balking (people leave if W > their tolerance) | Matches the engine's model, plus a behaviour the engine does *not* assume (a fair test) |
| Demand = schedule (set start/end) + background rates per hour | From `events.json` (NIBIRU) or a lineup file (Beach, Please!) |
| Choice = logit over walk + displayed wait, with **its own** parameters, drawn differently from the engine's | Avoids the "testing the model with itself" trap |
| Quest response = acceptance by reward arm and walk time, drawn from priors | Lets the bandit be tested |

The engine under test only sees **sensor-like outputs** (POS taps, sampled reader taps, gate counts) with noise and dropouts, never the simulator's true state.

## Scenarios (the test suite)

1. **Headliner exit**: the Beach, Please! main-stage set ends, 40–80k people release over 15 min, and nearby bars and WCs saturate. (The current demo scenario, at real scale.)
2. **Two stages end within 5 min**: competing surges, where multi-source allocation matters.
3. **Quiet opener**: an early set at 20% fill. Tests "fill" quests.
4. **Rain burst**: everyone heads for cover; a density event, not a queue event.
5. **Bad sensors**: 30% of readers drop out, `p_tap` is half of what was assumed.
6. **Low acceptance**: real acceptance is 3%, not 20%. The engine must not keep raising offers.
7. **Kill switch at peak**: all quests stop, and in-flight people must not be stranded at full destinations.

## Tuning procedure

1. Parameters: `h, k`, pacing, ρ_cap, ρ_route_max, flag thresholds + hysteresis, re-plan interval, `T_return`, bandit λ_r, holdout share.
2. Objective `J` from `02` (queue-minutes + density pressure + reward cost + oscillation), with **hard-constraint violations = reject**.
3. Search: random search over ~200 configurations × 7 scenarios × 20 seeds, with **common random numbers** (the same seeds across configurations, so differences are due to parameters, not noise). Then refine the best 10 with a local grid. Optuna/Bayesian optimisation is only worth adding if the parameter count grows past ~10.
4. Report robustness, not just the best mean: the chosen config must be within 5% of the best on *every* scenario, including bad sensors and low acceptance. A config that is great on average but oscillates in scenario 6 loses.
5. Baselines to beat: (a) no quests, (b) today's rule (emptiest activation, cap 600, 10 lei), (c) an "oracle" with perfect state (an upper bound). Reporting "% of oracle gap closed" makes the result honest.

## Output

A table per scenario: peak wait, time-to-clear, queue-minutes, max density, breaches (must be 0), lei spent, oscillations. Plus a chart of one run for the pitch: actual vs no-quest vs today's rule.

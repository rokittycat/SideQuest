# Is it real AI, or rules?

Short answer: it is a **forecasting and optimisation engine** (model-predictive control), tuned in a simulator on the real site map. Nothing in it is trained on festival data yet. A Gemini copilot (Overwatch) explains its decisions in words; it does not make them.

## What each part is

| Kind | What it does | Where |
|---|---|---|
| **Forecast, online** | Estimates how fast people join each queue (a smoothed join rate) and learns the quiet-hour background rate while no surge is expected. A residual correction pulls the forecast towards what the bars actually show and decays over 5 minutes. | `sim/policy.py`, `engine/planner.ts` (`forecast`) |
| **Schedule** | Reads the line-up: when a set ends, a crowd of a known size starts walking to bars, along the real walking graph. This is why it flags a bar before any queue exists. | `surge_model`, `data/entity-walk.json` |
| **Optimised every minute** | For each flagged bar it picks destination, reward and size by maximising expected queue-minutes saved minus the reward cost. Size comes from equalising the queues. A pessimistic guard never sends people into an area that would pass 80% full. Quests already in flight are counted. | `candidates()`, `plan()` |
| **Optimised offline** | Seven parameters and the reward set, found by random search (120 candidates, 8 nights each, set time up to 5 min off) in the simulator. A candidate is kept only with zero density breaches on 100 held-out nights in every scenario. | `sim/tune.py` |
| **Hand-set or taken from literature** | How willing people are to accept a quest, the wait/walk trade-off, the share who want a drink (the biggest unknown), crowd sizes, bar capacities, the exit curve, the weights in the objective. Each is written next to its source or marked as an estimate. | `10-parameters.md`, `sim/profiles.py` |
| **Built** | A random 10% holdout for partner campaigns: ops-approved crowd quests are never held out. | `src/lib/targeting.ts`, `supabase/migrations/0025_targeting.sql` |
| **Designed, not built** | A reward bandit and an acceptance model fitted to real taps, switchback tests, and a holdout on a real night. | `06-offer-and-reward.md`, `07-measurement.md` |

## What would be learned from real nights

The first night's taps fit the acceptance model (who says yes to what, at what walk). A held-out group that receives no quest, chosen at random and logged when the decision is made, measures the real lift. Until then every number we show is a simulation.

## How the numbers were checked (the holdout design)

- The simulator draws each night's crowd size, drink share, preference for short walks and willingness to accept at random, so the planner's assumptions are always a little wrong.
- The tuning only ever saw seeds 100-107. Every number shown to judges comes from nights 500-599, which the tuning never touched: 100 nights per scenario, six scenarios, two events, and a second run with sets ending up to 5 minutes off the published time.
- We report the mean and the middle 80% of nights (10th-90th percentile), how often the planner beats the simple rule on the same night, and the number of nights with any density breach.
- The simulator shares some structure with the planner (the shape of the exit curve, the choice and acceptance formulas). It is a test of the engine's robustness, not a proof that real crowds behave this way.

Numbers: `RANGES.md`, `11-simulation-results.md`, `data/holdout-results.json`.

## Wording we stand behind

- "A forecasting and optimisation engine, tuned in a simulator on the real site map. It acts before the queue exists because it reads the line-up."
- "Nothing is learned from festival data yet. The first night's taps fit the acceptance model, and a holdout group measures the real lift."
- The gain depends on partner rewards: with information alone the planner saves only a small fraction of what it saves with a partner item (see `RANGES.md`).
- The engine decides how many people, from which queue, to where, and for what reward. Which fans get the offer is a separate ranking (targeting), not part of the planner.

Wording to avoid: "AI picks who gets which offer", "never breaks a density cap" without the number of nights behind it, "measured" for anything simulated.

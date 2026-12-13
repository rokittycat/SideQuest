# 09 · Roadmap and open research

## Tiers

| Tier | When | Build | Replaces in the current code |
|---|---|---|---|
| **0 · Demo-grade** | hours | Real zones from the geometry; walk matrix in the app; equalisation rule for `n`; same-kind destinations + time-shift; window and copy from walk time; in-flight ledger; ensemble confidence; hysteresis | `ZONES` (fictional), cap 600, "emptiest activation", 5-min window, confidence ramp |
| **1 · Tunable** | 1–3 days | Python cohort simulator on the real graph; 7 scenarios; random search with CRN; baselines (none / today's rule / oracle) | Hand-scripted Bar B curve as the only test |
| **2 · Pilot-ready** | weeks | Kalman sensing on real taps; Thompson-sampling rewards with a budget; randomised holdout; switchback plan; Beach, Please! overlay (fences, temporary bars/WCs) | Scripted impact card |
| **3 · Learning** | after 2–3 weeks of season data | GBT on forecast residuals; calibrated confidence; contextual bandit; acceptance model | — |

Tier 0 can be implemented in the TS mock (`src/mock/simulation.ts`) without changing the `tap()` contract in `src/lib/types.ts`. The `Quest` type already has `cap`, `window_min` and `reward_kind`. It would gain an optional `kind: 'substitute' | 'time_shift'`.

## Gemini Deep Research prompts (ready to paste)

These are the empirical numbers the models need and that I can't derive from the repo. Each prompt asks for sources, because the research dossiers in `map/docs` already mix verified and invented figures.

1. **Crowd-safety thresholds for festivals.**
   "Give the accepted crowd density thresholds (people/m²) for standing audiences and moving pedestrian flows at outdoor music festivals: Fruin Level of Service, G. Keith Still's guidance, the UK Purple Guide and the Green Guide, and any Romanian/EU regulation. Include flow-rate limits (people/m/min) for exits and gates. Cite primary sources and give page or section numbers."

2. **Beach, Please! real operations numbers.**
   "For the Beach, Please! festival in Costinești (2024–2026) and the NIBIRU venue: what is the official maximum simultaneous capacity of the main stage area and of the whole site, the number of bars, toilets, water points and gates, cashless top-up points, and the 2026 set times (start/end) per stage per day? Cite official sources and Romanian press; mark anything that is an estimate."

3. **Do people accept redirection nudges, and at what reward?**
   "Summarise empirical evidence on acceptance rates of real-time redirection nudges with or without incentives: theme parks (virtual queues, Disney Lightning Lane), stadium apps, airport security, transit crowding incentives (e.g. Singapore INSINC, off-peak fares), festival apps. Report acceptance rate vs incentive size and vs walking distance, and whether information-only nudges work. Give numbers and citations."

4. **Bar service rates and queue behaviour at festivals.**
   "What are typical service rates (customers per minute per bartender or per POS) at large festival bars using cashless wristbands, and typical balking/reneging behaviour (when people leave a queue)? Also typical exit-surge profiles after a headliner ends (share leaving, over how many minutes). Cite measurements, not opinions."

5. **Walking vs waiting disutility.**
   "Estimates of the relative disutility of waiting time vs walking time (value-of-time ratios) from transport and queueing studies, to parameterise a logit choice model between queues at different distances. Give ranges and citations."

6. **Precedents and failure modes.**
   "Case studies of real-time crowd redistribution systems at mass events (Hajj, Notting Hill Carnival, Glastonbury, Tomorrowland, Coachella, World Cup fan zones), including documented failures where guidance caused oscillation or new hotspots. What were the mitigations?"

Prompts 2 and 3 matter most: 2 sets the safety numbers, and 3 sets whether rewards are needed at all.

## Next: base capacity on mapped area (not done)

Today the density guard compares a headcount with a guessed capacity (600 per Beach, Please! bar, 200-400 per NIBIRU bar, estimates for activations). The better number is mapped area x 2 persons per m2 (Still's green level, doc 10), with amber at 3 and red at 5, using the polygons already in `map/data/built/`. It would make "density cap" a crowd-safety number rather than a guess. It changes every capacity in the simulator and so needs a retune and a new 100-night safety gate, which is why it was not done in the overnight pass. The Beach, Please! activations we dropped (Ferris wheel, Zipline, courts) would then get a principled capacity instead of being excluded.

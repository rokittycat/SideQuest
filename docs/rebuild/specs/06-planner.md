# QUESTLINE: Quest planner spec

**Last updated:** 2026-12-12

## 1. Purpose

Replace the rule policy with one that sizes quests from queues and walking time. Reasoning and sources: `algorithms/01` to `11`; parameters: `algorithms/10-parameters.md`.

## 2. Parts

| Part | Role |
| --- | --- |
| Walk graph (Python) | Rasterise venue geometry, 8-way Dijkstra, output minutes between the 11 zones and `main-stage` |
| Simulator (Python) | A `World` with hidden truth and policies that see only noisy observations |
| Tuner and held-out eval | Random search; evaluate on unseen seeds |
| Planner (TypeScript) | Pure port of the tuned policy; no app imports |
| Adapter | Implements the part 4 `QuestPolicy` |

Rail is not walkable; buildings block except open-floor venues; a place is reached at the walkable cell nearest its centroid.

## 3. Planner, each simulated minute

1. **Sense:** smooth each bar's join rate (half old, half new); learn background rate only outside surges.
2. **Predict:** fluid queue 45 min ahead at 0.5 min steps: set-end surge (ramp 2 min, plateau to 8, gone at 16, after walking), background, in-flight arrivals. Flag on at `T_on`, off at `T_off` for the peak within `H` = 10 min.
3. **Decide:** close quests whose bar cleared. Per flagged bar, worst first: candidates are another bar (size `(W_s − W_d − (walk+h)/r) / (1/μ_s + 1/μ_d)`) or an activation that defers demand, both held under 80% of destination capacity using a pessimistic forecast (surge × `guard_mult`). Pick destination and reward by expected queue minutes saved minus reward cost; keep the current destination unless the new one beats it by `stick`.
4. **Output:** `cap` = people to move, `window_min = ceil(1.5·walk) + 2`, life = `pace` minutes, risk low at or under `auto_low` else medium.

Acceptance: logit `−2.77 + 0.227·min(reward,15) − 0.172·walk + 0.08·net`, capped 0.95.

## 4. Parameters

Defaults: `T_on 12, T_off 7, H 10, H_long 45, h 2, r 1.1, pace 5, lam_r 1, auto_low 150, reach 0.5, complete 0.85, util_max 0.8, dwell 15, ret 0.7, reward levels 0/5/10/15, stick 1.3, guard_mult 1.5, info 0.4`. Tuned in the original: `T_on 12.4, T_off 4.0, h 3.3, pace 6.5, stick 1.50, auto_low 197, guard_mult 1.14`.

Profiles: **nibiru** (center stage 3000 people, 65% leave, 30% to a bar) and **beach-please** (main stage 100,000 at 35%, arena 20,000 at 25%, 15% head to a bar, 4 of 15 bars modelled, 20.3 served per minute per bar).

## 5. Objective and acceptance

`J = queue person-minutes + reward cost + 20·flag flips + 2·reneged + 1000·density breach minutes`. A tuned policy must have zero breaches and beat the rule policy on held-out seeds. Report results honestly: peak wait did not drop in the original study.

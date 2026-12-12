# 10 · Parameters and where each number comes from

Sources are the six Gemini Deep Research reports in this folder:
- **[L]** Beach, Please! & NIBIRU Logistics
- **[D]** Festival Crowd Density and Flow
- **[F]** Festival Bar and Egress Metrics
- **[N]** Redirection Nudge Acceptance Evidence
- **[W]** Waiting vs. Walking Disutility Ratios
- **[M]** Mass Event Crowd Redistribution Systems

**[EST]** means an estimate, ours or the report's. Treat the reports as secondary sources: they cite primary work, but nobody has checked those citations.

## Site and crowd (Beach, Please! = worst case)

| Parameter | Value | Source |
|---|---|---|
| Regulated site area | 201,413 m² | [L] ANMAP/DJM decision, Mar 2026 |
| Peak daily attendance | 155,000 (Sat 2025 and 2026) | [L] organizers. A daily count, **not** simultaneous |
| Whole-site capacity | "up to 150,000" | [L] organizers. The ISU-authorised cap is not public |
| **NIBIRU Arena capacity** | **30,000** official | [L]. On the 13,461 m² floor that is 2.2 p/m², which is plausible. The app's `nibiru-arena` capacity of 1,500 was wrong (**fixed:** 30,000) |
| Main Stage crowd | 100k–140k (press); 110–150k is the report's own derived range | [L] [EST]. No official number exists. Not one of the app's 11 zones |
| Main Stage bowl | 50–60k m² | [L] [EST]. This is why "110k on the 13k m² arena" was wrong: they are different areas |
| Bar zones | 13 (2024 official); 15–20 estimated for 2026 | [L] |
| Gates | 2 fenced access zones in 2026 (East, North-West) | [L] |
| 2026 set times | All stages, all days | [L] (table in that report). Worst night: **Sat 11 Jul, Future 01:20–02:20 on the Main Stage** |

## Density and flow (hard safety numbers)

| Use | Value | Source |
|---|---|---|
| Standing crowd: green / amber / red | ≤ 2 / 3–4 / ≥ 5 p/m² | [D] Still |
| Moving crowd: flow breaks down | > 3 p/m² is the dynamic red line; 4 is the upper limit | [D] Still; Fruin LoS F ≥ 2.15 on walkways |
| Divert or meter at | 80–85% of a zone's safe capacity, or 3.0 p/m² on routes | [D] (practice guides, unnamed) |
| Exit flow | 82 p/m/min level, 66 stepped; ~72 with alcohol | [D] Green Guide, EN 13200 |
| Walking speed | 1.35 m/s free; shuffling at 2.15 p/m²; ~0 at 3.6 | [D] Fruin |

The database's `density_cap = 0.8` agrees with the 80–85% practice figure. For the destination guard, `capacity` must mean *safe* capacity. For a bar zone in the app it is a guess.

## Queues and bars

| Parameter | Value | Source |
|---|---|---|
| Service per cashless POS | **1.45 customers/min** (40–42 s) | [F] 2000trees; Handel & Borrmann |
| Target utilisation | ≤ 75–80%. Waits blow up above that (24 s → 90 s going from 81% to 92% load) | [F] |
| App `service_rate = 8` | ≈ 5.5 POS per bar | derived |
| Beach, Please! bar zone | 14 POS ≈ 20/min | [EST] |
| Reneging | Low for festival bars (sunk cost); stadium 0–15% | [F]. Modelled as hazard `k·(W−8)`, k = 0.002–0.008/min² [EST] |
| Post-set exit share | 65–75% within 15 min (single-stage planning); "much flatter" at multi-stage festivals | [F]. NIBIRU 0.65; Beach, Please! 0.35 [EST] |
| Exit shape | Near-instant jump, 3–5 min plateau, clears in 15–35 min | [F] |
| Share of leavers who go to a bar | **not in any report** | [EST] NIBIRU 0.30, Beach, Please! 0.15. **The biggest unknown in the model** |

## People: choice and acceptance

| Parameter | Value | Source |
|---|---|---|
| Wait/walk disutility ratio r | **1.10** (0.85–1.40); 1.5 for stalled or uncertain queues | [W] Wardman meta-analysis |
| Logit sensitivity | 0.20–0.40 per minute | [W] |
| Acceptance vs walk | odds −15.8% per walking minute | [N] Berlin coupons |
| Information only | +1–4 pp | [N] DellaVigna & Linos; Stockholm |
| First reward that clearly works | ≈ €2 (10 lei); 5 lei ≈ no better than nothing; diminishing above ~€3 | [N] Berlin, Spitsmijden |
| Acceptance model used (logit) | `−2.77 + 0.227·min(lei,15) − 0.172·walk + 0.08·net_gain` → ~5% for info-only at 1 min, ~30% for 10 lei at 2 min | fitted to the [N] figures above [EST] |
| Redirect share that works | 10–16% of a crowd; under noisy predictions 10% adoption beat 100% | [N] [W] [M] |
| Oscillation fixes | hysteresis deadbands, switching penalties, staggered disclosure, *predicted* not current waits | [M] Krall 2021, Dong/Yom-Tov |

## Engine parameters (V2) and their origin

| Param | Default | Tuned | Origin |
|---|---|---|---|
| `T_on` / `T_off` | 12 / 7 min | 10.9 / 4.0 (`src/engine/v2/tuned.ts`) | hysteresis [M]; tuned in the simulator |
| `h` hassle margin | 2 min | 1.8 | [N]: detours up to ~3 min need no big reward |
| `r` | 1.1 | fixed | [W] |
| `pace` (quest life) | 5 min | 4.0 | staggered disclosure [M] |
| `stick` | 1.3 | 1.98 | switching penalty [M] |
| `auto_low` | 49 people (cap) | fixed | product rule 2026-12-12: auto-approve below 50 people |
| `util_max` | 0.8 | fixed | database rule, [D] |
| `rewards` | {0, 5, 10, 15} | {0, 5, 10, 15} | [N]. Paid as activation credit, never drink credit |
| `guard_mult` | 1.5 | 1.49 | pessimistic surge for the destination guard [EST] |
| `dwell`, `ret` | 15 min, 0.7 | fixed beliefs | [EST]. The simulator's truth draws 10–25 min and 0.5–0.85 |

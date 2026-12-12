# 01 · Context and data audit

What QUESTLINE is, what data the algorithms can actually stand on, and where the sources disagree.

## The product in one paragraph

QUESTLINE turns the festival wristband into a controller. When a zone (bar, toilet block, gate) is about to clog, the engine proposes a **side quest**: "Bar B is ~20 min, Bar X is 3 min away, tap there within N min for 10 lei credit". Quests for fewer than 50 people start on their own; ops approves bigger ones on `/ops`. Fans see the quest on the next reader tap (or on `/tap`), and `/led` shows it on screens. The loop is **sense → predict → decide → act → measure** (`docs/ai-engine.md`). The five personas (`docs/personas.md`) set the success signals: lower peak queues, faster time-to-clear, zero density breaches, footfall lift for activations against a holdout, and fuller early sets.

## What exists today (code)

**Update (2026-12-12):** the v2 engine is wired into the app (`src/engine/v2/`: crowd model, planner, walk matrix) and is the default on `/ops`. The table below describes the original build, which stays available as the scripted v1 night.

| Piece | Where | Real algorithm? |
|---|---|---|
| Scripted crowd ("5,000 agents" label) | `src/mock/simulation.ts` | No. Hand-written curves for one scenario (Bar B clogs after the headliner). |
| Flags (bottleneck / exit_surge / quiet) | same | Threshold rules. Confidence `0.5 + (f−17)/20` is a ramp, not a probability. |
| Destination picker | same | "Emptiest activation with fill < 50%". |
| Quest cap / reward / window | same | Constants: 600 people, 10 lei, 5 min. |
| `tap()` rules | `src/mock/tapRules.ts` | Correct safety skeleton: dedupe, density block, cooldown, cap. Keep it. |
| Zones | `src/lib/zones.ts` | **Fictional** 10-zone SVG layout, not the real site. |
| 3D maps (both editions) | `map/` | Rendering only. No routing, no crowd model. |

## Data inventory

| Dataset | Path | Use for algorithms | Quality notes |
|---|---|---|---|
| Venue geometry, 749 features | `map/data/nibiru-official-geojson.json` (identical geometry to `nibiru-data/venue-geometry.geojson`) | **Walking graph, zone areas (density = people/m²)** | 221 buildings, 159 surfaces (alee 6.8 ha, piațetă 3.6 ha, beton 2.4 ha, iarbă 11.2 ha, terasă, nisip, sine = rail). No entrances, no fences, no explicit paths. The 4 `polylines` are decorative garlands, not walkways. |
| Stand catalog, 182 entries | `map/data/nibiru-official-catalog.json` | Zone kind (food, nightlife = bars, toilets, medical, entries) | Only **2 WCs, 2 gates, 1–2 medical** are mapped. A 155k/day festival has many temporary facilities that are not in the data. |
| Entities, 218 (175 real) | `nibiru-data/entities.json` | Lat/lng and category per stand | Filter on `is_dummy == false`. Some descriptions are wrong (see `nibiru-data/README.md`). |
| Events, 145 | `nibiru-data/events.json` | **Demand driver**: set start/end times produce arrival and exit pulses | NIBIRU season only (from 26 Aug 2026 to 2027). **No Beach, Please! set times.** Times are local (Europe/Bucharest). |
| Beach, Please! layout | `map/docs/beach-please-layout.json` | Which real feature plays which festival role | Positions are a hand-made local frame. **Updated by the 2026 map overhaul (commit 46231ae):** the Main Stage is a temporary 104 m stage on the SW lawn, map (x −232, z 86), facing NNE over the Golden Circle and GA lawn (cap 120k). The Nibiru Arena (nib-189/155) is Stage 3 (22k), and Essence = `Center Stage` (nib-350, 30k). Berăria NIBIRU (the app's `beer-garden`) is listed as closed during the festival in `beach-please-research.md`, but the beer garden is **confirmed open** during Beach, Please! (product owner, 2026-12-12), so the simulator and the app keep it. |
| Research dossiers | `map/docs/*-research.md` | Context and ticket tiers | AI-compiled. Treat capacities and specs as unverified. |

## Contradictions and red flags (please don't ignore these)

1. **Resolved by research ([L] in 10-parameters.md):** the NIBIRU Arena officially holds **30,000** (2.2 p/m² on its floor). The Beach, Please! Main Stage is a separate ~50–60k m² bowl holding 100–140k (confirmed by the 2026 map overhaul: the SW lawn, not the Arena). Two consequences: the app's `nibiru-arena` capacity (1,500) was 20× too low (**fixed:** 30,000 in `supabase/zones.config.json`), and the Main Stage is missing from the app's zones (the planner's Beach, Please! profile adds it as a demand source). Original note: **The Main Stage capacity is physically impossible on the mapped floor.** The layout and the 3D edition say "110,000 CAP". The `Nibiru Arena` polygon is **13,461 m²**. At 110k people that is 8.2 people/m², well past the crush range (≥ 5/m² standing is dangerous). Either the festival crowd spreads far beyond the arena polygon onto the surrounding lawns, or the number is a daily total rather than a simultaneous count. **Every density guard depends on getting this right**, so it needs an organizer number.
2. **"Fill %" has no denominator we trust.** `zones.ts` capacities (Bar B = 250, …) are invented. The geometry gives areas, so density in people/m² is the defensible unit (see `05-quest-decision.md`).
3. **The demo's destination is not a substitute.** (**Resolved in v2:** substitute-bar and time-shift quests, chosen by the forecast; the v1 night keeps the old rule. Copy now says activation credit, never drink credit.) It sends a *bar* queue to the *Gaming Zone* (an activation), with copy that says "the Gaming Zone bar". People queuing for a drink want a drink. A valid quest either (a) points to another outlet that sells the same thing, or (b) is a *time-shift*: "do X now, skip the line at Bar B later". These are different algorithms; see `05`.
4. **Hard-coded walking promises are wrong for this site.** (**Resolved:** `walkMinutes()` and the v2 windows use `src/data/zone-walk.json`.) Copy says "2 min away", and the window is a fixed 5 min. On the real geometry, Gate 1 → Hype Play is 7.2 min and Gate 1 → Gate 2 is 8.2 min (`algorithms/data/walk-matrix.json`). Windows and copy must come from the walk matrix.
5. **The plan doc is unreachable.** (**Resolved:** `docs/product-plan.md` is the in-repo snapshot of it; its forecasting and bandit sections now point here.) The persona briefs link `claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn`, which returns "not found" from this account. Parts of the design (gradient-boosted forecasting, bandit reward tuning, Little's Law) are only referenced, not specified.
6. **No ground truth for anything dynamic.** There is no historical tap, POS, gate or queue data in the repo. Any "learned" model has nothing to learn from yet. This is the main reason the recommendations lead with physics-based models plus online correction, not ML.

## What the geometry tells us (from `prototypes/walkgraph.py`)

- The fenced venue is one connected walkable component: 14.4 ha of paths and plazas plus 15.8 ha of open floors (arena, beer garden, Hype Play…).
- Camping, Parking 1 and the Bus Stop are outside the fence and are **not connected** in the data. The roads and rail crossing are missing. Model them as external sources with a fixed walk time to the gates.
- Walking detour factor (walked ÷ straight line): median 1.10, p90 1.23. The site is open, so straight-line × 1.15 is a decent fallback.
- The worst in-venue walk is ~9 min at 1.0 m/s. Any "go there in 5 min" quest must check this.

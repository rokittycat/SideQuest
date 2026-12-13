# 01 · Context and data audit

What SideQuest is, what data the algorithms can actually stand on, and where the sources disagree.

## The product in one paragraph

SideQuest turns the festival wristband into a controller. When a zone (bar, toilet block, gate) is about to clog, the engine proposes a **side quest**: "Bar B is ~20 min, Bar X is 3 min away, tap there within N min for a free partner item". Ops approves medium-risk quests on `/ops`. Fans see the quest on the next reader tap (or on `/tap`), and `/led` shows it on screens. The loop is **sense → predict → decide → act → measure** (`docs/ai-engine.md`). The five personas (`docs/personas.md`) set the success signals: lower peak queues, faster time-to-clear, zero density breaches, footfall lift for activations against a holdout, and fuller early sets.

## What exists today (code)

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
| **Rebuilt map (current, map commit 8d78c4c)** | `map/data/built/nibiru.json`, `beach-please.json`, `context.json`; format in `map/docs/data-format.md`, sources in `map/docs/sources-and-accuracy.md` | **Walking graph, exit flow, planner zones** | Local metres (x east, y north). Every place has a stable id, `src` and `err_m`; stands have an `entry` on the side they face, and stages have a crowd point. Fence, gates, Arena/Beer Garden walls and rail are barriers; only `open` openings are passable. `ops` has the NIBIRU season and the Beach, Please! 2026 timetable (start times only), attendance by day (155k Sat 11 Jul) and enclosure capacities (Arena 30,000). The walk grid is `map/tools/walkgrid.py`, checked against `gridCheck`. Enclosures come as a per-cell mask (`g.enclosure`). The Main Stage audience lawn has `area_free_m2` 15,436 (+12,184 m² overflow). Known gaps: checkpoint positions, the 2026 Golden Circle outline and capacity, gate widths, ride throughput, and whether the unverified gaps and `connector-camping-parcare` are usable. |
| Stand catalog (historical) | was `map/data/nibiru-official-catalog.json` (deleted with the Gemini map) | Now `places[]` in the built files | The rebuilt map has all 182 official stands with official names. Beach, Please! adds the poster facilities: 19 bars, 4 toilets, 3 first aid. |
| Entities, 218 (175 real) | `nibiru-data/entities.json` | Lat/lng and category per stand | Filter on `is_dummy == false`. Some descriptions are wrong (see `nibiru-data/README.md`). |
| Events, 145 | `nibiru-data/events.json` | **Demand driver**: set start/end times produce arrival and exit pulses | NIBIRU season only (from 26 Aug 2026 to 2027). **No Beach, Please! set times.** Times are local (Europe/Bucharest). |
| Beach, Please! layout (historical) | was `map/docs/beach-please-layout.json` (deleted) | Replaced by `beach-please.json` (poster georeferenced, LOO RMS ~9.5 m) | The Main Stage is at (−232, −102) with its crowd at (−221, −53). Stage 3 is the NIBIRU Arena, and Essence is the Central Stage. The festival hides Berăria NIBIRU / the Beer Garden and the `ursus-*` objects, so the Beach, Please! planner uses the poster bars. |
| Research | `map/docs/research/*.md`, `algorithms/*.txt` | Context, operations, parameters | The map research cites its sources; the Gemini reports are AI-compiled, so treat their capacities as unverified. |

## Contradictions and red flags (please don't ignore these)

1. **Resolved by research ([L] in 10-parameters.md):** the NIBIRU Arena officially holds **30,000** (2.2 p/m² on its floor). The Beach, Please! Main Stage is a separate ~50–60k m² bowl holding 100–140k (confirmed by the rebuilt map: the Main Stage stands west of the Arena with its own audience field). Two consequences: the app's `nibiru-arena` capacity (1,500) is 20× too low, and the Main Stage is missing from the app's zones (the planner's Beach, Please! profile adds it as a demand source). Original note: **The Main Stage capacity is physically impossible on the mapped floor.** The layout and the 3D edition say "110,000 CAP". The `Nibiru Arena` polygon is **13,461 m²**. At 110k people that is 8.2 people/m², well past the crush range (≥ 5/m² standing is dangerous). Either the festival crowd spreads far beyond the arena polygon onto the surrounding lawns, or the number is a daily total rather than a simultaneous count. **Every density guard depends on getting this right**, so it needs an organizer number.
2. **"Fill %" has no denominator we trust.** `zones.ts` capacities (Bar B = 250, …) are invented. The geometry gives areas, so density in people/m² is the defensible unit (see `05-quest-decision.md`).
3. **The demo's destination is not a substitute.** It sends a *bar* queue to the *Gaming Zone* (an activation), with copy that says "the Gaming Zone bar". People queuing for a drink want a drink. A valid quest either (a) points to another outlet that sells the same thing, or (b) is a *time-shift*: "do X now, skip the line at Bar B later". These are different algorithms; see `05`.
4. **Hard-coded walking promises are wrong for this site.** Copy says "2 min away", and the window is a fixed 5 min. On the rebuilt map, Center Stage → Faleza gate is 6.9 min, and the Beach, Please! Main Stage → Faleza gate is 10.3 min (`algorithms/data/entity-walk.json`). Windows and copy must come from the walk matrix.
5. **The plan doc is unreachable.** The persona briefs link `claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn`, which returns "not found" from this account. Parts of the design (gradient-boosted forecasting, bandit reward tuning, Little's Law) are only referenced, not specified.
6. **No ground truth for anything dynamic.** There is no historical tap, POS, gate or queue data in the repo. Any "learned" model has nothing to learn from yet. This is the main reason the recommendations lead with physics-based models plus online correction, not ML.

## What the geometry tells us (from `prototypes/walkgraph.py`)

- The fenced venue is one connected walkable component: 14.4 ha of paths and plazas plus 15.8 ha of open floors (arena, beer garden, Hype Play…).
- Camping, Parking 1 and the Bus Stop are outside the fence and are **not connected** in the data. The roads and rail crossing are missing. Model them as external sources with a fixed walk time to the gates.
- Walking detour factor (walked ÷ straight line): median 1.10, p90 1.23. The site is open, so straight-line × 1.15 is a decent fallback.
- The worst in-venue walk is ~9 min at 1.0 m/s. Any "go there in 5 min" quest must check this.

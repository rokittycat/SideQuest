# QUESTLINE: Rebuild guide

**Last updated:** 2026-12-12

Specs and plans to build QUESTLINE again from an empty folder: the same product, cleaned up.

## 1. How to use this

Run the parts in order. For each one, give an agent its plan; the plan names its spec. Use `superpowers:subagent-driven-development` (or `executing-plans`). A part is done when its last task's check passes.

| Part | Spec | Plan | Needs | Lane |
| --- | --- | --- | --- | --- |
| 1 Foundation | [spec](specs/01-foundation.md) | [plan](plans/01-foundation.md) | nothing | Alexa |
| 2 Venue data | [spec](specs/02-venue-data.md) | [plan](plans/02-venue-data.md) | 1 | Alexa |
| 3 Rules, database and mock | [spec](specs/03-game-core.md) | [plan](plans/03-game-core.md) | 2 | Alexa |
| 4 Simulation and screens | [spec](specs/04-screens.md) | [plan](plans/04-screens.md) | 3 | Alexa |
| 5 Profiles and partner quests | [spec](specs/05-partners.md) | [plan](plans/05-partners.md) | 4 | Alexa |
| 6 Quest planner | [spec](specs/06-planner.md) | [plan](plans/06-planner.md) | 4 | David |
| 7 Map | [spec](specs/07-map.md) | [plan](plans/07-map.md) | 2 | David |
| 8 Fan app | [spec](specs/08-fan-app.md) | [plan](plans/08-fan-app.md) | 3, 7 | David |

## 2. Carry over before starting

These cannot be rebuilt from a description. Copy them into the empty folder first.

| Path | What it is |
| --- | --- |
| `nibiru-data/` | Venue data extracted from the public site, nibiru.net. Belongs to NIBIRU / OMNIS: demo use only |
| `docs/product-plan.md`, `docs/personas.md` | Product scope and users |
| `docs/design.md` | Look, voice and accessibility rules for the screens |
| `docs/campaign-flow.md` | Profiles, consent and partner campaign rules |
| `algorithms/*.md`, `algorithms/*.txt` | Planner research and parameter sources |
| `app/docs/` | Fan app design and findings |
| `map/docs/2026-12-12-map-rebuild-*.md`, `map/assets/` | Map rebuild design, plan and local reference posters |

Secrets (`.env.local`, the ops passcode) are never copied into the repo.

## 3. What is cleaned up compared with the original

| Original | Rebuild |
| --- | --- |
| Six migrations, later ones rewriting earlier functions | Four migrations, each function defined once |
| The same limits typed in TypeScript and SQL with nothing comparing them | A parity test fails when they differ |
| `node --test` with a Vite workaround; SQL tests need `psql` | Vitest; SQL tests in an in-memory Postgres |
| Quest lifetime is one global value | Each proposal can set its own, which the planner needs |
| NIBIRU Arena capacity 1,500 | 30,000, the official figure |
| Two map projection origins | One: `43.964672 N, 28.643956 E` |
| One 400-line ops page, no error boundary | Panels in their own files, each inside an error boundary |
| Partner offer cards | Partner activations run as quests |

## 4. Open questions

1. No set times for Beach, Please! are verified.
2. Part 6 tuned values come from a simulator, not from real taps.
3. Parts 6 to 8 are David's. Agree with him before running them.

# QUESTLINE: Agentic setup design

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

**Last updated:** 2026-12-12

## 1. Intent

Let both owners hand agents a plan and have them work safely, mainly through superpowers subagent-driven development (SDD): a fresh agent per task, then a review.

**Goals:** an agent learns ownership, commands and safety rules without reading the whole repo; one command says whether a change broke something, on macOS and Windows.

**Non-goals:** CI, permission settings, changes inside `app/` or `algorithms/`, scaffolding the fan app.

**Anti-goals:** a long instruction file that repeats `docs/`; a check that can touch the live Supabase project.

## 2. Approaches

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| Instruction file only | Quick, but agents still cannot verify database changes and each invents its own checks | Rejected |
| Instructions, one check command and a local database test runner | One development dependency | **Chosen** |
| The above plus CI and permission settings | More to maintain before a hackathon demo | Rejected for now |

## 3. Decisions

- **Commit rule:** agents commit on feature branches, never on `main`, and never push without asking.
- **Ownership:** Alexa has `src/`, `supabase/`, `map/`, `docs/`, `scripts/`, `public/`, the root configuration and `nibiru-data/` (shared). David has `app/` and `algorithms/`. An agent edits one owner's folders per task.
- **Instructions:** `CLAUDE.md` holds them; `AGENTS.md` points to it.
- **Commands:** `npm test`, `npm run test:db`, `npm run check`.
- **Database tests:** an in-memory Postgres (PGlite) as a development dependency. `npm run db:test` with `psql` stays.
- **Specs and plans:** `docs/superpowers/` for Alexa's lane, `app/docs/` for David's.

## 4. Order

After the profile and partner work is reviewed and committed, so SDD starts from a clean base.

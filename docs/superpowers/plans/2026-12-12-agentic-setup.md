# Agentic Setup Implementation Plan

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the repo ready for agent work: instructions, one check command, database tests without Postgres.

**Architecture:** npm scripts over the existing tools, one Node script that runs the SQL tests in PGlite, and a short root `CLAUDE.md`.

**Tech Stack:** npm, `node --test`, `@electric-sql/pglite`.

**Spec:** [../specs/2026-12-12-agentic-setup-design.md](../specs/2026-12-12-agentic-setup-design.md)

## Global Constraints

- Commits go on a feature branch, never on `main`. Never push without asking.
- No edits inside `app/`, `algorithms/`, `src/`, `map/` or `supabase/migrations/`.
- Commands work on macOS and Windows.
- No check connects to Supabase or any remote database.
- Start only when `git status` is clean.

## Review Focus

1. A failing SQL assertion: `npm run test:db` exits non-zero (Task 2).
2. A path with spaces, or Windows separators: the runner still finds its files (Task 2).
3. psql-only lines such as `\echo` in a test file: skipped, not a syntax error (Task 2).
4. A failing unit test: `npm run check` stops with a non-zero exit (Task 1).

---

### Task 1: Check commands

**Files:** Modify `package.json`.

**Interfaces:** Produces `npm test` and `npm run check`.

- [ ] **Step 1:** Run `git switch -c agentic-setup`.
- [ ] **Step 2:** Add scripts:

```json
"test": "node --test \"scripts/**/*.test.mjs\"",
"check": "tsc -b && npm run lint && npm test && vite build"
```

- [ ] **Step 3:** Run `npm test`. Expected: every test passes, and the count equals that of `node --test scripts/*.test.mjs`.
- [ ] **Step 4:** Add a temporary `scripts/zz.test.mjs` that throws, run `npm run check`. Expected: non-zero exit. Delete the file, run again. Expected: exit 0.
- [ ] **Step 5:** Commit `package.json`: `add npm test and npm run check`.

### Task 2: Database tests without Postgres

**Files:** Create `scripts/test-db.mjs`. Modify `package.json`, `package-lock.json`.

**Interfaces:** Consumes `check` (Task 1). Produces `npm run test:db`, optionally `-- <file.sql>...`.

- [ ] **Step 1:** Run `npm install --save-dev @electric-sql/pglite`.
- [ ] **Step 2:** Write `scripts/test-db.mjs`. Resolve the repo root with `fileURLToPath(new URL('..', import.meta.url))`. In one `PGlite` instance:
  1. `create role anon nologin; create role authenticated nologin; grant usage on schema public to anon, authenticated;`
  2. run `supabase/migrations/*.sql` sorted, skipping names that start with `.`, then `supabase/seed.sql`;
  3. run the files given as arguments, or every `supabase/tests/*.test.sql`;
  4. strip lines starting with `\` before each file; print `PASS <file>`, or `FAIL <file> - <message>` and exit 1.
- [ ] **Step 3:** Add `"test:db": "node scripts/test-db.mjs"`, and put `npm run test:db` in `check` after `npm test`.
- [ ] **Step 4:** Write a temporary `zz.sql` containing `do $$ begin assert false, 'boom'; end $$;` and run `npm run test:db -- zz.sql`. Expected: `FAIL ... boom`, exit 1. Delete it.
- [ ] **Step 5:** Run `npm run check`. Expected: `PASS` for `questline.test.sql` and `partner.test.sql`, exit 0.
- [ ] **Step 6:** Commit: `run SQL tests in memory`.

### Task 3: Instructions and ignore rules

**Files:** Create `CLAUDE.md`, `AGENTS.md`. Modify `.gitignore`, `README.md`.

**Interfaces:** Consumes the commands from Tasks 1 and 2.

- [ ] **Step 1:** Write `CLAUDE.md`:

```markdown
# SideQuest (QUESTLINE)

A festival game and crowd-steering demo on the NIBIRU site: React, Supabase, Vercel. Scope: docs/product-plan.md.

## Who owns what

| Owner | Folders |
| --- | --- |
| Alexa | src/, supabase/, map/, docs/, scripts/, public/, root config |
| David | app/ (fan app, not scaffolded yet), algorithms/ |
| Shared | nibiru-data/ |

One task edits one owner's folders. For a change in the other lane, write down what is needed and stop.

## Commands

| Command | Use |
| --- | --- |
| npm run check | Typecheck, lint, unit tests, SQL tests, build. Run before saying a change works |
| npm test | Unit tests (scripts/*.test.mjs) |
| npm run test:db | Migrations and SQL tests in memory |
| npm run dev | App on port 5173 |

.env.local may point at the live Supabase project. To try the app, set VITE_USE_MOCK=1
(macOS: VITE_USE_MOCK=1 npm run dev; PowerShell: $env:VITE_USE_MOCK=1; npm run dev).
A second dev server needs: npx vite --port 5199 --bypass-lock.

## Ask first

- Anything that writes to the live Supabase project: db:setup, db:update, db:reset.
- Deploying, pushing, opening a pull request.

## Git

Commit on a feature branch, never on main. Never push without asking.

## Rules that must hold

- The database enforces safety. The UI never offers a way around it.
- No quest to or from a stage, none to a place 80% full or more, one interrupt per band per 3 minutes.
- An emergency message overrides every screen.
- Partner offers reach only adults who opted in; partners see counts only.
- No names, emails or accounts.

## Editing the code

- The mock and the database hold the same rules twice: src/mock/tapRules.ts with supabase/migrations/0002, src/lib/partnerRules.ts and src/mock/partner.ts with 0005. Change both, with tests.
- Add a new migration; do not edit an existing one.
- Generated, do not hand-edit: src/data/, supabase/seed.sql, public/site-map.json, nibiru-map.html.
- Modules that Node tests import directly use type-only imports (src/lib/partnerRules.ts).
- Code cites docs/tap-contract.md by section number: append sections, do not renumber.

## Docs

docs/ files use "# QUESTLINE: <Subject>", a "**Last updated:**" line and numbered headings.
Design rules: docs/design.md. Tap and quest contract: docs/tap-contract.md.

## Specs and plans (superpowers)

Alexa: docs/superpowers/specs and docs/superpowers/plans. David: app/docs.
```

- [ ] **Step 2:** `AGENTS.md`: `Read [CLAUDE.md](CLAUDE.md) and follow it.`
- [ ] **Step 3:** Append `.worktrees/` and `.superpowers/` to `.gitignore`, each on its own line. Run `git check-ignore -v .worktrees/x .superpowers/x`. Expected: both paths listed.
- [ ] **Step 4:** In `README.md`, after the run commands, add: `Check a change with npm run check. Agent instructions: [CLAUDE.md](CLAUDE.md).`
- [ ] **Step 5:** Run every command named in `CLAUDE.md` except `dev`. Expected: each exits 0.
- [ ] **Step 6:** Commit: `add agent instructions`.

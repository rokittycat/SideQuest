# Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** An empty app with checks, agent instructions and deploy.

**Spec:** [../specs/01-foundation.md](../specs/01-foundation.md)

## Global Constraints

Spec sections 2 and 5 apply to every task.

## Review Focus

A failing test or SQL assertion makes `npm run check` exit non-zero; the app starts with no `.env.local`; a path with spaces works.

---

### Task 1: Scaffold

**Files:** `package.json`, `vite.config.ts`, `tsconfig*.json`, `.oxlintrc.json`, `index.html`, `src/{main,App}.tsx`, `src/index.css`, `src/pages/HomePage.tsx`, `.gitignore`, `.env.example`, `vercel.json`.

- [ ] Create the Vite React-TS project, add the packages and theme tokens (spec 2, 7). `.gitignore` includes `node_modules`, `dist`, `*.local`, `.env`, `.worktrees/`, `.superpowers/`.
- [ ] Run `npm run build`. Expected: exit 0.
- [ ] Commit.

### Task 2: One check command

**Files:** `package.json`, `scripts/test-db.mjs`, `src/rules/.gitkeep`.

**Interfaces:** Produces `npm test`, `npm run test:db [-- file.sql...]`, `npm run check`.

- [ ] Add Vitest (`"test": "vitest run --passWithNoTests"`).
- [ ] Write `scripts/test-db.mjs`: resolve the root with `fileURLToPath(new URL('..', import.meta.url))`; in one PGlite instance create roles `anon` and `authenticated` with `usage` on `public`; run `supabase/migrations/*.sql` sorted, skipping dot files, then `supabase/seed.sql` if present, then the given or all `supabase/tests/*.sql`; strip lines starting with `\`; print `PASS <file>` or `FAIL <file> - <message>` and exit 1.
- [ ] `"check": "tsc -b && oxlint src scripts && npm test && npm run test:db && vite build"`.
- [ ] Prove failure: `npm run test:db -- zz.sql` with `do $$ begin assert false, 'boom'; end $$;` exits 1; delete `zz.sql`.
- [ ] `npm run check` exits 0. Commit.

### Task 3: Agent instructions and docs

**Files:** `CLAUDE.md`, `AGENTS.md`, `README.md`.

- [ ] `CLAUDE.md`, under 60 lines: purpose, ownership table, commands, ask-first list, git rule, how to run on the mock (macOS and PowerShell), link to `docs/`. `AGENTS.md`: `Read [CLAUDE.md](CLAUDE.md) and follow it.`
- [ ] Run each command it names. Expected: exit 0. Commit.

### Task 4: Deploy script

**Files:** `scripts/deploy.mjs`, `package.json`.

**Interfaces:** `npm run deploy:check|deploy:setup|deploy:env|deploy:preview|deploy`.

- [ ] Wrap `npx vercel@latest`. Refuse to deploy without both `VITE_` variables unless `--mock`. Send variable values through stdin. After deploy, request `/tap` and `/site-map.json` and print the status.
- [ ] `npm run deploy:check -- --mock` passes. Do not deploy without asking. Commit.

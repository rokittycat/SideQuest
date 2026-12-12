# Venue Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** One command regenerates all venue files.

**Spec:** [../specs/02-venue-data.md](../specs/02-venue-data.md)

## Global Constraints

Spec sections 3 to 5 give exact values. `nibiru-data/` is read only.

## Review Focus

Apostrophes in names must not break SQL; an unknown zone id or missing headliner fails with its name; running twice gives byte-identical files; event times convert from Bucharest; removed source rows are deleted.

---

### Task 1: Projection and geometry

**Files:** `scripts/lib/geo.mjs`, `scripts/lib/geo.test.mjs`.

**Interfaces:** `project(lng, lat): [x, y]`, `simplify(points, eps)`, `pathOf(rings): string`.

- [ ] Tests: origin → `[0, 0]`; 0.001° north → `y ≈ -111.32`; a square keeps four corners; a collinear midpoint is dropped; a closed ring yields a path ending in `Z`.
- [ ] Run, watch fail, implement (Douglas-Peucker; split closed rings at the farthest vertex), pass, commit.

### Task 2: Generator

**Files:** `supabase/zones.config.json`, `scripts/generate-data.mjs`, `scripts/generate-data.test.mjs`, `package.json` (`db:generate`).

**Interfaces:** `generate({entities, events, locations, geometry, config}): {seedSql, zonesJson, scenarioJson, siteMapJson}`.

- [ ] Tests: 175 entities, 145 events, 11 zones; `start_clock === 1418`; a name with `'` is doubled in SQL; an unknown zone id throws with the id.
- [ ] Implement, pass, run `npm run db:generate` twice, `git diff` is empty the second time. Commit, including generated files.

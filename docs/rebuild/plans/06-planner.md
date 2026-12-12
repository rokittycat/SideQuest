# Quest Planner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A tested planner behind the `QuestPolicy` interface.

**Spec:** [../specs/06-planner.md](../specs/06-planner.md)

## Global Constraints

Python standard library only. The engine never reads simulator truth. All work in `algorithms/`, apart from the one wiring line in Task 5, which its owner approves.

## Review Focus

An empty queue hiding the join rate; all bars flagged at once; no destination with room; two quests into one destination; a quest closed by the database while the planner still counts it.

---

### Task 1: Walk graph
**Files:** `algorithms/prototypes/walkgraph.py`, `data/zone-walk.json`, test.
- [ ] Test: symmetric within 0.1 min, zero diagonal, no missing pair among the 11 zones. Read `nibiru-data/venue-geometry.geojson`. Commit.

### Task 2: Simulator and baseline
**Files:** `algorithms/sim/{profiles,sim,policy}.py`, tests.
**Interfaces:** `run(profile, policy, seed, stress=None) -> stats`; `policy.decide(obs, t, quests, profile) -> quests`; `objective(stats)`.
- [ ] Tests: same seed, same result; people are conserved; the database rules (cap, expiry, 80%) hold. Commit.

### Task 3: V2 policy and tuning
**Files:** `algorithms/sim/{policy,tune,holdout}.py`.
- [ ] Tests for flag hysteresis, the sizing formula (L 220, μ 10 to L 20, μ 8 with 3 min walk and h 2 gives about 64) and capacity guard. Tune, evaluate on held-out seeds, record results and caveats in `11-simulation-results.md`. Commit.

### Task 4: TypeScript port
**Files:** `algorithms/engine/{planner,profiles,tuned,parity.test}.ts`, `sim/export_fixtures.py`.
**Interfaces:** `plan(obs, openQuests, profile, memory, params): {flags, forecasts, peak, close, create}`; `newMemory()`; `pAccept`.
- [ ] Parity test replays recorded Python decisions; expect 0 mismatches over at least 300 steps. Type-check with `tsc`. Commit.

### Task 5: Adapter
**Files:** `algorithms/engine/adapter.ts`, test.
**Interfaces:** `createV2State(profile, params)`, `proposeV2(state, now, v2): {proposals, alerts, close}` with `life_s` on each proposal.
- [ ] Test on the mock: a full night has no density breach and closes finished quests. Wire it behind a setting. Commit.

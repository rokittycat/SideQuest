# Simulation and Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The demo night running across `/tap`, `/ops` and `/led`.

**Spec:** [../specs/04-screens.md](../specs/04-screens.md)

## Global Constraints

UI follows `docs/design.md`: colour tokens, one status scale, 44px targets, `night` text on bright fills.

## Review Focus

A 360px phone; a background host tab; an emergency while a card is open; `/site-map.json` failing to load; a broken panel on `/ops` must not stop the simulation or hide the kill switch.

---

### Task 1: Engine

**Files:** `src/engine/{simulate,rulePolicy}.ts` and tests.

**Interfaces:** `advance(state, dtSimMin, carry: {v:number}): void`; `propose(state, now): {proposals: Proposal[]; alerts: string[]; close: {quest_id, reason}[]}`; `Proposal = {from_zone, to_zone, reward_lei, title, body, copy, risk_tier, window_min, cap, alert, life_s?}`; `QuestPolicy = typeof propose`.

- [ ] Tests: hot wait is 4 at `t=0` and 22 at `t=10.2`; flag at forecast 17; no proposal with an open quest or in an emergency; chosen destination is the emptiest under 50%. Fail, implement spec 3 and 4, pass, commit.

### Task 2: Host loop

**Files:** `src/mock/simulation.ts`, host part of `src/backend/supabase.ts`.

- [ ] Test on the mock: a second tab id does not advance while the first is fresh, and does after 5 s; a full run at 1× yields one proposal, and after approval the quest closes "full".
- [ ] Supabase host: claim, adopt server state, re-adopt when `epoch` changes, send one `sim_write_state` per tick. Commit.

### Task 3: Map component

**Files:** `src/lib/mapFrame.ts`, `src/components/SiteMap.tsx`, tests.

**Interfaces:** `rotatePoint(p, deg)`, `frameAround(points, pad)`, `TAP_ROTATION = -100`; `<SiteMap state showSim showAudience ownBand highlightZones onZoneTap rotate labels />`.

- [ ] Tests: 90° turns (1,0) into (0,1); rotated zones put the main stage on top and are taller than wide. Implement; zones are keyboard buttons; routes animate unless reduced motion. Commit.

### Task 4: `/tap`

**Files:** `src/pages/TapPage.tsx`, `src/components/{QuestCard,HypeStars}.tsx`, `src/lib/{outbox,useNow}.ts`.

**Interfaces:** `useOutbox(online, send, onReply): {items, synced, submit}`; `backoffMs(attempts)`.

- [ ] Test `backoffMs` bounds and outbox ordering with `fake-indexeddb`. Implement spec 5. Commit.

### Task 5: `/ops`

**Files:** `src/pages/OpsPage.tsx`, `src/components/ops/{PasscodeGate,Header,ZoneTable,QuestPanels,ImpactCard,AlertFeed,KillSwitch,ErrorBoundary}.tsx`.

- [ ] Implement spec 6. Test that a panel that throws leaves the kill switch rendered. Commit.

### Task 6: `/led` and end to end

**Files:** `src/pages/LedPage.tsx`, `e2e/demo.spec.ts`.

- [ ] Implement spec 7.
- [ ] Browser test on the mock (`VITE_USE_MOCK=1`, 390×844 for `/tap`): join, wait for the proposal, approve, tap the hot bar, accept, tap the destination, see "Quest complete"; trigger the kill switch and see it on all three screens. No console errors. Commit.

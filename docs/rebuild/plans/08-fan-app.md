# Fan App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The fan app, cut after Task 3 if time is short.

**Spec:** [../specs/08-fan-app.md](../specs/08-fan-app.md) and the design it names (section numbers below are the design's).

## Global Constraints

Edit only `app/`. Its own instructions, tests and check command. Do not start until David approves the design.

## Review Focus

Offline for minutes then reconnecting; a stalled host clock; location outside the venue; reduced motion; a route when every path is crowded.

---

### Task 1: Design spike
- [ ] One clickable page per edition: map, place sheet, quest card, route, tab bar (5.2, 5.3). Stop for approval of the look.

### Task 2: NIBIRU spine
**Interfaces:** `betterOption(place, places, walk): place|null` ranked by `walk + 1.10·wait`, never packed or a stage; `status(place): 'free'|'busy'|'packed'|'closed'|'unknown'` using part 3 thresholds; `festivalClock(snapshot, now)`.
- [ ] Write those tests first. Then PWA shell, map, statuses, place sheet, simulated position, route, tap, quest, outbox, emergency (5.3, 5.6, 5.7).

### Task 3: Live crowd
- [ ] Fan-layer SQL (`presence_ping`, `heat`, `tap_mirror_add`, `drop_crowd`, `clear_demo_crowds`, `reset_fan_layer`) with PGlite tests; rotating ids every 15 minutes; heat and crowd lens (5.4, 5.5). Creating the project needs its owner.

### Task 4: People and music
- [ ] Lineup, follows, reminders with leave-time, simulated friends, regroup (5.3).

### Task 5: Beach, Please!
- [ ] Second skin, local scripted night, one local quest; no unverified set times.

### Task 6: On devices
- [ ] Test on the iPhone installed and in Safari, and on Android; rehearse the demo script (6).

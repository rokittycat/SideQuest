# Overwatch: the AI copilot for ops and partners

**Last updated:** 2026-12-13

Overwatch sits on `/ops` (top of the right column) and on `/partner` (top of the partner panel). It reads the
same numbers those screens show, says what it would do and why, and waits for a person to approve.
It is built so that the language model can be switched off, slow or wrong without the screen getting worse:
every decision and every number comes from deterministic code, and the model only writes sentences about them.

```mermaid
flowchart LR
  STATE["LiveState + partner campaigns<br/>(what /ops shows)"] --> SNAP["1 · Snapshot<br/>counts only"]
  SNAP --> ACT["2 · Actions<br/>from the quest engine + rules"]
  SNAP --> LLM
  ACT --> LLM["3 · Gemini writes words<br/>(briefing, answers)"]
  LLM --> CHECK{"checked?<br/>refs exist, numbers in facts,<br/>under 7 s"}
  CHECK -->|yes| UI["/ops panel"]
  CHECK -->|no| TPL["template briefing<br/>'Template briefing' (rejected)<br/>'Offline briefing' (no reply)"] --> UI
  ACT --> UI
  UI -->|Approve / Dismiss| OPS["4 · Existing ops calls<br/>opsApprove, opsCloseQuest, opsDecide"]
  OPS --> STATE
  OPS --> LOG["Decisions log"] --> MEASURE["Measured result<br/>vs the expectation"]
```

## What is deterministic and what is generated

| Part | Who makes it | Code |
| --- | --- | --- |
| Situation snapshot (queues, forecasts, density, sets, quests, partner campaigns, impact) | Deterministic, from LiveState | `src/overwatch/snapshot.ts` |
| Risk flags | Deterministic rules with fixed thresholds (below) | `snapshot.ts` `findRisks` |
| Which quest to run, and where to | **The existing quest engine** (`src/engine/`, run by the sim host). Overwatch never picks a destination | `src/engine/engine.ts`, `src/engine/v2/` |
| Expected effect and cost of each action | Deterministic, from the engine's own model | `src/overwatch/actions.ts` |
| Staff tasks (safety, extra till) | Deterministic rules; never executed by software | `actions.ts` |
| Approve / Dismiss | A person, calling the functions `/ops` already uses | `OverwatchPanel.tsx` |
| Measured result after a quest | Deterministic: arrivals and the queue's wait against the expectation stated at approval | `src/overwatch/log.ts` |
| Shift briefing, "why" lines, answers to "Ask Overwatch" | **Gemini**, from the snapshot and the action list only, then checked | `src/overwatch/briefing.ts` |
| Same, when Gemini is out | Deterministic template | `briefing.ts` `templateBriefing`, `templateAnswer` |
| Partner footprint, best hours, plan, stock | Deterministic, from tonight's crowd and the earlier evenings in `demo-data` | `src/overwatch/partnerPlan.ts` |
| Partner summary and offer text | Gemini, checked against the brief rules (40/140 characters) and the facts; template otherwise | `partnerPlan.ts` |

## The panel: reads in 5 seconds

Top to bottom: the briefing (at most 3 sentences and 45 words: what is happening, what to do, why, one number
each), the recommended card with Approve in view (its why, effect, cost and basis behind "Why, effect and
cost"; other actions behind "+N more"), one hold line for the most important bar ("+N more"), then collapsed:
the rules that fired, the decisions log (its header shows the latest measured result), Ask, "Grounded in these
numbers" and "Test the checks". While a quest waits for approval, the briefing's first sentence is always Overwatch's own approval line
("Approve the quest X → Y: up to N people move."), verbatim; Gemini writes only the rest, inside the same
45 words, with its numbers checked; the line is not counted against the 3 sentences, so Gemini has two after
it (a loose copy of the line in its reply is dropped). A rejected reply never appears in the panel body: a planted test reply gets
one muted line under "Test the checks", a real one is listed in "Grounded in these numbers", and both are dropped
on a reset or a new night. 90–99% reads "near capacity: 2,760 of 3,000 (92%)" (a warning), exactly full reads
"at capacity: 120 of 120 (100%)"; only above capacity is "over capacity" and a safety flag. The model's reply is checked for length as well; a longer one is rejected and
the template, which keeps the same limit, is shown.

The panel reads the night at most once a second: a follower `/ops` tab re-reads the shared state on every
write the director makes, several a second.

## 1. The snapshot

A pure function of the LiveState and the ops view of partner campaigns. It holds **counts only**: no wristband
ids, no profiles, no quest or offer ids (a test checks this). Partner counts under 50 stay hidden, as on the
rest of `/ops`. The panel shows the exact object sent to the model under "What Overwatch sees".

- **Queues:** wait now, the wait ahead and people waiting, per bar (wait × service rate, Little's Law). Under the v1 rule the wait ahead is a trend line (the wait now plus the last minute's rise, carried 10 minutes on, `crowd.ts`) and is called "trend". Under the v2 planner it is the planner's forecast peak (a queue model with the join rate estimated from the taps) and is called "forecast".
- **Density:** people against the place's set capacity (a headcount, not people per m²).
- **Sets:** the same story as the `/ops` header: the set at the headliner stage ended as the night starts (22:00), and the headliner (Smiley, 23:00) is next, with minutes to start or end. Places are named in English where the LED does (Ferris wheel).
- **Crowd quests:** sent, accepted, walked (tapped in at the destination), declined, cap.
- **Partner campaigns:** status, offered, accepted, visits, stock and stock left.
- **Impact:** people moved. The impact card's "queue min saved" is left out: it ignores walking time (audit-4 P1-7). Overwatch's own measured result replaces it.
- **Phones:** how many phones share their location (a count from `opsLocations`; Overwatch never sees a position).
- **Targeting:** per crowd quest, from `opsTargeting`: offered, held out, eligible, ranked out, why other fans near the source were excluded (counted, in words) and why the offered were picked (`reasonText` words, counted), and arrivals in each group with the lift in percentage points. Fixed rules pick who gets an offer, not the model; about 1 in 10 qualifying fans is held out as the comparison group.
- **Engine:** which picker runs (rule v1 or planner v2) and, under v2, the bars it is **holding** (flagged, no quest yet), with the planner's own reason when its alert gives one.
- **Definitions:** each snapshot carries one-line definitions of these figures, and the data source (the scripted demo night), so the model names them correctly.

### Risk rules

| Rule | Fires when | Level |
| --- | --- | --- |
| `density_safety` | a place is over capacity (more people than its set capacity) | Safety: staff task |
| `density_full` | any place at ≥ 80% (the density cap: quests stop sending people there); 90–99% reads "near capacity", 100% "at capacity" | Act |
| `queue_bottleneck` | the engine flags a bottleneck (10 minute trend ≥ 17 min) | Act |
| `queue_rising` | a bar's 10 minute trend is ≥ 4 min above its wait now | Act |
| `quiet` | the engine flags a stage or activation as quiet (< 30% full) | Info |
| `set_ending` | a set ends within 15 min | Info |

Only over capacity is a safety flag: a main stage at 92% is near capacity, not a matter for the safety officer.

## 2. Actions

Overwatch does not decide what quest to run. The quest engine proposes quests (the v2 planner by default, or the v1 rule with
`?engine=v1`); the partner rules launch partner offers by themselves once ops has approved a campaign.
Overwatch turns each pending decision into an action with a reason, an expected effect and a cost:

- **Approve quest** (the engine's proposal). Expected people: in the scripted night the simulated crowd follows a
  quest at a fixed 60 people a festival minute (`AGENTS_PER_SIM_MIN`) for the minutes left, up to the cap. The card
  says so ("a fixed rate, not a measured uptake"). Expected wait cut:
  0.03 min per person moved (`WAIT_CUT_PER_PERSON`, the number the simulation itself uses), never below the
  engine's 3 minute floor. Elsewhere: at most the people waiting, at 1 / service rate minutes each.
  Approve calls `opsApprove`, Dismiss calls `opsCloseQuest` (a rejection). An approved quest goes on the LED wall
  (`ledQuests`) and to phones near the bar, as before.
- **End quest** when its destination passes 70% (the quest closes by itself at 80%). Calls `opsCloseQuest`.
- **Approve partner campaign** (pending). Expected visits: the audience estimate × the share of offers that led to
  a visit on the earlier evenings (all demo campaigns). Cost: the partner's own stock. Calls `opsDecide`.
- **Flag for the safety officer** for a safety rule, and (v1 only) **another till** for a bottleneck with no quest
  drawing people away. The buttons only write the log: a person decides, software never acts on these.

Under the v2 planner a flagged bar with no quest is a deliberate hold (for example a come-back-later quest waits
until people would return to a short queue). Overwatch shows it as "Holding · <bar>" and leads the briefing with
it, quoting the planner's reason when its alert gives one.

During an emergency broadcast Overwatch proposes no quests.

## 3. The language model

`POST /api/overwatch` on the same origin. In production nginx adds the key and forwards to
`gemini-3.5-flash-lite` (`app/deploy/overwatch-nginx.md`); in development `vite.config.ts` does the same with
`GEMINI_API_KEY` from the environment. The key never reaches the browser.

The prompt passes the snapshot and the actions as JSON and tells the model to use only those facts, quote the
numbers, recommend only the actions given (by ref, `A1`, `A2` ...), treat safety as staff work, and answer
"I don't have that data." otherwise. The reply is structured JSON (a response schema). Then it is checked:

1. it has the expected shape;
2. every action ref it names exists in the list it was given;
3. every number in its text appears in the facts (rounding allowed; counts up to 3 and a few rule constants
   such as 10 minutes and 80% are allowed).

A reply that fails a check is listed, with the reasons, in "Grounded in these numbers" (never in the panel body), and **Test the checks (demo)** sends a planted
bad reply (an action that does not exist, a number in no fact) through the same checks, labelled as planted, so the
rejection can be seen on stage. **Grounded in these numbers** opens the exact JSON sent with every request.

A Gemini briefing is a snapshot and says so: "As of 22:15 ·" before its text and "Gemini · as of 22:15" on the
badge, so its numbers are not read as live next to the table. If a refresh fails, times out or is rate-limited,
the last good Gemini briefing stays, with its time, as long as it still fits the cards. Only when it no longer
fits (a new proposal, a decided card, a reset) does the live template take over, labelled "Template briefing".
"Offline briefing" means there has never been a good Gemini briefing this run and the call failed. "Updating…"
shows only while a call is in flight, and the client cuts the call at 8 s (the request itself at 7 s, including
a reply that stalls half-way). Hover the badge for the reason. If Gemini answered but the reply failed a check, the
same template carries "Template briefing" instead: Gemini is not offline. While a fresh call is on its way the
label is "Updating…". The template follows every
tick; a Gemini briefing carries "as of hh:mm". The briefing is asked for when the set of actions changes (at most
every 30 s), every 3 minutes, on Refresh, and again after 20 s if the last try failed. Never every tick.

## 4. Approval and the closed loop

Every Approve, Dismiss or Assign is logged: "22:20 Overwatch suggested … · approved by Ops 22:21". For an approved
quest the log holds the expectation stated at approval (people, wait cut, the forecast). From then on the panel
reports the measured result: people who arrived at the destination against the expected number, and the
queue's wait against the trend at approval (which was for 10 festival minutes later; before then the panel shows
it without a difference). It is final when the quest closes or the run ends, and the
final line is kept, prefixed "Simulated night" because tonight's crowd is simulated. The quest is credited only when
people arrived; with no arrivals the line says the quest did not cause any change. Under it, a **Targeting** line
gives the holdout comparison for that quest: offered and held out, arrivals in each group, the lift in points
(marked "small group" under 30 held out) and the top reasons the offered were picked.

The demo night loops by itself (`docs/demo-director.md`). Each entry carries the run it belongs to (`sim.night`):
the previous run's entries stay, greyed and labelled "Previous run", with their frozen results; older runs go.
A reset (`demo.reset` or `/admin` Reset) clears the log. Approving from a tab that is not the director goes over
RPC, so for a moment the quest still reads "proposed": the result waits for the new status. "Ask Overwatch" sees the log, so "how did the 22:20 quest do?" has an answer.

## 5. The partner side

On `/partner`, for the logged-in brand's stand:

- **Footprint:** fill and people at the stand now, the game places within 150 m, visits and offers on the
  earlier evenings, the share of offers that led to a visit, and the best hours.
- **Plan:** run it in the best hour, drawing from the busiest place a quest may send from within 5 minutes'
  walk, with about the visits an hour seen on earlier evenings. Cost: one reward per visit, from the partner's
  stock only when someone arrives. Stock: enough for two good hours, 50 to 1,000.
- **Offer draft:** English and Romanian, inside the 40/140 character limits. "Write with Overwatch" asks Gemini
  to improve it; the result must pass `validateBrief` and the number check, or the template draft stays.
- **Results, tonight against earlier evenings:** offered, arrivals and the visit rate tonight, next to the usual
  evening from the demo history. Counts under 50, and rates built on fewer than 50 offers, stay hidden.
  **Against fans held back:** the visit rate of offered fans next to that of the held-out fans, and the difference
  in points, once both groups have 50 fans; until then the card says so.
- **Approve and send to ops:** `partner.submit`, the same call as the form; ops then approves it on `/ops`, where
  Overwatch shows it as an action.

Not in the data, so not shown: dwell time (it needs a second tap when someone leaves).

## What Overwatch does not claim

From the algorithms audit (audit-4, P1-7, P1-9, P2-13):

- The engine's "confidence" decimal is how far a trend is over the threshold, not a probability. Overwatch never
  shows it; it says "X min over the 17 min bottleneck line".
- The 10 minute figure is a trend line. Overwatch calls it "trend", never "forecast".
- Offers are not personally targeted by an AI. The engine decides how many people, from which queue, to where;
  Targeting's fixed rules pick which eligible fans near the source get it (at the reader or phone nearby,
  interests, walking minutes; opted in, 18+ for partner items, never twice in 3 minutes) and hold about 1 in 10
  back for comparison. The model only reads the counts and is told not to say otherwise.
- Expected effects in the demo come from the scripted night's model, and the card names it. The measured result is
  what the log is for.
- The recommended actions read whatever quests the engine proposes, so they work the same with the rule (v1) or
  the planner (v2, the default). Every crowd quest waits for one person to approve it; nothing approves itself.
  Overwatch reads which engine runs the night from the shared state (the planner writes its hold reasons on the
  bars), not from its own tab's `?engine=`.

## Tests

`node --test scripts/overwatch.test.mjs`: the snapshot holds no ids, the risk rules, the actions and their
numbers, the reply checks (unknown refs, invented numbers, wrong shape), the fallback for 503, 429, timeout and
invalid replies, the offline answers, the measured result, the looping night and the reset, the targeting rows,
and the partner drafts against `validateBrief` for every partner.

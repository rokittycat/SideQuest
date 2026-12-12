# QUESTLINE: Crowd control and partner activations

**Last updated:** 2026-12-12

## 1. The idea

- A **partner activation** is a classic marketing campaign aimed at a live event: a brand offers a sample, merch or a challenge at its stand.
- **Crowd control** is a lever that redirects people from a crowded place to a nearby, less crowded one, using an activation as the reason to walk there.

So one move serves three people: the fan gets something to do, the partner gets visitors, and the organiser gets a shorter queue.

An activation can be **enabled or disabled**. It is disabled when the place is too crowded or the campaign has filled its limit.

## 2. In the build

Two kinds of quest carry this idea today.

| | Crowd quest | Partner quest |
| --- | --- | --- |
| Purpose | Shorten a queue | Bring matching fans to a brand stand |
| Destination | The emptiest quest-ready activation under 50% full | The partner's own stand, within a 5 min walk |
| Who can get it | Fans who tap at the crowded place | Adults who opted in and match the campaign |
| Ops approval | Every quest | Once per campaign |
| Starts and stops | Ops approves; it then expires | By itself, as crowding changes |

## 3. Crowd quests

1. **Trigger.** An entity's 10-minute wait forecast reaches 17 minutes. No quest is open for that entity and none was created in the last 60 s.
2. **Destination.** The emptiest activation that allows quests and is under 50% full. With none, ops gets a warning and no quest is made.
3. **Approval.** Ops has 2 minutes. Approval is refused if the destination is 80% full or more.
4. **Running.** The quest lasts 10 minutes, for up to 600 people. A fan taps at the crowded place, accepts, and taps at the destination within 5 minutes.
5. **Closing.** It closes when time runs out, the cap is reached, the destination hits 80%, ops ends it, or the kill switch is used.

## 4. Partner activations

### 4.1 Lifecycle

The partner submits a brief. It is **pending** until ops approves it, then **live**. The screens call a live campaign **active**. An active campaign is **promoted (active)** only while it is pushed to a screen (4.2); otherwise it is just active.

| Status | Meaning | Can it come back? |
| --- | --- | --- |
| Pending | Waiting for ops | |
| Active (`live`) | Approved and enabled | |
| Promoted (active) | Active, and on the LED wall and in the app right now (4.2) | Yes, at the next crowd peak |
| Paused | Switched off by the partner | Yes, the partner switches it on |
| Closed | Limit reached, or ended by ops | No |
| Rejected | Refused by ops | No |

The limit is the campaign's cap, **50 to 1000 completed visits**. Accepting does not use it up; arriving does.

### 4.2 When an active campaign is promoted

A **promotion** is one push to screens: a 10 minute slot on the LED wall and a one-time pop-up in the app. Crowd control starts it, and only while every condition holds:

| Condition | To switch on | To stay on |
| --- | --- | --- |
| Source is crowded (any one): fill | at least 80% | at least 70% |
| wait | at least 12 min | at least 10.5 min |
| forecast flag | bottleneck | bottleneck |
| Partner's stand | under 60% full | under 70% full |
| Other game entities within 150 m of the stand | all under 80% | all under 80% |
| Walk from source to stand | 5 min or less | 5 min or less |
| Emergency | none | none |

When a condition fails, the quest is switched off and unanswered cards expire. The campaign stays active.

After 10 minutes the campaign is active but not promoted, even if the place is still crowded (a fan who taps there can still be offered it). A new promotion starts only when the conditions drop and return after the slot has ended. The lower "stay on" thresholds stop it flickering.

### 4.3 Who is offered it

- Fans aged 18+ who switched on partner offers and match the campaign's interests and language.
- The offer arrives on a tap, ahead of any crowd quest, or as a pop-up to a fan who recently tapped nearby.
- A fan is offered each campaign only once.
- Partners see rounded counts only; anything under 50 is hidden.

## 5. Shared guardrails

| Guardrail | Rule |
| --- | --- |
| Interruptions | At most one per fan every 3 minutes, across both kinds |
| No-quest entities (stages) | Never send or receive people |
| Kill switch | Closes every quest and shows an emergency message; no new quests until cleared |
| Phone taps | More than 5 in 10 s are rejected |
| LED wall | Crowd quest first, plus one partner card rotating every 10 s |
| Enforcement | In Supabase mode the database applies the rules; the in-browser mock mirrors them |

## 6. Where the build differs from the idea

- **Crowd quests are not tied to a partner campaign.** They send people to a game activation, chosen by how empty it is, not by how close it is.
- **Partner quests match the idea more closely** (crowded source, nearby stand with room), but reach only opted-in adults.
- **Partner quests do not change the simulated crowd.** Queue relief and "minutes saved" come from crowd quests only.
- **Only the hot bar reacts** to crowd quests in the simulation.
- **Crowd numbers are scripted.** Taps are counted but do not change waits or fill.
- **Demo campaigns start already active.**

## 7. Code

| Part | File |
| --- | --- |
| Forecast and crowd quest choice | `src/engine/engine.ts` |
| Partner rules and thresholds | `src/lib/partnerRules.ts` |
| Database rules | `supabase/migrations/` |
| Browser mock | `src/mock/tapRules.ts`, `src/mock/partner.ts` |
| Ops screen | `src/pages/OpsPage.tsx`, `src/components/PartnerCampaigns.tsx` |

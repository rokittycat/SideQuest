# SideQuest: Crowd control and partner activations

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
| Destination | A nearby bar or activation with room | The partner's own stand, within a 5 min walk |
| Who can get it | Fans who tap at the crowded place | Adults who opted in and match the campaign |
| Ops approval | Every quest | Once per campaign |
| Starts and stops | Ops approves; it then expires | By itself, as crowding changes |

## 3. Crowd quests

These steps are the v2 planner (`src/engine/v2`), which decides once per simulated minute. It is the default engine in SideQuest Ops; opening `/ops` with `?engine=v1` runs the older rule picker (v1, `src/engine/engine.ts`) instead, for comparison.

1. **Trigger.** A bar's forecast wait in the next 10 minutes reaches about 9.5 minutes. It clears below about 4.5.
2. **Destination.** Another bar that is not flagged, or an activation so fans come back when the queue is shorter. It picks the one that saves the most waiting.
3. **Approval.** Up to 214 people starts by itself. More needs ops within 2 minutes. The server refuses a destination that is 80% full or more.
4. **Running.** A short quest, a few simulated minutes, sized to the people that need to move. A fan taps at the crowded place, accepts, and taps at the destination within the window.
5. **Closing.** When time runs out, the cap is reached, the destination fills, the queue clears, a better destination appears, ops ends it, or the kill switch is used.

**The activation partner's view.** The free item on a crowd quest to an activation (Aryo Gaming, Hype Play, Energy Games Roller Rink) is funded by that partner. They log in to `/partner` (the "Activations" group) and see that night's crowd quests to their place: people moved (counted as on the `/ops` impact card: fans with the app plus the simulated crowd), how many have the app, items given on arrival, and the cost (items × the planner's value of the item, in lei). Counts only, never who. Code: `funderResults` in `src/lib/impact.ts`, `FUNDERS` in `src/lib/partners.ts`. It reads the live state, as `/led` does; the cost needs the planner's `reward_lei`, which the mock keeps on the quest.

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
- **Demo fans tap for real.** While a run is on, `/admin` sends a `tap()` for a demo fan at the place each promoted campaign draws from. About half accept and then tap the stand; there is no declining, an unwanted offer just runs out. A run keeps three seed campaigns on: KAF sample, Enterprise challenge and Burgr Factory merch.
- **A run is 30 festival minutes**: 1 real minute at 1×, 6 seconds at 10×. It then stops; Reset to run again.
- **Crowd numbers come from simulated taps.** `/admin` runs the scripted night and sends a tap batch per place (1 tap = 5 people); `/ops` works out fill, wait and forecast from the latest batch. Phone taps are counted but do not change waits or fill.
- **Demo campaigns start already active.**

## 7. Code

| Part | File |
| --- | --- |
| Crowd simulation (`/admin`) | `src/engine/engine.ts` |
| Taps to crowd numbers (`/ops`) | `src/engine/crowd.ts` |
| Forecast and crowd quest choice | `src/engine/v2/` |
| Partner rules and thresholds | `src/lib/partnerRules.ts` |
| Database rules | `supabase/migrations/` |
| Browser mock | `src/mock/tapRules.ts`, `src/mock/partner.ts` |
| Ops screen | `src/pages/OpsPage.tsx`, `src/components/PartnerCampaigns.tsx` |

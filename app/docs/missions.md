# Missions (the fan app's quests)

A partner, such as a bar, a food stand or a sponsor booth, offers something real for walking somewhere quieter. That is how the festival steers the crowd: the offer reaches people standing in a packed queue, and it sends them to a place with room. The fan sees it as a mission.

## Where offers come from

Offers come from Alexa's backend, unchanged. The app adds no tables and no fields.

- The server offers a mission when the fan taps their wristband at a crowded place. Accepting needs that offer.
- A **partner mission** comes first when the fan's profile allows one: an adult (`18+`) who switched partner offers on, set through the "Link your wristband" sheet. Otherwise the fan may get a **crowd mission**, which has no item.
- Rewards are her types: free sample, merch, ride pass or fast lane. There are no points, lei or hype counters.

## The flow

1. **Offer card.** A compact card over the map, never a full-screen pop-up. It shows:
   - the partner and the reward;
   - one line on why: the partner's own words, or "It's quieter at X right now" for a crowd mission;
   - the numbers: the queue where you are, the queue at the mission place (the model's waits, labelled simulated elsewhere), and the walk from your dot;
   - two one-tap answers: **Not now** and **Start mission**.
2. **Start mission.** Directions start straight away. The capsule under the top bar shows where you're going and the time left.
- **Reading time (Local demo):** while an offer card is open, the festival clock waits (`offerHold.ts`), because the mock closes a partner launch, and expires the shown offer, as soon as the crowd at the source moves. Anywhere an offer still closes early (Live too), the card ends at once with "This offer ended: the queue cleared."
3. **Arrival.** Within 25 m of the destination, the mission checks in by itself: the app sends the wristband tap. If the place is full, you tap again when there's room. The check reads a yes/no "arrived" value from the position store (`usePositionValue`), so a walk re-renders nothing per frame.
4. **Mission passed.** A short banner across the screen, then the **reward screen**: "Show this screen at {place}", with a ticking clock so staff can see it isn't a screenshot. When the walk really saved time, it says "You saved about N min", computed as the queue where you were, minus the queue there, minus the walk. Otherwise it says nothing about time.
5. **Missions tab.** It has three sections:
   - **Active**: at most one mission;
   - **Available**: an offer that didn't pop up, with the same two buttons;
   - **Done**: newest first, with the reward and the minutes saved.

## Rules against annoyance (`src/quests/missions.ts`)

- **At most one pop-up card every 3 minutes** (every 30 s in the Local demo, where the clock runs fast). Other offers wait quietly in the Missions tab.
- **No pop-ups while you're on your way**: walking, or with directions open to a place other than the one the offer came from.
- **"Not now"** declines the offer and hides that partner for 20 minutes. That partner's next offer in that time is declined for you, with nothing shown.
- **Completion is automatic** on arrival. The app never asks you to confirm what it already knows.
- **Offline:** accepting retries until the card expires, and the arrival tap waits in the outbox and syncs later.

## Demo: "Try a mission"

`startDemoMission(quest, ed)` (`src/quests/demoMission.ts`) works in Local mode only, and is used by the Demo panel and the first-run sheet. Steps:

1. It runs the sim at 10× until a partner mission is live at a queue of 10 min or more, preferring Ursus Beer Station. After 45 s it takes the best there is.
2. It puts your dot there and taps your wristband.
3. It sets the speed back to 1×.

## Tests

- `missions.test.ts`: the pop-up gap, busy, "Not now", arrival, and the Done list.
- `useQuestFlow.test.tsx`: the same rules through the hook, against a mocked backend.
- `questFlow.test.ts`: the estimate travels from accept to completion, and the minutes saved are reported only when positive.
- `demoMission.test.ts`: runs against the vendored mock.

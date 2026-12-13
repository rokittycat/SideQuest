# Demo script

The presenter view [`/demo/`](https://sidequest.davidpetrea.ro/demo/) shows the fan app, the ops room and a bar screen side by side, with the script on the left and a Start night / Pace / Hold / Skip to next quest / Reset bar on top. It needs a laptop screen of 1280 × 720 or larger. The step text below is the text on `/demo/` (`app/public/demo/index.html`); if the two ever differ, the page wins.

## Before you go on

- Open `/demo/` on its own. Close other heavy tabs and apps: with six or more heavy tabs, commands can arrive late.
- Press **Reset**. The night restarts from 22:00 and the fan app goes back to onboarding.
- Leave Pace at **0.5×**. The script's timing fits a 60-minute night at that pace.
- Open two more tabs before you start: `/partner`, logged in as Aryo Gaming (under Activations), and `/engine/`. The script switches to them at Proof and at "Honest and real".

## 5-minute version (the `/demo/` script)

| Time | Step | Say | Do |
| --- | --- | --- | --- |
| 0:00–0:20 | The problem | "Here's the moment SideQuest is built for: a set has just ended, thousands of people want the same bar, and the phone network is going down." | Press Start night (after Reset it is already running from 22:00). The set ends at 22:00, as the ops header shows. |
| 0:20–0:45 | A fan joins | "A fan links their wristband and the festival becomes a game: quests on the real map, with real rewards from partners: a free session, merch, Fast Lane on the partner's own ride. Wristband credit and secret sets come next. Perks and location are separate switches, off until the fan turns them on." | On the phone: Tap wristband (a click here), pick 18+, turn on Partner perks and Share my location (both start off), then Save, I'll explore. (Not Try your first quest: that one is for the fan app on its own, and it holds the night.) Then put the fan in the queue: open Ursus Remix on the phone's map, press Move me here and close the sheet. Point at the phone's dot on Ops (Phones layer). |
| 0:45–1:45 | Ops sees it coming | "It's 22:02. No queue yet, but it already sees the Ursus bars heading for a long wait, because it reads the line-up and the taps. It holds on purpose: anyone sent away now would come back to a longer queue. And Cartofisserie is over capacity: that goes to the safety officer, never to a quest." | Press Hold while you read the Overwatch briefing and point at the hold. Point at the SAFETY card (Flag for the safety officer); don't press it. If it names another place, say that place. Then Release hold and press Skip to next quest: it stops at the proposal, around 22:15. |
|  |  | "Now the queue is building, so it acts: a quest to Aryo Gaming, sized to keep Aryo under 80% full, and Aryo pays for the reward. Overwatch explains it from the engine's numbers. A person approves. Watch the phone." | Approve, then point at the phone and wait for the quest card (about 1 s). Then press Hold. The clock stops, but taps, offers and the quest keep working; release it at Proof. No tap is needed: the shared location puts the fan in the queue. If the card names another destination (once Hype Play), say that name; if its source isn't Ursus Remix, open that bar on the phone and press Move me here before you approve. |
| 1:45–2:10 | The bar screens | "Once approved, the bar screens show the quest with the spots left and a countdown, in English and Romanian. It is capped, so a screen can't send the whole crowd." | Point at the spots-left counter and the countdown. |
| 2:10–3:20 | One fan | "It reached only the right fans: near that queue, 18+, perks on, nothing offered recently." Then: "This is the game part: the real festival site in 3D, quests on the map, a route to follow and a timer. Arrive and it's Quest complete, with a real reward from a partner." Then: "It works offline. The tap waits on the phone and syncs when the signal comes back." | Start the quest, tap 3D (top right on the phone) for about 3 s while you say the game line, then back to 2D. Before you move: tap the Demo night chip at the top of the phone and switch Offline on. Then press Move me here at the destination: the phone says “Checked in on your phone” and the chip reads “Offline · 1 to sync”. Switch Offline off in the same panel, and say it out loud: “Quest complete.” (Arrival checks in by itself, so Offline must be on before Move me here.) Leave the Quest complete card open while you talk; it keeps the night on hold. |
| 3:20–4:00 | Proof | "Every arrival is a wristband tap at the stand. Ops sees people moved and queue minutes saved. And Aryo Gaming, who paid for the free sessions, sees its own numbers: arrivals, rewards given, cost. Counts only, never names." | Press Done, then Release hold if the button says so. The simulated crowd takes the quest too, and the quest impact card fills. Switch to the /partner tab (opened before you start, logged in as Aryo Gaming under Activations, or the partner on your card) for 10 s, then back. About 25 festival minutes are left, which covers the rest of the script. |
| 4:00–4:40 | Honest and real | "Does it work? On 100 simulated nights it never saw, it cut time queueing at bars by about 13%, against under 10% for a simple rule. It has an 80% guard: 0 of 2,400 simulated nights put anyone in a full area. That's simulation, not field data, and the gain depends on partner rewards, which is exactly what the pilot measures. And it needs no new wristbands: EPS for the ticket link, the BT cashless taps for queue speed, plus a reader at each bar queue in the pilot." | Show the `/engine/` tab (opened before you start) while you say the numbers. For Q&A: peak waits don't drop; information alone saves about 2% (2.1% at NIBIRU). |
| 4:40–5:00 | The ask | "Brands fund the rewards and pay per verified arrival, a tap at their stand, which today's footfall estimates can't give them. The festival gets shorter queues and the ops room. A pilot on one NIBIRU night in 2027: the EPS band links, an export of the cashless taps, two bar screens and one seat in the ops room. You get verified arrivals per partner and queue minutes saved." |  |

**Things that trip people up**

- **Put the fan in the queue before Approve.** With location shared, Move me here at the source bar is enough; no tap is needed. If the card's source isn't Ursus Remix, move the fan to that bar before you approve.
- **The destination may differ** (once it was Hype Play instead of Aryo Gaming). Say the name on the card.
- **Offline must go on before Move me here** at the destination, because arriving checks in by itself.
- **The quest may fill its cap** and close as full before Proof. The impact card still counts it.

## 8-minute version

Run the 5-minute script to 4:00 (the end of Proof), then add these before "Honest and real" and "The ask":

| Time | Step | Say | Do |
| --- | --- | --- | --- |
| 4:00–5:00 | Overwatch, grounded | "Overwatch is a copilot, not the decision maker. It only uses numbers the engine computed: here they are. When the model says something that isn't in them, the reply is thrown away and a plain template is used instead." | Press Hold. Open "Grounded in these numbers". Click "Test the checks (demo)": a planted reply with an invented number is rejected. Point at "Flag for the safety officer" if a place is over capacity. |
| 5:00–6:00 | The partner side, longer | "This is what a brand partner sees for its own campaign: the brief, the crowd near their stand, and arrivals verified by a tap, compared with fans who were held back. Counts only, never names. Below 50 fans per group it says so instead of a lift." | In the `/partner` tab, log out and log in as a brand, for example Burgr Factory. (Aryo Gaming was already shown at Proof.) |
| 6:00–6:40 | The fan app beyond the quest | "For the fan it's just the festival app: a live map with quiet and busy places, search, walking routes, and it works offline." | On the phone: the Map tab, a route to a stage. |
| 6:40–7:20 | Honest and real | The 4:00–4:40 lines from the 5-minute script, plus: "If set times slip by 5 minutes, the gain shrinks." | |
| 7:20–8:00 | The ask | As in the 5-minute script. | |

## Likely questions, with honest answers

The six hardest questions an independent judge review expects, with the answers we give.

1. **"You beat a simple rule by 3 points, in a simulator you built that shares structure with your planner. Why believe it?"**
   We don't ask you to. The results are held-out simulated nights, with their limits published at `/engine/` and in [algorithms/RANGES.md](../algorithms/RANGES.md). The pilot's holdout is how we prove it on a real night. What's real today is the loop you just saw run.
2. **"Where's the AI? Isn't this rules plus a Gemini wrapper?"**
   The decisions come from a forecasting and optimisation engine that re-plans every minute. Gemini only explains it, and any reply with a number the engine didn't compute is thrown out (we can show the check). It learns nothing from festival data yet; the pilot is what gives it real nights to learn from. See [algorithms/WHAT-IS-AI.md](../algorithms/WHAT-IS-AI.md).
3. **"You don't control EPS or the cashless system, and iPhones can't read the band. Where does the data come from?"**
   Fans link through their ticket account, not by reading the band, and the taps come from readers the festival already runs: EPS at the gates, BT cashless at the bars. Our pilot ask is an export of those taps, not new hardware.
4. **"When the network really dies, how long can taps wait?"**
   Taps kept on a phone or reader are accepted up to 12 hours late, and a late tap still completes a quest the fan accepted in time. A replayed old tap can never trigger a new quest.
5. **"Who pays, and why would a brand pay instead of just sampling at its stand?"** *(To confirm: the team hasn't settled this business model yet.)*
   Brands fund the reward and pay per verified arrival, a wristband tap at their stand, which no footfall estimate gives them today. The festival gets shorter queues. Pricing isn't validated; the pilot gives the first cost-per-arrival numbers.
6. **"You're sending people away from my bar, and that's my revenue and my beer sponsor."**
   It's a time-shift: fans come back when the queue is short, so the bar sells the same drinks with less waiting. It never sends people from a sponsor's place to a competitor in the same category (sponsor categories are built in `src/lib/sponsors.ts`).

**Spare, if time allows: "What stops everyone going to the quest place?"** Every quest is capped so the destination stays under 80% full, the bar screen shows the spots left, and the emergency message overrides every screen.

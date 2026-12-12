# QUESTLINE: persona briefs

Dec 12, 2026 · @Alexa

Five people use QUESTLINE. In the hackathon demo the audience plays the Fan and the presenter plays the Ops lead; the other three are shown through the impact card and the pitch. Source: the [plan doc](https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn); details marked (assumption) need checking with the organizers.

## 1. Fan (solo)

A festival-goer on the Beach, Please! or NIBIRU site, mostly Gen Z, including minors aged 14–17 at some NIBIRU events.

- **Job:** "Don't waste my night in queues; give me stories to post."
- **Pain:** long bar, toilet and gate queues; missed sets; weak or dead phone signal at peak.
- **What they get:** live wait times, timed side quests with real rewards (drink credit, Fast Lane, secret sets), an auto-logged recap of the artists they saw, and a GTA-style Hype level.
- **How they use it:** the wristband is the controller; every tap at a reader can show their active quest. The phone adds a richer view but is never required to earn or claim anything.
- **In the demo:** scans the QR code, gets an anonymous virtual band, taps zones on the map, is interrupted by a quest, accepts it, taps the destination and sees "Quest complete".
- **Success signal:** less time queuing; recap shared.
- **Limits:** no alcohol rewards for under-18s; quests last 5–20 minutes; nothing rewards rushing or the front-of-stage pit; personal features are opt-in.

## 2. Squad (2–6 friends)

A group that wants to stay together and compete.

- **Job:** "Keep us together and give us something to compete on."
- **Pain:** losing each other in a crowd; nothing to do together between sets.
- **What they get:** squads formed by tapping each band in turn at one reader; shared challenges ("all 4 tap at the Promenade totem within 5 minutes"); a leaderboard; an opt-in, time-boxed squad mode on the phone for regroup pings.
- **In the demo:** stretch goal only: two phones tapping the same zone within a minute form a squad.
- **Success signal:** squad quests completed; time to regroup.
- **Limits:** squad location sharing is explicit opt-in and limited to festival hours; phone-to-phone messaging is for regroup pings only, never for rewards or safety.

## 3. Ops lead / crowd manager

The person in the control room who owns crowd flow and safety.

- **Job:** "Tell me where it's about to go wrong, and give me a safe lever."
- **Pain:** queues and surges are seen late; the only lever is sending stewards; medical calls run into the hundreds a day at this festival.
- **What they get:** a heatmap of waits and density; early flags ("bottleneck forming", "quiet stage", "exit surge") with a confidence score; quest proposals to approve; a kill switch.
- **How they use it:** low-risk actions run automatically; medium-risk ones (a quest moving more than 500 people) need one click and expire after 2 minutes; anything near a zone above 80% density is blocked and only raises an alert.
- **In the demo:** the presenter approves the quest on `/ops` and watches audience dots move.
- **Success signal:** lower peak queue length; faster time-to-clear; zero density breaches.
- **Limits:** safety guardrails are hard-coded, not learned; emergency messages override every quest on every screen.

## 4. Activation / partner team

Teams running existing brand activations, rides, courts, the gaming zone, the comedy club and similar on site.

- **Job:** "Get people to my activation when it has room, and show me it worked."
- **Pain:** uneven footfall (empty at some hours, overloaded at others); no hard proof of impact.
- **What they get:** quests that route people to their activation when it has spare capacity; live footfall (taps per 10 minutes against the usual level); quest results with lift against a holdout group; busy and empty hours for staffing and show planning.
- **In the demo:** the activation impact card: people moved, forecast vs actual.
- **Success signal:** footfall lift vs holdout; quest completions.
- **Limits:** aggregates only, never a list of band IDs; no partner-targeted quests for minors; quests point at what already exists; no monetization is designed (flagged only as a potential concept).

## 5. Artist / stage manager

The stage team and artists on early and secret sets.

- **Job:** "Fill my early set and reward the people who came."
- **Pain:** thin crowds at early slots; no way to reward the fans who showed up.
- **What they get:** a stage panel with live crowd fill; "be there for the opener" quests; a secret-set unlock that only bands finishing a quest chain can open.
- **In the demo:** the secret set is a scripted moment, not a live feature.
- **Success signal:** crowd fill in the first 15 minutes of a set.
- **Limits:** a secret set must not create a new crush point at its gate; caps and ops approval apply.

## Open questions to test with real users (assumption)

- Do fans accept a quest when interrupted at a bar queue, and what reward size moves them?
- Will the ops team trust an automatic proposal, and what approval time is workable at peak?
- Which activations want to be in the first pilot, and what proof would convince their teams?

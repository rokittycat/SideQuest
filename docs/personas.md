# QUESTLINE: persona briefs (as of 2026-12-12)
 
Source: the plan doc (https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn), section "Users and jobs-to-be-done". Details marked (assumption) are not from the plan and need checking with the organizers.
 
Five users touch the system. In the hackathon demo, the audience plays the Fan, the presenter plays the Ops lead, and the other three are shown through the impact card and the pitch.
 
## 1. Fan (solo)
 
- **Who:** a festival-goer on the Beach, Please! / NIBIRU site, mostly Gen Z, including minors aged 14-17 at some NIBIRU events.
- **Job:** "Don't waste my night in queues; give me stories to post."
- **Pain:** long bar, toilet and gate queues; missing sets; weak or dead phone signal at peak.
- **What QUESTLINE gives them:** live wait times, timed side quests with real rewards (activation credit, Fast Lane, secret sets), an auto-logged recap of the artists they saw, and a Hype level (GTA-style stars).
- **How they use it:** the wristband is the controller. Every tap at a reader can show their active quest. The phone adds a richer view but is never required to earn or claim anything.
- **In the demo:** scans the QR code, gets an anonymous virtual band, taps zones on the map, gets interrupted by a quest, accepts it, taps the destination and sees "Quest complete".
- **Success signal:** less time queuing; recap shared.
- **Limits:** no alcohol rewards for under-18s; quests are 5-20 minutes; never rewards rushing or the front-of-stage pit; opt-in for personal features.
 
## 2. Squad (2-6 friends)
 
- **Who:** a group that wants to stay together and compete.
- **Job:** "Keep us together and give us something to compete on."
- **Pain:** losing each other in a crowd; nothing to do together between sets.
- **What QUESTLINE gives them:** squads formed by tapping each band in turn at one reader; shared challenges ("all 4 tap at the Promenade totem within 5 minutes"); a leaderboard; time-boxed squad mode on the phone (opt-in) for regroup pings.
- **In the demo:** stretch goal only (two phones tapping the same zone within a minute form a squad).
- **Success signal:** squad quests completed; time to regroup.
- **Limits:** squad location sharing is explicit opt-in and limited to festival hours; phone-to-phone messaging is only for regroup pings, never for rewards or safety.
 
## 3. Ops lead / crowd manager
 
- **Who:** the person in the control room who owns crowd flow and safety.
- **Job:** "Tell me where it's about to go wrong, and give me a safe lever."
- **Pain:** queues and surges are seen late; the only lever is sending stewards; medical calls run into the hundreds a day at this festival.
- **What QUESTLINE gives them:** a heatmap of waits and density, early flags ("bottleneck forming", "quiet stage", "exit surge") with a confidence score, quest proposals they can approve, and a kill switch.
- **How they use it:** low-risk actions (a quest for fewer than 50 people) run automatically; medium-risk (50 people or more) need one click and expire after 2 minutes; anything near a zone above 80% density is blocked and only raises an alert.
- **In the demo:** small quests start on their own; the presenter approves the larger ones on `/ops` and watches audience dots move. The `/ops` header switches between the NIBIRU night and Beach, Please! 2026.
- **Success signal:** lower peak queue length; faster time-to-clear; zero density breaches. (In the simulator, quests shorten the tail of a set-end queue, not its peak: `algorithms/11-simulation-results.md`.)
- **Limits:** safety guardrails are hard-coded, not learned; emergency messages override every quest on every screen.
 
## 4. Activation / partner team
 
- **Who:** teams running existing brand activations, rides, courts, the gaming zone, comedy club and similar on site.
- **Job:** "Get people to my activation when it has room, and show me it worked."
- **Pain:** uneven footfall (empty at some hours, overloaded at others); no hard proof of impact.
- **What QUESTLINE gives them:** quests that route people to their activation when it has spare capacity; live footfall (taps per 10 minutes vs. the usual level); quest results with lift against a holdout group; busy and empty hours for staff and show planning.
- **In the demo:** the impact card (people moved, queue minutes saved, busiest bar wait vs the same night without quests; with the scripted v1 night, Aryo Gaming's impact vs the scripted curve).
- **Success signal:** footfall lift vs holdout; quest completions.
- **Limits:** aggregates only, never a list of band IDs; no partner-targeted quests for minors; no new programming, quests point at what already exists; no monetization is designed (flagged only as a potential concept).
 
## 5. Artist / stage manager
 
- **Who:** the stage team and artists on early and secret sets.
- **Job:** "Fill my early set and reward the people who came."
- **Pain:** thin crowds at early slots; no way to reward the fans who showed up.
- **What QUESTLINE gives them:** a stage panel with live crowd fill, "be there for the opener" quests, and a secret-set unlock that only bands finishing a quest chain can open.
- **In the demo:** the secret set is a scripted moment, not a live feature.
- **Success signal:** crowd fill in the first 15 minutes of a set.
- **Limits:** a secret set must not create a new crush point at its gate (caps and ops approval apply).
 
## Open questions to validate with real users (assumption)
 
- Do fans actually accept a quest when interrupted at a bar queue? What reward size moves them?
- Will the ops team trust an automatic proposal, and what approval time feels workable at peak?
- Which activations want to be in the first pilot, and what proof would convince their teams?
 
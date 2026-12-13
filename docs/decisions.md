# Design decisions

The key choices behind SideQuest, one short entry each: the decision, why, what we rejected, and what it costs us. For how the parts fit together, see [how-it-works.md](how-it-works.md).

## 1. Offers go to one person at a time, never a mass push

- **Decision.** The engine decides how many fans a quest may reach. Targeting then decides which fans, one by one: near the source queue (a tap there in the last 5 minutes, or a shared phone position within 40 m), opted in, 18+ for partner items, ranked by interest fit, most to gain, a short walk and fewest offers tonight. One offer per quest, and a 3-minute cooldown.
- **Why.** A push to everyone moves too many people at once and just moves the queue. It also trains fans to ignore the app. A sized, targeted offer moves the number the planner asked for.
- **Rejected.** Broadcast push to all fans; a fixed "first N to tap" rule.
- **Trade-off.** It only reaches fans the system can place near the queue. Fans with no recent tap and no shared location don't get offers. See [targeting.md](targeting.md).

## 2. A person approves every crowd quest

- **Decision.** The planner proposes; the ops room approves or dismisses. There is no auto-approve. A proposal shown on screen doesn't change while the operator reads it, and an alert fires once per quest, not every minute.
- **Why.** Festival ops teams answer for crowd safety. They need to trust the tool before they act on it, and a nudge that moves hundreds of people should have a name on it.
- **Rejected.** Fully automatic quests.
- **Trade-off.** A slow operator delays the quest. The planner sizes quests a few minutes ahead to leave time for that.

## 3. An approved crowd quest outranks partner campaigns at its source

- **Decision.** At a reader that is the source of an approved crowd quest, the crowd quest is offered first, before any partner campaign, even a partner card already waiting for that fan. When ops approves, the quest goes out per person straight away.
- **Why.** Ops approved it to move that queue. A partner ad shouldn't use up the fan's cooldown and block the quest that relieves the queue.
- **Rejected.** First come, first served between campaigns and quests.
- **Trade-off.** Partner campaigns at a hot bar get fewer impressions while a quest is open there.

## 4. A 10% holdout, on partner campaigns only

- **Decision.** About 10% of eligible fans are held back at random from each partner campaign, logged at decision time. Crowd quests that ops approves go to everyone picked.
- **Why.** Partners fund the rewards and want to know what their quest caused, so they need lift against a control group, not raw counts. A crowd quest is a safety and comfort action: holding fans back from it would make a queue worse on purpose.
- **Rejected.** No holdout (counts only); a holdout on crowd quests too.
- **Trade-off.** Crowd quests are measured against the engine's forecast, which is an estimate, not a controlled comparison. Partners see counts only, and nothing for groups under 50.

## 5. The LED quest is capped

- **Decision.** The bar screens show the approved quest with the spots left and a countdown, in English and Romanian. The cap is sized so the destination stays under 80% of its capacity. Alcohol is never shown on the LED.
- **Why.** A screen reaches everyone in sight, so without a cap it could send the whole crowd and create a new queue, or a safety problem, at the destination.
- **Rejected.** An uncapped "go to X" message.
- **Trade-off.** When the cap fills, the quest closes as full and later walk-ups miss it.

## 6. Taps work offline first

- **Decision.** Wristband readers store taps and forward them when they have a connection. The fan app saves every action to an IndexedDB outbox first and replays it in order. The server dedupes on the event id. A tap kept offline is accepted up to 12 hours late, with its capture time worked out from the sender's clock when it was sent.
- **Why.** Signal drops exactly when the crowd peaks, which is the moment SideQuest is for.
- **Rejected.** Online-only taps; trusting the time the tap arrived at the server; a short window (an earlier version rejected taps more than 10 minutes old, which broke the offline promise).
- **Trade-off.** Late taps arrive after the decision they would have informed. A late tap can complete a quest the fan accepted in time, but it never starts a new quest and never counts as "near the queue now", so an old tap replayed can't trigger anything.

## 7. Overwatch: Gemini for the words, code for the facts

- **Decision.** Overwatch builds a snapshot of the engine's numbers (counts only, no names) and asks Gemini for a briefing of at most 45 words. The call goes through a server proxy at `/api/overwatch`; the key stays on the server, and the proxy is rate-limited. A reply that cites a number not in the snapshot, or names an unknown action, is thrown away and a deterministic template is shown instead, labelled "Template briefing" (or "Offline briefing" when the call failed). When a quest waits for approval, code writes the first sentence ("Approve the quest X → Y: up to N people move."), so the briefing can't contradict the card.
- **Why.** The judges and the ops team need AI they can trust on a real night. The model is good at plain words, not at being the source of truth. The demo has to work every time, including with no network.
- **Rejected.** A free-form chatbot; Gemini choosing the actions; calling Gemini from the browser with the key in the page.
- **Trade-off.** The briefing is shorter and plainer than a free model reply. Where many people share one connection, some briefings will be the template. The numbers are the same either way. See [overwatch.md](overwatch.md).

## 8. The tuned planner by default, the simple rule kept for comparison

- **Decision.** `/ops` runs the tuned planner (model-predictive control that re-plans every minute and reads the line-up). The simple rule our app used first (when a bar's 10-minute forecast passes 17 minutes, send people to the emptiest activation) stays available with `?engine=v1`. Quests are "come back later" time-shifts with a partner reward.
- **Why.** On 100 held-out simulated nights the planner saves 12.9% of queueing against 9.8% for the rule, and does better on 81 of them. It also flips busy/quiet flags far less (5.5 against 29.1 a night; a flip is a bar switching between busy and quiet), so the alerts are steadier.
- **Rejected.** Shipping the simple rule only; a learned model, since there is no real festival data to learn from yet.
- **Trade-off.** It costs 14% more in partner rewards (3,210 lei a night against 2,806). Its lead depends on set times: if sets end up to 5 minutes off the published time, the lead shrinks to 1.3 points at Beach, Please! and to none at NIBIRU. It needs partner rewards: with information alone it saves 1.6% (2.1% at NIBIRU). With noisy sensors (±35%) the simple rule does better (12.2% vs 9.4% at Beach, Please!), because it reacts to the queue it sees; the planner wins the other five scenarios. Source: [algorithms/RANGES.md](../algorithms/RANGES.md).

## 9. Privacy: consent per purpose

- **Decision.** Partner perks and location sharing are separate switches, both off until the fan turns them on. Only the latest phone position is kept, and it is deleted when the switch goes off. Interest fit is used only with consent. Partners see counts only, never names or band ids, and small groups are hidden.
- **Why.** Location and marketing are different purposes and need separate, informed consent. Keeping only what the loop needs limits the damage if anything leaks.
- **Rejected.** One "accept all" switch; keeping location history.
- **Trade-off.** Fewer fans are targetable, so quests reach fewer people than the crowd near the queue.

## 10. All rules live in SQL, mirrored in the mock

- **Decision.** In Supabase mode the browser never writes tables: every write is a database function, and row-level security denies the rest. The in-browser mock holds the same rules, and both have tests. The demo runs on the mock.
- **Why.** A demo has to work on any laptop with no backend. The database has to hold the rules so a browser can't cheat.
- **Rejected.** Writing tables from the browser; a demo-only code path that the database doesn't share.
- **Trade-off.** Every rule is written twice. Parity tests (`scripts/liveParity.test.mjs`, `supabase/tests/live_parity.test.sql`) guard the drift. The backend access design is demo-grade; [database.md](database.md) lists what production would need.

## 11. One tab runs the night

- **Decision.** In the demo, one browser tab hosts the night and the others send it commands. If that tab closes, another takes over in about 2 s. A retried command runs only once. A night the presenter drives stops on "Night over" instead of looping.
- **Why.** The fan app, `/ops` and `/led` share one night. Two tabs each running their own copy showed different numbers.
- **Rejected.** Every tab simulating independently.
- **Trade-off.** With many heavy tabs open, commands can arrive late. See [demo-director.md](demo-director.md).

## 12. Plain words, honest labels

- **Decision.** The product is SideQuest, and what fans do is a quest. Simulated figures say they are simulated, and estimates say they are estimates. Every headline figure comes from one file, `algorithms/data/ranges.json`, with a range. We don't say "AI brain" or "crowd control"; we say "copilot", "briefing", "crowd safety" and "flag for the safety officer".
- **Why.** Judges and festival staff trust numbers they can trace. One inflated figure costs the credibility of all the others.
- **Trade-off.** The pitch sounds smaller than it could. We think that's right.

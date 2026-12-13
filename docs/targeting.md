# Targeting: who gets which offer

The engine, or a partner campaign's stock, decides **how many** fans a quest may reach. Targeting decides **which** fans, one person at a time, and keeps a random holdout so the result can be measured honestly.

Code: `src/lib/targeting.ts` (the rules, pure), `src/lib/sponsors.ts` (brands, categories, alcohol), `src/mock/targeting.ts` (the in-browser mock), `supabase/migrations/0025_targeting.sql` (the same rules in the database). Tests: `scripts/targeting.test.mjs`, `supabase/tests/targeting.test.sql`.

## 1. Who is near the queue

A quest starts from a source, usually a crowded bar. A fan counts as near it when either:

- their wristband or phone **tapped that place's reader in the last 5 minutes** (by the time the tap was made, so a tap replayed late from an offline reader does not count as being there now); or
- their **phone shared its position in the last 2 minutes, within 40 m** of the place, with the location switch on.

Nobody else is considered.

## 2. Hard rules (any one rules a fan out)

| Rule | Why |
| --- | --- |
| Already offered, or held out, for this quest or another quest to the same place tonight | Never sent to the same place twice, and one arrival never counts for two quests (the holdout holds for the place) |
| Had an offer in the last 3 minutes (for a crowd quest, a partner card the fan didn't take doesn't count) | Cooldown, so nobody is spammed. An ad the fan passed on shouldn't keep ops' crowd quest from them |
| Partner item (a campaign, or a crowd quest with a partner reward): 18+ and partner offers switched on | Consent; the profile already blocks partner offers under 18 |
| Destination or item is alcohol (the Ursus bars, including the Ursus Beer Garden, and Altos Bar): 18+ with a known age | Never alcohol to under-18s. Someone without a profile has no known age, so they don't get it either |
| The campaign's language, when it sets one | The partner's choice |
| The campaign's audience (interests), when it sets one | The partner's choice. A fan who chose no interests is "into anything" and fits every audience |

A crowd quest without a reward needs no profile: a fan who taps the reader can get it. A phone is only shared with a profile.

**Alcohol is never shown on the LED wall.** Every launched partner quest carries `partner.alcohol`, and `isAlcoholQuest(q)` also checks the destination. The LED page filters on that flag.

## 3. Ranking (which of the eligible fans first)

Each eligible fan gets a score. Every point comes with a reason code, which is stored on the offer:

| Reason code | Points | Meaning |
| --- | --- | --- |
| `near_tap` / `near_phone` | 0 | How we know they're near |
| `likes:<interest>` | +2 per interest shared with the campaign (at most +4) | Interest fit. Used only with consent: partner offers on for a partner item, personalised quests on for a crowd quest |
| `just_joined` | up to +3 (forecast wait ÷ 5) | Tapped in the last 2 minutes at a queue with a forecast wait of 5+ minutes: most to gain |
| `walk:<n>` | +(6 − n) ÷ 2 | Minutes to walk to the destination: from the phone if there is one, otherwise from the source |
| `first_tonight` | −1 for each offer already had tonight | Fairness and fatigue |
| `welcome` | 0 | A real fan's first quest since linking (see 4) |

The best-scored fans get the quest, up to the slots:

- crowd quest: its cap less its accepts (the engine sets the cap). A card a real phone holds and hasn't answered keeps its slot: the simulated crowd (the engine's aggregate accepts, `sim_accepts` in SQL) can't take it, so the card is still good when the fan accepts. When the card expires, the slot goes back;
- partner campaign: the stock left (cap less arrivals). Accepting doesn't reserve stock, but no more cards wait unanswered than there is stock left.

**How long a card lasts.** A crowd quest's card lasts exactly as long as the quest, so the phone ("Ends in 9:49"), `/led` and `/ops` show one countdown, to the second: an approved crowd quest ends on a whole second (mock `wholeSecond`, SQL trigger `target_whole_second`), every screen rounds up and ticks just after each whole second (`useNow`, the fan app's `useLive`), so they change together. When the quest's time runs out, the cards nobody answered end with it (`ended: window`). A partner card lasts its own window (`window_min`, at most the campaign's end). Once accepted, the fan has `window_min` to arrive, as before. Mock: `makeOffer`; SQL: trigger `target_offer_lasts` (0027).

Ties are broken at random, the same way every time.

**In the demo, real phones are offered first so the presenter sees it; at a festival every fan is real.** A linked band that isn't one of the simulated fans ranks ahead of every simulated fan near the same source, whatever their scores. In the mock "real" means a profile and not one of `mocks.fans`; in SQL it means not a `demo_fans` band and not a band the simulation made (`bands.source = 'sim'`). At a festival with no simulated fans this changes nothing, and the score decides alone.

Ops and partners see these as counts ("12 offered · 9 at the reader · 5 like hip-hop · 2 min walk"), never as names or band ids. `reasonText()` turns the codes into words.

**When the decision is made:**

- **At a reader that is the source of an approved crowd quest, the crowd quest comes first**, before any partner campaign from there, even a partner card already waiting for that fan. Ops approved it to move that queue. Partner campaigns are offered when no crowd quest is open there or the fan doesn't get it.
- **When ops approve a crowd quest**, it goes out per person straight away: everyone near the source is ranked and the best get it, up to the slots. Their phones show it on the next poll, and the reader hands it over on their next tap. Without this, a quest the simulated crowd filled in seconds never reached the real fan who tapped a moment later.
- When a fan taps the source's reader, everyone near is ranked, and the fan gets the card only if they rank inside the slots and, for a partner campaign, aren't held out.
- On every host tick, a round offers each open quest to its best-ranked fans who aren't decided yet. That reaches phones near a source, and the simulated demo fans. The source's reader hands the card over on that fan's next tap, and the app's pop-up shows it.

## 4. Holdout and lift

- For each **partner campaign** quest, **10% of eligible fans are held out at random**, seeded per quest and band, so it's reproducible. They get nothing.
- **Crowd quests (the ones ops approve) are never held out.** They are crowd control, not an ad: holding back a fan from a queue we are trying to shorten costs the crowd, and ops approved that quest to reach people. It also keeps the `/demo/` time-shift quest (Ursus, about minute 22) certain to reach the demo fan. Their decisions are still logged, but there is no lift for them.
- Every decision is logged when it's made, as `offered` or `holdout`, with its reasons. A held-out fan also records whether they'd have ranked inside the slots.
- When an offered or held-out fan taps the quest's destination within the quest's window (plus 5 minutes), the arrival is noted, dated by when the tap was made.
- **Lift** = arrival rate among the offered − arrival rate among comparable held-out fans (those who would have been offered), in percentage points. It's shown per quest and per campaign, and stays empty until both groups have fans.
- A real fan's **first quest since linking** (`welcome`) is never held out, so the fan app's "Try your first quest" can't end in nothing. Because it could not have been held out, it's **left out of the lift**. The simulated demo fans never get a welcome quest.
- The share is a setting (`game_config.holdout_share`, `holdout` in the mock's partner state), 0.1 by default.
- Each night of the demo loop starts a new log (`restartNight`), so a night's comparison isn't mixed with the last one's.
- A held-out fan whose ranking had no slots at all (0 slots) "would not have been offered", and is left out of the lift (mock and SQL alike).

A card that ends before its own timer carries why (`QuestOffer.ended`, SQL `quest_offers.ended`): `filled`, `dest_full`, `ops`, `partner`, `profile`, `window`, `cleared` (the queue went back to normal) or `replaced` (the engine found a better destination). The fan app says that instead of "the queue cleared".

API: `partner.opsTargeting()` returns the per-quest summary and the overall lift, with exact counts: ops only. `CampaignView.lift` gives one campaign's lift to its partner, **k-anonymised like every partner count**: absent until both groups have 50 fans, then group sizes rounded to tens with noise, arrivals at the true rate of those sizes, and the lift in whole points (`partnerLift()`, SQL `partner_lift`). Neither carries names or band ids.

## 5. Sponsor categories

Every branded place has a brand, a category (beer, spirits, food, coffee, gaming, rides, banking, and so on) and an alcohol flag (`src/lib/sponsors.ts`, mirrored in the `sponsors` table). **No quest sends fans from a sponsor's place to a competitor in the same category**:

- partner campaigns never launch from such a source;
- offer assignment refuses such a quest;
- the engine can call `competes(from, to)` so it never proposes one.

Same brand is fine (Ursus Beer Station → Ursus Remix), and so is another category (Ursus → Aryo Gaming). Stages and the Ferris wheel have no sponsor.

## 6. Phones in the crowd estimate

`partner.phoneCounts()` (SQL `ops_phone_counts`) returns consented phones per place: positions from the last 2 minutes, each counted at the nearest place within 40 m. It's kept separate from taps, so `/ops` can say "N taps · M phones". The simulated phones on the `/ops` map are drawn from the heatmap and never stored, so they never reach targeting or these counts.

## 7. What's learned and what's set by hand

Plainly: **nothing in targeting is learned yet.** It is a set of explicit rules and a hand-weighted score, chosen to be explainable.

| Part | Status |
| --- | --- |
| Hard rules (age, alcohol, consent, cooldown, once per place, language, audience) | Set by hand, on purpose: these are policy, not something to learn |
| Score weights (+2 per interest, up to +3 for just joined, walk, −1 per offer) | Set by hand. Not tuned on data |
| "Near" (5 minutes at the reader, 40 m by phone, 2-minute freshness) | Set by hand |
| Holdout share (10%) | Set by hand. It decides how fast lift becomes measurable |
| Sponsor brands, categories, alcohol | Set by hand from the NIBIRU brand descriptions. The map data names the Beer Garden "Ursus Beer Garden Bar", so it counts as Ursus (same brand, not a competitor) |
| How many (slots) | From the engine's cap (a forecast and planner tuned in simulation) or the campaign's stock |
| Demo arrivals and the demo lift | **Simulated**: demo fans accept 6 in 10 offers, 7 in 10 of those walk over, and 1 in 10 held-out fans walks over anyway, also in the director's night with a feed, where the other demo fans tap for real. The rolls use an evenly spread hash, so these are the rates the demo gets. The lift on screen in the demo comes from these numbers, not from real people |

What would make it learned, next: the holdout logs real arrivals per reason code. After a few real nights, the score weights can be fitted to which reasons predict an arrival (a simple logistic model per quest kind), and checked against the holdout before use.

## 8. Limits

- Phone positions come only from the fan app while it's open. In the demo, that is the presenter's phone.
- A tap at a reader proves presence at that moment, not that the fan is still in the queue five minutes later.
- With few fans per quest, lift is noise. Show counts, and say "too few to say" below about 50 per group.
- Real-first ranking is a demo rule. It means a real phone near a source always beats the simulated fans, even one with a worse score. That is right for showing the presenter the offer, and wrong as evidence of how well the ranking works: don't read the demo's ranking as a test of the score.
- Mock and SQL differ in one way that affects who is near: the mock keeps reader taps for 90 seconds (`audience` is trimmed on every host step, for the crowd estimate), so "a tap at the reader in the last 5 minutes" is really the last 90 seconds in the mock. SQL keeps the full 5 minutes. The rules, the holdout, the arrival window (from a minute before the decision to the window plus 5 minutes) and the lift are the same in both.

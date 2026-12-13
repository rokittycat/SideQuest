# Review log

How SideQuest was checked before judging, what each check found, and what is still weak.

The product was built quickly with AI coding agents, so we didn't trust our own "it works". On the night of 12–13 Dec 2026, five audits looked at the code as it was (`988e06b`). Then three verification rounds checked the fixes. Each audit and each round was done by an independent reviewer who hadn't built the code under review. Every finding went to whoever owned that area, and each fix came with a test where one made sense.

Severity:
- **P0**: breaks the demo or the project's credibility;
- **P1**: clearly worth fixing before judges see it.

This log lists only P0 and P1 findings. "Fixed in" names the commit whose message matches the fix; where a fix took several commits, it names the main ones.

## Summary

| Check | Scope | P0 | P1 | Open after the fixes |
| --- | --- | --- | --- | --- |
| Audit 1: ops side | ops, LED, admin, partner, SQL at `988e06b` | 1 | 13 | 1 partly fixed |
| Audit 2: fan app | the fan app at `988e06b` | 1 | 9 | 0 |
| Audit 3: site map | the map at `988e06b` | 0 | 8 | 0 |
| Audit 4: algorithms | the planner and simulator at `988e06b` | 3 | 6 | 1 |
| Audit 5: story | pitch, README and copy against the product | 3 | 13 | 2, and 2 partly fixed |
| Verify 1: demo run | the presenter script, run twice | 2 | 8 | 0 |
| Verify 2: code review | every overnight change, `988e06b..ce588db` | 0 | 1 | 0 |
| Verify 3: final check | the presenter script, run on the final build and re-checked after fixes | 1 | 4 | 0 |
| Judge review R1: repo | the README, docs and repo hygiene, as a strict judge | 1 | 9 | 1 (deploy step) |
| Judge review R2: screens | the live screens, at phone and laptop size | 3 | 8 | 3, see Known limits |
| Judge review R3: story | the pitch and the demo script, as a judge and pitch coach | 3 | 8 | 1 (deploy step) |

The final round's verdict, after its own findings were fixed and re-checked: **ready to show judges, with no P0 or P1 left in the demo.** The open items are listed under [Known limits](#known-limits).

## Audit 1: the ops side (ops, LED, admin, partner, SQL)

Scope: the code at `988e06b`, run in mock mode. Typecheck, lint, unit tests and database tests all passed. 14 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The simulated night could not be started while `/admin` and `/ops` were both open, because the two tabs overwrote each other's state. | `458cc82` |
| P1 | The impact card on `/ops` contradicted itself (two meanings of "people moved"). | `f633f4e` |
| P1 | The "5,000 agents" figure was hard-coded. | `458cc82` |
| P1 | "Confidence" looked like a probability but was not one. | `f633f4e` |
| P1 | The default engine (v1) sent a bar queue to a gaming tent with no reward. | `01dbb77` (the planner made the default) |
| P1 | Location data was stored but never read. | `30f3991`, `d78d788` |
| P1 | No demo campaign ever tested per-person targeting, because every one targeted everyone. | `aecc7e3`, `7acf154`, `9c4a42e` |
| P1 | Taps from a phone that had been offline for over 10 minutes were rejected as "clock wrong". | `86c1362` |
| P1 | "No alcohol to minors" was promised but not enforced. | `aecc7e3`, `71398e6` |
| P1 | The partner panel could not show tonight's results and had no return on spend. | Partly: `4901aa0` labels the summed results "all evenings"; `ac7c452` shows the activation partners tonight's crowd quest results |
| P1 | On a phone, `/ops` overflowed, and approvals and the kill switch sat below a long table. | `f633f4e` |
| P1 | `/led` was broken on a phone. | `71398e6` |
| P1 | The docs did not say that the backend access design is demo-grade. | `fa6ce70` |
| P1 | The root README covered only the ops side and had no live link. | `1841382` |

## Audit 2: the fan app

Scope: the fan app at `988e06b`, the same code as the live site at the time. 20 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The Local night ended after about 4 real minutes, then showed "22:30 Stalled" forever. | `aa4d4f8`, `fc82e08` |
| P1 | The tap often showed "Sending your tap…" and "Syncing 1" while online. | `948012a` |
| P1 | The first-quest fast path waited about 18 s behind a spinner. | `5fed9d5` |
| P1 | Offline taps older than 10 minutes were rejected, and the fan was told their clock was wrong. | `86c1362` |
| P1 | The opening map showed mostly town, and there was no search. | `4049c37` |
| P1 | Orange "Paused" and "Stalled" notes appeared in the top bar during normal use. | `5fed9d5` |
| P1 | The quest and reward copy repeated itself and read as machine-made. | `5fed9d5` |
| P1 | The vendored code was out of date, location sharing was write-only, and linking turned location on without asking. | `ba9e9d0`, `5fed9d5` |
| P1 | "Better option" could send a general-admission fan to the VIP bar. | `4049c37` |
| P1 | The main menu (`/`) and intro did not match the pitch. | `1fdb344` |

## Audit 3: the site map

Scope: the map at `988e06b`, read only. 13 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | None found. | |
| P1 | Pins and labels went under the side panels, because the map did not know where they were. | `7c8629b` |
| P1 | The opening view hid top-tier pins under the top bar, and the stages had no names. | `7c8629b`, `780e279` |
| P1 | Fans could reach staff-only places from the fan UI. | `7c8629b`, `fab5bf4` |
| P1 | Poster icons created duplicate facility pins, with identical names that could not be told apart. | `fab5bf4` |
| P1 | The themes were near-black, against our own quality bar. | `7c8629b` |
| P1 | The Beach, Please! edition showed NIBIRU's tenants. | `fab5bf4` |
| P1 | At area zoom the map was a wall of identical icons, and labels appeared only at street zoom. | `7c8629b` |
| P1 | In 3D, the Beach, Please! Main Stage was a blank slab and its lawn had a brick pattern. | `780e279` |

## Audit 4: the algorithms and the planner

Scope: `algorithms/` and the planner at `988e06b`. Every run used a copy of the code. 5 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The "0 of 144 nights with a density breach" claim failed over more nights: the planner breached more often than the simple rule. | `ebe2781` (the fixed configuration: 0 breach nights in 2,400) |
| P0 | The headline numbers came from one favourable 12-seed draw and were given without ranges. | `ebe2781`, `291da62`, `440b483` (100 held-out nights per scenario, with ranges) |
| P0 | The demo did not run the planner whose numbers the intro showed, and the app's copy of the planner was out of date. | `01dbb77`, `49ba45d` |
| P1 | The whole gain depends on partner rewards, but the app's planner offered information only. | `49ba45d` |
| P1 | The claim that the simulator "does not trust the engine" was overstated. | Open: the README now says the simulator shares some structure with the planner |
| P1 | The intro's "Decision 0412" card was invented. | `440b483`, `3caf5cf` (a real decision from a held-out night) |
| P1 | The impact and "confidence" figures on `/ops` came from a scripted model, not from the planner. | `f633f4e` |
| P1 | There was no honest answer ready for "Is this real AI or rules?". | `291da62` ([algorithms/WHAT-IS-AI.md](../algorithms/WHAT-IS-AI.md)) |
| P1 | "AI picks who gets which offer" was not what the code did. | `aecc7e3`, `7acf154` (per-person targeting) |

## Audit 5: the story and the pitch against the product

Scope: the pitch, the README and the on-screen copy, against the code at `988e06b` and the live build. 7 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The root README did not tell a judge what the project is, why it matters, or that it works. | `1841382` |
| P0 | The pitch said "AI crowd-ops engine", but the running demo had no AI. | `291da62`, `1841382` (the planner by default, Overwatch, and an honest "Is it AI?") |
| P0 | The ops demo loop did not visibly close, and the numbers on screen contradicted each other. | `f633f4e`, `c9903ae` |
| P1 | Product, unit and place names were inconsistent. | Partly: `f633f4e`. The main stage still has two spellings in the ops data. |
| P1 | Linking a band turned on location and personalised quests without asking. | `5fed9d5`, `2233798` |
| P1 | The LED wall contradicted "just enough fans" and "no mass blasts". | `71398e6` (the capped LED quest) |
| P1 | The acceptance rates in the demo data were 2 to 10 times the team's own research. | Open |
| P1 | The offline claim failed after 10 minutes. | `86c1362` |
| P1 | Some pitch claims had nothing built behind them. | `1841382` (the README splits built, simulated and next) |
| P1 | "Hold your wristband to the back of your phone" cannot work on an iPhone. | Open |
| P1 | The core story ("a set ends, everyone wants the same bar") never happened in the demo night. | `01dbb77`, `cc59b37` |
| P1 | The intro said "Nothing is scripted", but `/admin` showed "Simulation script". | Wording changed: the intro and README now say the night follows a script and the engine decides from the taps (commit not traced) |
| P1 | The safety wording overclaimed, and in one place it was risky. | Partly: `b802761`, `c98c59d` ("flag for the safety officer", near capacity is not a safety flag); not re-checked as a whole |
| P1 | "Live phones" counted simulated fans. | `458cc82` |
| P1 | The English fan app contained Romanian marketing text. | `fab5bf4`, `0df01c9` |
| P1 | Leftover game wording and developer jargon were still on screen. | `f633f4e`, `5fed9d5` |

## Verify 1: the demo, end to end

Scope: the presenter script, run twice on build `c40bb93`, with the code read at `ce588db`. Verdict at the time: the loop did not close on screen. 8 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | At the source bar, a partner campaign took the place of the approved crowd quest, so the fan never got the crowd quest. | `67269c4`, `626cc05` (an approved quest outranks partner campaigns at its source) |
| P0 | Reset wiped the fan's profile, but the fan app stayed "Linked" and skipped onboarding. | `762c83b` |
| P1 | The night was shorter than the script. | `cdb7dde`, `0dba1e0` |
| P1 | Overwatch showed the previous night's briefing after a Reset or a loop. | Fixed (commit not traced); verify 3 confirmed a fresh briefing after Reset |
| P1 | A place over capacity read "100% of its set capacity (170 of 120)". | `a342983`, `b802761` (now "170 of 120 (142%)") |
| P1 | The same quest showed a different reward and walk time on different screens. | `41abf65`, `67d67e1` |
| P1 | In Local mode the fan app called a hosted backend. | `f8212a9` |
| P1 | "This offer ended: the queue cleared." was wrong and did not go away. | `67269c4`, `762c83b` |
| P1 | `/partner` could not show the partner that funded the crowd quest. | `ac7c452`, `26f5b4a` |
| P1 | The proposal changed while the presenter was reading it. | `e17b2e7` |

## Verify 2: code review of the overnight changes

Scope: every change in `988e06b..ce588db`. Typecheck, lint, unit, database and fan-app tests all passed. No API key was found in the repo or its history. 11 P2 items.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | None found. | |
| P1 | In the demo night, held-out fans had no way to arrive, so the holdout baseline was always 0%. Lift also built up across night loops. | `870cd57`, `4fb0563` |

## Verify 3: the final check

Scope: the presenter script, run twice on `56b7c51` (once again after a Reset, once in two ordinary tabs), then re-checked on `9f0ca21`. It confirmed that the approved quest reached the phone 1.6–2.9 s after Approve with no tap, that Reset brings the fan back to onboarding, that the console showed no errors, that Local mode made no request outside the laptop, and that every page shows the same figures. 12 P2 items, plus 5 new ones in the re-check.

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The planner withdrew the approved crowd quest 1 to 4 festival minutes after Release, so the Proof step showed nothing running. | `2b906a6` |
| P1 | The script's offline step could not happen in the order written, because arriving checks the fan in on its own. | `f0d0c1a` (Offline goes on before Move me here) |
| P1 | The impact card counted partner-campaign completions, so it showed people moved before any crowd quest existed. | `c9903ae` |
| P1 | The Quests tab's explanation text sat straight on the map and overlapped its labels. | `a779bd9` |
| P1 | The Overwatch briefing disagreed with the cards under it, and Gemini's replies were rejected at most pending approvals. | `219e470` (code writes the approval sentence) |

The re-check on `9f0ca21` found no new P0 or P1. The script ran end to end: the quest reached the phone at Approve, the offline check-in synced into Quest complete, the approved quest survived Release, the impact card counted the people moved at Proof, and the night ended on "Night over".

## Morning fixes (13 Dec)

The overnight report listed what was still weak. These items were fixed the next morning:

| Was weak | Fixed in |
| --- | --- |
| The phone and the bar screen showed two different countdowns for the same quest. | `5d0a30d`, `03c2497`, `a4613ce`, `5a16a9a` (one countdown, to the second) |
| "Queue min saved (est.)" kept rising after the last mover arrived. | `d24072b` (credited once per arrival) |
| The partners that fund crowd quests could not log in to `/partner`. | `26f5b4a`, `ac7c452` |
| Live (Supabase) mode lagged the mock: a quest the planner closed was recorded as closed by ops, snapshots lacked the reason an offer ended, and the simulated crowd followed only quests from the hot bar. | `dac29d7` (migration 0028, with parity tests) |
| A card the planner closed said the time ran out instead of why it closed. | `c8bb7a5` (mock and migration 0029) |

## Judge reviews (13 Dec, morning)

After the morning fixes, three independent reviewers read the project the way a judge would. Their P0 and P1 findings:

### R1: the repo and the docs

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | `docs/ai-engine.md` described the old rule engine as the "AI engine", contradicting the README. | `88201ef` (banner: it documents v1, the baseline) |
| P1 | The algorithms docs said the planner wasn't wired into the app and the holdout wasn't built. | `0bd1f0b` |
| P1 | The core results doc contradicted itself on cost and safety. | `0bd1f0b` |
| P1 | The algorithms README carried off-message numbers. | `0bd1f0b` |
| P1 | The README hid the one scenario the planner loses (noisy sensors). | `3cb51b9` |
| P1 | "No new hardware" conflicted with the planner's reader at each bar queue. | `3cb51b9`, `edf9640`, `1e11e2a` ("no new wristbands") |
| P1 | "Never sends anyone into a full area" overclaimed. | `3cb51b9`, `edf9640`, `3a1377a`, `4894bf1` (the 80% guard, 0 of 2,400 nights) |
| P1 | `docs/product-plan.md` pitched the hour-0 product, with a private link and a stack never used. | `8ea513f`, `f21758d` (marked historical) |
| P1 | An internal agent brief with a session id and an email was committed. | `83c4082` (deleted) |
| P1 | The live site was behind the branch. | A deploy step, outside the repo |

### R2: the screens

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | The `/ops` impact chart showed a flat line for a different bar from its title. | `163d001` (the three numbers lead; the chart moves into the fold with a caption) |
| P0 | An approved quest filled instantly, and the feed contradicted it. | `5b2cc17` (it fills over 10 festival minutes) |
| P0 | `/ops` and Overwatch showed two different numbers for the same thing. | `098607b` (the briefing is stamped with its festival time); see Known limits |
| P1 | Jargon and a duplicated sentence in the `/ops` alert feed. | `10f6319` |
| P1 | The pace label contradicted itself. | `10f6319` ("1 festival minute every 4 s") |
| P1 | Heat-map labels hidden under the markers. | Open |
| P1 | The LED's QR code opened `/tap`, not the fan app. | `10f6319` |
| P1 | `/partner`'s numbers didn't add up, and its "tonight" panel was blank. | Partly; see Known limits |
| P1 | Aryo Gaming, the partner of the first quest, wasn't in the partner list. | `ac7c452` (Activations group); `73d978d` (Scena, a stage, is not a partner) |
| P1 | Fan onboarding could stick on "Saving…" with other tabs open. | `f3d126b`; see Known limits |
| P1 | `/profile` and fan onboarding kept two profiles. | `7415265`, `46efbb8` (the earlier fan screens are off the menu) |

### R3: the story and the demo

| Severity | Finding | Fixed in |
| --- | --- | --- |
| P0 | A judge on their own never sees the loop close. | `b39c6df` (an 80-second recording at the top of `/`) |
| P0 | Step 3 was overloaded, and the climax at Approve went unannounced. | `d973669` |
| P0 | The brand-partner side was never on screen. | `d973669` (a `/partner` beat as Aryo Gaming) |
| P1 | The game claim had nothing on screen behind it. | `d973669` (the game line with 3D) |
| P1 | The script never said who pays. | `d075b56`: by the team's decision, no business model is claimed; partners fund the reward on their own quests |
| P1 | "Honest and real" was six numbers read aloud with nothing on screen. | `d973669` (`/engine/` on screen) |
| P1 | Crowd safety was on screen but never narrated. | `d973669` (the safety card) |
| P1 | Step 2 sold consent, not value. | `d973669` |
| P1 | The main menu didn't say what the product is. | `7415265` |
| P1 | The intro hero was too dense for a 60-second read. | `7415265`, `edf9640` |
| P1 | The live site lagged the branch. | A deploy step, outside the repo |

## Tests

| Suite | Command | Result |
| --- | --- | --- |
| Unit tests, incl. static SQL checks and the mock end to end | `npm test` | 147 tests: 146 pass, 0 fail, 1 skipped (`db:update`, skipped on Windows) |
| Database: every migration and seed in in-memory Postgres, then the SQL tests | `npm run test:db` | 6 of 6 SQL test files pass |
| Build: typecheck, Vite build, lint | `npm run build`, `oxlint` | exit 0, 0 lint warnings (on `9bd2b08`) |
| Fan app (vitest) | `cd app && npm test` | 188 of 188 in 34 files, `tsc` clean (on `9bd2b08`) |
| Map build tools (Python) | see [map/README.md](../map/README.md) | 65 pass (on `9bd2b08`) |
| Algorithms | see [algorithms/README.md](../algorithms/README.md) | walking-graph tests 6 OK; the engine's parity and fields tests pass (on `9bd2b08`) |

The `npm test` and `npm run test:db` results are from `c07b1d8`, the branch after the morning fixes. The others are from the last full pass on `9bd2b08`.

During the night, a few tests failed now and then. Each was a test that timed out under full CPU load or drew random data, not a product bug. After each fix, five full runs in a row passed.

## Known limits

Stated plainly, as of the final build.

**What is simulated**
- Everything on the ops map is simulated: the crowd, its taps and the results. No real NFC reader or festival data was used.
- The planner's results come from a simulator that shares some structure with the planner. The real test is a holdout on a live night.
- The acceptance rates in the demo data are higher than our own research suggests. They make the demo night move; they are not a forecast.

**The planner**
- Its lead depends on set times. If a set ends up to 5 minutes off the published time, the lead shrinks to 1.3 points at Beach, Please! and to none at NIBIRU.
- It needs partner rewards. With information alone it saves 1.6% (2.1% at NIBIRU).
- Peak waits don't drop. The gain is a shorter tail.

**The demo**
- The demo runs on the in-browser mock. Live (Supabase) mode wasn't part of it. The migrations up to 0029 are written and tested in memory; applying them to the live project is Alexa's call.
- On a laptop, the browser's real location is off the festival site, so the demo uses "Move me here".
- With six or more heavy tabs open, commands between tabs can arrive late. On the presenter laptop, open only `/demo/`.
- Overwatch calls Gemini at most every 30 s per tab, and the server proxy allows 10 calls a minute per client address. Where many people share one connection, some briefings will be the plain template, labelled "Offline briefing" or "Template briefing". The numbers are the same either way.

**Wording and data**
- Onboarding says "Hold your NIBIRU wristband to the back of your phone". An iPhone can't read a wristband that way; at a festival, fans would link through their ticket account.
- The main stage has two spellings in the ops data.
- The backend access design is demo-grade. [database.md](database.md) says what production would need.
- `algorithms/data/holdout-results.json` is 2.6 MB of raw results. It is evidence for the figures, not part of the app.

**Open since this morning**
- `/partner`'s brand figures (visits, offers, the usual evening, stock) come from separate sources and don't add up across the page. They are to be unified.
- Overwatch's briefing is a snapshot stamped with its time, so it can differ from the live table by a few people for a second or two.
- The simulated Ferris wheel's load can swing sharply within seconds.
- Some of the planner's explanation strings (`src/engine/v2/adapter.ts`) still use internal terms. The ops screen rewrites them for display.
- Fan onboarding's slow-save path (more than 3 s, when the tab running the night is in the background) is covered by tests, not by a browser run.
- `/tap` and `/profile` are Alexa's earlier fan screens. They still work, but they are off the menu, since the fan app replaced them.
- The 80-second recording on `/` was made just before the last `/ops` wording fixes. It shows the earlier pace label, and an "Offline briefing" badge because it was recorded locally without the Gemini key.
- The `/ops` heat map can hide some labels under the markers.

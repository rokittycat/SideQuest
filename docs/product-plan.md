# Beach, Please! × NIBIRU: Live Festival Game & AI Crowd-Steering Engine (Product Plan)
 
Snapshot of the plan doc as of 2026-12-12 (updated with the Vercel + Supabase + Lovable stack). The live, editable version (source of truth if they differ): https://claude.ai/artifact/MBpEqHFhBTT19fXoSh1wtn
 
## Executive summary
 
**Working name: QUESTLINE.** We turn the existing Beach, Please! / NIBIRU cashless wristband into a game controller and a sensor: fans play a GTA-style open-world game across the site, and organizers get an AI engine that reads the same taps to spot bottlenecks and steers people with quests.
 
The wristband is already mandatory and already tapped thousands of times an hour at bars, gates and top-up points. Every tap is a location ping with a timestamp. Add a handful of cheap NFC game points and we have a live crowd map that works without cell signal.
 
- **For fans:** an auto-logged recap of every artist you saw, squad challenges, live wait-time heatmaps, and timed side quests that pay out real rewards (activation credit, Fast Lane entry, secret sets).
- **For organizers:** early warning on queue build-up and quiet stages, plus a lever to fix both by flashing a quest on LED screens and wristbands.
- **For partners and activations:** quests that route people to the brand activations and attractions already on site, with tap-level evidence of who showed up.
 
**Pitch line:** "The festival is the map. Your wristband is the controller. The crowd is the game, and the AI is the game master."
 
**Hackathon goal:** a working demo of one full loop: simulated tap telemetry → AI flags a bottleneck → engine spawns an activation quest → quest shows on a mock LED wall and a fan phone → fans move → queue drops → activation impact card updates, deployed online, with the audience tapping zones from their phones and an offline toggle that shows taps queueing.
 
## Context: why these two events
 
Both events share one site, one organizer team and one wristband, so one engine serves a 5-day peak and a 7-week season.
 
| Fact | Beach, Please! 2026 | NIBIRU 2026 season |
| --- | --- | --- |
| Dates | 8–12 July ([rules](https://beach-please.ro/rules)) | Opened 16 July, extended to 6 September ([Revista Biz](https://www.revistabiz.ro/publicul-a-validat-modelul-nibiru-pentru-litoralul-romanesc/)) |
| Scale | 600,000+ footfall, 155,000 peak daily attendance ([Wikipedia](https://en.wikipedia.org/wiki/Beach,_Please!_Festival); a daily count, not people on site at once, see `algorithms/10-parameters.md`) | 2.6M visits, ~42,000/day average ([Zile și Nopți](https://zilesinopti.ro/2026/09/01/primul-sezon-nibiru-vizitatori/)) |
| Programming | 4 stages ([Yourope](https://yourope.org/member/beach-please/)), 200+ artists | 350+ events, 500 artists; themed festivals (Galaxia, Nebula X, K-Pop Days, Rock Days, Retrograde) |
| Venues | 21-hectare site ([G4Media](https://www.g4media.ro/infrastructura-de-proportii-la-beach-please-120-de-autobuze-care-circula-non-stop-trenuri-suplimentate-drum-special-asfaltat-in-mai-putin-de-o-saptamana.html)) | 4 locations incl. NIBIRU Arena, Central Stage, Promenade, Berăria (URSUS) ([Zile și Nopți](https://zilesinopti.ro/nibiru/embed/)) |
| Audience | Gen Z, ~30,000 foreign visitors | Mixed: families, K-pop fans, EDM, rock |
| Payments | Cashless wristband only, online top-up ([BP account](https://account.beach-please.ro/)) | Same wristband ecosystem (to confirm) |
 
### Platform assumptions
 
| Layer | Provider / assumption | Design impact |
| --- | --- | --- |
| Payments | [Banca Transilvania](https://www.bancatransilvania.ro/files/app/media/Regulament-oficial/Campanie/2026/regulamentul-oficial-al-campanieiregulamentul-oficial-al-campaniei-bt-pay-beach-please-2026.pdf) (also runs BT Pay campaigns with Beach, Please! top-up vouchers) | POS taps are the richest telemetry; rewards credited as top-up value fit an existing pattern |
| Ticketing / check-in | [Event Platform Systems](https://event-platform-systems.ro/) (white-label ticket management) | Source of the band–ticket link, age and consent flags; integration via their API, to confirm |
| Wristband | NFC-only (assumed) | No push to the band: quests reach fans through LED walls, reader screens and the app; progress counts on tap |
| On-site network | Private Wi-Fi between bars and stages | Edge hubs sync over it; no dependence on fans' mobile data |
| LED screens | Unknown control network | Plan for a stand-alone display player per screen; integration is an open question |
 
### What this means for the design
 
- **The wristband is the identity layer.** Check-in is mandatory and every purchase goes through the band, so we need no new device, only new readers and an opt-in.
- **Connectivity will fail at peak.** 155,000 people on a beach saturates cell networks; any feature that needs the phone online at the moment of play is a demo-killer. Taps must work offline and sync later.
- **Safety is a real constraint.** Medical calls run into the hundreds per day at this festival ([Gândul](https://www.gandul.ro/actualitate/beach-please-2024-270-persoane-nevoie-ingrijiri-medicale-20253442)); the engine must never pull crowds toward a full zone.
- **The season model changes the economics.** NIBIRU runs daily for weeks, so the engine learns baseline flows.
- **Minors attend.** Several NIBIRU events admit 14+ with parental consent ([K-Pop Days](https://zilesinopti.ro/evenimente/nibiru-k-pop-days-2026/)); alcohol rewards must be age-gated.
- **Activations already exist.** Both events run brand activations, sports, gaming and attractions; the game routes people to them rather than adding new programming.
 
## Users and jobs-to-be-done
 
Five users touch the system; the fan and the ops lead are the two the hackathon demo must satisfy.
 
| User | Job to be done | What they see | Success signal |
| --- | --- | --- | --- |
| Fan (solo) | "Don't waste my night in queues; give me stories to post." | Phone app (PWA) + wristband LED/haptic | Less time queuing, recap shared |
| Squad (2–6 friends) | "Keep us together and give us something to compete on." | Squad tab, shared quest progress, leaderboard | Squad quests completed, regroup time |
| Ops lead / crowd manager | "Tell me where it's about to go wrong, and give me a safe lever." | Control-room dashboard: heatmap, alerts, quest approvals | Peak queue length, time-to-clear, zero density breaches |
| Activation / partner team | "Get people to my activation when it has room, and show me it worked." | Activation view: live footfall, quest results, busy and empty hours | Footfall lift vs holdout, quest completions |
| Artist / stage manager | "Fill my early set and reward the people who came." | Stage panel: live crowd fill, "secret set" unlock trigger | Crowd fill in first 15 min of set |
 
## Attendee experience: the game
 
The fan plays an open-world game where the festival site is the map, stages and bars are districts, and the wristband is the only controller needed. The phone adds a richer view but is never required to earn progress.
 
### Core loop
 
1. **Explore:** tap game points (stage entry posts, totems, bars) to discover districts and log presence.
2. **Get a mission:** quests appear on LED walls, on the reader screen whenever you tap, and in the app.
3. **Act:** go somewhere, at a time, with your squad, and tap.
4. **Earn:** XP ("Respect"), badges and real rewards credited to the wristband wallet.
5. **Show off:** recap card, squad leaderboard, unlocks.
 
### Feature set
 
| Feature | How it works | Offline? | Hackathon |
| --- | --- | --- | --- |
| Auto-logged artist recap | Stage-entry taps + dwell time matched to the set schedule produce "You saw 11 artists, 6h 40m of music"; shareable card at night's end | Logged offline, rendered on sync | Yes |
| Live wait heatmap | Bar, toilet, gate and merch queue times estimated from tap rates | App shows last cached map + LED walls show live | Yes |
| Side quests | Timed missions: "Be at Stage 3 in 10 min for the opener, tap in, win activation credit" | Claimed by tapping the band at any reader, offline | Yes (core) |
| Squad challenges | Squad formed by tapping each band in turn at the same reader; challenges like "all 4 tap at the Promenade totem within 5 min" | Yes, reader-side | Stretch |
| Wanted level / streaks | GTA nod: a 1–5 star "Hype level" rises with streaks of quests; high levels unlock better quests | Yes | Yes (cosmetic) |
| Real rewards | Activation credit, Fast Lane entry, secret-set access, merch discount, partner samples, ride or attraction passes (no drink credit) | Stored on band, checked at POS/gate | Yes (activation credit + Fast Lane) |
| Secret sets | Unannounced sets unlocked when a quest chain completes; only bands that finished the chain open the gate | Yes | Demo as scripted moment |
 
### Design rules
 
- **Never punish safety behaviour.** Quests never reward rushing, crowd-surfing or staying past exhaustion; no quests near the front-of-stage pit.
- **Wristband-first, phone-second.** A fan with a dead phone can still play and claim every reward.
- **Short quests.** 5–20 minutes, so missing one costs nothing.
- **Age-aware rewards.** Under-18 bands never receive alcohol credit; they get non-alcoholic or merch rewards instead.
 
## Organizer AI: the crowd-steering engine
 
The engine runs a sense → predict → decide → act → measure loop every 60 seconds per zone, and a human ops lead approves anything above a set risk level.
 
### 1. Sense: telemetry inputs
 
| Source | Signal | Already exists? |
| --- | --- | --- |
| POS taps (bars, food, merch) | Transactions/min per counter, service time between taps | Yes: Banca Transilvania cashless |
| Gate and top-up taps | Entries/exits per gate (Event Platform Systems check-in), top-up queue rate | Yes |
| Game-point taps (new) | Presence at stage posts and totems | New hardware |
| Private Wi-Fi access points (optional) | Anonymous count of phones near each access point → density | New hardware |
| Schedule + weather | Set times, headliner draw, heat/rain | Yes |
| Staff reports | One-tap "queue long here" from stewards' handhelds | New, cheap |
 
### 2. Predict
 
- **Queue length and wait time.** Estimate arrival rate from tap/count streams and service rate from time between POS taps; wait ≈ people in line ÷ service rate (Little's Law). Calibrate with steward reports.
- **Short-horizon forecast (10–30 min).** Per-zone forecast driven by the set schedule (headliner ends → bar surge) and walk times on the real site: a fluid-queue model corrected online from taps, since no historical tap data exists yet. Add gradient-boosted trees on its residuals once a season of data exists ([algorithms/04](../algorithms/04-sensing-and-forecasting.md)).
- **Anomaly flags.** "Bottleneck forming" (forecast wait above threshold), "quiet stage" (fill below expected for that slot), "exit surge" (end of headliner). Each flag carries a confidence score.
 
### 3. Decide
 
- **Action menu:** spawn a quest pulling people *to* an under-used area, point people to an activation or attraction with spare capacity, open a Fast Lane, nudge a squad, or simply post a wait-time message.
- **Optimizer:** maximise expected queue reduction and activation footfall, subject to hard limits: destination density below cap, no routes through pinch points, reward budget per activation, max quests per fan per hour.
- **Learning reward sizes:** a bandit tries reward sizes (information only vs 5 vs 10 vs 15 lei credit) in a few coarse context buckets and learns the cheapest that moves enough people; a full contextual bandit once there are ~5,000 offers ([algorithms/06](../algorithms/06-offer-and-reward.md)).
- **LLM role (narrow):** writes quest copy in Romanian and English and summarises incidents for the ops lead. It never decides where crowds go; the optimizer does.
 
### 4. Act: output channels
 
- **LED walls:** quest card with countdown, destination arrow and partner logo, pushed to a display player per screen over the private Wi-Fi (LED network to be confirmed).
- **Wristbands:** NFC-only, so nothing is pushed to the band; any tap at a reader shows the fan's active quest on the reader screen and records progress.
- **App:** push when signal exists; otherwise picked up at next sync.
- **Stewards:** handheld alert for staffed interventions (opening extra bar lanes).
 
### 5. Measure
 
Each quest is a mini experiment: compare the zone's wait time and the destination's fill against the forecast without the quest. That gap is the "lift" reported to ops and to the activation partner.
 
### Human in the loop
 
| Risk tier | Example | Approval |
| --- | --- | --- |
| Low | Wait-time message, a quest for fewer than 50 people | Auto |
| Medium | Quest for 50 people or more, Fast Lane opening | Ops lead one-click approve, auto-expires in 2 min |
| High | Anything near a zone above 80% density cap | Blocked; alert only |
 
## Offline-first architecture
 
Each area of the site gets an edge hub that stores taps and runs quests locally, so the game and the safety rules keep working when cell signal and uplink drop; the core catches up when the backbone returns.
 
**Diagram (three layers, in the live doc):**
1. *On the ground:* wristband (NFC UID + wallet), POS + gates (existing taps), game totems (new NFC readers), LED walls (quest cards), fan app/PWA (cached map, recap, quests).
2. *Zone edge hub, one per area, runs with no uplink:* local tap store (every tap kept on-site, replayed on reconnect), quest cache + rules (density caps enforced with no uplink), sync agent (private venue Wi-Fi backbone to core).
3. *Core, control room and cloud:* ingest + stream → predict → decide → quest service; plus ops dashboard, sponsor/activation portal, reward ledger, LLM copywriter.
 
Taps flow down, quests flow up. Readers talk to the hub over the venue's private network, never over fans' mobile data.
 
### Key technical choices
 
- **Identity:** the existing NFC wristband UID, hashed. No new device for fans.
- **Tap event schema (agree first):** `band_hash, reader_id, zone_id, type (pos|gate|totem|redeem), amount, ts, hub_seq`. The hub sequence number lets the core de-duplicate replayed events.
- **Offline rewards:** the hub holds a signed list of active quests and each band's claims; redemption is checked locally, then reconciled. Small double-spend risk is accepted and capped per band.
- **Backbone:** the private Wi-Fi that links bars and stages; a small LoRa link only for totems outside its coverage (a tap is under 100 bytes).
- **Wristband cues:** bands are NFC-only, so nothing is pushed to the band; LED walls, reader screens and the app carry every quest.
- **Stack suggestion for the hackathon:** a Lovable-built web app on Vercel with Supabase as the backend; see Build architecture and stack under Hackathon MVP.
 
## Second channel: phone telemetry from the festival app
 
The NFC taps stay the ground truth; the app adds a richer but patchier layer: where opted-in fans are between taps, what they intend to do next, and how good the network is around them. Treat every phone signal as a sample, never a census.
 
| Signal | What it tells us | Quality | Platform limits |
| --- | --- | --- | --- |
| Foreground GPS | Position on the map while the app is open | Good outdoors; 5–15 m typical | Only while open, unless background permission |
| Background location | Zone changes during the night | Coarse | iOS region monitoring depends on Wi-Fi/cell signals, so small zones are unreliable ([Apple forums](https://developer.apple.com/forums/thread/766956)); force-quit apps may not be relaunched on iOS 26 ([Apple forums](https://developer.apple.com/forums/thread/826964)); Android 14 needs "Allow all the time" plus a declared location foreground service ([Android](https://developer.android.com/about/versions/14/changes/fgs-types-required)) |
| Fixed BLE beacons at zones | Which zone the phone is in, also indoors | Good at zone level | iOS background scans are slowed and must name the service UUID ([Core Bluetooth](https://developer.apple.com/library/archive/documentation/NetworkingInternetWeb/Conceptual/CoreBluetooth_concepts/CoreBluetoothBackgroundProcessingForIOSApps/PerformingTasksWhileYourAppIsInTheBackground.html)) |
| Wi-Fi association (which access point) | Phone counts per access point = density per area | Good, needs no app | Only phones on a venue SSID; research shows it works at dance events ([Journal of Big Data](https://link.springer.com/10.1186/s40537-019-0194-3)) |
| Nearby phones seen over BLE | Relative crowd density around the user | Rough; needs calibration | Early festival studies used a few phones as probes ([EPFL, Paléo](https://infoscience.epfl.ch/record/169801?ln=en)); iOS hides background adverts from non-Apple scanners ([Apple forums](https://developer.apple.com/forums/thread/773100)) |
| Motion (still / walking / dancing) | Dwell, queueing, leaving a stage | Good | On-device only; send the label, not raw data |
| App intent | Saved sets, map searches, quest accepts and ignores | Strong predictor of next moves | None |
| Network quality seen by the app | Round-trip time and failed syncs by zone = live dead-zone map | Good | None |
| Battery level | Who is about to drop off; adapt sampling | Good | None |
| Self-reports | "Queue long here", "lost my squad", help button | Sparse but high value | None |
 
**How the engine uses it:** fuse, don't replace (taps and Wi-Fi counts give the absolute level; app samples give direction and intent); calibrate per zone against tap counts; use quest accepts/ignores as fast feedback.
 
**Consent tiers:** 0 = no app (NFC taps only, aggregate); 1 = app in foreground (location and zone while open, intent, network quality); 2 = squad mode (explicit opt-in, time-boxed: background zone changes, motion label, squad proximity). All tiers send pseudonymous, zone-level data; raw GPS tracks stay on the phone unless the fan shares location with their squad.
 
**App build choice:** a PWA is enough for the hackathon. The real app should be native (or cross-platform with native modules): background location, BLE beacon scanning and reliable offline storage are limited in mobile browsers, especially on iOS.
 
## Connectivity in big crowds
 
Assume the phone's network is bad exactly when it matters most (end of a headliner set) and design the app so a fan never waits on the network to play, claim a reward or get a safety message.
 
### Why networks fail at 100,000+ people
 
- **Cell capacity is fixed per cell.** Capacity can be doubled or tripled, not multiplied a thousandfold, and bodies absorb the signal ([The Guardian](https://www.pressreader.com/usa/the-guardian-usa/20230826/282218015348150)).
- **Signalling overloads before data does.** Control channels run out, so phones show full bars yet can't send anything.
- **Everyone acts at once.** A set ends, 50,000 phones open the app and post videos in the same minute.
- **Wi-Fi is shared airtime.** Stadium designs plan for about 150 devices per overhead radio and turn off 2.4 GHz for clients ([HPE Aruba](https://arubanetworking.hpe.com/techdocs/aos/wifi-design-deploy/design-guides/lpv/_print/)). A private network fine for bars and readers would collapse if opened to the whole crowd.
 
### Network design rules for the private Wi-Fi
 
1. Keep it private for operations: separate SSIDs/VLANs for POS and readers, edge hubs and LED players, and staff; priority for POS and safety traffic. Fans don't join it.
2. Small cells, 5/6 GHz only, directional antennas at bars and stages, short DHCP leases, no captive portal on operations SSIDs.
3. Each zone runs on its own: the edge hub keeps the zone working if the backhaul drops.
4. Optional public Wi-Fi only in planned hotspots (top-up points, rest areas), sized for capacity.
 
### App patterns for spotty connections
 
| Pattern | What it does |
| --- | --- |
| Pre-load everything | Map, schedule, quest catalogue, activation list and images download at check-in, on the shuttle or at the gate. |
| Signed quest schedule | Quests are pre-signed with time windows, so the app can show and accept a quest offline; the tap at a reader confirms it. |
| Beacons carry the live quest | Fixed BLE beacons broadcast a short quest code; the app looks it up in its cached catalogue. |
| Outbox with idempotent events | Every event gets a unique ID (device + sequence number) and waits in a local queue; resends never double-count. |
| Priority classes | Safety messages first, then reward claims, then squad updates, then telemetry. |
| Tiny batches | Compact binary format, a few hundred bytes per batch, no images or video in the sync path. |
| Backoff with jitter | Retries spread out randomly so 50,000 phones don't reconnect in the same second; the server can tell clients to slow down. |
| Clear offline state in the UI | "Saved, will sync" instead of spinners; rewards show as "pending" until a reader confirms them. |
| One source of truth per item | Reward ledger: the edge hub decides. Squad state: merges cleanly whoever syncs first. |
| Safety over every channel | Emergency messages go out on LED walls, reader screens, beacons and push at once; SMS as a last resort ([Selectra](https://selectra.co.uk/mobile/news/no-signal-at-festivals-why-and-what-to-do)). |
 
**Phone-to-phone (stretch):** Android's Nearby Connections works fully offline ([Google](https://developers.google.com/nearby/connections?authuser=7)), and mesh apps such as Bridgefy reach about 100 m per hop ([App Store](https://apps.apple.com/de/app/bridgefy-offline-messages/id975776347)). Cross-platform iOS–Android mesh is unreliable in the background, so use it only for squad regroup pings, never for rewards or safety.
 
**For the hackathon:** show it, don't claim it: an offline toggle in the fan PWA, an outbox counter that fills while offline and drains with visible backoff, and a reward that shows "pending" until confirmed.
 
## Activations and on-site activities
 
Every quest points at something the organizers already run, so the game adds no new programming: it is a routing layer over existing activations, attractions and shows.
 
| Activity (existing) | Where | Quest idea | Crowd-steering use |
| --- | --- | --- | --- |
| Brand activations, urban art, sports, gaming and lifestyle zones ([Beach, Please!](https://beach-please.ro/news/black-friday-discounts)) | Beach, Please! site | "Collect the set": tap 5 activation zones in one night | Spread load across activations; lift quiet ones |
| Free concerts on NIBIRU Center Stage ([Zile și Nopți](https://zilesinopti.ro/nibiru/evenimente-promenada-nibiru/)) | Promenade | "Be there for the opener": tap in within 10 min of set start | Fill early sets; empty bar queues before a headliner ends |
| Street performers, acrobats, dancers, caricaturists ([Zile și Nopți](https://zilesinopti.ro/2026/07/03/cat-costa-experienta-completa-la-nibiru/)) | Promenade | Pop-up quests timed to each show start | Pull people to the quiet end of the promenade |
| Panoramic wheel, zipline, Roller Rink, amusement park ([Zile și Nopți](https://zilesinopti.ro/2026/09/08/nibiru-incheie-primul-sezon-2026/)) | Promenade | "Sunset ride" window; ride chain of 3 in an hour | Shift early-evening crowds; balance ride queues |
| Padel and basketball courts | Promenade | Staff-verified challenge (e.g. 3-point shots) | Engagement in quiet hours |
| Planet Museum, MINA immersive installation, TaranTerra, reptile exhibit | Promenade | "Planet collector" lore trail | Shade and indoor relief during heat |
| Gaming internet café | Promenade | Mini-tournament; winners unlock secret-set access | Late-night quiet zone |
| Hype Play family zone, 5,000 m² ([G4Media](https://www.g4media.ro/mina-si-noriel-intra-in-universul-nibiru-transformand-costinestiul-intr-un-spatiu-al-imaginatiei-si-al-experientelor-pentru-familii-si-copii.html)) | NIBIRU | Kids' badge trail on the parent's band | Family-safe quests; no alcohol rewards |
| The Fool Comedy Club, Beer Garden, Hype Arena ([Zile și Nopți](https://zilesinopti.ro/?p=868563)) | NIBIRU | "Early seat" quests before a show | Even out arrivals at ticketed venues |
| Genius Fast Lane gate by eMAG ([StartupCafé](https://startupcafe.ro/?p=99563)) | Beach, Please! entrance | Model for Fast Lane as a quest reward | Gate load balancing |
| BT Pay top-up vouchers ([Banca Transilvania](https://www.bancatransilvania.ro/files/app/media/Regulament-oficial/Campanie/2026/regulamentul-oficial-al-campanieiregulamentul-oficial-al-campaniei-bt-pay-beach-please-2026.pdf)) | Cashless wallet | Model for top-up credit as a quest reward | Reward that redeems at any bar |
 
**What activation teams get:** live footfall per activation (taps per 10 minutes vs. its usual level); quest results (how many fans each quest moved, with lift vs. a holdout group); timing insight (when each activation is empty or overloaded); aggregates only, never a list of band IDs.
 
**Potential concept: monetization (not in scope).** Flagged for later only, not designed: partner-funded quest packages, fees tied to verified visits, paid Fast Lane next to the earned one, and licensing the ops engine to other events. The hackathon build and pilot plan assume no monetization.
 
## Privacy, safety and compliance
 
Location trails of 155,000 mostly young people are sensitive data under GDPR, so the default is aggregate-only, with the game as an explicit opt-in.
 
- **Two data tiers.** Crowd analytics use aggregated, per-zone counts with no identity. Personal game features (recap, squad, rewards) need opt-in consent at check-in or in the app.
- **Pseudonymous IDs.** The engine sees a rotating hash of the band UID, never name or email; the mapping lives only in the existing ticketing system.
- **Retention.** Raw taps deleted after 30 days; aggregates kept for season baselines; recaps kept until the fan deletes them.
- **Minors (14–17).** No partner-targeted quests by default, no alcohol rewards, parental-consent flag respected; consider excluding under-16 from personal tracking altogether.
- **Partners get aggregates only,** never a list of band IDs.
- **Crowd-safety guardrails are hard-coded, not learned:** density caps, blocked pinch points, kill switch in the control room, and emergency messages override every quest on every screen.
- **Fairness.** Quests are not only for paying VIPs; Fast Lane via quests is capped so it doesn't create new queues.
- **Legal check before launch:** a DPIA and review by the organizer's DPO; it is a hackathon prototype until then. *(This is not legal advice.)*
 
## Hackathon MVP
 
Two people, 24 hours, laptops only, deployed online. A live crowd simulation runs in the ops laptop's browser and writes to Supabase; the audience joins on their phones through a QR code and taps zones on a map as if tapping their wristband. When a tap lands in a zone the engine has flagged, the AI interrupts it with a quest.
 
### In scope
 
- **Live simulation (ops laptop):** ~5,000 agents over a scripted headliner night, running continuously with speed controls (1×, 10×). Bar B is scripted to clog; the gaming zone starts quiet.
- **Audience tap map (`/tap`):** scan a QR code, get an anonymous "virtual band" (a session ID, no login), see the site map with zones. Tapping a zone sends exactly the same tap event an NFC reader would. Audience taps merge with simulated ones and show in their own colour on the ops map.
- **Quest interrupt:** if the tapped zone is flagged, the reply is a quest card instead of "tap OK", e.g. "Bar B: ~18 min wait. The gaming zone bar is 2 min away: tap there within 5 min for 10 lei credit." Accept starts a pending reward; decline logs the original tap and teaches the engine what fans ignore.
- **Engine:** queue estimate, 10-minute forecast, rule-based quest picking. Safety limits visible live: one interrupt per band every 3 minutes, and a cap on how many people a quest can send before it closes.
- **Screens:** `/ops` (heatmap with simulated and audience layers, alert feed, approve button, activation impact card), `/led` (big screen with the QR code and live quest countdowns), `/tap` (audience phone).
- **Offline story:** an offline switch in `/tap`; taps wait in a visible outbox and sync when switched back on.
- **Quest copy:** LLM-written variants generated before the demo and cached; a live call is optional, with a template fallback.
- **Deployment:** web app on Vercel; Supabase for the database, the tap logic and live updates; the simulation runs in the ops laptop's browser (see Build architecture and stack).
 
### Stretch, only if ahead at hour 18
 
- Audience leaderboard of hype levels on `/led`.
- Squad: two phones that tap the same zone within a minute form a squad.
- A real USB NFC reader (e.g. ACS ACR122U, about €46) feeding the same tap endpoint.
- Bandit-tuned reward size.
- Holdout comparison on the impact card (otherwise show forecast vs actual).
 
### Out of scope (say so in the pitch)
 
Real Banca Transilvania and Event Platform Systems integration, real LED network control, physical NFC hardware (stretch only), payments, user accounts (the audience is anonymous), native app, GDPR consent flows beyond a mock screen.
 
### Build architecture and stack
 
Lovable builds the screens, Supabase is the backend, and Vercel hosts the web app. Everything is TypeScript and SQL, with no server of our own to run.
 
| Part | Runs on | Tech |
| --- | --- | --- |
| Screens: `/tap`, `/ops`, `/led` | Vercel | Built in Lovable (React, TypeScript, Tailwind), synced to GitHub, deployed by Vercel on every push |
| Tap endpoint and quest interrupt | Supabase | One Postgres function called over RPC: `tap(event_id, band_id, zone_id, type, ts, source)`. In one transaction it stores the tap, checks whether the zone is flagged, the band's cooldown and the quest cap, and returns "ok" or a quest card |
| Database | Supabase Postgres | Tables: `zones`, `taps`, `zone_state`, `quests`, `quest_offers`, `bands`. A unique `event_id` drops duplicate taps |
| Simulation and engine | The `/ops` tab on the presenter's laptop (the "sim host") | TypeScript loop: ~5,000 agents, wait estimate, 10-minute forecast, quest proposals. Writes zone state to Supabase every 1–2 seconds |
| Live updates | Supabase Realtime | `/ops` and `/led` subscribe to zone state and quest changes |
| Quest copy | Supabase Edge Function or a script run before the demo | Claude API writes RO/EN variants into `quests`; template fallback |
| Offline outbox | `/tap` in the browser | IndexedDB queue, retries with backoff and jitter, replayed through the same `tap()` call |
| QR code | `/led` | `qrcode` library |
| Tests | Laptop | Vitest for the engine; a SQL test script for caps, cooldowns and the density block in `tap()` |
| Load test | Laptop | k6: ~200 virtual phones calling `tap()` |
| USB NFC reader (stretch) | Laptop | Small local script that reads the ACR122U and calls `tap()` |
 
**Why the simulation is not on Vercel:** a Vercel Function stops at its maximum duration, and WebSocket support is in beta and closes at that limit ([Vercel](https://vercel.com/docs/functions/websockets)). Cron on the Hobby plan runs at most once a day ([Vercel](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)). A browser tab can loop all night, and the safety rules stay server-side in `tap()`.
 
**Connection budget:** Supabase Realtime allows 200 concurrent connections and 100 messages a second on Free, and 500 of each on Pro ([Supabase](https://supabase.com/docs/guides/realtime/limits)). So audience phones do not open Realtime: the quest arrives as the reply to the tap, and the countdown runs on the phone. Only `/ops`, `/led` and the sim host subscribe, and the sim host sends at most 2 batched zone updates a second.
 
**Working with Lovable:**
 
- Person B builds the screens in Lovable and connects the team's own Supabase project rather than Lovable's built-in backend ([Lovable](https://docs.lovable.dev/integrations/supabase)), so the deployed app uses the same database.
- Person A writes the SQL migrations, `tap()` and the engine in Claude Code or Cursor, in the same GitHub repo, under `supabase/` and `src/engine/`, folders that Lovable prompts leave alone. Pull before every push.
- Vercel imports the repo through GitHub sync ([Vercel](https://vercel.com/docs/integrations/lovable)); set the Supabase URL and anon key as environment variables.
 
**Gotchas:**
 
- Only one sim host: a lock row in the database; a second `/ops` tab opens read-only.
- Keep the presenter laptop plugged in and awake, with `/ops` in the foreground, because browsers slow timers in background tabs.
- Row Level Security: the anonymous key can only call `tap()` and read zone state; nobody writes to `taps` directly.
- If the audience may pass ~150 phones, or rehearsals plus the load test push messages up, upgrade to Supabase Pro for demo day. Check the project is not paused before you present (assumption: idle free projects can pause).
- Fallback: the Supabase CLI runs the same database locally (needs Docker), with the web app on the laptop and a phone hotspot.
 
**Ownership:** person A owns the database, `tap()`, the simulation and engine, tests and the load test; person B owns the Lovable screens, the map, the outbox, the QR screen and quest copy.
 
### 3-minute demo script
 
1. **0:00** Projector shows `/led` with a QR code: "Join Beach, Please!". Beside it, `/ops`: the simulation at 23:40, headliner about to end.
2. **0:20** The audience scans and gets a virtual band. Presenter: "You're thirsty. Tap Bar B."
3. **0:40** Bar B's forecast crosses the threshold; the engine flags it and proposes a quest; the ops lead approves it on `/ops`.
4. **1:00** The next audience taps at Bar B get interrupted with the quest. `/led` shows the countdown; on `/ops`, audience dots flow toward the gaming zone.
5. **1:40** Phones that accepted tap the gaming zone: "Quest complete, +10 lei", hype level rises.
6. **2:00** The cap hits: the quest closes with "Gaming zone is full now". This is the safety logic working live.
7. **2:20** Presenter switches one phone offline, taps, the outbox shows 1 pending; back online, it syncs.
8. **2:40** Impact card: people moved, Bar B forecast vs actual, queue minutes saved. Close on the pitch line.
 
### Team split (2 people)
 
| Person | Owns | AI tools help with |
| --- | --- | --- |
| A: Engine and backend | Tap and quest event schema, simulator, estimate and forecast, quest rules, interrupt logic, caps and cooldowns, Supabase tables and the tap() function, live-update subscriptions, deployment, load test | Generating the simulator and engine from the schema; tests for caps and cooldowns |
| B: Screens and story | `/tap` map (mobile-first), quest interrupt card, `/ops`, `/led` with QR code, impact card, quest copy, deck, demo script | Scaffolding the UI and map; drafting copy and slides |
| Both | Schema and zone map at hour 0, checkpoints, three rehearsals | none |
 
### 24-hour build plan
 
1. **Hours 0–2, together:** freeze the schema (tap, quest, interrupt reply), draw the zone map (a simple SVG of the site), agree the demo scenario, and deploy a hello-world end to end. Deploy first, not last.
2. **Hours 2–8, split:** A builds the simulator, estimator, tap endpoint and live updates; B builds `/tap` with zones and virtual bands, and `/ops` with the heatmap on mock data.
3. **Hour 8, checkpoint:** a tap from a real phone appears on the deployed ops map.
4. **Hours 8–14, split:** A adds forecast, quest rules, interrupts, caps and cooldowns; B builds the interrupt card, accept/decline flow and `/led`.
5. **Hour 14, checkpoint:** full loop online with 3–4 friends' phones.
6. **Hours 14–18:** A load-tests with ~200 scripted audience clients and adds the outbox; B builds the impact card, the QR screen and the deck.
7. **Hours 18–20:** stretch items only if the loop is solid; otherwise fix bugs.
8. **Hours 20–24:** feature freeze; rehearse three times on the venue Wi-Fi and on a phone hotspot; record a backup video; keep the local Supabase CLI fallback ready.
 
Plan for the irony that a room full of phones can congest the venue Wi-Fi: keep the `/tap` page tiny (under 200 KB, no heavy map tiles) and tell the audience mobile data works too. Sleep in shifts: one person always keeps the build green.
 
## Roadmap, risks and open questions
 
### Roadmap after the hackathon
 
1. **Off-season pilot (NIBIRU winter/spring events):** read-only crowd analytics from existing POS taps; no game. Proves the estimator on real data.
2. **Beach, Please! 2027 (July):** game on one zone (e.g. Promenade + 2 stages), 3–5 existing activations, ops approval for every quest.
3. **NIBIRU 2027 season:** full site, bandit-tuned rewards, season-long activation reports; aim for auto-approval of low-risk quests.
4. **Other events on the same stack** (potential concept, see monetization flag).
 
### Risks
 
| Risk | Mitigation |
| --- | --- |
| Banca Transilvania or Event Platform Systems can't share a live tap feed | Start with batch exports; position as a partner app on their API; fall back to our own game-point readers |
| Quests create new crush points | Hard density caps, staggered quest windows, ops approval, kill switch |
| Fans game the system (sharing bands, tap farming) | One reward per band per quest, cooldowns, anomaly detection on tap patterns |
| NFC-only bands can't receive quests | LED walls, reader screens and the app carry every quest; progress counts on the next tap |
| Activation teams doubt the numbers | Holdout groups and raw-aggregate exports |
| GDPR / minors issues | Aggregate-first design, opt-in, DPIA before pilot |
 
### Open questions for the organizers
 
- What live or near-live data can Banca Transilvania (POS taps) and Event Platform Systems (check-in, band–ticket link, age flags) expose, and through which API?
- Who controls the LED screens, and can a quest card be shown through their content system or a separate display player?
- Does the private Wi-Fi reach every activation and attraction, or do outlying game points need their own link?
- Which existing activations would pilot quests first (e.g. gaming zone, Roller Rink, panoramic wheel)?
- Can reader screens at bars and gates show a short quest message after a tap?
 
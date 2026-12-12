# Findings: repo audit and research for the fan app

2026-12-12. What I found before designing the fan app (`app/`): what the repo already does, where the new ideas conflict with it, and what outside research says. The design itself is in [2026-12-12-fan-app-design.md](2026-12-12-fan-app-design.md).

## 1. What already exists

| Piece | Where | Owner | Notes |
|---|---|---|---|
| Fan screen `/tap`, control room `/ops`, projector `/led` | `src/` | Alexa | React 19 + Vite 8 + Tailwind 4 + TypeScript 7 |
| Tap and quest rules, safety limits | `supabase/migrations/` (`tap()`, `quest_accept()`, `public_snapshot()`, `ops_*`) | Alexa | Contract: `docs/tap-contract.md` (v0.2) |
| Scripted night and quest proposals | `src/engine/engine.ts`, run by the `/ops` tab (the "sim host") | Alexa | Smiley @ Center Stage ends 23:45; Ursus Beer Station clogs; Aryo Gaming starts quiet |
| 3D maps of NIBIRU and Beach, Please! | `map/` | Alexa | Three.js, Apple "Liquid Glass" HUD, both brand themes |
| Planner v2, walking graph, simulator | `algorithms/` | David | Tuned planner with a `beach-please` profile; not wired into `src/` |
| Venue data | `nibiru-data/` | shared | 175 real stands, 145 real events, 749 map features |
| Product plan, personas, design brief | `docs/` | shared | `product-plan.md` is the source of truth for scope |

**Live backend check (2026-12-12, read-only, public key):** the Supabase project answers. `public_snapshot` returns the sim clock and all 11 zones; the simulation was paused (`running: false`) at the time of the check.

## 2. Conflicts and gaps between the new ideas and the repo

| # | Idea | What the repo says | Resolution in the design |
|---|---|---|---|
| 1 | Heatmap of *everything* (bars, food, all stands) | Only 11 zones have live numbers (`zone_state`). The other ~165 stands have none | Status for the other stands comes from the crowd heat (simulated GPS plus audience), shown as Free / Busy / Packed with no minutes. Wait minutes only where the engine computes them |
| 2 | Friends on the map | Contract: no identity, no location trail; `public_snapshot` never returns other bands (tested). Squads are a stretch goal; some fans are 14–17 | Friends come from Bump (concept integration). Two separate channels: anonymous crowd telemetry for heat, friend sharing only between friends. Demo friends are simulated |
| 3 | GPS "universally" | Design brief §6: copy must not imply we know where the fan is beyond the last tap. Plan: consent tiers 0/1/2, PWA gets foreground location only | GPS is opt-in, foreground only in the PWA; the server keeps only each device's latest cell plus anonymous per-cell counts. The brief's copy rule is updated for the opted-in case |
| 4 | Quests list ("primary quests thing") | A quest only arrives as the reply to a tap at a crowded zone (`tap()` step 7). No call lists quests | The Quests tab shows your active quest, rewards, hype and history. Offers still arrive on a tap. Advertising open quests would pull people to the crowded zone |
| 5 | Artist notifications with a path | Stages are no-quest zones (`quest_allowed = false`); no urgency copy toward stages | Set reminders are calm ("leave in 9 min"), never a reward, and show no route when the stage is at or above 80% full |
| 6 | Push notifications | iOS Web Push needs a Home Screen install and a push sender | In-app banners for everyone; real Web Push only as a stretch for the presenter's installed phone |
| 7 | "Public simulates crowds" | Audience taps only add dots and quest accepts; waits are scripted (`docs/simulation.md`) | The fan app adds its own crowd layer: each phone's position plus a "drop a crowd" demo control, visible on the crowd lens. Alexa's waits still don't react (her engine) |
| 8 | NIBIRU + Beach, Please! look | Design brief uses indigo + hot pink (`src/index.css`); `map/` uses the official palettes (NIBIRU pastel pink, Beach, Please! acid green) | New design language "Seaglass" for `app/` only. The brief stays as the spec for Alexa's screens |
| 9 | Beach, Please! app | No Beach, Please! set times or live scenario in the repo; the database holds one NIBIRU night | Beach, Please! edition runs a local scripted night first; a live quest loop is a stretch |
| 10 | Path shapes for the "river" | `algorithms/data/zone-walk.json` has walk times between zones, not path geometry | Export the walking grid from `algorithms/prototypes/walkgraph.py` and route on the phone |
| 11 | Ownership | Alexa owns `src/`, `supabase/`, `map/`, `docs/`, `scripts/` | All new work lives in `app/` (and `algorithms/` for the grid export). Nothing of Alexa's is edited |

Other things the ideas missed:

- **The recap** ("you saw 3 artists, 2h of music") is the plan's headline fan feature.
- **Must keep from `/tap`:** the offline outbox (it is in the demo script), the emergency override, rewards shown as pending until a reader confirms.
- **Engine detail worth knowing:** a quest only reaches a phone if the zone's flag is `bottleneck`, Alexa's `/ops` tab is running as sim host, and ops approved it.
- **The quest completes only for early finishers.** After approval, simulated agents fill Aryo Gaming to 80% in about 90 real seconds at 1× (`src/engine/engine.ts`: 60 agents per festival minute, fill = 0.22 + moved/900). From then on a destination tap returns `reward_pending_zone_full` (`supabase/migrations/0002_functions.sql`, completion check). This is the designed safety beat, but the demo has to be timed around it.
- **Only the 11 game zones accept taps.** `tap()` returns `unknown_zone` for any other place.
- **The festival clock runs 6× real time at 1×** (0.1 festival minutes per real second) and is minutes since 00:00. `public_snapshot` says whether the sim is running but not whether the host tab is alive; a stalled host shows only as a clock that stops moving.
- **The live sim had run far past the scripted night** at the time of the check (clock 1890.9, about 07:30 the next morning), so press Reset on `/ops` before rehearsals.

## 3. Platform research

**Native iOS is not possible from the MacBook A1707.** macOS 12 Monterey tops out at Xcode 14.2 with the iOS 16.2 SDK, which cannot run apps on iPhones with iOS 17 or later; Apple stopped shipping device support files from iOS 17, and the CoreDevice workaround reported for Xcode 14.3.1 does not work on 14.2 ([Apple Developer Forums](https://developer.apple.com/forums/thread/730947), [thread 750442](https://developer.apple.com/forums/thread/750442), [thread 776722](https://developer.apple.com/forums/thread/776722)). The iPhone 14 Pro Max runs a current iOS, so a native build would need a newer Mac. Native would also fail the demo: the audience must open the app from a QR code without installing anything.

**A Progressive Web App (PWA) is the right fit.**

| Capability on iPhone (iOS 26) | Status |
|---|---|
| Add to Home Screen, full-screen | Yes; since iOS 26 every site added to the Home Screen opens as a web app by default ([heise](https://heise.de/-10749652)) |
| Offline app shell and data (service worker, IndexedDB) | Yes |
| Foreground geolocation | Yes (needs HTTPS). One unanswered forum report asks whether iOS 26 broke it for PWAs ([Apple Developer Forums](https://developer.apple.com/forums/thread/804381)): test on the device early |
| Background location, Background Sync | No ([firt.dev](https://firt.dev/notes/pwa-ios/)) |
| Web Push | Only for installed Home Screen web apps (iOS 16.4+) ([MagicBell](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide)) |

The Note 20 Ultra (Chrome on Android) supports more (push without install, vibration) and is the second test device. The MacBook is useful as the projector or crowd-lens machine; whether its Safari can inspect an iOS 26 page is untested.

## 4. Bump

- Bump is a friend location-sharing app by amo, from the team behind Zenly ([App Store](https://apps.apple.com/us/app/-/id6471519217)). Features: live friend map, a "bump" when friends meet, a scratch map.
- **No public API or developer program found.** The only contact in the listing is love@amo.co. A real integration needs a partnership with amo.
- Bump is on site: entity `bump` (category entertainment, 43.96557 N, 28.642382 E) in `nibiru-data/entities.json`, and "Bump App" is listed among the brand partners on the official 2026 map (`map/docs/nibiru-research.md`). No public write-up of what Bump did there was found.
- So the fan app shows Bump as a **concept integration**, labelled as such, with no Bump logo until the organizers or amo agree.

## 5. Beach, Please! 2026

- 8–12 July 2026 at NIBIRU, Costinești, fifth edition; minimum age 14 ([Zile și Nopți](https://zilesinopti.ro/?p=800331)).
- Three stages: the Beach, Please! main stage, The Essence, and NIBIRU Arena ([Știrile ProTV](https://stirileprotv.ro/divers/beach-please-2026-programul-pe-zile-reguli-de-access-si-tot-ce-trebuie-sa-stii-despre-festival.html)).
- Headliners named in the press: Future, Playboi Carti (rescheduled), Don Toliver, Yeat, Tyla, Quavo ([Euronews](https://www.euronews.ro/articole/beach-please-2026-bilete-line-up-program-pe-zile-check-in-reguli)). 155,000 people on day 3 ([Zile și Nopți](https://zilesinopti.ro/tag/beach-please/)).
- **Per-stage set times were not found yet.** Collect them from beach-please.ro or the official app during the build; if they can't be verified, label the demo schedule as a demo schedule.
- **The official Beach, Please! app already has lineup favourites, artist alerts and a map** ([App Store](https://apps.apple.com/az/app/beach-please/id6517347898)). Artist tracking alone is not new; ours differs by combining it with crowd-aware routing, leave-time and friends.
- Next edition listed as 7–11 July 2027 ([festt.io](https://festt.io/en/festivals/beach-please)); treat as unconfirmed.

## 6. NIBIRU data facts the design relies on

- Demo night is 4 September 2026 (event 298). Real events that night: Pia Ioana 21:00–22:00 and Smiley 23:00–23:45 at Center Stage; Jean de la Craiova 23:30–01:00 at the Beer Garden (`nibiru-data/events.json`). The scripted night starts at 23:38.
- Artist names are inside event titles ("Irina Rimes & Theo Rose @ NIBIRU Center Stage"), so following an artist needs title parsing.
- Wait/walk trade-off from `algorithms/10-parameters.md`: one minute waiting feels like 1.10 minutes walking (1.5 for stalled queues). Acceptance drops about 16% per walking minute.
- Map projection origin 43.964672 N, 28.643956 E, shared by `map/shared/geo.js` and `algorithms/prototypes/walkgraph.py`.

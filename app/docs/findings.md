# Findings: repo audit and research for the fan app

2026-12-12. What I found before designing the fan app (`app/`): what the repo already does, where the new ideas conflict with it, and what outside research says. The design itself is in [2026-12-12-fan-app-design.md](2026-12-12-fan-app-design.md).

## 1. What already exists

| Piece | Where | Owner | Notes |
|---|---|---|---|
| Fan screen `/tap`, control room `/ops`, projector `/led` | `src/` | Alexa | React 19 + Vite 8 + Tailwind 4 + TypeScript 7 |
| Tap and quest rules, safety limits | `supabase/migrations/` (`tap()`, `quest_accept()`, `public_snapshot()`, `ops_*`) | Alexa | Contract: `docs/tap-contract.md` (v0.2) |
| Scripted night and quest proposals | `src/engine/engine.ts`, run by the `/ops` tab (the "sim host") | Alexa | Smiley @ Center Stage ends 23:45; Ursus Beer Station clogs; Aryo Gaming starts quiet |
| Maps of NIBIRU and Beach, Please! | `map/` | David (rebuilt 2026-12-12, see §7) | Verified data layer, 2D and semi-3D renderers in `map/web/` |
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
| 11 | Ownership | Alexa owns `src/`, `supabase/`, `docs/`, `scripts/`; `map/` and `algorithms/` are David's | All new work lives in `app/`; map changes the app needs go in `map/`. Nothing of Alexa's is edited |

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

**Correction (afternoon):** "native is impossible" was too strong. It is impossible through Xcode on this MacBook, but a React Native app runs on the iPhone without a Mac through Expo Go. See §8.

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
- Map projection origin 43.964672 N, 28.643956 E, shared by `map/web/core/project.js`, `map/tools/geo.py` and `algorithms/prototypes/walkgraph.py`.

## 7. Update, 2026-12-12 afternoon: what changed in the repo

Checked at `origin/main` 5539c9c.

### 7.1 The rebuilt map (`map/`, David's)

| Piece | What the app gets from it |
|---|---|
| `map/data/built/nibiru.json`, `beach-please.json`, `context.json` | One schema for both editions, in local metres, every place with `src` and, where fitted, `err_m` (`map/docs/data-format.md`). Places carry categories, `crowdX/crowdY` for stages, and links to buildings |
| `map/web/core/` | Projection, 2 m walk grid, A* with a per-cell `cost(i)` hook, heat field and colour ramp. The `cost` hook is exactly the crowd penalty the river needs, so the planned walking-grid export from `algorithms/` is no longer needed |
| `map/web/render2d/map2d.js` | SVG map plus Canvas heat: `setHeat`, `setRoute`, `select`, `flyTo`, `fit`, `on('select')` |
| `map/web/render3d/map3d.js` | Three.js semi-3D map with the same API plus `setTilt`; good for the projector |
| `map/web/editions/themes.js` | Edition palettes and category metadata |
| `app.html?place=<id>` | A deep link "used by the fan app" |

Checked by screenshot at 390 × 844 (iPhone width): the controls fit and the 3D view renders. Points for the app:

- The map opens on the whole site (town and sea included), so the venue starts small. The app should open zoomed on the venue.
- **The palettes differ from the first Seaglass draft.** NIBIRU is a light map with hot pink `#ff3db8`; Beach, Please! is dark with `#c6ff00`. The heat ramp is blue → yellow → orange → red and avoids green and pink on purpose, so it never clashes with either brand. The app follows the map's tokens (one source of truth), and therefore **"Free" is not green**: on Beach, Please! green is the brand accent.
- Three.js comes from jsDelivr and fonts from Google Fonts. For offline use the app bundles both instead.
- Later the same afternoon (commit a6b256c) David removed the old Gemini map and added:
  - the OSM-surveyed site fence with its gates, and the railway crossings;
  - an `entry` per place (its walkable front, from the official facing tables). Routes should end there;
  - a Python reference walk grid with a `gridCheck` (the JS grid matches within 0.2%);
  - operations data: NIBIRU season, hours, prices and capacities, and the Beach, Please! 2026 timetable (136 sets with start times, confidence and sources).
- **All 11 game-zone ids are also map place ids** (`ursus-beer-station`, `aryo-gaming`, …), so Alexa's zone numbers land on the map's pins with no mapping table.
- **Pan and zoom re-render the whole SVG.** `map2d.js` sets the SVG `viewBox` on every pointer move, and the pin overlay recomputes every pin. That is the biggest risk for a smooth feel on the iPhone; the plan measures it first and switches to moving a cached layer with a CSS transform during a gesture if it's slow.

### 7.2 Alexa's new work

- **Partner quests** (`docs/superpowers/specs/2026-12-12-partner-quests-design.md`): a brand's on-site activation runs as a quest. It launches by itself when a bar is a bottleneck, the stand is within 5 minutes' walk and nothing near it is 80% full. Only eligible fans see it in the app: 18+, partner offers switched on, matching interests and language. The pop-up names the brand, says "Partner quest" and shows the partner's disclaimer. Completion is a tap at the stand's own tap point. **This is the "free stuff" idea, already designed**: the fan app shows partner quests next to crowd quests.
- **Profile** (`/profile`): optional age band, interests and language, with consent switches that are off by default. The fan app needs the same profile (copied pattern, same calls) for partner quests to reach a phone.
- **Rebuild guide** (`docs/rebuild/`): part 8 is the fan app. It names our design doc as the authority and expects the app to use the map's data and core (part 7) rather than its own. It says parts 6 to 8 are David's.
- **Her demo script** (`docs/product-plan.md` §11.5) is 3 minutes on `/tap`: thirsty → tap the bar → approve → quest → complete → the cap hits → offline → impact card. The show in the design (§6) keeps those beats in that order.

### 7.3 Demo research

- **Google I/O 2016 "Paper Planes"**: the audience folded and threw planes from a web page on their phones onto the 50-foot stage screen. Messages went over WebSockets and were throttled to a maximum visible number per second, so the screen stayed readable. 40,000 planes were thrown in the 30 minutes before the keynote ([Active Theory](https://medium.com/@activetheory/websocket-network-40a181e438b9), [9to5Google](https://9to5google.com/2016/09/21/the-paper-planes-tech-demo-from-google-io-2016-is-now-on-the-play-store/)). Lesson: one simple gesture per phone, the payoff on the big screen.
- **Audience joining** ([AhaSlides](https://ahaslides.com/blog/how-to-run-live-quiz-large-audience/)): show the QR code while people are still arriving; no download, no login; test the join on the venue network; rehearse the whole sequence; when everyone sees one screen, the host sets the pace.
- **Crowd light shows** ([PixMob](https://en.wikipedia.org/wiki/PixMob), [Xyloband](https://en.wikipedia.org/wiki/Xyloband)): festival and concert audiences already know the ritual of wristbands lighting up together. Phones held up showing the same colour are the web version of it.
- **Supabase Realtime, free plan** ([Supabase](https://supabase.com/docs/guides/realtime/limits)): 200 concurrent connections, 100 messages per second, 100 channel joins per second, per project. The fan-layer project has its own budget, separate from Alexa's.

## 8. Platform research, second pass: native or web on the iPhone

Researched 2026-12-12. Labels as found: confirmed, likely, unconfirmed.

**Expo (React Native) without a Mac**

- The latest is Expo SDK 58 (15 October 2026, React Native 0.88). The App Store Expo Go supports only that one SDK; after Expo Go updates itself, a project on an older SDK stops opening (confirmed: [SDK 58](https://expo.dev/changelog/sdk-58), [version mismatch](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)).
- Everything the app would need is inside Expo Go: native tabs (the iOS 26 Liquid Glass tab bar), form sheets, `expo-glass-effect`, `@expo/ui`, Skia, Reanimated, gesture handler, haptics, blur, foreground location (confirmed: [Expo Go package list](https://github.com/expo/expo/blob/sdk-58/apps/expo-go/package.json), [native tabs](https://docs.expo.dev/versions/latest/sdk/router/native-tabs/), [glass effect](https://docs.expo.dev/versions/latest/sdk/glass-effect/)).
- **Only the owner can open it.** Since May 2026 Expo Go loads only EAS Update projects you own, and since September 2026 a dev-server project needs the same account signed in on the phone and the laptop ([May 2026](https://expo.dev/changelog/expo-go-loading-changes-may-2026), [Expo Go 57](https://expo.dev/changelog/expo-go-57-login)). So it can never be the audience's app.
- A published update runs without the laptop (free plan) ([QR codes](https://docs.expo.dev/more/qr-codes/), [pricing](https://expo.dev/pricing)). Opening it offline is not documented; the source waits up to 60 s for the network before using the cache (unconfirmed, [source](https://github.com/expo/expo/blob/sdk-58/apps/expo-go/ios/Exponent/Kernel/AppLoader/EXAppLoaderExpoUpdates.m)).
- A standalone app without the paid Apple program: cloud signing needs the paid program; a free Apple ID gives 7-day apps, at most 3 ([Expo](https://expo.dev/blog/apple-developer-program-explained-free-vs-paid), [Sideloadly](https://sideloadly.io/)). Building the IPA still needs Xcode on macOS.
- OpenCore Legacy Patcher supports this MacBook (MacBookPro13,3) for Ventura, Sonoma and Sequoia; Tahoe only in a pre-release that warns of crashes and data loss ([models](https://dortania.github.io/OpenCore-Legacy-Patcher/MODELS.html), [releases](https://github.com/dortania/OpenCore-Legacy-Patcher/releases)). Sequoia tops out at Xcode 26.3, enough for Expo SDK 55 but not 58 ([Xcode requirements](https://developer.apple.com/xcode/system-requirements/)).
- iOS 27 shipped on 14 September 2026 and supports the iPhone 14 Pro Max, so the phone may already be past iOS 26 (likely, [9to5Mac](https://9to5mac.com/2026/09/09/apple-confirms-ios-27-release-date-september-14/)).

**What the web can and can't do on the iPhone**

- **Frame rate:** pages render at about 60 fps by default because of Safari's "Prefer Page Rendering Updates near 60fps" flag; switching it off (Settings, Apps, Safari, Advanced, Feature Flags) gives 120 Hz (confirmed, [heise](https://heise.de/-11174983)). Home Screen web apps likely follow the same flag ([WebKit 272226](https://bugs.webkit.org/show_bug.cgi?id=272226)).
- **Haptics:** none. No Vibration API ([caniuse](https://caniuse.com/vibration)); the switch-element trick was patched in iOS 26.5 ([ios-haptics](https://unpkg.com/ios-haptics@3.1.1/README.md)).
- **View Transitions:** yes, since Safari 18 ([release notes](https://developer.apple.com/documentation/safari-release-notes/safari-18_2-release-notes)).
- **Liquid Glass:** only a frosted blur. Safari ignores SVG filters in `backdrop-filter`, which is how Chromium fakes the refraction ([WebKit 245510](https://bugs.webkit.org/show_bug.cgi?id=245510)). A WebGL effect over the map could imitate it, since we draw the map ourselves (an idea, untested).
- **Known glitch:** `backdrop-filter` inside a sticky element ([WebKit 298709](https://bugs.webkit.org/show_bug.cgi?id=298709)). Avoid sticky glass.

**Conclusion:** the audience and projector are web in every option. For the presenter's phone, native buys Liquid Glass, haptics and 120 Hz, but two of the three don't show on a projector, and the third is partly reachable on the web with the Safari flag. The design (§4.1) chooses the web with a feel test on the iPhone in phase 0, and Expo as the fallback.

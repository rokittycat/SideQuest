# Fan app: checkpoint build (NIBIRU) Implementation Plan

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** By 20:00 today, the NIBIRU fan app installed on David's iPhone runs the checkpoint walkthrough: the map with statuses, a place sheet with a better option, the river, a full quest loop, and offline taps that sync.

**Architecture:** A Vite + React + TypeScript web app in `app/` (multi-page, one HTML entry per edition, NIBIRU only for now). The map is David's `map/web/` imported through a Vite alias. Alexa's backend layer is copied into `app/src/vendor/questline/`, which gives two modes behind her `Backend` interface: Live (her Supabase project) and Local (her in-browser mock, with the app as sim host). Pure logic lives in small, tested modules; the UI glues them together.

**Tech Stack:** Node 24 LTS, Vite 8, React 19, TypeScript ~7.0, Vitest, `motion` (sheet drag and springs), `vite-plugin-pwa` (precache), `@supabase/supabase-js` 2, `three@0.160.0` (same as the map), `@fontsource/space-grotesk` and `@fontsource/inter`.

**Spec:** [`app/docs/2026-12-12-fan-app-design.md`](../2026-12-12-fan-app-design.md) (approved, revision 3), sections 4.1, 5.2–5.4, 5.7 and 7. Data format: [`map/docs/data-format.md`](../../../map/docs/data-format.md).

## Global Constraints

- Edit only `app/` and `map/`. Never edit `src/`, `supabase/`, `docs/`, `scripts/`, `nibiru-data/`, `public/`, root `package.json` or `vercel.json`. After any change in `map/`, the map tests (`map/web/test/index.html`, title `PASS n/n`) still pass and `map/web/app.html` still works.
- Copy Alexa's code, never import from `src/`. Copied files keep her code unchanged apart from import paths.
- `app/.env.local` holds `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key, public by design). It is never committed (`*.local` is ignored). The database password is never used.
- Taps: `type: 'totem'`, `source: 'audience'`, `event_id` generated once and reused on every resend, sent through the outbox. The wristband tap button exists **only on the 11 game zones** (`center-stage`, `nibiru-arena`, `the-fool`, `ursus-beer-station`, `ursus-remix`, `ursus-cooler`, `beer-garden`, `aryo-gaming`, `hype-play`, `energy-games-roller-rink`, `ferris-wheel`); these ids are also map place ids.
- Safety rules stay on the server. The UI never fakes a quest, a completion or a reward.
- Status words: `free`, `busy`, `packed`, `unknown`, always shown as word + shape + colour. Colours come from the heat ramp's hues (Free `#38bdf8`, Busy `#f59e0b`, Packed `#dc2626`, Unknown `#9ca3af`): never green, never pink.
- Wait minutes appear only for the 11 game zones (from the engine). Everything simulated says so ("Simulated crowd", "Simulated position", "Demo").
- Copy: "walk", never "run" or "hurry". Rewards are "credit", never drinks. No emojis.
- Theme tokens come from `map/web/editions/themes.js` (`THEMES.nibiru`); `applyTheme` from that file sets the CSS variables.
- Walking speed 1.0 m/s, so minutes = metres / 60 (same as `algorithms/data/zone-walk.json`).
- Commit after each task; push to `main` after Tasks 1, 5 and 8 (`git fetch`, rebase, `git push origin HEAD:main`, never force). Commit identity: `-c user.name="David Petrea" -c user.email=<David's email>`.

## Review Focus

1. **Offline at the destination:** the completing tap is queued offline; its reply arrives minutes later, after a reload. The quest must still end as complete, not stay "walking" forever. Owner: Task 6 (`questFlow restores and accepts a late completion`).
2. **Live backend paused or stalled:** Alexa's sim is paused (it was at 16:20). The clock must freeze and say "Paused", and Walk me there must still work. Owner: Task 3 (`festivalClock` tests).
3. **No route:** the simulated position or the destination is outside the walk grid, or behind the fence. The sheet must say "No walking route", not crash or draw a line across the fence. Owner: Task 5 (`routeTo returns null from the sea`).
4. **The accept call fails or the card expires** while the phone is on a weak connection: accept retries in place until the card's `expires_at`, then shows "This quest has expired". Owner: Task 6 (`expired` test).
5. **Rate limit and rejections:** fast repeated taps get `rejected: rate_limited` (5 taps per 10 s); the app shows a calm message and keeps working. Owner: Task 6 (`rejected` test).

## Timeline

| Task | Done by |
|---|---|
| 0 Tooling and project | 17:10 |
| 1 Shell, map, feel test | 17:45 |
| 2 Pin states (`map/`) | 17:55 |
| 3 Modes, clock, demo panel | 18:20 |
| 4 Heat and statuses | 18:40 |
| 5 Routing, river, walk | 19:10 |
| 6 Quest loop, outbox | 19:45 |
| 7 Place sheet, better option | 20:05 |
| 8 Installed, rehearsed | 20:30 |

If Task 6 isn't done by 19:50, skip Task 7 except the sheet's **Tap wristband here** and **Directions** buttons, and go to Task 8. The quest loop, the river and offline are never cut (design §7).

---

### Task 0: Tooling, project, vendored backend, deploy pipeline

**Files:**
- Create: `app/package.json`, `app/tsconfig.json`, `app/vite.config.ts`, `app/index.html` (redirects to `/nibiru/`), `app/nibiru/index.html`, `app/public/nibiru/manifest.webmanifest`, `app/public/nibiru/icon-180.png`, `icon-192.png`, `icon-512.png`, `app/scripts/icons.py`, `app/scripts/shot.sh`, `app/src/main.tsx`, `app/src/vendor/questline/**`, `app/src/vendor/questline/README.md`, `app/src/map/mapweb.d.ts`, `app/.gitignore`
- Test: `app/src/vendor/questline/smoke.test.ts`

**Interfaces:**
- Produces: alias `@map` → `../map/web` (Vite and tsconfig `paths`); `@vendor` → `src/vendor/questline`; npm scripts `dev`, `build` (`tsc -b && vite build`), `test` (`vitest run`), `preview`; `scripts/shot.sh <url> <out.png>` (screenshot at 390 × 844 inside a 390 px iframe, because headless Chrome can't make a window that narrow); `mapweb.d.ts` with typed declarations for `@map/core/data.js`, `@map/core/walkgrid.js`, `@map/core/astar.js`, `@map/core/heat.js`, `@map/render2d/map2d.js`, `@map/render3d/map3d.js`, `@map/editions/themes.js`.

- [ ] **Step 1: Install Node without admin rights** (it isn't on this laptop). Take the current LTS (24 or newer; Vite 8 needs at least 20.19) as the Windows x64 zip from nodejs.org, unpack it into `%LOCALAPPDATA%\Programs\node`, and put that folder on the user PATH. Check: `node -v` and `npm -v` print versions.
- [ ] **Step 2: Scaffold `app/`** with the files above. Versions match the root `package.json` where they overlap (React `^19.3.1`, Vite `^8.4.0`, `@vitejs/plugin-react` `^6.3.0`, TypeScript `~7.0.2`, supabase-js `^2.120.0`), plus `three@0.160.0` exact. `vite.config.ts`: multi-page input `index.html` and `nibiru/index.html`; `server.fs.allow` includes the repo root (the map lives outside `app/`); `vite-plugin-pwa` with `generateSW`, `registerType: 'autoUpdate'`, `manifest: false` (the manifests are static per edition), `globPatterns` covering `js, css, html, json, woff2, png`, `maximumFileSizeToCacheInBytes: 3_000_000`. `nibiru/index.html`: `viewport-fit=cover`, `theme-color #eef0ea`, `apple-mobile-web-app-capable`, `apple-touch-icon`, the manifest link, and `<html data-edition="nibiru">`.
- [ ] **Step 3: Copy Alexa's backend layer** from commit `a6b256c` into `app/src/vendor/questline/`, keeping the folder layout: `lib/{types,zones,band,partners,partnerRules,partnerLabels,outbox,supabase,partnerApi}.ts`, `backend/*.ts`, `mock/*.ts`, `engine/engine.ts`, `data/{zones,scenario,partners}.json`. Follow every import until `tsc` resolves them all. Change import paths only. `README.md` lists the source commit, the files, and "do not edit; re-copy to update".
- [ ] **Step 4: Write `smoke.test.ts`:** `mockBackend.tap({event_id, band_id, zone_id: 'ursus-beer-station', type: 'totem', ts: Date.now(), source: 'audience'})` resolves to `result: 'ok'` with `zone.zone_id === 'ursus-beer-station'`, and `zone_id: 'kfc'` resolves to `{result: 'rejected', reason: 'unknown_zone'}`. Run `npm test` → PASS. Vitest runs with `environment: 'happy-dom'` and a setup file that imports `fake-indexeddb/auto`, because the mock uses `localStorage` and `BroadcastChannel` and the outbox uses IndexedDB.
- [ ] **Step 5: Icons and the screenshot script.** `icons.py` (Pillow) draws the NIBIRU icon: accent `#ff3db8` rounded square, a white "N" in a heavy sans, at 180, 192 and 512 px. `shot.sh` writes an iframe wrapper to the scratch folder and runs Chrome headless (`--window-size=600,844 --virtual-time-budget=8000`).
- [ ] **Step 6: Build and deploy.** `app/.env.local` with the two values; `npm run build` succeeds; then a static deploy of `app/dist` to Vercel (`npx vercel deploy app/dist --prod --yes`; a prebuilt static upload, so Vercel never needs the files outside `app/`). **David runs `npx vercel login` once** (it needs his sign-in). Check: the Vercel URL opens on the iPhone. Until the login happens, use `npm run preview -- --host` on the laptop to check on the phone over the same Wi-Fi (no service worker over plain HTTP, which is fine for a look).
- [ ] **Step 7: Commit** `app/` (not `.env.local`): "app: scaffold, vendored QUESTLINE backend, deploy pipeline".

### Task 1: The shell, the map, and the feel test

**Files:**
- Create: `app/src/app/App.tsx`, `app/src/app/edition.ts`, `app/src/design/tokens.css`, `app/src/design/glass.css`, `app/src/design/Sheet.tsx`, `app/src/design/TabBar.tsx`, `app/src/design/TopBar.tsx`, `app/src/map/MapView.tsx`, `app/src/map/useMapHandle.ts`, `app/src/debug/Fps.tsx`
- Modify: `map/web/app.css` (move the renderer styles out), `map/web/app.html` (link the new file)
- Create: `map/web/ui/map.css` (pins, labels, `.map2d-*` layers, `.route-*`, `.err-ring`, heat canvas)

**Interfaces:**
- Consumes: `loadEdition('nibiru')`, `createMap2D(el, ed, theme)`, `THEMES`, `applyTheme` (Task 0 declarations).
- Produces: `useMapHandle(): MapHandle | null`, where `MapHandle` is the object `createMap2D` returns (`setHeat`, `setRoute`, `select`, `flyTo`, `fit`, `project`, `on`, `view`, `zoomBy`, `setPlaceStates` from Task 2); `edition: { id: 'nibiru', theme, ed }` from `loadEditionData()`; `<Sheet detent onDetentChange onClose>` with detents `'peek' | 'half' | 'full'`; `<TopBar>` slots: clock, connection and demo chip; `<TabBar tabs active onChange>`.

- [ ] **Step 1: Move the renderer CSS** from `map/web/app.css` into `map/web/ui/map.css` (pin, label, `.map2d-*`, `.route-*`, `.sel-outline`, `.err-ring`, heat), link it from `app.html`, and import it in the fan app. Check: `scripts/shot.sh` of `map/web/app.html?edition=nibiru` looks the same as before; the map tests still say PASS.
- [ ] **Step 2: Mount the map** full-screen in `MapView`. It opens on the venue, not the whole town: `fit([fx0, fy0, fx1, fy1])` where those four numbers are `ed.focus` shrunk to the fenced site (`ed.site.perimeter` bounds), padding 16. Click on a pin opens the sheet at `peek` with the place name.
- [ ] **Step 3: Glass chrome.** Top bar (capsule): brand name and festival clock on the left, connection chip and Demo chip on the right. Floating tab bar at the bottom: Map, Quests. Sheet: `motion` drag on the y axis, releases snap to the nearest detent using the release velocity (a flick moves one detent), `peek` 120 px, `half` 48% of the viewport, `full` at the top safe area. Glass: `backdrop-filter: blur(24px) saturate(180%)` on `var(--panel)`, 0.5 px hairline, no glass inside a `position: sticky` element. iOS rules from design §4.1: `overscroll-behavior: none`, no page scroll, `touch-action: manipulation`, no tap highlight or long-press callout, safe-area insets, animate only `transform` and `opacity`.
- [ ] **Step 4: FPS meter** (`?fps=1`): a small corner readout of frames per second over the last second.
- [ ] **Step 5: Check by screenshot** at 390 × 844: chrome inside the safe areas, nothing overlapping, the venue filling the screen.
- [ ] **Step 6: Feel test on the iPhone** (David, about 5 minutes), next to Apple Maps: pan, pinch, open a pin, drag and flick the sheet, switch tabs, with `?fps=1`. **If panning reads below 50 fps**, do Step 7; otherwise skip it.
- [ ] **Step 7 (only if needed): pan by transform.** In `map/web/render2d/map2d.js`, while pointers are down, move the base SVG, the top SVG and the heat canvas with one CSS `transform` from the gesture start, and set the `viewBox` once on release. Pins keep updating. Re-check on the iPhone and in `map/web/app.html`.
- [ ] **Step 8: Commit and push:** "app: shell, map, sheet, tab bar".

### Task 2: Place states on the map's pins (in `map/`)

**Files:**
- Modify: `map/web/ui/overlay.js`, `map/web/render2d/map2d.js`, `map/web/render3d/map3d.js`, `map/web/ui/map.css`, `map/web/test/index.html`, `app/src/map/mapweb.d.ts`

**Interfaces:**
- Produces: `overlay.setStates(states: Record<string, 'free'|'busy'|'packed'|'unknown'>)` sets `data-status` on each listed pin and removes it from the rest; `map.setPlaceStates(states)` on both renderers forwards to it. CSS: a 3 px ring in the status colour around `.pin-dot`, plus a shape mark for colour-blind reading (busy: a half ring; packed: a full ring and a small bar).

- [ ] **Step 1: Write the failing browser test** in `map/web/test/index.html`: after `setStates({'ursus-beer-station': 'packed'})`, the Ursus Beer Station pin has `data-status="packed"`; after `setStates({})` it has none.
- [ ] **Step 2: Run the map tests** (`chrome --headless=new --virtual-time-budget=5000 --dump-dom http://127.0.0.1:8770/map/web/test/`, served with `python -m http.server 8770` from the repo root): the new test fails.
- [ ] **Step 3: Implement** `setStates` and `setPlaceStates`, and the CSS.
- [ ] **Step 4: Run the map tests:** all pass.
- [ ] **Step 5: Commit:** "map: place states on pins".

### Task 3: Live and Local modes, the festival clock, the demo panel, the emergency

**Files:**
- Create: `app/src/live/mode.ts`, `app/src/live/clock.ts`, `app/src/live/clock.test.ts`, `app/src/live/useLive.ts`, `app/src/live/LocalHost.tsx`, `app/src/app/DemoPanel.tsx`, `app/src/app/Emergency.tsx`

**Interfaces:**
- Consumes: `mockBackend`, `supabaseBackend`, `Backend`, `LiveState`, `getVirtualBand()`, `formatClock()` (vendored).
- Produces:
  - `getMode(): 'live' | 'local'` (localStorage `sq:mode`; default `live` if both env values are set, else `local`) and `setMode(m)`, which saves and reloads.
  - `backend: Backend`, chosen once at load.
  - `useLive(): { state: LiveState; band: string; clock: ClockView }`.
  - `festivalClock(samples: {clock: number; running: boolean; speed: 1 | 10; at: number}[], now: number): ClockView`, where `ClockView = { clock: number; status: 'running' | 'paused' | 'stalled' | 'estimated' }`.
  - Demo panel controls: mode, Offline switch (`useDemoOffline(): [boolean, (v: boolean) => void]`), and in Local only: speed 1× or 10×, Reset, and "Approve proposed quest", which calls `backend.opsApprove(id)` on the newest `proposed` quest.

- [ ] **Step 1: Write the failing tests** in `clock.test.ts`:
  - running at speed 1: from a sample `{clock: 1418, at: 0}`, 10 s later gives `clock ≈ 1419` (0.1 festival minutes per real second), `status: 'running'`;
  - running at speed 10: 10 s later gives `≈ 1428`;
  - `running: false` gives the last clock and `'paused'`;
  - running, but the clock hasn't changed across samples spanning 10 s, gives `'stalled'` and the frozen clock;
  - no sample in the last 12 s while running gives `'estimated'`, still extrapolated.
- [ ] **Step 2: Run** `npm test -- clock`: FAIL.
- [ ] **Step 3: Implement** `festivalClock` (pure), then `mode.ts` and `useLive.ts`. `LocalHost` runs only in Local mode: `takeOverHost(tabId)` on mount, `hostTick(tabId, TICK_MS / 1000)` every `TICK_MS`.
- [ ] **Step 4: Run the tests:** PASS.
- [ ] **Step 5: Wire up the UI.**
  - The top bar shows `formatClock(clock)`, plus "Paused", "Stalled" or "Estimated" when not running.
  - The connection chip shows "Live", "Live · paused" or "Local · demo".
  - `Emergency` covers every screen with `role="alert"` whenever `state.emergency` is set.
  - Check in Local mode: Reset, then 10×; the clock moves and Ursus Beer Station's `wait_min` climbs past 12 after 23:45.
- [ ] **Step 6: Commit:** "app: live and local modes, clock, demo panel, emergency".

### Task 4: Crowd heat and place statuses

**Files:**
- Create: `app/src/map/crowd.ts`, `app/src/map/crowd.test.ts`, `app/src/map/status.ts`, `app/src/map/status.test.ts`, `app/src/map/testData.ts`, `app/src/map/Legend.tsx`

**Interfaces:**
- Consumes: `buildWalkGrid`, `createField` (map core); `zoneLevel()` (vendored); `LiveState.zones`.
- Produces:
  - `loadEditionFromDisk(name): Edition`, for tests only;
  - `crowdField(ed, field, zones: Record<string, ZoneState> | null, clock: number): Field`, which fills and returns the field (deterministic);
  - `densityAt(field, x, y): number`, the maximum over the 3 × 3 field cells around the point;
  - `type Status = 'free' | 'busy' | 'packed' | 'unknown'`;
  - `placeStatus(place, zone: ZoneState | undefined, density: number | null): Status`;
  - `statusesFor(ed, zones, field): Record<string, Status>`;
  - `destinationOf(place): [number, number]`: `[crowdX, crowdY]` for stages when present, else `entry`, else `[x, y]`.

- [ ] **Step 1: Write the failing tests.**
  - `crowd.test.ts`: with `zones['ursus-beer-station'].fill = 0.9`, the density at `destinationOf(ursus)` is ≥ 2.0; with fill 0.2 it is < 1.0; two calls with the same inputs give identical arrays; density is 0 on every cell where `field.mask` is 0.
  - `status.test.ts`:
    - zone engine levels map `ok → free`, `busy → busy`, `bad → packed`;
    - heat maps `< 1.0 → free`, `≥ 1.0 → busy`, `≥ 2.0 → packed`;
    - a game zone takes the worse of the two (engine `ok` with density 2.5 gives `packed`);
    - a non-zone with `density: null` gives `unknown`;
    - stages are never offered as anything but their status (no special case needed, just a test that `center-stage` gets a status).
- [ ] **Step 2: Run:** FAIL.
- [ ] **Step 3: Implement `crowdField`.** For each of the 11 game zones with live numbers, add a Gaussian at `destinationOf(place)`: peak `3.2 × fill` people/m², sigma `clamp(sqrt(capacity / 6), 6, 30)` metres (`capacity` from the vendored `ZONE_BY_ID`). For every other place in the `bar`, `food`, `coffee`, `ride`, `gate`, `topup` and `toilet` categories, add the map's `demoHeat` profile at half amplitude, with the phase taken from `clock` instead of wall time. Cap each cell at 4.
- [ ] **Step 4: Run:** PASS.
- [ ] **Step 5: Wire up the map.**
  - Recompute the field and statuses on each new `LiveState` (at most once a second).
  - Call `map.setHeat(field)` and `map.setPlaceStates(statuses)`.
  - Add a small legend chip: "Simulated crowd", with the three status words.
  - Check by screenshot.
- [ ] **Step 6: Commit:** "app: crowd heat and place statuses".

### Task 5: Routing, the river, your dot, Walk me there

**Files:**
- Create: `app/src/map/routing.ts`, `app/src/map/routing.test.ts`, `app/src/map/river.ts`, `app/src/map/river.test.ts`, `app/src/map/river.css`, `app/src/map/MeDot.tsx`, `app/src/map/usePosition.ts`

**Interfaces:**
- Consumes: `astar`, `pathLength`, `buildWalkGrid` (map core); `crowdField`, `destinationOf` (Task 4).
- Produces:
  - `createRouter(ed): Router`, which builds the 2 m walk grid once;
  - `router.routeTo(from: [number, number], to: [number, number], field?: Field): Route | null`, where `Route = { path: [number, number][]; metres: number; minutes: number }`; the cost per cell is `1 + 1.5 × min(density, 4)`;
  - `smoothPath(path, iterations = 2): [number, number][]` (Chaikin, keeps both end points);
  - `showRiver(map, route | null)`;
  - `usePosition(): { pos: [number, number]; setPos; walkAlong(route, speed: 1 | 10); walking: boolean; skip(); arrived: boolean }`. The start position is `destinationOf(center-stage)`, saved in localStorage `sq:pos`. The walking speed in real time is `6 × speed` m/s, which is 1.0 m/s on the festival clock.

- [ ] **Step 1: Write the failing tests.**
  - `routing.test.ts`:
    - from `destinationOf(center-stage)` to `destinationOf(aryo-gaming)`, `metres` is within ±25% of `algorithms/data/zone-walk.json` `metres['center-stage']['aryo-gaming']` (117);
    - the path ends within 2.5 m of `aryo-gaming`'s `entry`;
    - every path point lies on a walkable cell;
    - with a field of density 4 along the straight line between two points 80 m apart on open ground, the crowded route's mean density is lower than the uncrowded route's;
    - **`routeTo returns null from the sea`**: from `[600, 0]` it returns `null`.
  - `river.test.ts`: `smoothPath` keeps the first and last points exactly, returns more points than it was given for any path of 3 or more, and returns a 2-point path unchanged.
- [ ] **Step 2: Run:** FAIL.
- [ ] **Step 3: Implement `routing.ts` and `river.ts`.** `river.css` styles the map's `.route-*` classes as the river: a wide soft halo in the accent at 25% opacity, a 5 px accent core, and a flowing white dash animated with `stroke-dashoffset` toward the destination. Reduced motion stops the flow.
- [ ] **Step 4: Run:** PASS.
- [ ] **Step 5: Wire up `MeDot`.** It is an absolutely positioned glass dot labelled "Simulated position", placed with `map.project(...)` on each `view` event and each walking frame. A capsule shows "Walking · 2 min" with a Skip button while walking.
- [ ] **Step 6: Check by screenshot** with a route drawn. Then commit and push: "app: routing, river, walk me there".

### Task 6: The quest loop and the outbox

**Files:**
- Create: `app/src/quests/questFlow.ts`, `app/src/quests/questFlow.test.ts`, `app/src/quests/useQuestFlow.ts`, `app/src/quests/QuestCard.tsx`, `app/src/quests/QuestCapsule.tsx`, `app/src/quests/HoldToTap.tsx`, `app/src/quests/QuestsTab.tsx`, `app/src/quests/copy.ts`

**Interfaces:**
- Consumes: `backend.tap`, `questAccept`, `questDecline` (Task 3); vendored `useOutbox(online, send, onReply)`, `newEventId`; `useDemoOffline` (Task 3); `routeTo`, `showRiver`, `usePosition` (Task 5).
- Produces:
  - `type Flow`:
    - `{ s: 'idle' }`
    - `{ s: 'offer'; card: QuestCard; offer_id: string }`
    - `{ s: 'accepting'; card; offer_id }`
    - `{ s: 'active'; card; offer_id; deadline_at: number }`
    - `{ s: 'complete'; reward_lei: number }`
    - `{ s: 'pending'; card; reason: 'zone_full' }`
    - `{ s: 'closed'; reason: 'full' | 'expired' | 'ops' }`
  - `step(flow: Flow, ev: FlowEvent, now: number): Flow`, where `FlowEvent` is one of `{t:'tapReply', reply: TapReply, zone_id}`, `{t:'offerReply', reply: OfferReply}`, `{t:'decline'}`, `{t:'tick'}`, `{t:'dismiss'}`.
  - `saveFlow`, `loadFlow`, using localStorage `sq:flow`.
  - `tapAt(zone_id)` from `useQuestFlow`.

- [ ] **Step 1: Write the failing tests** in `questFlow.test.ts`:
  - a `quest` reply in `idle` gives `offer`;
  - an `accepted` reply in `accepting` gives `active` with that `deadline_at`;
  - an `ok` reply with `note: 'reward_pending_zone_full'` in `active` gives `pending`;
  - a `quest_complete` reply gives `complete` with `reward_lei`;
  - **`questFlow restores and accepts a late completion`**: `loadFlow(saveFlow(active))`, then a `quest_complete` reply, gives `complete`;
  - **`expired`**: a `tick` past `card.expires_at` in `offer` or `accepting` gives `closed: 'expired'`, and past `deadline_at` in `active` gives `closed: 'expired'`;
  - a `closed` offer reply gives `closed` with its reason;
  - **`rejected`**: a `rejected` tap reply leaves the state unchanged;
  - an `ok` reply in `idle` stays `idle`.
- [ ] **Step 2: Run:** FAIL.
- [ ] **Step 3: Implement `step`**, then `useQuestFlow`.
  - Taps go through `useOutbox(navigator.onLine && !demoOffline, backend.tap, onReply)`.
  - Accept and decline retry every 2 s on network errors until `card.expires_at`.
  - Accepting draws the river from your position to `to_zone`'s `destinationOf`, with a Walk me there button.
  - On arrival, `HoldToTap` (press and hold 600 ms, a filling ring) calls `tapAt(to_zone)`.
- [ ] **Step 4: Run:** PASS.
- [ ] **Step 5: UI.**
  - **Quest card** (thick glass, springs in from the bottom): title and body from `card.copy[lang]` (phone language RO or EN, falling back to `title` and `body`), destination name, walk minutes from `routeTo`, reward "+N lei credit", deadline, and "No thanks" and "Accept" buttons of equal size. If `card.partner` is set, show "Partner quest · {name}" and the partner's disclaimer in the phone's language.
  - **Capsule** pinned under the top bar while active: destination and countdown.
  - **Messages:**
    - `pending`: "Aryo Gaming is full right now. Your reward is saved and confirms when there's room."
    - `complete`: "+N lei credit" and the hype level.
    - Rejections: `rate_limited` → "Too many taps. Wait a few seconds."; `clock_skew` → "Your phone's clock is off."; `unknown_zone` → "There's no reader here."
  - **Offline:** the top bar shows "Offline · N waiting to sync" from `outbox.items.length`.
  - **Quests tab:** the active quest, credit and pending from `state.bands[band]`, and hype.
- [ ] **Step 6: End-to-end check in Local mode.**
  1. Reset, 10× until Ursus Beer Station is Packed, then 1×.
  2. Tap at Ursus Beer Station: `ok` with its wait.
  3. Demo panel: Approve.
  4. Tap again: quest card.
  5. Accept, walk, hold to tap at Aryo Gaming: complete, or pending if late.
  6. Offline switch on, tap: "1 waiting to sync"; off: it syncs.
- [ ] **Step 7: Commit:** "app: quest loop and outbox".

### Task 7: Place sheet and the better option

**Files:**
- Create: `app/src/places/PlaceSheet.tsx`, `app/src/places/better.ts`, `app/src/places/better.test.ts`

**Interfaces:**
- Consumes: `Status`, `statusesFor`, `destinationOf` (Task 4); `routeTo` (Task 5); `tapAt` (Task 6).
- Produces: `betterOption(target: Place, places: Place[], status: Record<string, Status>, waitOf: (id: string) => number, walkMin: (p: Place) => number): { place: Place; score: number } | null`.

- [ ] **Step 1: Write the failing tests** in `better.test.ts`:
  - returns `null` when the target is `free`;
  - only returns places of the same category (bar for a bar, food for food);
  - never returns a `stage`, a `packed` or `unknown` place, or the target itself;
  - ranks by `walk + 1.10 × wait`, so a 2-min-walk place with 6 min wait beats a 1-min-walk place with 9 min wait;
  - returns `null` unless the winner beats the target's own score by at least 2 minutes.
- [ ] **Step 2: Run:** FAIL.
- [ ] **Step 3: Implement.**
  - `waitOf` is the engine `wait_min` for game zones. For other places it is an internal estimate (free 1, busy 5) that is used for ranking and never shown.
  - `walkMin` for ranking is straight-line metres × 1.3 / 60. Only the chosen option gets a real `routeTo`.
- [ ] **Step 4: Run:** PASS.
- [ ] **Step 5: Build the sheet.**
  - At peek: name, category, and the status word with its shape.
  - At half:
    - the wait in minutes for game zones only, otherwise "Simulated crowd · updated Ns ago";
    - opening hours or price from `ed.ops` if the place has them;
    - the **better option** line, "Ursus Remix · ~3 min wait · 2 min walk", with **Go**, which draws the river;
    - **Directions**, which draws the river to this place;
    - **Move me here** (labelled simulated);
    - **Tap wristband here**, for the 11 game zones only.
- [ ] **Step 6: Commit:** "app: place sheet and better option".

### Task 8: Installed on the iPhone, rehearsed

**Files:**
- Create: `app/docs/checkpoint-script.md`, `app/README.md`

- [ ] **Step 1: Deploy.** Run `npm run build && npm test`, all green, then deploy (Task 0 Step 6). On the iPhone: open the URL, Share, Add to Home Screen, then open from the Home Screen. Check:
  - full-screen with no Safari chrome;
  - airplane mode, then reopen: the app and the map still load (Local mode works fully offline).
- [ ] **Step 2: iPhone settings.** Safari's "Prefer Page Rendering Updates near 60fps" feature flag off (Settings, Apps, Safari, Advanced, Feature Flags). Note the iOS version in `app/docs/findings.md`.
- [ ] **Step 3: Write `checkpoint-script.md`.** It holds the walkthrough from design §7, step by step, with the exact taps, the mode to use (Local unless Alexa's sim is running on `/ops`), the reset steps before going on, and the fallback (the Note 20 in Chrome with the same URL; the laptop with `scripts/shot.sh` screenshots as a last resort).
- [ ] **Step 4: Rehearse twice** on the iPhone with a timer: under 2.5 minutes, no dead ends. Fix anything that breaks.
- [ ] **Step 5: README and push.** `app/README.md` covers run, test, build, deploy and the modes. Update `app/docs/findings.md` with anything learned on the device. Commit and push: "app: checkpoint build ready".
- [ ] **Step 6 (optional, only if everything above is done before the checkpoint): tilt.**
  - A Tilt button in the map's corner swaps in `createMap3D` (lazy `import()`, `setTilt(45)`).
  - It re-applies the heat, the river, the pin states and the selection; the same button returns to 2D.
  - Check on the iPhone that it stays smooth. If it doesn't, remove the button.

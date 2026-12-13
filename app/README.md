# SideQuest fan app (NIBIRU)

The festival-goer's app: the map with live place statuses, a better option when a place is busy,
walking routes around the crowd ("the river"), missions (a partner offers a free item
for walking from a packed queue to a quieter place: see [`docs/missions.md`](docs/missions.md)) and taps that survive having no signal. Installable on iPhone from Safari (Add to Home Screen).

Design: [`docs/2026-12-12-fan-app-design.md`](docs/2026-12-12-fan-app-design.md).
Checkpoint walkthrough: [`docs/checkpoint-script.md`](docs/checkpoint-script.md).

## Run

Node 24+.

```sh
cd app
npm install
npm run dev        # http://localhost:5173/nibiru/  (also on the LAN with --host)
npm test           # vitest
npm run build      # type-check + production build in dist/ (with the service worker)
npm run preview    # serve dist/ to test the installed/offline behaviour
```

`app/.env.local` (never committed) holds the public Supabase settings for Live mode:

```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...   # the publishable key
```

## Modes

- **Live**: Alexa's Supabase project, read through her `public_snapshot` and written only by taps
  and quest accept/decline. Her numbers come from her sim host: her `/ops` tab must be open and
  running (the app shows "Live · paused" or "Live · stalled" otherwise), so they are labelled "Simulated".
- **Local**: her in-browser mock engine, with this tab as the sim host. Works fully offline.
  Default when `.env.local` is missing, or when built with `VITE_DEFAULT_MODE=local` (the public site).
  Switch with the top-right chip, or `?mode=local` / `?mode=live`.

The top-right chip opens the **Demo** panel: mode, an Offline switch, and in Local: speed 1×/10×,
pause, reset, and approving the newest proposed quest.

## First run

A first visit opens the **Link your wristband** sheet (`src/onboarding/`):

1. **Tap wristband.** Simulated in the demo: a short tap animation, then the band's code (`NB-xxxx`,
   from the anonymous band id, which stays the same).
2. **Make it yours.** Age (Under 16, 16–17, 18+), up to 5 interests, Partner perks on or off
   (18+ only, off until the fan turns it on), language. Saved with the vendored `saveProfile`,
   unchanged, to the same side as the rest of the app (Live: Supabase, Local: the mock).
   Linking turns on personalised quests and location while the app is open; the backend turns
   off whatever the age band does not allow.
3. **Try your first mission** (Local mode only; in Live the button reads Done). It saves, shows
   "You're in", and calls `startDemoMission` (`src/quests/demoMission.ts`): the festival runs ahead
   to a busy queue, your dot moves there and taps, and the mission card pops up on the map. Three
   taps from a cold open (Tap wristband, 18+, Try your first mission); a fourth, Partner perks,
   makes it a partner mission with a reward. If no mission turns up, the sheet stays open and says
   so calmly. "Save, I'll explore" saves without a mission.

"Not now" (or tapping outside, or Escape) skips it. Linked or skipped, it never opens by itself
again (`localStorage` key `sq:onboarding`). The wristband button in the top bar reopens it, with
the saved choices filled in; its dot means not linked yet. `?onboarding=1` forces it open for
rehearsal and screenshots; `?onboarding=0` and `?select=` deep links keep it shut.

## Wristband tab

The third tab (`src/onboarding/WristbandTab.tsx`), like the wristband screen of a festival app:

- **Band:** its code and whether it is linked, with a Link button that opens the sheet.
- **My rewards:** completed partner missions of this band (`state.offers` joined to
  `quests[].partner.reward`), plus rewards from missions this phone finished that the server does
  not list yet (`useQuestFlow().done`). Tap one for a full-screen "Show this at {place}" pass for the stand
  staff. **Redeemed at the stand** greys it out, with Undo for 5 s. The backend has no redeemed
  state, so that mark lives on this phone only (`sq:rewards-used`).
- **Taps:** the band's taps from the live state, newest first, with taps still in the offline
  outbox (`useQuestFlow().pending`) marked "Waiting to sync". The state keeps taps for a few minutes only (the mock: 90 s), so the list
  shows recent taps; a lasting history needs a tap list from the quest code.
- **Profile:** age and interests, a Partner perks switch saved straight away, and Edit choices.

No balance or credit is shown: the backend has no wallet data.

## Deploy

Live at **https://sidequest.davidpetrea.ro**: a static nginx container on David's server, behind his
CloudPanel reverse proxy and Cloudflare. The site is a main menu (`app/index.html`) linking to:
this app at `/nibiru/`, Alexa's screens from her own demo-data build (`/admin`, `/ops`, `/led`, `/tap`,
`/partner`, `/profile`, served by nginx from her `index.html` saved as `questline.html`; the nginx route
list must include `admin`), and
David's map at `/map/web/app.html`, and the Algorithms engine page at `/engine/` (`algorithms/web/engine.html`,
served as is as `/engine/index.html`). To update it: `VITE_DEFAULT_MODE=local npm run build`, add her
`VITE_USE_MOCK=1` build and `map/web` + `map/data/built`, and copy everything into the container's
web root (David has the details; deploys need his OK).

Every deploy: first `git fetch` and merge `origin/main`, and re-vendor Alexa's `src/` if it changed.
Build her demo-data screens from **the same commit** as the fan app, in the same deploy: her `/ops` and
our `/nibiru/` share Local-mode state through localStorage keys (`questline:state:vN`,
`questline:partner:vN`), so a fan app built from one commit and `/ops` from another silently stop
sharing one festival. Then run the three-tab walkthrough (`/admin` with START, `/ops`, `/nibiru/`)
against the local build, and again against the public URL after the upload. Pages and the service worker are
served `no-cache`, hashed assets are cached for a year.

iPhone: open the URL in Safari, Share, Add to Home Screen, open from the Home Screen.
It must be HTTPS for the offline cache to work. After an update, open the installed app twice.

## Layout

- `src/app/`: shell, demo panel, emergency screen, edition loading.
- `src/live/locationShare.ts`: phone location telemetry. The position (the simulated dot in the demo, GPS on a
  real phone) goes to Alexa's `shareLocation` (migration 0022) as latitude/longitude, once when the app opens and
  then at most every 5 s while it moves. Her backend keeps it only for a linked band with the location switch on;
  after a rejection or a failed call the app tries again 30 s later.
- `src/live/`: Live/Local mode, the festival clock (the engine's rate × speed × presenter pace; Hold shows as
  paused), `LocalHost.tsx` (in Local the app is one more candidate for the demo director,
  [docs/demo-director.md](../docs/demo-director.md): one tab of the site leads and runs the whole night, and
  the others send their calls to it; a never-started night starts by itself when this tab leads, unless the
  page has `?autostart=0`, as inside `/demo/`), and `entityIds.ts`: Alexa's backend names places
  by entity UUID; the app and the map use the readable slug (the entity's `public_id`, which is the
  map place id). Convert there, at the boundary, and nowhere else.
- `src/map/`: map view, crowd heat and statuses, routing and the river ([docs/routing.md](docs/routing.md)), your dot.
- `src/places/`: the place sheet and the better option.
- `src/onboarding/`: the first-run sheet, the top bar's wristband button and the Wristband tab.
- `src/quests/`: missions: the flow reducer, the anti-annoyance rules (`missions.ts`), the offer card,
  capsule, check-in, Mission passed and reward screen, the Missions tab, and `startDemoMission`.
- `src/vendor/questline/`: Alexa's backend layer, copied unchanged (see its README for the commit).
  Do not edit; re-copy, then let `npx tsc -b` and the tests list what changed. Watch string values
  tsc can't check (tap reply notes such as `reward_pending_entity_full`).
- The map renderer is David's `map/web/`, imported through the `@map` alias.

## Control panel, project intro and presenter view

- **`/`** is the control panel: [`index.html`](index.html), plain HTML with inline styles and system
  fonts. A large **Project intro** tile at the top, a **Presenter view** card, then one card per demo
  screen: `/nibiru/`, `/profile`, `/ops`, `/admin`, `/tap`, `/led`, `/partner`, `/map/web/app.html`,
  `/engine/`, and a short "Try it" list. To change the steps, edit the `<section class="how">` list.
- **`/intro/`** is the project intro for reviewers: [`public/intro/index.html`](public/intro/index.html),
  one static file that Vite copies as is (no build step, no external fonts or scripts).
  Light page: the idea, the problem, the four-step loop (see it coming, plan, approve, reach the right
  fans), results from simulated nights with their limits, the three sides with links, what is built,
  simulated and next, and the pilot ask. Its numbers come from `algorithms/`; each one has an HTML
  comment naming its source file. When those change, change the intro too.
- **`/demo/`** is the presenter view: [`public/demo/index.html`](public/demo/index.html). It shows the fan
  app in a 390 x 844 phone frame, SideQuest Ops large and SideQuest LED small (click to swap), all in
  same-origin iframes, with the five-minute script on the left (arrow keys step through it). Start night,
  Pace, Hold and Reset send commands to the tab that runs the night over the `questline-rpc-v1`
  BroadcastChannel (Questline's demo API); the Ops or LED frame becomes that tab. Built for 1440 x 900;
  under 1100 px wide it shows a short note instead.
- Locally (`npm run preview`) only `/`, `/intro/`, `/demo/` (without its frames) and `/nibiru/` are
  served by this app. The other links work on the deployed site, which also serves Alexa's app, the
  map and the engine page.

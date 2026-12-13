# QUESTLINE fan app: design

> Design as of 12 Dec; see the [README](../../README.md) for what shipped.

2026-12-12 · David Petrea (owner of `app/`) · status: **approved 2026-12-12 16:10** with two decisions: web app (§4.1), and the checkpoint first, the audience show last (§7). Revision 3.

Evidence and sources behind this design: [findings.md](findings.md).

## 1. What it is and why

A phone app for festival-goers, in two editions that share one codebase: **QUESTLINE · NIBIRU** and **QUESTLINE · Beach, Please!**. Same structure, each in its own festival's visual identity.

What a fan does with it:

- sees a live map of the festival with a crowd heatmap, and every bar, food stand and attraction coloured Free / Busy / Packed;
- opens any place and gets a **better option** nearby when it's busy;
- gets **quests** (the existing wristband-tap game) and follows them along a glowing **river path** that flows around crowded areas;
- tracks **artists** and gets a calm reminder with a leave-time and a path;
- sees **friends imported from Bump** on the map, the artists they have in common, and a quiet place to regroup.

Why now: it's the fan side of the hackathon demo. The existing `/tap` screen proves the tap-and-quest loop; this app shows what the real product would feel like, and lets the public **simulate a crowd from their phones** while the presenter shows the **ops view live**.

**It's a demo, and it behaves like one on purpose.** Nobody in the audience is at the festival, so the app has to let you *experience the night without being there*: a festival clock, a simulated position you can move, simulated friends, a simulated crowd, and labels that say so.

## 2. Goals, non-goals, anti-goals

**Goals**

1. On the presenter's iPhone 14 Pro Max, installed to the Home Screen, it feels like a real, polished iOS app.
2. Anyone scanning the QR code is in within 2 seconds, with no install and no login.
3. The public's phones visibly change the crowd picture on the ops screen in real time.
4. Everyone in the room lives the product's core moment on their own phone: stuck in a queue, rescued by a quest, rewarded (§6).
5. It keeps working on a weak or dead connection, and shows honestly what is waiting to sync.
6. NIBIRU and Beach, Please! each look like their own app.

**Non-goals (for the hackathon)**

- A standalone native app, App Store or TestFlight (an Expo version for the presenter's phone is the fallback, §4.1).
- Real Bump integration, real GPS at the festival, real wristband readers.
- Changing anything in Alexa's code, database or screens.
- Real news or real-time artist data feeds.

**Anti-goals (a failure even if it works)**

- Inventing facts about real artists, venues or partners (fake news, fake set changes, fake wait times shown as real).
- Pulling people toward a packed zone or the front of a stage, or urgency copy ("run!").
- Exposing any one person's position to ops or partners.
- Breaking Alexa's demo: her `/tap`, `/ops` and `/led` must work exactly as before.

## 3. Constraints

| Constraint | Source |
|---|---|
| New work in `app/`; map changes the app needs go in `map/` (David's). No edits to `src/`, `supabase/`, `docs/`, `scripts/`, `nibiru-data/`, `public/`, root `package.json` or `vercel.json` | Ownership agreement |
| Taps, quest accept/decline go through Alexa's existing calls unchanged; reply shapes per `docs/tap-contract.md` v0.2 | Contract |
| Safety rules stay server-side and are never bypassed by the UI: 1 interrupt per band per 3 min, destination below 80% full, no quests to or from stages, emergency overrides everything | Contract §8, design brief §7 |
| Phones never open Realtime on Alexa's project; they poll it. Show-mode beats use the fan-layer project's own Realtime budget, with polling as the fallback | Plan: 200 Realtime connections per free project |
| Taps from the audience: `type: totem`, `source: audience`; at most 5 taps per 10 s | Contract §5–6 |
| Rewards show **pending** until the server confirms the destination tap | Contract §9 |
| No identity beyond an anonymous band id; GPS only with opt-in; minors attend (14+) | Plan, privacy section |
| iPhone PWA: no background location, no background sync; push only when installed | [findings §3](findings.md#3-platform-research) |
| Development machine is Windows; the MacBook (macOS 12) can't build for a current iPhone; Expo Go is the only native route without a Mac | findings §3, §8 |

## 4. Approaches considered

### 4.1 Platform

Whatever the presenter's phone runs, **the audience and the projector are web**: nobody in the room installs anything, and Expo Go only opens projects owned by the developer's own account (findings §8). So the question is only the presenter's app.

| Option | Gets | Costs | Verdict |
|---|---|---|---|
| **A. Web app (React + Vite + TypeScript, installable) everywhere** | One codebase. The audience holds the same app the presenter shows. David's map runs as it is. Fully offline once installed. Every screen can be checked by screenshot during the build | Frosted glass, not real Liquid Glass refraction. No haptics on iPhone. 60 Hz unless Safari's 60 fps flag is switched off on the presenter's phone | **Chosen by David** (2026-12-12); the phase-0 feel test still runs |
| B. Expo (React Native) in Expo Go for the presenter, web for the audience and projector | The real iOS 26 Liquid Glass tab bar and sheets, haptics, 120 Hz, from Windows with no Mac | Two front ends (about 6 extra hours). The map in a web view or redrawn. Expo Go supports one SDK and updates itself; a published build may wait up to 60 s on a weak connection; on the projector, 120 Hz and haptics don't show | **Fallback**, if the feel test fails |
| C. A standalone native app (OpenCore Legacy Patcher to put a newer macOS on the MacBook, or sideloading) | A real installed app | Days of risk on a 2016 laptop; Sequoia's Xcode only covers an older Expo SDK; free signing expires every 7 days | Rejected for the hackathon; it's the product's next step |

Reasons for A, in order: the room holds the real product; David's map is a web renderer; one codebase in the hours left; offline is proven on the web and only hoped for in Expo Go; the projector hides native's advantages. **Feel test (phase 0):** the spike runs on the iPhone next to Apple Maps. If dragging the sheet, panning the map, the river or switching tabs feels cheap, the presenter's app moves to B before the main build, and the plain TypeScript parts (clock, routing glue, outbox, beat script) carry over.

**The "no jank" rules for A** (checked on the iPhone, not assumed): Safari's "Prefer Page Rendering Updates near 60fps" flag switched off on the presenter's phone for 120 Hz; animation only on `transform` and `opacity`; sheets that follow the finger and settle on a spring with the release velocity; `overscroll-behavior: none` and no page scroll (only inner panels scroll); no tap delay, highlight or long-press callout; safe areas and a translucent status bar; View Transitions between tabs; a launch screen per edition; the map drawn once and moved by transform, never re-laid out while panning.

### 4.2 Where the new data lives (GPS, crowd, tap mirror)

| Option | Trade-off | Verdict |
|---|---|---|
| **A. Alexa's project for taps and quests (existing calls only) + a new "fan layer" Supabase project for everything new** | Zero risk to her schema, migrations or reset; own connection budget; two backends in the client | **Chosen** |
| B. New tables in Alexa's project | One system, but touches her database; a CLI migration from another folder would break her `supabase db push` history | Rejected: you asked not to touch her stuff |
| C. No backend for new data, all simulated on each phone | Simplest, but the ops screen could not see the public's phones | Rejected: the live ops angle is the point |

### 4.3 Two editions

| Option | Verdict |
|---|---|
| **One codebase, edition config (theme tokens, fonts, data, copy voice), two URL paths each with its own Home Screen manifest** | **Chosen**: "same but different" at the cost of a config file |
| Two separate apps | Double the work for the same structure |

### 4.4 Map renderer

| Option | Verdict |
|---|---|
| **David's rebuilt map in `map/web/`: the 2D renderer (SVG plus Canvas heat) on phones, the semi-3D renderer (Three.js) on the projector and as a tilt on the presenter's phone** | **Chosen**: verified data, one projection, A* with a crowd-cost hook, both editions themed, and it was written for the app to take over (findings §7.1) |
| A separate 2D map written inside `app/` | The first draft's plan; now duplicate work |
| MapLibre GL | ~800 KB for features we don't need; no map tiles are used anyway |

The app imports `map/web/` (same owner) rather than copying it, and bundles Three.js and the fonts instead of loading them from CDNs, so the map works offline.

## 5. The design

### 5.1 Structure

```
app/                         (own package.json, own Vercel project, root dir = app/)
  src/
    editions/nibiru, editions/beach-please   theme tokens, fonts, data, copy voice
    design/       Seaglass components (glass, sheets, tab bar, status, river)
    map/          glue to map/web (renderers, walk grid, A*, heat), the river, status colouring
    live/         Alexa's backend client (tap, quests, snapshot, profile), fan-layer client, outbox
    sim/          festival clock, background crowd, simulated friends, ghost audience
    show/         show mode (audience), show screen (projector), director, beat script
    screens/      Map, Quests, Lineup, Friends, Crowd lens
  data/          lineup and copy built from nibiru-data/ and algorithms/ by app/scripts/; map data comes from map/data/built/
  supabase/      fan-layer SQL (applied to the fan-layer project only)
  docs/
```

Routes: `/nibiru/` and `/beach-please/` (each installable as its own Home Screen app), `/nibiru/show` (audience show mode, the QR target), `/nibiru/stage` (show screen for the projector), `/nibiru/director`, `/nibiru/crowd` and `/beach-please/crowd` (crowd lens), `/` picks an edition.

Code borrowed from Alexa's `src/` (types, outbox pattern, status thresholds) is **copied** into `app/` with a note of the source commit, not imported, so a change on either side can't break the other on demo day.

### 5.2 Seaglass: the design language

A new language for `app/` only, named for sea glass (frosted glass smoothed by the sea): Apple's Liquid Glass ideas on a dark festival night, by the Black Sea. Two layers.

**Shared structure (both editions)**

1. **The map is the canvas.** Everything else floats over it as glass: a floating tab bar, a top capsule (festival clock, connection, demo chip), and a bottom sheet with three heights (peek, half, full) like Apple Maps.
2. **Three glass thicknesses.** Thin for pills and controls, regular for sheets and the tab bar, thick for the quest card. Blur, saturation and a hairline highlight, matching the glass of `map/web/app.css`.
3. **Type.** The brand display font only for short headlines; the phone's own system font (SF Pro on iPhone) for all UI text and numbers, with tabular figures. Display fonts are self-hosted subsets, cached for offline use.
4. **One status language for both editions.** Free / Busy / Packed / Closed / Unknown, always as word + shape + colour, never colour alone. Thresholds copied from Alexa's `zoneLevel()`: busy at wait ≥ 7 min or fill ≥ 60%, packed at wait ≥ 12 min, fill ≥ 80% or a `bottleneck` flag. (Alexa's sim clock is minutes since 00:00 of the festival day; `formatClock` in her `src/lib/zones.ts` shows how to read it.) **No brand colour may equal a status colour within an edition.**
5. **Motion means flow.** Sheets and cards spring and settle; the river path is the only continuous motion, plus live pulses where something just happened. Everything static under reduced motion.
6. **Honest states are part of the design:** Pending, Offline, Saved – will sync, Updated 2 min ago, Simulated, Demo, Concept.
7. **Night and one hand.** Bottom-reachable controls, 44-point targets, big numbers, safe areas around the Dynamic Island.

**Edition skins**

| | NIBIRU: "Cosmic" | Beach, Please!: "Acid" |
|---|---|---|
| Mood | Seaside resort by day and sunset, soft glow, calm, family-friendly | Street poster at night, loud, high contrast, Gen Z |
| Mode | **Light**, as in the rebuilt map (land `#eef0ea`, light glass) | **Dark** (land `#0d100e`, dark glass) |
| Accent | Hot pink `#ff3db8` (white text on it), lavender `#c1a5fc` | Acid `#c6ff00` (dark text on it), magenta `#e24cf8`, gold `#ffc94d` |
| Display font | Space Grotesk, as in the map (Syne for big headlines, tried in the spike) | Anton, uppercase, condensed |
| Corners | Softer (card 18) | Harder (card 14) |
| River | Pink core fading to lavender | Acid core with a magenta edge |
| Voice | "Your orbit tonight" | "Main Stage is packed. Essence is breathing." |

One light edition and one dark edition makes "same but different" obvious at a glance. **Tokens come from `map/web/editions/themes.js`**, so the map and the app never drift. Status colours use the heat ramp's hues (cool blue Free, amber Busy, red Packed), never green and never pink, so they can't be mistaken for either brand (findings §7.1).

### 5.3 Screens

Tab bar: **Map · Quests · Lineup · Friends**. Map is home.

**Map**

- David's map (`map/web/render2d`) with the edition's data from `map/data/built/`, opening zoomed on the venue; pins by category, clustered when zoomed out; pinch, pan, recentre. A tilt button switches to the semi-3D view.
- Crowd heat layer (§5.5) and each place coloured by status.
- Your dot (simulated by default, §5.6), friends' dots (§5.3 Friends), and the river when you're heading somewhere.
- A "List" button gives the same places as a list sorted by walk time, for accessibility and quick scanning.

**Place sheet** (tap any pin)

- Name, category, status word, wait in minutes only where the engine computes it (the 11 game zones), otherwise status from heat with "Updated x ago".
- **Better option** when the place is Busy or Packed: same category (bar for a bar, food for food), not Packed, not a stage, ranked by `walk + 1.10 × wait` (the wait/walk ratio from `algorithms/10-parameters.md`; 1.5 if the queue is stalled). Shows "Ursus Remix · ~3 min wait · 2 min walk" and a **Go** button that draws the river. Information only: no reward, so no quest rules are involved.
- **Tap wristband here** (labelled as the simulated reader), **only on the 11 game zones**: sends a real `tap()` to Alexa's backend. The reply is shown as today: OK with wait, quest card, quest complete, pending, or rejected. Other places have no reader in the demo (her `tap()` rejects them as `unknown_zone`), so their sheet has no tap button.

**Quest card and the Quests tab**

- A quest still arrives only as the reply to a tap at a flagged zone (contract). The card shows destination, walk time, deadline, reward; "No thanks" and "Accept" side by side, equal size.
- Accepting draws the river to the destination and pins a countdown capsule to the top of the map. **Walk me there** moves your simulated dot along the river at walking speed (faster at demo speed). Arriving prompts the wristband tap that completes it.
- The Quests tab holds: the active quest, credit and pending rewards, Hype stars, and quest history. Quest copy shows in the phone's language (RO or EN, from `quest.copy`).
- **Partner quests** (Alexa's design, findings §7.2) are the "free stuff": a brand's activation as a quest, shown with the brand's name, a "Partner quest" label and the partner's disclaimer, and completed with a tap at the stand. They reach only eligible fans (18+, partner offers on, matching interests and language), so the app has the same optional profile and consent switches as Alexa's `/profile`, through her calls.

**Lineup**

- NIBIRU: the 145 real events (season browse) with "Tonight" set to the demo night (Pia Ioana, Smiley, Jean de la Craiova). Artists parsed from titles; follow with one tap.
- Beach, Please!: the 2026 timetable from `map/data/built/beach-please.json` (`ops.schedule`: 136 sets with start times, a confidence per set and sources; end times aren't published, so none are shown). A set whose stage is unknown says so.
- Per artist: next set, stage, stage status, friends who follow them.
- **Updates** feed: organiser-style announcements. In the demo these are scripted, neutral and labelled "Demo" (doors open, set starting, stage busy). Never invented news about real artists.

**Notifications and the river**

- In-app banners styled like iOS notifications, plus a list under the bell in the top capsule. Types: set reminders for followed artists ("Smiley ends in 7 min. Jean de la Craiova is live at the Beer Garden, 3 min walk"), quest deadline reminders, friend arrivals, emergency.
- A set reminder computes a **leave-time** from walk time on the river ("leave in 9 min"), never "hurry". If the stage is at or above 80% full it shows no route and says so.
- Tapping a banner opens the map and draws the river to the place.
- At most one non-emergency banner per minute; emergency replaces everything on every screen (`role="alert"`, from `public_snapshot`).
- Real Web Push is a stretch, for the presenter's installed iPhone only (§7).

**The river path**

- Route with `map/web/core/astar.js` on the map's 2 m walk grid, on the phone. Its `cost` hook rises with crowd density, so the path **flows around** busy areas like water around rocks; no-go areas (stage fronts, pits, the site fence, Beach, Please! fences) are blocked by the grid. Routes end at a place's `entry` (its walkable front, from the official facing tables), at `crowdX, crowdY` for stages, otherwise at `x, y` (`map/docs/data-format.md`, Entries).
- Smoothed into a soft ribbon that tapers, glows and carries slow flowing light toward the destination; an arrival ring at the end; ETA label at the start.
- Also as text for screen readers ("Walk 140 m along the Promenade, about 2 min").
- Reduced motion: a static ribbon.
- Works offline (grid and routing are on the phone).

**Friends (Bump, concept integration)**

- **Continue with Bump** opens a consent sheet in Seaglass style ("Bump shares the friends who also use QUESTLINE here. Only during festival hours.") and imports friends. No squad codes. The button and sheet say "Concept · not affiliated", and use the Bump name without its logo (findings §4).
- In the demo, the import gives five simulated friends with names, initials avatars, followed artists, and plans for the night that move them around the map, driven by the festival clock.
- Friend card: where they are (nearest place name), "2 min ago", **Route** (river), artists in common.
- **Squad view:** "You, Ana and Vlad all follow Smiley: Center Stage, 23:00". **Regroup** suggests a quiet meeting point near the group (low heat, not a stage) and draws your river to it.
- Friend locations are never sent to the fan layer or shown to ops.

**Crowd lens** (laptop and projector, read-only)

- Full-screen map with the crowd heat split into layers you can toggle: background crowd, the public's phones, wristband taps (a ripple per tap as it lands).
- Counters: phones connected, pings per second, taps per minute, **late pings arriving from phones that were offline**, dropped crowds.
- Alexa's quests from her `quests` table (status, accepts, destination) with the aggregate flow drawn as rivers.
- A "Clear demo crowds" button for the presenter (passcode as an environment value, fan layer only).
- It complements Alexa's `/ops` (approvals, alerts, impact card), which stays the control room. On the projector they sit side by side, or alternate.

### 5.4 Data sources

| Data | Comes from | How |
|---|---|---|
| Festival clock, emergency, own band, credit, offers | Alexa's `public_snapshot` | Poll every 4 s, like `/tap` (NIBIRU) |
| Wait, fill, flags of the 11 zones | Alexa's `zone_state` (inside the snapshot) | Same poll |
| Quests (for the crowd lens) | Alexa's `quests` table | Read, poll 2 s |
| Taps | Alexa's `tap` | Unchanged call, through the outbox |
| Accept, decline | Alexa's `quest_accept`, `quest_decline` | Unchanged calls, retried in place until the card expires (not queued; contract §9) |
| Positions of the public's phones | Fan layer `presence_ping` | Batched every 10 s |
| Crowd heat of the public's phones | Fan layer `heat()` | Phones poll 10 s; crowd lens 2 s |
| Tap mirror (for crowd-lens ripples) | Fan layer `tap_mirror` | Sent after each tap; lossy telemetry |
| Background crowd | Computed on every device | Deterministic from the festival clock, the schedule and Alexa's zone occupancy; same picture everywhere, also offline |
| Simulated friends, demo announcements | Computed on every device | Deterministic from the festival clock |
| Map, stands, lineup, walking grid | Static files built from repo data | Precached by the service worker |

**Live and Local modes.** Alexa's backend layer (the `Backend` interface, her Supabase adapter, her in-browser mock and the engine and rules it runs) is copied into `app/src/vendor/questline/` from commit `a6b256c`, unchanged apart from import paths. **Live** talks to her Supabase project and needs her `/ops` tab running as sim host. **Local** runs her mock inside the app, with the app as its own sim host and a small labelled demo panel (approve the proposed quest, speed, reset), so the app works with no backend at all. Live is the default when the app is built with her project's URL and public key; if her sim isn't moving, the top capsule says "Live · paused". The demo panel switches modes (the page reloads, because each mode is its own store). In Local mode there is no network in the loop, so going offline is shown with the panel's Offline switch, not airplane mode. At the last check (16:20) her live sim was still paused at clock 1890.9, so the checkpoint should expect Local unless someone presses Reset and starts the sim on `/ops`.

**Status of a place:**

- For the 11 game zones: the worse of the engine level (Alexa's numbers) and the heat level, so a crowd the public drops there still shows. The minutes shown are always the engine's.
- For every other place: the heat level only, no minutes.

**Fan-layer project** (new Supabase project, SQL in `app/supabase/`):

- `presence`: one row per device (latest cell only, 10 m cells, source `sim` or `gps`, weight, time). No history.
- `heat_minute`: anonymous counts per cell per minute, for the crowd lens history.
- `tap_mirror`: zone, time, edition (no band id).
- `demo_crowds`: dropped crowds with weight and expiry.
- Calls `presence_ping(batch)`, `heat(edition)`, `tap_mirror_add`, `drop_crowd`, `clear_demo_crowds(passcode)`, `reset_fan_layer(passcode)`.
- Row Level Security on, tables not writable directly, same pattern as Alexa's.
- Presence ids are random and **rotate every 15 minutes**, and are not the band id, so taps and positions can't be joined into a trail.

**Two clocks.** Alexa's festival clock runs 6× faster than real time at 1× (0.1 festival minutes per real second) and 60× at 10× (`src/engine/engine.ts`).

| Runs on festival time | Runs on real time |
|---|---|
| Set times, reminders and leave-times; friends' plans; background crowd; Walk me there (walking speed in festival minutes, so 150 m takes about 20 real seconds at 1×) | Quest deadlines and the 3-minute interrupt cooldown (server); outbox and backoff; "Updated x ago"; dropped crowds (2 real minutes) |

| NIBIRU: what the snapshot says | What the app does |
|---|---|
| `running: true` and the clock advances | Follow it; one shared night for everyone |
| `running: false` | "Festival paused" chip; festival time freezes; nothing runs ahead |
| `running: true` but the clock hasn't moved for 10 s (the host tab stalled; `public_snapshot` can't tell a dead host apart) | "Clock stalled" chip; freeze |
| No reply (offline) | Carry on from the last clock at the last speed, marked "estimated"; snap back on reconnect |

The Beach, Please! edition has no host: it runs its own local clock from the start of its scripted night, at 1× speed, with a demo control to jump to the key moment (headliner ends).

### 5.5 Crowd heat and "simulate a crowd"

- **Background crowd:** around 5,000 people (the scenario's label) spread over the site from the schedule (stage crowds while a set is on, flows after it ends) and Alexa's zone occupancy, with seeded noise. It's computed, not stored.
- **The public:** each phone is one person at its (simulated) position.
- **Drop a crowd** (demo control in the place sheet and on long-press): "Add 50 simulated people here". One active crowd per phone, lasts 2 real minutes, rate-limited. It shows on everyone's heat and on the crowd lens within seconds, and turns nearby places Busy or Packed, which changes their better options.
- Alexa's waits and quests don't react to dropped crowds (her engine scripts them). The app says "simulated crowd" wherever it shows them.

### 5.6 Location

- **Product story:** GPS (foreground) plus wristband taps feed the heat; a native app would add background location later. Two separate channels: anonymous telemetry for heat (coarse cells, rotating ids, no history) and friend sharing (identified, friends only, through Bump).
- **Demo default: simulated position.** You start at the main entrance. Move by dragging your dot, by long-pressing "I'm here", or with **Walk me there** along a river.
- **Real GPS** toggle: uses the phone's location only if it's inside the venue; otherwise it says "You're not at NIBIRU; using a simulated spot". Opt-in, asked only when toggled.
- Pings are sent only while the app is open (iOS limit).

### 5.7 Weak and no connection

1. **Everything static is on the phone** after the first load: app, fonts, map, stands, lineup, walking grid (service worker precache). Target for the first load: under 500 KB compressed, excluding fonts.
2. **Outbox with priorities** (IndexedDB): taps and quest answers first, then presence pings, then tap mirror. Taps are never dropped; telemetry is lossy (keep the latest ping per 30 s, drop pings older than 10 min).
3. **Backoff with jitter**, 1 s doubling to 30 s, as in Alexa's outbox.
4. **Stale is shown, not hidden:** every live number carries its time; after 2 minutes statuses fade to "Last known" with the age.
5. **The night keeps moving offline:** clock, background crowd, friends and routing are computed locally.
6. **Quest accept and decline need the network** (contract): the card shows "Connecting…" and retries until it expires.
7. **Offline switch** in the top capsule for the demo; the crowd lens shows the late pings when the phone comes back.

### 5.8 Privacy and safety

- Opt-ins: location (when the Real GPS toggle is used), Bump import, notifications. Everything works without them.
- Ops and partners see only cell counts and zone totals; the crowd lens never shows a single phone's id or a friend.
- No alcohol framing for rewards in copy ("drink credit" stays the contract's demo term; the app says "credit").
- Emergency message overrides every screen in both editions.
- Copy rules from the design brief §6 apply, except that an opted-in phone may show "you are here".

## 6. The demo: "the festival in three minutes"

**The audience doesn't get the whole app to explore. They live one festival moment, guided by the presenter, on the app's real components:** they choose where to go, get stuck in a queue, get rescued by a quest, collect the reward, and at the end the full app unlocks on their phone. A free-roaming app during a talk splits the room's attention and loses the story; a separate "traffic simulator" page would show the system but not the product. This does both.

### 6.1 Four surfaces

| Surface | Who uses it | What it shows |
|---|---|---|
| Presenter's iPhone | Presenter | The full app, shown on the projector (§6.5) |
| Audience phones | Everyone who scans the QR code | **Show mode**: one screen at a time, in step with the presenter. The full app unlocks at the end |
| Show screen | Projector, from the laptop | The semi-3D map (`map/web/render3d`) with every audience dot, the heat and the rivers, plus a strip of live numbers. Next to Alexa's `/ops`, or switching with it |
| Director | Presenter, on the laptop or a second phone | Next beat, pause, ghost audience, reset |

### 6.2 The beats

Each phone stands for a **group of 50 people**, so 60 phones make about 3,000 people and the heat looks like a real crowd. Times are from the moment the talk starts; the lobby runs while people sit down.

| # | When | In the room | On audience phones | What it proves |
|---|---|---|---|---|
| 0 | Lobby | QR code on the big screen; dots **walk in through Entrance 1** as people join; a counter | "You're in", a colour and a festival name. Opens in under 2 s, with no install or login | Zero-friction join |
| 1 | 0:00 | Everyone's dot at Center Stage; Smiley is on; 23:38 | The festival clock and your spot in the crowd | One shared night |
| 2 | 0:20 | Dots flow out; Ursus Beer Station turns red, its wait climbs | All at once: "Smiley just ended. You're thirsty." Three bars that are game zones, with walk times: Ursus Beer Station (closest), Ursus Remix, Beer Garden. The choice is a real tap there (only the 11 game zones accept taps). Most pick the closest, like a real crowd; the others get "Short queue, good call" | Taps turn into crowd data |
| 3 | 0:45 | **"Phones up if yours is red."** The room sees the jam | Phones stuck at the bar go full-screen red: "14 min wait" | The problem, felt |
| 4 | 1:00 | The ops angle: the engine flags the bar, shows the forecast and proposes a quest with a cap and a reward. **A judge presses Approve** | Waiting | Human in the loop |
| 5 | 1:15 | Rivers flow from the bar to Aryo Gaming; dots follow them | Phones in the queue: "Tap your wristband at the bar's reader." A quest only arrives as the reply to a tap at a flagged zone (contract), so this tap brings the quest card. Then the river through the heat. Accept, and your dot walks it (about 20 s). On arrival: **hold to tap your wristband**, then "Reward pending", then "Quest complete" | The product's core moment, in everyone's hand |
| 6 | 1:50 | Aryo Gaming reaches 80%; offers stop | Late arrivals: "Aryo is full now. Your reward is safe" | It won't create a new crush |
| 7 | 2:10 (optional) | **"Break it": everyone drops a crowd anywhere.** The heat erupts; the presenter's river bends around the new crowds live | A "Drop a crowd here" button | It's live, not a video |
| 8 | 2:40 | Phones up again: calm colours. Impact card: people moved, wait 14 → 6 min, rewards | Your recap: minutes saved, reward, metres walked. **Keep the app**: the full app, Add to Home Screen | The result, and a reason to keep it |

Woven into the presenter's part:

- **Offline:** airplane mode on, tap, "1 waiting to sync", airplane mode off, it syncs. This is Alexa's beat 7.
- **The full app in 15 seconds:** Bump friends on the map, artists in common, a set reminder with a river.

**Timing with Alexa's engine.** After approval her simulated agents fill Aryo Gaming to 80% in about 90 real seconds at 1× (`engine.ts`: 60 agents per festival minute, fill = 0.22 + moved/900). From then on a destination tap returns "reward pending, zone full". Beats 5 and 6 are built on that: the first finishers celebrate, and the late ones see the safety rule, which is Alexa's beat 6. Every phone must explain the pending state clearly, because many will see it.

### 6.3 Built not to fail

- **Ghost audience.** A director switch adds 60 simulated phones, labelled as simulated, so the show works with 5 people or 300.
- **The room's Wi-Fi is not needed by the projector.** The show screen and director run on the laptop. Phones hold the whole beat script locally (a beat is an id and a start time; the screens are cached), catch up when they reconnect, and a phone that never connects still has the big screen.
- **In step.** Beats go out on the fan-layer project's Realtime broadcast (its own 200-connection budget, not Alexa's), with polling as the fallback above 200 phones. Each beat carries a start time, so phones change together, to within about a second.
- **With or without Alexa's engine.** If her backend is up, taps go to her `tap()`, quests come from her engine and approval happens on her `/ops`. If it isn't ready, the director proposes the quest with David's tuned planner (`algorithms/engine/planner.ts`), labelled "demo". Phones look the same either way.
- **Light on the network.** Show mode loads under 150 KB before the map data (Alexa's plan allows 200 KB for `/tap`). Phones get the flat 2D map; the 3D map stays on the projector.
- **Rejected on purpose:** races and leaderboards for arriving first (they reward running at a festival); asking the audience to install anything (turnout drops); a free-roaming full app during the talk.

### 6.4 Stretch

- "Without SideQuest" against "with SideQuest", side by side on the projector, from the simulator in `algorithms/`.
- A crowd murmur on the projector that swells and fades with the bar's queue.
- A buzz on beat for Android phones (a web page can't vibrate an iPhone).

### 6.5 Showing the presenter's phone

Three ways, best first, all rehearsed: the real iPhone mirrored to the laptop (AirPlay to a receiver app on Windows, or QuickTime over a cable on the MacBook; test with macOS 12); the same app in a phone frame on the projector, driven from the laptop; a 20-second screen recording as the last resort.

**Who decides:** the QR code target. Alexa's `/led` accepts `?url=`, so it can open show mode without any change to her code. Agree that with Alexa.

## 7. Phases and cut line

**The first deadline is the checkpoint, today between 20:00 and 22:00**, where the team shows what it has built so far. The audience show only matters if the team is selected, so it comes last (David, 2026-12-12).

| Phase | Content | Target |
|---|---|---|
| 0. Shell and feel test | The `app/` project deployed; the NIBIRU map inside the app shell (glass top bar, tab bar, a draggable sheet); on the iPhone next to Apple Maps: dragging the sheet, panning and pinching the map, switching tabs | by 17:45 |
| 1. The checkpoint build (NIBIRU) | Statuses on the map (engine numbers for the 11 game zones, simulated heat for the rest); place sheet with the better option; the river; your simulated dot and Walk me there; the wristband tap, quest card, accept, walk, complete; the outbox and offline banner; the emergency override; Live and Local modes (§5.4) | by 19:30 |
| 1b. Checkpoint polish and rehearsal | Installed on the iPhone; the 2-minute walkthrough (below) rehearsed twice; the Note as backup | by 20:00 |
| 2. People and music | Lineup and follows; reminders with leave-time; Bump friends; artists in common; regroup; profile and partner quests | after the checkpoint |
| 3. Beach, Please! | Dark "Acid" skin; Beach, Please! data and timetable from `map/data/built/`; one local quest. The emergency still comes from Alexa's `public_snapshot` | after the checkpoint |
| 4. The show | §6, only if selected: fan-layer project, show mode, show screen, director, ghost audience | after selection |

**The checkpoint walkthrough (about 2 minutes, on the iPhone):** open the installed app on the map; Ursus Beer Station is Packed; its sheet offers Ursus Remix as the better option and the river flows there around the crowd; back at the Beer Station, tap the wristband: a quest to Aryo Gaming; accept, Walk me there, hold to tap: quest complete; go offline (airplane mode in Live, the Offline switch in Local), tap, "1 waiting to sync", back online, it syncs. If time allows, the semi-3D tilt.

**Cut line for the checkpoint:** if 19:30 comes early, drop in this order: the semi-3D tilt, the better option (keep the river), Walk me there (tap at the destination from its sheet instead). The quest loop, the river and offline are never cut.

## 8. Building and testing on the iPhone

- The iPhone needs HTTPS for the service worker and location: use a Vercel preview per push, or a `cloudflared` quick tunnel to the dev server on the Windows laptop for fast loops.
- Own Vercel project with root directory `app/`; you log in or import the repo once (I can't do that sign-in).
- Test every phase on the iPhone (Safari and installed), then the Note 20 Ultra (Chrome). Check location on the iPhone on day one (findings §3).
- Pure logic (routing, better-option ranking, status, outbox, clock, background crowd, beat timing) is written test-first with Vitest.
- Every screen is also checked by screenshot at 390 × 844 in headless Chrome on the Windows laptop before it reaches the iPhone, so the look is iterated without waiting on the phone.
- The MacBook: the show screen or `/ops` on the projector, a mirroring receiver for the iPhone (§6.5), or a second browser in rehearsals.

## 9. Docs kept up to date in `app/docs/`

`findings.md` (this audit), this design, `design-language.md` (Seaglass tokens and components, from phase 0), `architecture.md` (data flow, offline, fan layer), `demo-script.md`, and a running decisions log.

## 10. Calls made in this design (check these)

- A web app everywhere, with Expo for the presenter's phone as the fallback if the feel test fails (§4.1).
- The audience gets a guided show, not the free app; the full app unlocks at the end (§6).
- A judge presses Approve; each phone stands for 50 people; a ghost audience backs up a small room (§6.2, §6.3).
- The show works without Alexa's engine, using David's planner (§6.3).
- A new fan-layer Supabase project instead of touching Alexa's; it also carries the show's beats on its own Realtime budget (§4.2, §6.3).
- One codebase, two editions on two paths (§4.3); David's map imported from `map/web/` (§4.4).
- NIBIRU light and Beach, Please! dark, with tokens from the map's themes; statuses never green or pink (§5.2).
- Bump shown by name as a concept, no logo; simulated friends in the demo (§5.3).
- Partner quests and the profile in the app, through Alexa's calls (§5.3).
- Simulated position by default; Real GPS only inside the venue (§5.6).
- Status for game zones = the worse of engine and heat; minutes only from the engine (§5.4).
- Beach, Please! quests run locally on the phone; emergency still comes from Alexa's backend (§7).

## 11. Open

| Item | Who |
|---|---|
| Hours left before the demo (sets the cut line) | David |
| The QR code opens show mode (Alexa's `/led?url=`), the show's beats line up with her 3-minute script, and the approval timing in beat 5 | David with Alexa |
| Create the fan-layer Supabase project (free plan) and share its URL and public key | David (needs his Supabase sign-in) |
| Vercel sign-in or import of the repo with root `app/` | David |
| On the presenter's iPhone: which iOS it runs (iOS 27 shipped on 14 September 2026), and Safari's 60 fps flag switched off | David |
| Mirroring the iPhone to the projector, tested (§6.5) | David, in rehearsal |
| Beach, Please! 2026 set times, if they can be verified | Builder, from official sources |

## 12. Left to the builder

Component library choice inside React (none, or a headless one), the gesture and spring library, exact token values after the spike, the river's rendering, clustering method, Vitest layout, the background-crowd formula (it must look plausible and stay deterministic), how the deterministic friends' plans are written, the festival names and colours for the audience, the beat screens' exact copy within §6, the Updates feed wording within §5.3's rules.

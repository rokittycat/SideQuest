# QUESTLINE fan app: design

2026-12-12 · David Petrea (owner of `app/`) · status: draft for approval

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
2. Anyone scanning the QR code is in the map within seconds, with no install and no login.
3. The public's phones visibly change the crowd picture on the ops screen in real time.
4. It keeps working on a weak or dead connection, and shows honestly what is waiting to sync.
5. NIBIRU and Beach, Please! each look like their own app.

**Non-goals (for the hackathon)**

- A native iOS or Android app, App Store or TestFlight.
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
| All new work in `app/` (and `algorithms/` for the walking-grid export). No edits to `src/`, `supabase/`, `map/`, `docs/`, `scripts/`, `nibiru-data/`, `public/`, root `package.json` or `vercel.json` | Ownership agreement |
| Taps, quest accept/decline go through Alexa's existing calls unchanged; reply shapes per `docs/tap-contract.md` v0.2 | Contract |
| Safety rules stay server-side and are never bypassed by the UI: 1 interrupt per band per 3 min, destination below 80% full, no quests to or from stages, emergency overrides everything | Contract §8, design brief §7 |
| Phones do not open Supabase Realtime connections; they poll | Plan: 200 Realtime connections on the free tier |
| Taps from the audience: `type: totem`, `source: audience`; at most 5 taps per 10 s | Contract §5–6 |
| Rewards show **pending** until the server confirms the destination tap | Contract §9 |
| No identity beyond an anonymous band id; GPS only with opt-in; minors attend (14+) | Plan, privacy section |
| iPhone PWA: no background location, no background sync; push only when installed | [findings §3](findings.md#3-platform-research) |
| Development machine is Windows; the MacBook (macOS 12) can't build native iOS | findings §3 |

## 4. Approaches considered

### 4.1 Platform

| Option | Verdict |
|---|---|
| **PWA (React + Vite + TypeScript), installable** | **Chosen.** Runs on the iPhone and the Note, opens from a QR code with no install, deploys in minutes, same stack as the rest of the repo |
| Native Swift app | Impossible from macOS 12 for a current iPhone (findings §3); also no QR-to-app path for the audience |
| React Native / Expo | Avoids Xcode for development builds but needs installs for every audience phone; no benefit for a demo |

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
| **Custom 2D map: SVG for buildings and pins, Canvas for heat and the river** | **Chosen**: small, fast on any phone, works offline, full control of the look |
| Alexa's Three.js 3D map in `map/` | Too heavy for the phone over a weak connection, and it's her code |
| MapLibre GL | ~800 KB for features we don't need; no map tiles are used anyway |

## 5. The design

### 5.1 Structure

```
app/                         (own package.json, own Vercel project, root dir = app/)
  src/
    editions/nibiru, editions/beach-please   theme tokens, fonts, data, copy voice
    design/       Seaglass components (glass, sheets, tab bar, status, river)
    map/          projection, renderer, heat, routing (A* on the walking grid)
    live/         Alexa's backend client (tap, quests, snapshot), fan-layer client, outbox
    sim/          festival clock, background crowd, simulated friends, demo script
    screens/      Map, Quests, Lineup, Friends, Crowd lens
  data/          generated from nibiru-data/, map/docs/, algorithms/ by app/scripts/
  supabase/      fan-layer SQL (applied to the fan-layer project only)
  docs/
```

Routes: `/nibiru/` and `/beach-please/` (each installable as its own Home Screen app), `/nibiru/crowd` and `/beach-please/crowd` (crowd lens for the laptop and projector), `/` picks an edition.

Code borrowed from Alexa's `src/` (types, outbox pattern, status thresholds) is **copied** into `app/` with a note of the source commit, not imported, so a change on either side can't break the other on demo day.

### 5.2 Seaglass: the design language

A new language for `app/` only, named for sea glass (frosted glass smoothed by the sea): Apple's Liquid Glass ideas on a dark festival night, by the Black Sea. Two layers.

**Shared structure (both editions)**

1. **The map is the canvas.** Everything else floats over it as glass: a floating tab bar, a top capsule (festival clock, connection, demo chip), and a bottom sheet with three heights (peek, half, full) like Apple Maps.
2. **Three glass thicknesses.** Thin for pills and controls, regular for sheets and the tab bar, thick for the quest card. Blur, saturation and a hairline highlight; derived from `map/shared/hud-base.css`, not imported.
3. **Type.** The brand display font only for short headlines; the phone's own system font (SF Pro on iPhone) for all UI text and numbers, with tabular figures. Display fonts are self-hosted subsets, cached for offline use.
4. **One status language for both editions.** Free / Busy / Packed / Closed / Unknown, always as word + shape + colour, never colour alone. Thresholds copied from Alexa's `zoneLevel()`: busy at wait ≥ 7 min or fill ≥ 60%, packed at wait ≥ 12 min, fill ≥ 80% or a `bottleneck` flag. (Alexa's sim clock is minutes since 00:00 of the festival day; `formatClock` in her `src/lib/zones.ts` shows how to read it.) **No brand colour may equal a status colour within an edition.**
5. **Motion means flow.** Sheets and cards spring and settle; the river path is the only continuous motion, plus live pulses where something just happened. Everything static under reduced motion.
6. **Honest states are part of the design:** Pending, Offline, Saved – will sync, Updated 2 min ago, Simulated, Demo, Concept.
7. **Night and one hand.** Bottom-reachable controls, 44-point targets, big numbers, safe areas around the Dynamic Island.

**Edition skins**

| | NIBIRU: "Cosmic" | Beach, Please!: "Acid" |
|---|---|---|
| Mood | Cosmic seaside, soft glow, calm, family-friendly | Street poster, loud, high contrast, Gen Z |
| Base | Obsidian `#07070b` | Obsidian `#050505` |
| Accent | Pastel pink `#FFA0D1` (dark text on it) | Acid green `#00FF00` (dark text on it) |
| Secondary | Lavender `#C1A5FC`, ice blue `#BCE7FF`, gold `#DDBB63` | Magenta `#E24CF8`, gold `#FFC94D` |
| Display font | Syne ExtraBold (stands in for NibiruSyne) | Anton, uppercase, condensed (stands in for Gravity) |
| Corners | Softer (card 18) | Harder (card 14) |
| River | Pink core fading to ice blue | Acid-green core with a magenta edge |
| Voice | "Your orbit tonight" | "Main Stage is packed. Essence is breathing." |

Token values come from the brand research in `map/docs/`. Exact heat ramps and the Beach, Please! "Free" colour (it must not clash with the acid-green accent) are settled in the design spike (§7, phase 0).

### 5.3 Screens

Tab bar: **Map · Quests · Lineup · Friends**. Map is home.

**Map**

- Buildings and paths from `nibiru-data/venue-geometry.geojson`; pins for the 175 real stands (dummies filtered), grouped by category, clustered when zoomed out; pinch, pan, rotate, recentre.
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

**Lineup**

- NIBIRU: the 145 real events (season browse) with "Tonight" set to the demo night (Pia Ioana, Smiley, Jean de la Craiova). Artists parsed from titles; follow with one tap.
- Beach, Please!: the 2026 lineup collected from official sources; set times only if verified, otherwise a schedule labelled "demo schedule" (findings §5).
- Per artist: next set, stage, stage status, friends who follow them.
- **Updates** feed: organiser-style announcements. In the demo these are scripted, neutral and labelled "Demo" (doors open, set starting, stage busy). Never invented news about real artists.

**Notifications and the river**

- In-app banners styled like iOS notifications, plus a list under the bell in the top capsule. Types: set reminders for followed artists ("Smiley ends in 7 min. Jean de la Craiova is live at the Beer Garden, 3 min walk"), quest deadline reminders, friend arrivals, emergency.
- A set reminder computes a **leave-time** from walk time on the river ("leave in 9 min"), never "hurry". If the stage is at or above 80% full it shows no route and says so.
- Tapping a banner opens the map and draws the river to the place.
- At most one non-emergency banner per minute; emergency replaces everything on every screen (`role="alert"`, from `public_snapshot`).
- Real Web Push is a stretch, for the presenter's installed iPhone only (§7).

**The river path**

- Route on the walking grid exported from `algorithms/prototypes/walkgraph.py` (same projection as the map), with A* on the phone. Cost rises with crowd density, so the path **flows around** busy areas like water around rocks; no-go areas (stage fronts, pits) are blocked.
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

## 6. The demo, start to finish

1. Projector: Alexa's `/led` with `?url=<fan app>/nibiru/` so its QR code opens the fan app, next to the crowd lens. (Her `/led` already accepts `?url=`, so nothing of hers changes.)
2. The public scans the code: the NIBIRU map opens on the festival clock at 23:38, with heat and statuses.
3. A banner arrives: Smiley ends in 7 minutes, Jean de la Craiova is live at the Beer Garden. Tap it and the river appears.
4. **Continue with Bump**: friends appear; "You and Ana both follow Smiley".
5. Ursus Beer Station is Packed; its sheet offers a better option. Tapping the wristband there brings Alexa's quest (once ops approved it on her `/ops`). Accept, **Walk me there**, tap at Aryo Gaming: quest complete, Hype rises.
   **Timing matters.** After approval, Alexa's simulated agents fill Aryo Gaming to 80% in about 90 real seconds at 1× (`engine.ts`: 60 agents per festival minute, fill = 0.22 + moved/900). From then on a destination tap returns "reward pending, zone full", not "quest complete", and new offers stop. So: get everyone to tap Ursus Beer Station *before* the approval click, approve, and let the first finishers celebrate; the late ones see the safety rule working, which is Alexa's beat 6 ("the cap hits"). The app must explain the pending state clearly, because many phones will see it.
6. The presenter asks people to **drop crowds**: the heat on the projector lights up within seconds and the rivers on everyone's phone bend around it.
7. One phone goes offline, taps and moves, comes back: the crowd lens counts the late pings arriving.
8. Switch to the Beach, Please! app on the presenter's phone: same app, different festival.

## 7. Phases and cut line

Time left before the demo is not confirmed; the phases are ordered so each one ends in something showable.

| Phase | Content | Rough size |
|---|---|---|
| 0. Design spike | One static, clickable page per edition: map, place sheet, quest card, river, tab bar. You approve the look before screens are built. Walking-grid export in `algorithms/` | 1–2 h |
| 1. The spine (NIBIRU) | PWA shell and offline cache; map, pins, statuses from `zone_state`; place sheet with better option; simulated position and Walk me there; river routing; tap, quest card, accept, complete; outbox; emergency | 6 h |
| 2. Live crowd | Fan-layer project and SQL; presence pings; heat; drop a crowd; crowd lens | 4 h |
| 3. People and music | Lineup and follows; in-app notifications with leave-time; Bump friends; common artists; regroup | 4 h |
| 4. Beach, Please! | Acid skin; lineup; Main Stage on the SW lawn and Beach, Please! layout from `map/docs/beach-please-layout.json`; local scripted night. Quests run on the phone with a copy of Alexa's in-browser rules (`src/mock/tapRules.ts`, copied) and one scripted Beach, Please! quest (Main Stage ends, a bar clogs). The emergency message still comes from Alexa's `public_snapshot` so her kill switch reaches both apps. Heat is shared through the fan layer, split by edition | 3–4 h |
| Stretch | Web Push on the presenter's iPhone; two real phones as friends; recap card; live Beach, Please! quests via the `algorithms/engine` planner; "412 fans saved Smiley" signal on the crowd lens | — |

**Cut line:** if time runs short, phases 0–2 are the demo. Phase 3 before phase 4.

## 8. Building and testing on the iPhone

- The iPhone needs HTTPS for the service worker and location: use a Vercel preview per push, or a `cloudflared` quick tunnel to the dev server on the Windows laptop for fast loops.
- Own Vercel project with root directory `app/`; you log in or import the repo once (I can't do that sign-in).
- Test every phase on the iPhone (Safari and installed), then the Note 20 Ultra (Chrome). Check location on the iPhone on day one (findings §3).
- Pure logic (routing, better-option ranking, status, outbox, clock, background crowd) is written test-first with Vitest.
- The MacBook: crowd lens on the projector, or a second browser in rehearsals.

## 9. Docs kept up to date in `app/docs/`

`findings.md` (this audit), this design, `design-language.md` (Seaglass tokens and components, from phase 0), `architecture.md` (data flow, offline, fan layer), `demo-script.md`, and a running decisions log.

## 10. Calls made in this design (check these)

- PWA instead of a native app (§4.1).
- A new fan-layer Supabase project instead of touching Alexa's (§4.2).
- One codebase, two editions on two paths (§4.3); 2D map, not the 3D one (§4.4).
- Seaglass as the design language name and its two skins (§5.2).
- Bump shown by name as a concept, no logo; simulated friends in the demo (§5.3).
- Simulated position by default; Real GPS only inside the venue (§5.6).
- Status for game zones = the worse of engine and heat; minutes only from the engine (§5.4).
- Beach, Please! quests run locally on the phone; emergency still comes from Alexa's backend (§7).
- Phase 0 visual spike before any screen is built (§7).

## 11. Open

| Item | Who |
|---|---|
| Hours left before the demo (sets the cut line) | David |
| Whether the demo QR code points to the fan app (via Alexa's `/led?url=`), and the approval timing in step 5 | David with Alexa |
| Create the fan-layer Supabase project (free plan) and share its URL and public key | David (needs his Supabase sign-in) |
| Vercel sign-in or import of the repo with root `app/` | David |
| Beach, Please! 2026 set times, if they can be verified | Builder, from official sources |

## 12. Left to the builder

Component library choice inside React (none, or a headless one), exact token values after the spike, heat rendering technique, A* details and grid cell size, clustering method, Vitest layout, the background-crowd formula (it must look plausible and stay deterministic), how the deterministic friends' plans are written, the Updates feed wording within §5.3's rules.

# QUESTLINE fan app (NIBIRU)

The festival-goer's app: the map with live place statuses, a better option when a place is busy,
walking routes around the crowd ("the river"), the quest loop (tap, quest, walk, tap, credit) and
taps that survive having no signal. Installable on iPhone from Safari (Add to Home Screen).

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

- **Live**: Alexa's Supabase project. Her `/ops` tab must be open and running the sim
  (the app shows "Live · paused" otherwise).
- **Local**: her in-browser mock engine, with this tab as the sim host. Works fully offline.
  Default when `.env.local` is missing. Switch with the top-right chip, or `?mode=local`.

The top-right chip opens the **Demo** panel: mode, an Offline switch, and in Local: speed 1×/10×,
pause, reset, and approving the newest proposed quest.

## Deploy

Live at **https://sidequest.davidpetrea.ro/nibiru/**: a static nginx container on David's server,
behind his CloudPanel reverse proxy and Cloudflare. To update it: `npm run build`, then copy
`dist/` into the container's web root (David has the details). Pages and the service worker are
served `no-cache`, hashed assets are cached for a year.

iPhone: open the URL in Safari, Share, Add to Home Screen, open from the Home Screen.
It must be HTTPS for the offline cache to work. After an update, open the installed app twice.

## Layout

- `src/app/`: shell, demo panel, emergency screen, edition loading.
- `src/live/`: Live/Local mode, the festival clock.
- `src/map/`: map view, crowd heat and statuses, routing and the river ([docs/routing.md](docs/routing.md)), your dot.
- `src/places/`: the place sheet and the better option.
- `src/quests/`: the quest flow, card, capsule, hold-to-tap, Quests tab.
- `src/vendor/questline/`: Alexa's backend layer, copied unchanged (see its README). Do not edit; re-copy.
- The map renderer is David's `map/web/`, imported through the `@map` alias.

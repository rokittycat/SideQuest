# SideQuest

QUESTLINE: a live festival game and crowd-steering demo on the NIBIRU site (React + Supabase + Vercel).

## Run it

```
npm install
npm run dev        # http://localhost:5173
```

Screens: `/tap` (fan phone), `/admin` (start and stop the simulation, which sends taps), `/ops` (control room, works out the crowd from the taps; keep both open), `/led` (projector with QR code), `/profile` (optional fan profile and consent), `/partner` (campaign briefs and on/off switches, demo login).

Demo data lives in `demo-data/`: `node scripts/build-demo-data.mjs` picks it from `nibiru-data/`, `node scripts/generate-mocks.mjs` invents fans, campaigns and history, and `npm run db:generate` builds the seed.

With no configuration the app uses an in-browser mock. To use Supabase, see [docs/database.md](docs/database.md):

```
cp .env.example .env.local   # fill in the values
npm run db:setup             # migrations + NIBIRU data
npm run db:update            # re-sync after changing nibiru-data/
npm run db:reset             # wipe live data + restart the simulation, keep stands/events/entities
```

Deploy to Vercel: [docs/deploy.md](docs/deploy.md).

More: [docs/simulation.md](docs/simulation.md), [docs/ai-engine.md](docs/ai-engine.md), [docs/crowd-and-activations.md](docs/crowd-and-activations.md).


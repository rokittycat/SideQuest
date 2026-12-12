# SideQuest

QUESTLINE: a live festival game and crowd-steering demo on the NIBIRU site (React + Supabase + Vercel).

## Run it

```
npm install
npm run dev        # http://localhost:5173
```

Screens: `/tap` (fan phone), `/ops` (control room, runs the simulation), `/led` (projector with QR code).

The `/ops` header picks the demo night (NIBIRU or Beach, Please! 2026) and the engine (QUESTLINE v2, or the original scripted rule on the NIBIRU night). See [docs/simulation.md](docs/simulation.md).

With no configuration the app uses an in-browser mock. To use Supabase, see [docs/database.md](docs/database.md):

```
cp .env.example .env.local   # fill in the values
npm run db:setup             # migrations + NIBIRU data
npm run db:update            # re-sync after changing nibiru-data/
npm run db:reset             # wipe live data + restart the simulation, keep stands/events/zones
```

Checks:

```
npm run build                # type-check + build
npm run test:engine          # v2 planner (TypeScript) == tuned Python policy
npm run db:test              # SQL safety tests (needs psql and TEST_DB_URL)
```

Deploy to Vercel: [docs/deploy.md](docs/deploy.md).

More: [docs/simulation.md](docs/simulation.md), [docs/ai-engine.md](docs/ai-engine.md), and the research and simulator behind the v2 engine in [algorithms/](algorithms/README.md).


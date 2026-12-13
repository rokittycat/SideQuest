# SideQuest: Deploy to Vercel

> **The submitted site runs on nginx on our own server**: a static build of the whole site, with an nginx proxy for Overwatch (see [app/README.md](../app/README.md) and [app/deploy/overwatch-nginx.md](../app/deploy/overwatch-nginx.md)). This page describes an alternative: hosting the ops screens on Vercel.

**Last updated:** 2026-12-12

The app is a static Vite build (React) that talks straight to Supabase. Vercel only hosts the files: there is no server to run. `vercel.json` rewrites every path to `index.html`, so `/tap`, `/ops` and `/led` work on refresh.

```mermaid
flowchart LR
  A["GitHub: rokittycat/SideQuest"] -->|"push to main"| V["Vercel build<br/>npm run build"]
  E["Vercel env vars<br/>VITE_SUPABASE_URL<br/>VITE_SUPABASE_ANON_KEY"] --> V
  V --> S["Static site<br/>/tap /ops /led"]
  S -->|"RPC + Realtime"| D[("Supabase")]
```

## 1. Before you start

1. The Supabase database is set up (`npm run db:setup`, then `select set_ops_passcode('…')`). See [database.md](database.md).
2. You have the project URL and the anon key from Supabase (Project Settings > API). The anon key is public by design; Row Level Security protects the data.
3. Put both in `.env.local`:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | the project's anon (public) key |

**Vite bakes these into the build.** If they are missing when Vercel builds, the site still loads but runs on the in-browser mock, and phones would not reach `/ops`. After changing them you must redeploy.

## 2. Option A: connect the GitHub repo (recommended)

Every push to `main` deploys to production, and every other branch or pull request gets a preview.

1. In Vercel: Add New > Project > import `rokittycat/SideQuest`.
2. Framework preset: **Vite** (detected). Build command `npm run build`, output directory `dist`. Leave the defaults.
3. Environment Variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production and Preview.
4. Deploy.

## 3. Option B: the deploy script

One command line flow, useful before the repo is connected or from a laptop on demo day. It uses the Vercel CLI through `npx`, so there is nothing to install.

```bash
npx vercel login          # once (or set VERCEL_TOKEN for CI)
npm run deploy:setup      # once: checks, links or creates the project, pushes the env vars
npm run deploy            # production deploy + smoke test
```

| Command | What it does |
| --- | --- |
| `npm run deploy:check` | Pre-flight only: env vars present, generated data present, local build passes |
| `npm run deploy:setup` | Pre-flight, login check, `vercel link`, then pushes both env vars to Production and Preview |
| `npm run deploy:env` | Pushes the env vars again after you changed them (then run `npm run deploy`) |
| `npm run deploy:preview` | Deploys a preview URL |
| `npm run deploy` | Deploys to production, then fetches `/tap` and `/site-map.json` to confirm the site is up |

Options and settings (environment or `.env.local`):

| Name | Use |
| --- | --- |
| `VERCEL_TOKEN` | Log in without a browser (CI). Read by the CLI from the environment, never put on a command line |
| `VERCEL_PROJECT` | Link an existing project by name. Default: a new project named after the folder |
| `VERCEL_SCOPE` | Team slug, if the project lives in a team |
| `--mock` | Deploy the in-browser mock on purpose (UI preview only, one browser, no Supabase) |

The script refuses to deploy without the two `VITE_` variables, so you cannot ship the mock by accident. Env var values are sent to Vercel through stdin, not on the command line.

## 4. After the first deploy

1. Open `https://<your-domain>/ops`. You should see the **passcode screen**. If you go straight into the console, the build has no Supabase variables and is running on the mock.
2. Enter the passcode you set with `set_ops_passcode`. The browser remembers it; **Lock** on `/ops` forgets it, so use that on a shared machine. The tab becomes the sim host and the clock starts at 23:38.
3. Open `https://<your-domain>/led` on the LED wall screen, **using the deployed address**: the QR code encodes the address of the page it is shown on. (Testing the LED wall from `localhost`? Add `?url=https://<your-domain>/tap`.)
4. Scan the QR code with a phone, join, tap the Ursus Beer Station.

## 5. Demo-day checklist

- Supabase project is not paused (open the dashboard the day before). Upgrade to Pro if you expect more than about 150 phones or you ran load tests.
- Presenter laptop: plugged in, awake, `/ops` in the foreground and visible (browsers slow timers in background tabs). Only this tab runs the simulation.
- Run `npm run deploy:check` and a production deploy at least a day ahead; rehearse on the venue Wi-Fi and on a phone hotspot.
- Press Reset on `/ops` (or run `npm run db:reset`) before the show to return to 23:38 and clear rehearsal taps. It keeps the stands, events and entities. See [database.md](database.md#6-resetting-live-data).
- Keep a backup: the mock works with no network (`npm run dev` with no `.env.local`, all three tabs in one browser).

## 6. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `/ops` opens without a passcode screen | Built without the `VITE_` variables. Add them in Vercel (or `npm run deploy:env`) and redeploy |
| "The ops passcode is not set yet" | Run `select set_ops_passcode('…');` in the Supabase SQL editor |
| "Wrong passcode" | The passcode is checked in the database; set it again with `set_ops_passcode` |
| Phones show no quests or stay on old numbers | Wrong URL or anon key, or the Supabase project is paused. Check the browser console and the Supabase dashboard |
| `/tap` or `/ops` gives a 404 on refresh | `vercel.json` missing from the deployed commit. It must contain the rewrite to `/index.html` |
| Smoke test says 401 | Previews are behind Vercel Authentication. Production is public; check Project Settings > Deployment Protection |
| Map shows no buildings | `public/site-map.json` is missing. Run `npm run db:generate`, commit and redeploy |
| Changed env vars have no effect | They are read at build time. Redeploy |

## The sim host

`api/host.js` runs the crowd engine on Vercel, so no `/ops` tab has to stay open. It needs:

1. `OPS_PASSCODE` and `HOST_SECRET` in `.env.local`, then `npm run deploy:env`.
2. The migrations applied, then the two Vault secrets and `supabase/host-cron.sql` in the Supabase SQL editor.

Supabase Cron calls it while the simulation runs. `/ops` shows `HOST LIVE`, `HOST IDLE` (stopped) or `HOST DOWN`.
Without the server host, open `/ops?host=browser` to host from that tab. Turn the cron off with
`select cron.unschedule('questline-host');`.

On Vercel Hobby the included memory covers about 180 hours of hosting a month.

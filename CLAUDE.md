# SideQuest (QUESTLINE)

A festival game and crowd-steering demo on the NIBIRU site: React, Supabase, Vercel.

## Commands

| Command | Use |
| --- | --- |
| `npm run check` | Typecheck, lint, unit tests, database tests, build. Run before saying a change works |
| `npm test` | Unit tests, including the static SQL checks |
| `npm run test:db` | Every migration and SQL test in memory |

`.env.local` may point at the live Supabase project. To try the app without it, set `VITE_USE_MOCK=1`.
Ask before anything that writes to the live project (`db:setup`, `db:update`, `db:reset`), and before deploying.

## Git

Commit and deploy straight to `main`; no feature branches. Keep testing light: run only what the change needs, once.

## SQL

Read [supabase/SQL.md](supabase/SQL.md) before writing or changing a migration.
The in-browser mock (`src/mock/`) holds the same rules as the database: change both, with tests.

# QUESTLINE: Foundation spec

**Last updated:** 2026-12-12

## 1. Purpose

An empty app that builds, is checked by one command, tells agents how to work, and deploys.

## 2. Stack

| Use | Choice |
| --- | --- |
| App | React 19, react-router-dom 7, TypeScript 7, Vite 8, Tailwind 4 (`@tailwindcss/vite`) |
| Backend | Supabase (`@supabase/supabase-js` 2) |
| Other | `qrcode` |
| Checks | `tsc`, `oxlint`, Vitest, PGlite (`@electric-sql/pglite`) |
| Hosting | Vercel, static build; `vercel.json` rewrites `/(.*)` to `/index.html` |

## 3. Layout

```text
src/{rules,lib,backend,mock,engine,components,pages,data}
supabase/{migrations,tests}
scripts/   public/   docs/
```

`src/rules/` holds pure limits and checks with type-only imports.

## 4. Configuration

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` select Supabase. Without them, or with `VITE_USE_MOCK=1`, the app runs on an in-browser mock. `.env.local` is ignored by git; `.env.example` lists every variable with empty values.

## 5. Agent rules

- Commit on a feature branch, never on `main`. Never push without asking.
- Ask before anything that writes to a live Supabase project or deploys.
- One task edits one owner's folders: Alexa has `src/`, `supabase/`, `scripts/`, `public/`, `docs/`, root config; David has `algorithms/`, `map/`, `app/`.
- Commands work on macOS and Windows.

## 6. Commands

`npm run dev`, `npm test`, `npm run test:db`, `npm run check` (typecheck, lint, tests, database tests, build), `npm run build`.

## 7. Theme tokens

| Token | Hex | Token | Hex |
| --- | --- | --- | --- |
| `night` | `#0b0a1a` | `ok` | `#34d399` |
| `panel` | `#15132b` | `warn` | `#fbbf24` |
| `edge` | `#2a2650` | `bad` | `#f43f5e` |
| `hot` | `#ff3d8b` | `sand` | `#f5d9a8` |
| `sea` | `#2bb3c0` | | |

Body text `#f4f2ff`; display font `"Archivo Black", "Arial Black", system-ui` (self-host it). Text on a solid bright fill is `night`.

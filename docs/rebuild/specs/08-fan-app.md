# QUESTLINE: Fan app spec

**Last updated:** 2026-12-12

The authority for this part is the carried-over `app/docs/2026-12-12-fan-app-design.md` (draft, needs David's approval) and `findings.md`. This page records what the rebuild changes around it.

- A PWA in two editions (NIBIRU, Beach, Please!), own `package.json` and Vercel project in `app/`.
- Uses the part 3 calls unchanged; phones never open Realtime. New data lives in a separate "fan layer" project.
- Uses the part 7 data and core instead of building its own projection, walk grid, A* and heat.
- Everything simulated is labelled; Bump is a concept integration; no invented facts about artists or venues.
- Offline: static files precached, taps never dropped, telemetry lossy.

# QUESTLINE: Simulation and screens spec

**Last updated:** 2026-12-12

## 1. Purpose

The scripted demo night and the `/tap`, `/ops` and `/led` screens. UI rules are in `docs/design.md`.

## 2. Who simulates

One `/ops` tab holds the host lock and runs the loop: every 500 ms on the mock, 1000 ms on Supabase, at most one batched write. 1× = 0.1 simulated minutes per real second; 10× = 1. Stale after 5 s: another tab may take over. Phones never simulate.

## 3. Scripted numbers

`t` = minutes since clock 1418 (23:38). The headliner ends at `t = 7`.

| Value | Rule |
| --- | --- |
| Hot bar wait | `4 + clamp((t-2)·2.2, 0, 18) - clamp((t-25)·0.8, 0, 14) - moved·0.03`, minimum 3 |
| Hot bar forecast | `wait + slope·10` (× 0.3 while its quest is approved), clamped 0-30; slope `2.2·clamp((t-2)/3,0,1)` while `2 ≤ t < 10.2`, else 0 |
| Hot bar fill | `clamp(wait/22, 0.1, 1)` |
| Quiet zone | fill `clamp(0.22 + moved/900 + wobble, 0, 1)`; wait `1 + fill·3` |
| Headliner zone | fill 0.92 until `t = 7`, then −0.05 per minute, floor 0.4 |
| Other bars | wait `6 + min(3, after·0.4) + wobble(0.6)` |
| Zones with `idle_fill` | fill `idle_fill + wobble(0.005)` (the arena: 0.05) |
| Other zones | fill `0.45 + min(0.15, after·0.02) + wobble(0.04)` |
| Other forecasts | wait, +2 for bars while `6 < t < 12` |

`wobble(amp) = sin(0.9t + seed)·amp`. `moved` = accepts of non-proposed quests from the hot bar. While such a quest is approved, 60 simulated people accept per simulated minute, 85% complete.

Flags: forecast ≥ 17 → `bottleneck`, confidence `0.5 + (f-17)/20` capped 0.95; else activation or stage under 30% → `quiet` (0.7). `occupancy = fill·capacity`, `queue_len = wait·service_rate`. Impact: each newly moved person adds `max(0, hot wait − quiet wait)` minutes. History point every 0.5 min, last 120.

## 4. Quest policy

A policy is `propose(state, now): {proposals, alerts, close}`. The rule policy: for each bottleneck with no open quest and none created in 60 s, send to the emptiest allowed activation under 50% fill; 10 lei, cap 600, window 5 min, risk medium (cap > 500). With no destination, raise an alert. Nothing during an emergency.

Copy (EN): title `Side quest: {to}`, body `{from}: ~{wait} min wait. {to} is {walk} min away: tap there within 5 min for 10 lei drink credit.` Romanian equivalent with diacritics. `wait = min(forecast, 25)`.

Expected demo: quest proposed about 34 s in; after approval the quiet zone reaches 80% at about 2:00 and the quest closes.

## 5. `/tap`

- Join screen once (`questline:joined`), stating: no login, taps logged per zone, rewards are demo credit.
- One screen, no scrolling: header (band id, offline switch, hype stars, credit and pending), map, then accepted-quest and outbox panels under it.
- Map rotated −100°, framed on the zones with padding 36/40/32/40; zone radius 11, hit radius 33, pointer taps go to the nearest centre; labels overridden so they do not collide; north arrow.
- Audience taps are type `totem`. Quest card is a modal with "No thanks" left, "Accept quest" right. Accept and decline retry with backoff until the card expires.
- Outbox: IndexedDB `questline/outbox`, written before sending, replayed oldest first, 1 s doubling to 30 s plus up to 0.4 s jitter. In the demo offline switch, the first two replays fail half the time.
- Toasts: at most 3, 3.5 s. Emergency banner replaces the quest card.

## 6. `/ops`

Passcode gate (Supabase only). Header: clock, agents and live phones, 1×/10×, pause, reset with confirmation, host badge, take over. Map with simulated and audience layers, zone table, proposals (approve, reject, expiry countdown, destination fill), active quests with progress and end, impact card with forecast-without-quest and actual lines, alert feed, kill switch with confirmation. Each panel is its own file inside an error boundary.

## 7. `/led`

Full screen: QR code to `/tap` (`?url=` overrides), clock, approved quests with countdowns, "Quest closed" for 20 s after a full quest, otherwise the shortest queue, bar waits in the footer. An emergency takes over the whole screen.

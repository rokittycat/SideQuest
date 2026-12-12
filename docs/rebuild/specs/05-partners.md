# QUESTLINE: Profiles and partners spec

**Last updated:** 2026-12-12

## 1. Purpose

Optional fan profile and consent, partner campaign briefs, ops approval, offers on `/tap`. Background: `docs/campaign-flow.md`. No prices, email, real partner login or web push. Quest selection does not change.

## 2. Profile

Age band 14–15, 16–17, 18+; up to 5 of `hip-hop, trap, edm, rock, k-pop, gaming, sports, art, rides, comedy`; language ro, en, other.

| Switch | Minimum age | Default |
| --- | --- | --- |
| `personalised_quests` | 16 | off, stored only |
| `location` | 16 | off, stored only |
| `partner_offers` | 18 | off |

The server forces disallowed switches off. Each change is logged (value, time, policy version, age band). "My data" shows the profile, log, who sees what, and delete. Saving is disabled until the profile has loaded.

## 3. Campaign brief

Partner name (≤60), an activation zone, objective (footfall, completions, sampling, signups), interests (none = all), language (or any), duration 5–30 min, reward (none, fast_lane, sample, merch_discount, ride_pass), EN and RO title (≤40) and body (≤140), alert cap 50–1000. All text fields must be strings; lengths are measured after trimming, in code points. Interests are sorted and de-duplicated.

## 4. Matching and privacy

- Eligible: 18+, offers on, interest overlap, language match. Near: last audience tap within 15 min, in the activation zone or a zone within 150 m.
- Simulated audience per nearby zone: `floor(occupancy·0.3·interestShare·languageShare)`; interest share 1 if none, else `1 − 0.75^n`; language share any 1, ro 0.7, en 0.25, other 0.05. Labelled on screen.
- Shown counts: under 50 hidden; else noise in [−4, 4] seeded with a server secret, rounded to 10, at least 50. Partners never receive exact counts, ids or people; ops also sees exact simulated counts.
- Estimate: near, range 0.8× to 1.3×, to send = min(cap, near), capacity green < 60% fill, amber < 80%, red. Once per 10 s per partner.

## 5. Lifecycle and delivery

Submit → `pending` or `blocked` (in order: emergency, alcohol, density ≥ 80%, audience < 50) → ops approves (checks repeat) → `live` → `closed`; ops may `rejected` or end it. Alcohol words, whole word, ignoring case and all combining marks: beer, bere, beri, wine, vin, vodka, whisky, whiskey, gin, rum, cocktail, cocktails, alcohol, alcool, prosecco, champagne, sampanie, tuica, palinca, ursus.

The sim host ticks delivery: one offer per campaign and per hour per band, expiring after 5 min; simulated recipients grow by up to 10 per tick. A card is withdrawn, permanently, on opt-out, age change, emergency, full activation, moving away or campaign end. Deleting a profile removes it but keeps an anonymous suppression record so counts and limits hold. Delivery takes its own lock, never the game's.

Impact: sent, interested, dismissed, visited.

## 6. Screens

`/profile` (from `/tap` and `/`), `/partner` (demo login, name only; brief form, estimate, own campaigns), an ops panel (approve, reject, end), and an offer card under the `/tap` map ("No thanks" left, "I'm interested" right), hidden during a quest card or emergency.

## 7. Data and calls

`profiles`, `consent_log`, `campaigns` (with `seq`), `partner_alerts` (unique campaign and band), `partner_estimates`, `partner_secret`; no direct access; reset wipes all but the secret. Calls: `profile_get`, `profile_save`, `profile_delete`, `partner_offer_answer`, `partner_estimate`, `partner_submit`, `partner_campaigns`, `ops_campaigns`, `ops_campaign_decide`, `partner_tick`.

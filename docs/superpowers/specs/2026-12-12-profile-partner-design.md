# QUESTLINE: Profile and partner pages design

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

**Last updated:** 2026-12-12

Demo slice of [campaign-flow.md](../../campaign-flow.md), section 8.

## 1. Intent

Show that a partner can reach nearby fans who asked for offers, without ever seeing who they are, and that safety rules can block a campaign.

**Goals:** `/profile`, `/partner`, campaign approval on `/ops`, an offer card on `/tap`, the same behaviour on Supabase and on the in-browser mock.

**Non-goals:** email or after-event contact, group size, real partner login, web push, activation opening hours, quiet hours, holdout groups, any change to quest selection.

**Anti-goals:** a partner seeing a person, an ID or an exact small count; an offer reaching anyone under 18 or anyone who did not opt in.

## 2. Approaches

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| Supabase and mock | Works across real phones; needs a migration | **Chosen** |
| Mock only | Much quicker; partner, ops and fan must share one browser | Rejected |
| Partner offers for 16–17 with a partner acknowledgement box | A box is not the fan's consent; profiling-based ads to minors are restricted | Rejected: offers are 18+ only |

## 3. Profile (`/profile`)

- Optional. Skipping it changes nothing. Linked to the anonymous band id.
- Fields: age band (14–15, 16–17, 18+), up to 5 interests, language (RO, EN, other). Age band is required to save.
- Switches, all off by default:

| Switch | Minimum age | Effect in the demo |
| --- | --- | --- |
| Personalised quests | 16 | Stored and logged only; the page says so |
| Location while the app is open | 16 | Stored and logged only; the page says so |
| Partner offers | 18 | Makes the band eligible for offers |

- Under 16 sees no switches. Lowering the age band turns off switches that are no longer allowed. The server enforces the minimum ages.
- Every switch change is logged with value, time, policy text version and age band.
- "My data" shows the profile, the switches, the log, who sees what, and a delete button that removes all of it.
- Linked from `/tap` and `/`.

## 4. Partner (`/partner`)

- Demo login: partner name only, labelled as a demo.
- Brief: activation (a zone of kind `activation`), objective (footfall, quest completions, sampling, sign-ups), interests (none selected means any), language (or any), duration (5–30 minutes from approval), reward (none, Fast Lane, sample, merch discount, ride pass), title (40 characters) and body (140 characters) in EN and RO, alert cap (50–1000).
- The page states that offers reach opted-in adults only. There is no age control.
- Estimate shows: matching people near now, a range for the next 30 minutes, alerts to send, and capacity as green (under 60% fill), amber (under 80%) or red.
- The partner sees their campaigns with status, block reason and impact counts.

## 5. Audience and privacy

- **Eligible band:** 18+, partner offers on, interests and language match.
- **Near:** the band's last tap was within 15 minutes, in the activation zone or a zone within 150 m of it.
- **Simulated audience:** each zone gets synthetic opted-in adults, derived deterministically from its occupancy, and labelled as simulated on screen.
- Counts include both. Under 50 shows as "under 50"; otherwise the count gets small deterministic noise and is rounded to the nearest 10. Impact counts follow the same rule.
- A partner can ask for an estimate at most once every 10 seconds.

## 6. Campaign lifecycle and alerts

Submit → automatic checks → `pending` (or `blocked` with a reason) → ops approves → `live` → `closed`. Ops can also reject, or end a live campaign.

**Checks on submit and again on approval:** audience at least 50; activation fill below 80%; no alcohol words in any message; no active emergency.

**Delivery,** on each simulation tick, for each live campaign: skip during an emergency or when the zone is at 80% or more. Each eligible band gets at most one offer per campaign and one per hour, until the cap is reached. Simulated recipients count towards the cap.

**On the phone:** a card on `/tap` with "I'm interested" and "No thanks". It expires after 5 minutes, and is withdrawn if the zone fills, an emergency starts, the band moves away or consent is switched off. It never covers or delays a quest card.

**Impact (counts only):** sent, interested, dismissed, visited (tapped the activation zone after the offer). Simulated responses are labelled.

## 7. Ops (`/ops`)

A "Partner campaigns" panel: pending briefs with the message, audience filter, estimate and capacity; approve or reject; live campaigns with an end button and impact counts. Ops approves every campaign. Approval needs the ops passcode.

## 8. Data and calls

- New tables: `profiles`, `consent_log`, `campaigns`, `partner_alerts`. Current switch values live on `profiles`. The existing `alerts` table is the ops feed and is not reused.
- Row Level Security on, no direct table access; everything goes through functions.
- A game reset wipes all four tables.
- The kill switch stops delivery and withdraws shown offers.
- One new migration. It is not applied to the live project as part of this work.

## 9. Docs to update

[tap-contract.md](../../tap-contract.md) (calls and data), [database.md](../../database.md) (tables, reset), [design.md](../../design.md) (new surfaces), [campaign-flow.md](../../campaign-flow.md) (status and demo departures).

## 10. Left to the builder

Component layout within [design.md](../../design.md), function names, the synthetic audience formula and its constants, the alcohol word list.

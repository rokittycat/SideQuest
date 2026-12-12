# QUESTLINE: Campaign flow

**Last updated:** 2026-12-12 · **Version:** 0.1

**Profiles, consent and partner campaigns**

Status: design draft; the demo slice of section 8 is built (`/profile`, `/partner`, approval on `/ops`, offer card on `/tap`). Not in the demo: after-event contact, group size, real partner login, web push, activation opening hours, quiet hours, holdout groups. Rewards are a fixed list with no drink credit, and offers are 18+ only. Not yet added to the plan doc. Items marked **(assumption)** are my proposals, not sourced facts. Not legal advice. Builds on `claude/research-targeting-segmentation-activation.md`.

## 1. Two things to confirm first

1. **Anonymous virtual band stays the default.** Your fixed decision says the audience scans a QR code and gets an anonymous virtual band. This design adds an **optional** profile on top. Skip it and nothing changes. Please confirm this is what you want.
2. **Monetization boundary.** Partners submitting campaigns is close to monetization. This draft treats a campaign as a **brief to ops with no price, no bidding and no billing**. Any paid version stays a "potential concept".

## 2. Profile at registration

Keep it short, optional and coarse.

| Field | Values | Used for | Needs |
| --- | --- | --- | --- |
| Age band | 14–15, 16–17, 18+ (assumption) | Safety rules, eligibility | Required to unlock profile features |
| Interests | pick up to 5: genres, activities (existing on-site ones) | Quest and partner matching | Profile consent |
| Language | RO, EN, other | Alert text | Profile consent |
| Group | solo or squad size | Quest type | Profile consent |
| Contact (email) | free text | Only for after-event contact | Separate marketing opt-in |

Not collected: name, exact birthdate, gender, health, anything sensitive (assumption). Tap behavior on the night stays an aggregate-first signal; the profile is joined to it only for people who opted in.

## 3. Consent and settings

Principle: each purpose is its own switch, **off by default**, withdrawable in one tap, and not bundled with the ticket or with core features. This follows the EDPB consent rules in the research file (freely given, specific, informed, unambiguous, as easy to withdraw as to give).

| Switch | What it allows | Default | Minimum age (assumption) |
| --- | --- | --- | --- |
| Core game and safety | Virtual band, taps, safety alerts | Always on, not consent-based | 14 |
| Personalised quests | Use profile and tap history for quest choice | Off | 16 |
| Location while app is open | Know my zone for "near me" | Off | 16 |
| Partner offers | Receive partner alerts that match my profile | Off | 18 |
| After-event contact | Email recap or offers | Off | 18 |

Rules:

- **Under 16:** no consent-based features at all unless a parent's consent is verified. Pilot decision.
- **16–17:** personalised quests and location only. **No partner alerts, no alcohol rewards.**
- **Consent log:** store switch, value, timestamp, policy text version, age band. Show a "My data" screen with every switch, a delete-profile button and a plain summary of who sees what.
- **Safety messages ignore these switches** and are never marketing.
- Romanian e-marketing rules need prior opt-in (see research file). The draft online-majority law may tighten rules for under-16s; its status needs checking before the pilot.

## 4. Partner campaign brief

Partners get a simple portal at `/partner` (demo: fake login).

| Brief field | Rule |
| --- | --- |
| Partner and contact | Verified by ops |
| Activation | Must be an **existing** on-site activation. No new programming |
| Objective | One of: footfall, quest completions, sampling, sign-ups (assumption) |
| Target audience | Only allowed attributes: interests, language, group size, 18+ only, behavior segment (see research file). No sensitive traits, no named people |
| Area | Zone or zones near the activation |
| Window | Start and end time, inside the activation's opening hours |
| Reward | An existing reward or none |
| Message | Title and body with a length cap; templates in RO and EN; ops can edit |
| Alert cap | Max alerts per campaign |

**Review flow:** draft → automatic checks → ops approves (always, for partner alerts) → live → closed with an impact card (counts only).

Automatic checks (block on fail):

1. Audience is at least **k = 50** matching opted-in people **(assumption; set with the DPO)**.
2. No minors and no non-consenting people are ever included.
3. Target zone density is below 80%, checked **again at send time**.
4. No alcohol content near minors' areas or the family zone (NIBIRU).
5. Frequency: max 1 partner alert per person per hour and per campaign **(assumption)**; quiet hours set by ops.
6. A safety alert or an active evacuation pauses all partner alerts.

## 5. How "close and matching" works

1. Matching runs **on the server**. Partners never receive a list of people or any ID.
2. "Close" means the person is in, or next to, the activation's zone. Zone is known from: location while the app is open (if on), or a recent tap in a neighbouring zone, or an "I'm here" check-in. Raw coordinates are not stored, only the zone (assumption).
3. Delivery: in-app card first, web push only if the person allowed it. Alerts expire in a few minutes and are dropped if the person moved or the zone filled up.
4. Offline: alerts for people with a bad connection are queued and expire with the campaign window; no retries after expiry.
5. **Phone limits to verify before promising anything:** a browser app usually only gets location while it is open and push depends on browser, OS and install state (iOS needs the app on the home screen, assumption). The plan doc's phone telemetry section has the researched limits; this design assumes foreground use only.

## 6. "Potential targeted population nearby" (partner view)

Shows counts only.

| Metric | Shown as |
| --- | --- |
| Opted-in people matching the audience, near the activation now | Count rounded to nearest 10 |
| Forecast for the next 30 minutes | Range |
| Estimated alerts to send | Number (capped) |
| Activation capacity left | Green / amber / red from `zone_state` |

Privacy protections:

- **Suppress** any number under k and show "under 50".
- Round and add small noise **(assumption)**.
- Limit how often a partner can refresh or change audience filters, so repeated narrow queries cannot isolate one person.
- Counts include only opted-in people, so the number is a lower bound of the real crowd; say so on screen.
- No map pins, no per-person view, no export of audiences.

## 7. Data model additions (names only)

`profiles`, `consents` (current), `consent_log` (history), `partners`, `campaigns`, `campaign_targets`, `audience_estimates` (cached counts), `alerts` (offer, delivery state, outcome). Existing `bands` links to a profile only if the person registers; `taps` stay unchanged. Add `holdout` to the offer record if you want lift numbers.

## 8. Demo vs pilot

**Hackathon demo:**

- Optional 3-question profile screen (age band, 3 interests, language) with real switches and a consent log.
- Simulated agents get synthetic profiles.
- `/partner` page: fill a brief, see the audience estimate, ops approves on `/ops`, matching phones get an in-app alert card.
- Show a blocked campaign (audience under k, or zone over 80%) as the safety moment.

**Pilot (after):** DPIA, legal basis review, joint-controller and partner agreements, verified age checks, real location and push testing, organizer sign-off.

## 9. Risks and open questions

1. **Legal role of partners:** partners probably must never get personal data; confirm with a lawyer whether the festival alone is the controller.
2. **Age verification:** self-declared age band is weak; the pilot needs a better check or a rule that anything sensitive is 18+ only after ticket-based verification.
3. **Location accuracy in a dense crowd:** zone-level is realistic; street-level is not.
4. **Alert fatigue and safety:** more partner alerts can crowd activations; the density check and caps must be enforced in the database function, not only the UI.
5. **Monetization:** keep pricing out of the portal.

## 10. Decisions needed from you

1. Keep the anonymous band as default and make profiles optional (recommended)?
2. Minimum age for partner alerts: 18 (recommended) or 16?
3. Should ops approve every partner campaign, or only those above a size?
4. Should this go into the plan doc and the tap contract next?


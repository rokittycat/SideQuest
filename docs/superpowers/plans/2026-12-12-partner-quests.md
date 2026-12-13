# Partner Quests Implementation Plan

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A partner's activation is a quest that launches when conditions are right, shown on LED screens and as an app pop-up.

**Architecture:** Partner quests are rows in the existing `quests` table with a `campaign_id`, so accept, decline, deadline and completion are reused. The sim host launches and pauses them; `tap()` and a new `partner_pop` call offer them to eligible fans. Stands are zones of kind `stand`.

**Spec:** [../specs/2026-12-12-partner-quests-design.md](../specs/2026-12-12-partner-quests-design.md)

## Global Constraints

- Partner quests go only to fans 18+ with partner offers on, matching interests and language.
- No brand or word filter, and no platform disclaimer. Disclaimer: optional, EN and RO, up to 200 characters.
- Ops approves once. Launch: source bar is a bottleneck, stand within 5 min walk (`walkMinutes <= 5`), no game zone within 150 m at fill 0.8 or more, no emergency.
- Near: last tap within 15 min, at the source bar or within 150 m of it. One interrupt per band per 3 min; one offer per band per campaign.
- Cap 50 to 1000 total. Window `ceil(walk·1.5) + 2` min. Partner counts under 50 are hidden.
- New migration `0008_partner_quests.sql`; do not edit 0001 to 0007. Do not apply anything to the live project.
- Work on branch `partner-quests`, from a clean tree. Never push.

## Review Focus

1. A live partner quest on a bar must not stop the crowd quest being proposed, nor pull simulated agents or count in the crowd impact card.
2. A fan who opts out or lowers their age gets no pop-up and cannot accept one already shown.
3. A quest pauses while a pop-up is open: accept answers "closed", nothing is pending.
4. A stand that is already a game zone (for example Ursus Beer Station) keeps its crowd data and survives reset.
5. A long or multi-line disclaimer wraps on a 360px phone and on `/led`.

---

### Task 1: Partners and brief rules

**Files:** Modify `scripts/generate-data.mjs`, `src/lib/partnerRules.ts`, `src/lib/partners.ts`, `scripts/partnerRules.test.mjs`, `scripts/partners.test.mjs`. Generated: `src/data/partners.json`.

**Interfaces:** Produces `PARTNERS: { name: string; stands: { id: string; label: string; x: number; y: number; lat: number; lng: number }[] }[]`; `CampaignBrief` becomes `{ partner_name, stand_id, interests, language, reward, cap, copy: { en: {title, body, disclaimer}, ro: {title, body, disclaimer} } }`; `nearZones(stand, zones, m = 150): Zone[]`; `canLaunch({ flag, walkMin, nearFills, emergency }): boolean`. Remove `hasAlcohol`, `blockReason`, `objective`, `duration_min`, `alert_cap`, `Offer`.

- [ ] Tests: 158 names, 175 stands, no dummy; `'Ursus Beer Station'` is listed and a brief with "beer" validates; disclaimer of 201 characters fails, empty passes; cap 49 and 1001 fail; `canLaunch` is false for each broken condition alone and true when all hold. Fail, implement, `npm run db:generate` twice with no diff, pass, commit.

### Task 2: Database

**Files:** Create `supabase/migrations/0008_partner_quests.sql`; rewrite `supabase/tests/partner.test.sql`; modify `scripts/generate-data.mjs` (stands into `seed.sql` if the SQL needs entity coordinates, which `entities` already has).

**Interfaces:**
- Schema: `zones.kind` also allows `stand`; `quests.campaign_id uuid`, `quests.partner jsonb` (`{name, reward, disclaimer: {en, ro}}`); `campaigns` loses `alert_cap`, `duration_min`, `sim_sent`, keeps status `pending|live|rejected|closed`; drop `partner_alerts`; new `zone_history(zone_id, clock, fill, wait_min)`.
- Calls: `partner_submit`, `ops_campaign_decide` (approve inserts the stand zone if it is not a zone already), `partner_tick` (launch: insert an approved quest per campaign and bar; pause: close it; sample `zone_history` per festival minute), `partner_pop(p_band_id) -> card | null` (returns the open offer, else creates one), `partner_patterns(p_partner_id, p_campaign_id)`, `partner_campaigns` (counts `offered, accepted, declined, completed`), `partner_estimate`.
- Redefine `tap()` step 7 (eligible partner quest with fewest accepts, else crowd quest), `sim_write_state` (open and recent checks use `campaign_id is null`), `quest_json`, `quest_card_json` (add `partner`), `reset_live_data` (delete `stand` zones and history).

- [ ] Write SQL tests: submit needs no audience and accepts alcohol wording; approve once; tick launches only with all conditions and pauses when the stand's area fills or an emergency starts; eligible adult gets it by `tap` and by `partner_pop`, once; a minor, opted-out or non-matching fan gets the crowd quest or nothing; accept then stand tap gives `quest_complete`; a crowd quest is still proposed on the same bar; cap closes it; reset keeps game zones; anon cannot read `zone_history` or `campaigns`.
- [ ] Run, fail, implement, run both SQL files with the scratch PGlite runner, pass, commit.

### Task 3: Mock and engine

**Files:** `src/mock/{partner,tapRules,simulation}.ts`, `src/engine/engine.ts`, `src/backend/{partnerTypes,partnerSupabase}.ts`, `scripts/partnerMock.test.mjs`.

**Interfaces:** `Quest` and `QuestCard` gain `campaign_id?` and `partner?`. `PartnerBackend` becomes `getMine` (no offer), `saveProfile`, `deleteProfile`, `popup(band_id): Promise<{quest: QuestCard; offer_id: string} | null>`, `estimate`, `submit`, `partnerCampaigns`, `patterns(partner_id, campaign_id): Promise<{zone_id: string; fill: number; wait_min: number; history: {clock: number; fill: number; wait_min: number}[]}[]>`, `opsCampaigns`, `opsDecide`, `tick`.

- [ ] Port the Task 2 cases to the mock, plus: `advance()` moves no simulated agents for a partner quest and `propose()` still proposes on that bar. Fail, implement, `npm test` passes, commit.

### Task 4: Screens

**Files:** `src/pages/{PartnerPage,TapPage,LedPage,OpsPage}.tsx`, `src/components/{QuestCard,SiteMap,PartnerCampaigns}.tsx`; delete `PartnerOfferCard.tsx`.

- [ ] `/partner`: dropdown from `PARTNERS`, stand select when there are several, EN and RO disclaimer fields, estimate, and per quest a status (waiting, ready, launched, ended), crowd-pattern lines and counts.
- [ ] `QuestCard`: for `partner`, show the brand, "Partner quest", the reward label, and the disclaimer.
- [ ] `/tap`: poll `popup` every 4 s when online with no card open; show the stand on the map after accepting. `/led`: launched partner quests with disclaimer. `/ops`: approve, reject, end.
- [ ] Browser test on the mock (390×844 and 1400×900): opt in, submit with a disclaimer, approve, wait for the bottleneck, see it on `/led`, pop-up on `/tap` after tapping the bar, accept, tap the stand, "Quest complete"; a fan without a profile sees no pop-up. No console errors. Commit.

### Task 5: Docs

**Files:** `docs/{campaign-flow,tap-contract,database,design}.md`, `docs/rebuild/specs/05-partners.md`, `docs/rebuild/plans/05-partners.md`.

- [ ] Update them to the spec, keeping the shared doc format. Check links. Commit.

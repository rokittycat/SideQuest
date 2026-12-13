# Profile and Partner Pages Implementation Plan

> Design as of 12 Dec; see the [README](../../../README.md) for what shipped.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `/profile` and `/partner`, ops approval of partner campaigns, and an offer card on `/tap`.

**Architecture:** Partner features sit beside the game, not inside `LiveState` or `Backend`: shared pure rules, a `PartnerBackend` interface with a mock and a Supabase implementation, and a tick run by the sim host. The database enforces the same rules as the mock.

**Tech Stack:** React 19, react-router 7, Tailwind 4, TypeScript, Supabase (plpgsql), `node --test`.

**Spec:** [../specs/2026-12-12-profile-partner-design.md](../specs/2026-12-12-profile-partner-design.md)

## Global Constraints

- Partner offers reach only bands aged 18+ with `partner_offers` on. Personalised quests and location need 16+. Under 16 has no switches.
- All switches are off by default. Every change is logged with value, time, policy version (`"2026-12-12"`) and age band.
- Counts under 50 show as "under 50"; others get small deterministic noise and are rounded to the nearest 10.
- Estimate at most once per 10 s per partner. Near means last tap within 15 min, in the activation zone or within 150 m.
- Offer expires after 5 min; at most one per campaign and one per hour per band.
- Activation fill at 80% or more blocks a campaign and stops delivery.
- Limits: interests ≤5, title ≤40, body ≤140 (EN and RO), duration 5–30 min, alert cap 50–1000.
- No email field, no change to quest selection.
- UI follows [design.md](../../design.md): colour tokens, `night` text on bright fills, 44px targets, ops has no exclamation marks.
- No commits unless the user asks. The working tree holds the user's uncommitted map changes (including `src/pages/TapPage.tsx`): edit on top of them, never revert them.
- Do not apply the migration to the live Supabase project.

## Review Focus

1. Consent switched off or age lowered while a card is showing: the card goes and cannot be answered (Tasks 2, 3).
2. Repeated ticks or a double approval: no duplicate offer, no second approval (Tasks 2, 3).
3. Alcohol check: `"Bere rece"` and `"ȘAMPANIE"` block; `"Vino la joc"` does not (Task 1).
4. Blank or over-long text, 6 interests, cap 10000: rejected and not stored (Tasks 1, 3).
5. A band that never tapped, or corrupt stored partner data: not near, no crash (Task 2).

---

### Task 1: Shared rules

**Files:** Create `src/lib/partnerRules.ts`, `scripts/partnerRules.test.mjs`. Type-only imports, so Node can load it directly.

**Interfaces (Produces):**

```ts
export type AgeBand = '14-15' | '16-17' | '18+'
export type Language = 'ro' | 'en' | 'other'
export type SwitchName = 'personalised_quests' | 'location' | 'partner_offers'
export type Interest = 'hip-hop'|'trap'|'edm'|'rock'|'k-pop'|'gaming'|'sports'|'art'|'rides'|'comedy'
export type Objective = 'footfall'|'completions'|'sampling'|'signups'
export type Reward = 'none'|'fast_lane'|'sample'|'merch_discount'|'ride_pass'
export interface Profile { band_id: string; age_band: AgeBand; interests: Interest[]; language: Language; switches: Record<SwitchName, boolean> }
export interface ConsentEntry { switch: SwitchName; value: boolean; at: number; policy_version: string; age_band: AgeBand }
export interface CampaignBrief { partner_name: string; activation_zone: string; objective: Objective; interests: Interest[]; language: Language | 'any'; duration_min: number; reward: Reward; copy: { en: { title: string; body: string }; ro: { title: string; body: string } }; alert_cap: number }
export type BlockReason = 'emergency' | 'alcohol' | 'density' | 'audience'
export type CampaignStatus = 'blocked' | 'pending' | 'live' | 'closed' | 'rejected'
export interface Campaign extends CampaignBrief { campaign_id: string; partner_id: string; status: CampaignStatus; block_reason: BlockReason | null; created_at: number; approved_at: number | null; ends_at: number | null; sim: Counts }
export interface Counts { sent: number; interested: number; dismissed: number; visited: number }
export type Impact = Record<keyof Counts, number | null>
export interface Offer { offer_id: string; campaign_id: string; band_id: string; state: 'shown'|'interested'|'dismissed'|'expired'|'withdrawn'; shown_at: number; expires_at: number; visited_at: number | null }
export interface Estimate { near: number | null; range: [number | null, number | null]; to_send: number | null; capacity: 'green'|'amber'|'red' }

export function allowedSwitches(age: AgeBand): SwitchName[]
export function validateProfile(p: { age_band: unknown; interests: unknown[]; language: unknown }): string[]
export function validateBrief(b: CampaignBrief): string[]
export function hasAlcohol(b: CampaignBrief): boolean
export function syntheticAudience(occupancies: number[], interests: Interest[], language: Language | 'any'): number
export function showCount(n: number, seed: string): number | null
export function capacityColour(fill: number): Estimate['capacity']
export function blockReason(x: { audience: number; fill: number; brief: CampaignBrief; emergency: boolean }): BlockReason | null
export function makeEstimate(x: { audience: number; fill: number; alert_cap: number; seed: string }): Estimate
```

Also export `INTERESTS`, `OBJECTIVES`, `REWARDS`, `POLICY_VERSION`, `K = 50`, `NEAR_M = 150`, `NEAR_MS = 900_000`, `OFFER_MS = 300_000`, `HOUR_MS = 3_600_000`, `ESTIMATE_GAP_MS = 10_000`.

Decisions:
- `syntheticAudience` = sum over zones of `floor(occupancy * 0.3 * interestShare * languageShare)`; interestShare is 1 when empty, else `1 - 0.75 ** n`; languageShare: any 1, ro 0.7, en 0.25, other 0.05.
- Alcohol words, whole word, case and diacritics ignored: beer, bere, beri, wine, vin, vodka, whisky, whiskey, gin, rum, cocktail, cocktails, alcohol, alcool, prosecco, champagne, sampanie, tuica, palinca, ursus. Checks titles, bodies and partner name.
- `blockReason` order: emergency, alcohol, density (fill ≥ 0.8), audience (< 50).
- `showCount`: null when n < 50, else `max(50, round((n + noise) / 10) * 10)`, noise an integer in [-4, 4] hashed from the seed.
- `makeEstimate`: near from `showCount(audience)`, range from 0.8× and 1.3× audience, `to_send = min(alert_cap, near)` or null.

- [ ] **Step 1: Write the failing tests**

```js
test('switches by age', () => {
  assert.deepEqual(allowedSwitches('14-15'), [])
  assert.deepEqual(allowedSwitches('16-17'), ['personalised_quests', 'location'])
  assert.deepEqual(allowedSwitches('18+'), ['personalised_quests', 'location', 'partner_offers'])
})
test('small counts are hidden, others rounded to 10', () => {
  assert.equal(showCount(49, 's'), null)
  const n = showCount(123, 's'); assert.equal(n % 10, 0); assert.ok(Math.abs(n - 123) <= 10); assert.equal(n, showCount(123, 's'))
})
test('alcohol', () => {
  for (const t of ['Bere rece', 'ȘAMPANIE gratis', 'free Cocktail']) assert.ok(hasAlcohol(brief({ title: t })), t)
  for (const t of ['Vino la joc', 'Begin here', 'Winter games']) assert.ok(!hasAlcohol(brief({ title: t })), t)
})
test('invalid briefs', () => {
  assert.deepEqual(validateBrief(brief()), [])
  for (const bad of [{ title: '   ' }, { title: 'x'.repeat(41) }, { body: 'x'.repeat(141) }, { interests: INTERESTS.slice(0, 6) },
    { alert_cap: 10000 }, { alert_cap: 49 }, { duration_min: 31 }]) assert.ok(validateBrief(brief(bad)).length, JSON.stringify(bad))
})
test('block order', () => {
  const b = brief()
  assert.equal(blockReason({ audience: 500, fill: 0.8, brief: b, emergency: false }), 'density')
  assert.equal(blockReason({ audience: 49, fill: 0.2, brief: b, emergency: false }), 'audience')
  assert.equal(blockReason({ audience: 500, fill: 0.2, brief: b, emergency: true }), 'emergency')
  assert.equal(blockReason({ audience: 500, fill: 0.2, brief: b, emergency: false }), null)
})
```

`brief(over)` is a local helper returning a valid brief; `title` and `body` override the EN copy.

- [ ] **Step 2:** Run `node --test scripts/partnerRules.test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `src/lib/partnerRules.ts`.
- [ ] **Step 4:** Run the same command and `npx tsc -b`. Expected: all pass, no type errors.

### Task 2: Mock backend

**Files:** Create `src/backend/partnerTypes.ts`, `src/mock/partner.ts`, `scripts/partnerMock.test.mjs`. Modify `src/lib/types.ts` (`Band`), `src/mock/tapRules.ts` (record last tap), `src/mock/simulation.ts` (call the tick on every host tick, also when paused), `src/backend/mock.ts` (reset clears partner data).

**Interfaces:**
- Consumes: Task 1; `getState()` from `src/mock/store.ts`; `ZONES`, `ZONE_BY_ID` from `src/lib/zones.ts`.
- Produces: `Band.last_tap?: { zone_id: string; at: number }`, set on every stored, non-rejected audience tap; and in `partnerTypes.ts`:

```ts
export type CampaignView = Campaign & { impact: Impact }
export type OpsCampaignView = CampaignView & { estimate: Estimate }
export interface Mine { profile: Profile | null; log: ConsentEntry[]; offer: (Offer & Pick<Campaign, 'partner_name'|'activation_zone'|'reward'|'copy'>) | null }
export type ProfileInput = Pick<Profile, 'age_band'|'interests'|'language'|'switches'>
export type EstimateInput = Pick<CampaignBrief, 'activation_zone'|'interests'|'language'|'alert_cap'>
export interface PartnerBackend {
  getMine(band_id: string): Promise<Mine>
  saveProfile(band_id: string, input: ProfileInput): Promise<Profile>   // throws on invalid input
  deleteProfile(band_id: string): Promise<void>
  answerOffer(offer_id: string, band_id: string, interested: boolean): Promise<boolean>
  estimate(partner_id: string, input: EstimateInput): Promise<Estimate | 'too_soon'>
  submit(partner_id: string, brief: CampaignBrief): Promise<{ result: 'pending'|'blocked'; campaign_id: string; reason: BlockReason|null } | { result: 'rejected'; errors: string[] }>
  partnerCampaigns(partner_id: string): Promise<CampaignView[]>
  opsCampaigns(): Promise<OpsCampaignView[]>
  opsDecide(campaign_id: string, action: 'approve'|'reject'|'end'): Promise<{ result: 'ok'|'blocked'|'refused'; reason?: BlockReason }>
  tick(tab_id: string): Promise<void>
}
```

`src/mock/partner.ts` exports `mockPartner: PartnerBackend` and `resetPartner(): void`; storage key `questline:partner:v1`; corrupt JSON falls back to empty state.

`saveProfile` forces switches the age band does not allow to off; it does not throw for them.

Tick rules: close campaigns past `ends_at`; withdraw shown offers on emergency, fill ≥ 0.8, band no longer near, or consent off; expire old cards; set `visited_at` when the band's last tap is the activation zone after `shown_at`; then deliver. Simulated recipients: on each tick add up to `min(10, synthetic audience, alert_cap - sent)` to `sim.sent`, never more than the synthetic audience in total; interested = 30%, dismissed = 20%, visited = 10% of `sim.sent` (floored).

- [ ] **Step 1: Write the failing tests.** Load modules with Vite (`createServer({ server: { middlewareMode: true } })`, `ssrLoadModule`) after setting an in-memory `globalThis.localStorage`. Helpers: `adult(band)` saves an 18+ profile with `partner_offers` on; `live()` submits a valid brief for `aryo-gaming` and approves it; `tapAt(band, zone)` calls the mock `tap`.

```js
test('only opted-in adults who are near get an offer, once', async () => {
  await adult('a'); await tapAt('a', 'aryo-gaming')
  await teen('b'); await tapAt('b', 'aryo-gaming')   // 16-17, partner_offers requested true
  await adult('c')                                    // never tapped
  await live(); await mockPartner.tick('t'); await mockPartner.tick('t')
  assert.ok((await mockPartner.getMine('a')).offer)
  assert.equal((await mockPartner.getMine('b')).offer, null)
  assert.equal((await mockPartner.getMine('b')).profile.switches.partner_offers, false)
  assert.equal((await mockPartner.getMine('c')).offer, null)
  assert.equal(storedOffers().length, 1)
})
test('switching consent off withdraws the card', async () => {
  const offer = await offered('a'); await mockPartner.saveProfile('a', { ...input, switches: allOff })
  assert.equal((await mockPartner.getMine('a')).offer, null)
  assert.equal(await mockPartner.answerOffer(offer.offer_id, 'a', true), false)
})
test('approving twice is refused', async () => { /* second opsDecide(id,'approve').result === 'refused' */ })
test('invalid brief is not stored', async () => { /* result 'rejected'; partnerCampaigns() is [] */ })
test('second estimate within 10 s is too_soon', async () => {})
test('delete removes profile and log', async () => { /* getMine → profile null, log [] */ })
test('corrupt storage does not crash', async () => { /* set key to '{' ; partnerCampaigns() is [] */ })
```

- [ ] **Step 2:** Run `node --test scripts/partnerMock.test.mjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. `getMine` must itself hide an offer that is no longer allowed, not wait for the next tick.
- [ ] **Step 4:** Run `node --test scripts/*.test.mjs` and `npx tsc -b`. Expected: pass.

### Task 3: Database and Supabase adapter

**Files:** Create `supabase/migrations/0005_partner.sql`, `supabase/tests/partner.test.sql`, `src/backend/partnerSupabase.ts`, `src/lib/partnerApi.ts`. Modify `src/backend/supabase.ts` (after `sim_write_state`, call `partner_tick`), `scripts/db.mjs` (`test` runs both SQL files).

**Interfaces:**
- Consumes: `PartnerBackend` (Task 2); SQL helpers `ops_check`, `zone_fill`, `zone_name`, `add_alert`, `ms`.
- Produces: `src/lib/partnerApi.ts` exports `partner: PartnerBackend` (Supabase when `supabaseConfigured`, else mock) and `usePolled<T>(load: () => Promise<T>, ms: number): [T | undefined, () => void]`.
- SQL: tables `profiles`, `consent_log`, `campaigns`, `partner_alerts` (unique `(campaign_id, band_id)`), RLS on, no grants. Functions, `security definer`, returning jsonb shaped like the Task 2 types: `profile_get(p_band_id text)`, `profile_save(p_band_id text, p_input jsonb)`, `profile_delete(p_band_id text)`, `partner_offer_answer(p_offer_id text, p_band_id text, p_interested boolean)`, `partner_estimate(p_partner_id text, p_input jsonb)`, `partner_submit(p_partner_id text, p_brief jsonb)`, `partner_campaigns(p_partner_id text)`, `ops_campaigns(p_passcode text)`, `ops_campaign_decide(p_passcode text, p_campaign_id uuid, p_action text)`, `partner_tick(p_passcode text, p_tab_id text)`.
- Revoke execute on all new functions from `public, anon, authenticated`, then grant only those ten. Redefine `reset_live_data()` to also delete the four tables.
- SQL mirrors Task 1 constants, validation, alcohol words and block order, and Task 2 tick rules. `partner_tick` locks the campaign row and acts only for the current sim host.

- [ ] **Step 1: Write `partner.test.sql`** in the style of `questline.test.sql` (transaction, `assert`, rollback), covering: a 16-17 profile cannot hold `partner_offers`; an invalid brief is not stored; two ticks give one offer; consent off makes `partner_offer_answer` return false; second approve is `refused`; fill ≥ 0.8 is `blocked`; a second estimate within 10 s is `too_soon`; `reset_live_data()` empties the four tables; `anon` cannot select from `profiles` or `partner_alerts`.
- [ ] **Step 2: Build a SQL runner outside the repo.** No `psql` or Docker here: install `@electric-sql/pglite` in the session scratchpad and write a script that creates roles `anon` and `authenticated`, then runs the migrations in order, `supabase/seed.sql`, and a given test file. Run `questline.test.sql` first. Expected: passes, proving the runner. If it cannot be made to pass, stop and tell the user the SQL is untested.
- [ ] **Step 3:** Run `partner.test.sql`. Expected: FAIL (functions missing).
- [ ] **Step 4:** Implement the migration and adapter.
- [ ] **Step 5:** Run both SQL files and `npx tsc -b`. Expected: pass.

### Task 4: `/profile`

**Files:** Create `src/pages/ProfilePage.tsx`. Modify `src/App.tsx`, `src/pages/HomePage.tsx` (card for `/profile`), `src/pages/TapPage.tsx` (header link, the screen must still not scroll).

**Interfaces:** Consumes `partner`, `usePolled`, `getVirtualBand()`, Task 1.

Content, `max-w-md` single column: note that the profile is optional; age band (required); up to 5 interests as toggle chips; language; one switch per `allowedSwitches(age)`, with "Stored only, not used in this demo yet" under the first two; Save. "My data": saved values, consent history, "Who sees what" (partners: rounded counts only; ops: campaign counts only), "Delete my profile" with confirmation. Under 16 shows one line in place of the switches.

- [ ] **Step 1:** Implement the page and links.
- [ ] **Step 2:** Run `npx tsc -b && npm run lint`. Expected: clean.
- [ ] **Step 3:** In the mock (`VITE_USE_MOCK=1 npm run dev`) at 390px wide: save as 18+ with partner offers on, reload, values persist; change to 16-17, the partner switch disappears and the history shows it turned off; delete, the form is empty.

### Task 5: `/partner`

**Files:** Create `src/pages/PartnerPage.tsx`. Modify `src/App.tsx`, `src/pages/HomePage.tsx`.

Demo login (partner name; `partner_id` uuid and name in `localStorage` key `questline:partner`), labelled "Demo login, no password". Brief form with the Task 1 fields; activations are `ZONES.filter(z => z.kind === 'activation')`; fixed line "Offers reach opted-in adults (18+) only". "Estimate audience" button shows `near` ("under 50" when null), range, to send, capacity colour with a word, and "Includes a simulated audience". Submit shows pending or the block reason in words. "My campaigns" polls every 3 s: status, reason, impact with "under 50" and "includes simulated responses".

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npx tsc -b && npm run lint`. Expected: clean.
- [ ] **Step 3:** In the mock: a valid brief becomes pending; a title containing "beer" is blocked with the alcohol reason; a second estimate within 10 s says to wait.

### Task 6: Ops panel and offer card

**Files:** Create `src/components/PartnerCampaigns.tsx`, `src/components/PartnerOfferCard.tsx`. Modify `src/pages/OpsPage.tsx` (panel in the aside, after "Active quests"), `src/pages/TapPage.tsx`.

**Interfaces:** `PartnerCampaigns()` polls `partner.opsCampaigns()` every 2 s. `PartnerOfferCard({ offer, onAnswer }: { offer: NonNullable<Mine['offer']>; onAnswer: (interested: boolean) => void })`.

The ops panel lists pending briefs (partner, activation, EN and RO text, audience filter, estimate, capacity) with Approve and Reject, and live ones with End and impact counts. The card on `/tap` is labelled "Partner offer", has "No thanks" left and "I'm interested" right at equal size, shows copy in the profile language (EN unless `ro`), sits in the lasting-panel area under the map (not an overlay), and is hidden while a quest card is open or an emergency is active. `/tap` polls `getMine` every 4 s.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `node --test scripts/*.test.mjs && npx tsc -b && npm run build`. Expected: pass.
- [ ] **Step 3:** In the mock with three tabs: opt in on `/profile`, tap Aryo Gaming on `/tap`, submit on `/partner`, approve on `/ops`; the card appears within 5 s; "I'm interested" raises the count. Trigger the kill switch: the card goes.

### Task 7: Docs

**Files:** Modify `docs/tap-contract.md` (new calls and tables), `docs/database.md` (tables, reset, migration `0005`), `docs/design.md` (the two surfaces and the offer card), `docs/campaign-flow.md` (status line: demo slice built; departures listed in the spec's non-goals), `README.md` (new routes).

- [ ] **Step 1:** Update, keeping the shared doc format (numbered headings, `| --- |` tables).
- [ ] **Step 2:** Check relative links resolve. Tell the user that `npm run db:update` applies `0005_partner.sql` to their project, and that the deployed `/profile` and `/partner` need it first.

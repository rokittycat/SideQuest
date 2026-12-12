# Profiles and Partners Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Opted-in adults get nearby offers; partners see counts only.

**Spec:** [../specs/05-partners.md](../specs/05-partners.md)

## Global Constraints

No offer to anyone under 18 or not opted in. SQL and TypeScript rules agree.

## Review Focus

Opt-out then opt-in before a tick (the old card stays withdrawn); a title sent as an array through the raw API; `Ș` typed as S plus a combining comma; delete and re-save inside the hour; a campaign ended during a tick.

---

### Task 1: Rules

**Files:** `src/rules/partner.ts`, `.test.ts`.

**Interfaces:** `allowedSwitches(age)`, `validateProfile(p): string[]`, `validateBrief(b): string[]`, `hasAlcohol(b)`, `syntheticAudience(occupancies, interests, language)`, `showCount(n, seed): number|null`, `capacityColour(fill)`, `blockReason({audience, fill, brief, emergency})`, `makeEstimate({audience, fill, alert_cap, seed})`.

- [ ] Tests: switches per age; `showCount(49)` is null, 123 rounds within 10; `"Bere rece"`, decomposed `"ȘAMPANIE"`, `"Vín"` block and `"Vino la joc"` does not; 6 interests, cap 49 and 10000, blank and 41-character titles fail; block order; 1000 people → 300, with gaming in ro → 52. Fail, implement, pass, commit.

### Task 2: Mock

**Files:** `src/backend/partnerTypes.ts`, `src/mock/partner.ts`, `.test.ts`; record `Band.last_tap` in `tapRules.ts`; tick from the mock host.

**Interfaces:** `PartnerBackend`: `getMine`, `saveProfile`, `deleteProfile`, `answerOffer`, `estimate` (or `'too_soon'`), `submit`, `partnerCampaigns` (no exact counts), `opsCampaigns` (with them), `opsDecide(id, 'approve'|'reject'|'end')`, `tick`.

- [ ] Tests: only the near opted-in adult gets one offer after two ticks; opt-out withdraws it for good; answered once; kill switch hides it; second approve refused; invalid brief not stored; cap respected; estimate rate limit; interest order does not change the estimate; delete keeps suppression; corrupt or wrong-shape storage does not throw. Fail, implement, pass, commit.

### Task 3: Database

**Files:** `supabase/migrations/0003_partner.sql`, `supabase/tests/partner.test.sql`, extend `0004_security.sql` and `reset_live_data`.

- [ ] Write SQL tests for every Task 2 case, plus non-string text rejected, anon cannot read any partner table, and only the sim host's tick delivers. Fail, implement, pass, commit.
- [ ] Parity test: run the same alcohol and brief cases through SQL and `src/rules/partner.ts`. Commit.

### Task 4: Adapter and screens

**Files:** `src/backend/partnerSupabase.ts`, `src/lib/{partnerApi,partnerLabels}.ts`, `src/pages/{ProfilePage,PartnerPage}.tsx`, `src/components/PartnerOfferCard.tsx`, `src/components/ops/PartnerCampaigns.tsx`.

**Interfaces:** `usePolled(load, ms): [data, refresh, failed]`; partner view polls 3 s, ops 2 s, `/tap` 4 s.

- [ ] Implement spec 6. The sim host calls `partner_tick` without awaiting, skipping if one is in flight.
- [ ] Browser test on the mock: opt in, tap the activation, submit, approve, see the card within 5 s, answer; then an alcohol brief is blocked and the kill switch removes a card. No console errors. Commit.

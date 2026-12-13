// Run: node --test scripts/mocks.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMocks } from './generate-mocks.mjs'
import { validateBrief } from '../src/lib/partnerRules.ts'

const mocks = buildMocks()

test('the same every time', () => assert.deepEqual(buildMocks(), mocks))

test('200 anonymous fans, mixed ages and consent', () => {
  assert.equal(mocks.fans.length, 200)
  assert.equal(new Set(mocks.fans.map((f) => f.band_id)).size, 200)
  for (const age of ['14-15', '16-17', '18+']) assert.ok(mocks.fans.some((f) => f.age_band === age), age)
  assert.ok(mocks.fans.every((f) => f.age_band === '18+' || !f.partner_offers))
})

test('2 or 3 valid campaigns for each of the 14 brands (Scena, the second stage, is not one)', () => {
  const by = Map.groupBy(mocks.campaigns, (c) => c.stand_id)
  assert.equal(by.size, 14)
  for (const [stand, list] of by) assert.ok(list.length >= 2 && list.length <= 3, stand)
  for (const c of mocks.campaigns) assert.deepEqual(validateBrief(c), [], c.copy.en.title)
})

test('history is consistent and large enough to show', () => {
  for (const c of mocks.campaigns) {
    const rows = mocks.history.filter((h) => h.campaign_id === c.campaign_id)
    assert.deepEqual([...new Set(rows.map((r) => r.day))], ['2026-09-02', '2026-09-03'])
    assert.ok(rows.every((r) => r.completed <= r.accepted && r.accepted + r.declined <= r.offered), c.copy.en.title)
    for (const k of ['offered', 'accepted', 'declined', 'completed']) {
      assert.ok(rows.reduce((n, r) => n + r[k], 0) >= 60, `${c.copy.en.title} ${k}`)
    }
  }
})

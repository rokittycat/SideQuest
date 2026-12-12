// Run: node --test scripts/partnerRules.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INTERESTS, allowedSwitches, canLaunch, eligible, isCrowded, makeEstimate, nearEntities, showCount, syntheticAudience, validateBrief, validateProfile } from '../src/lib/partnerRules.ts'

const text = (over = {}) => ({ title: 'Free rounds', body: 'Come and play.', disclaimer: '', ...over })
const brief = ({ en = {}, ...over } = {}) => ({
  type: 'sample', partner_name: 'Coca-Cola', stand_id: 'x', interests: [], language: 'any', reward: 'none', cap: 200,
  copy: { en: text(en), ro: text() }, ...over,
})

test('switches by age', () => {
  assert.deepEqual(allowedSwitches('14-15'), [])
  assert.deepEqual(allowedSwitches('16-17'), ['personalised_quests', 'location'])
  assert.deepEqual(allowedSwitches('18+'), ['personalised_quests', 'location', 'partner_offers'])
})

test('profile validation', () => {
  assert.deepEqual(validateProfile({ age_band: '18+', interests: ['rock'], language: 'ro' }), [])
  assert.ok(validateProfile({ age_band: '18+', interests: INTERESTS.slice(0, 6), language: 'ro' }).length)
})

test('no wording or brand is filtered', () => {
  assert.deepEqual(validateBrief(brief({ partner_name: 'Ursus Beer Station', en: { title: 'Free beer', disclaimer: 'Drink responsibly.' } })), [])
})

test('brief limits', () => {
  assert.deepEqual(validateBrief(brief({ en: { disclaimer: 'x'.repeat(200) } })), [])
  for (const bad of [{ en: { title: '  ' } }, { en: { title: 'x'.repeat(41) } }, { en: { body: 'x'.repeat(141) } },
    { en: { disclaimer: 'x'.repeat(201) } }, { interests: INTERESTS.slice(0, 6) }, { cap: 49 }, { cap: 1001 }, { stand_id: '' }]) {
    assert.ok(validateBrief(brief(bad)).length, JSON.stringify(bad))
  }
})

test('who is eligible', () => {
  const fan = { age_band: '18+', interests: ['gaming'], language: 'en', switches: { partner_offers: true } }
  const any = { interests: [], language: 'any' }
  assert.ok(eligible(fan, any))
  assert.ok(!eligible(undefined, any))
  assert.ok(!eligible({ ...fan, age_band: '16-17' }, any))
  assert.ok(!eligible({ ...fan, switches: { partner_offers: false } }, any))
  assert.ok(!eligible(fan, { interests: ['rock'], language: 'any' }))
  assert.ok(!eligible(fan, { interests: [], language: 'ro' }))
})

test('launch needs every condition', () => {
  const ok = { crowded: true, walkMin: 5, standFill: 0.59, nearFills: [0.79], emergency: false, live: false }
  assert.ok(canLaunch(ok))
  for (const bad of [{ crowded: false }, { walkMin: 6 }, { standFill: 0.6 }, { nearFills: [0.2, 0.8] }, { emergency: true }]) {
    assert.ok(!canLaunch({ ...ok, ...bad }), JSON.stringify(bad))
  }
  assert.ok(canLaunch({ ...ok, live: true, standFill: 0.69 }), 'a launched quest holds a little longer')
  assert.ok(!canLaunch({ ...ok, live: true, standFill: 0.7 }))
})

test('crowded: the red level, held a little once launched', () => {
  const at = (fill, wait_min, flag = 'none') => ({ fill, wait_min, flag })
  assert.ok(isCrowded(at(0.8, 1), false))
  assert.ok(isCrowded(at(0.2, 12), false))
  assert.ok(isCrowded(at(0.2, 1, 'bottleneck'), false))
  assert.ok(!isCrowded(at(0.79, 11), false))
  assert.ok(isCrowded(at(0.7, 1), true))
  assert.ok(!isCrowded(at(0.69, 10), true))
})

test('near entities', () => {
  const entities = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 150, y: 0 }, { id: 'c', x: 151, y: 0 }]
  assert.deepEqual(nearEntities({ x: 0, y: 0 }, entities).map((z) => z.id), ['a', 'b'])
})

test('counts and estimate', () => {
  assert.equal(showCount(49, 's'), null)
  assert.ok(Math.abs(showCount(123, 's') - 123) <= 10)
  assert.equal(syntheticAudience([1000], ['gaming'], 'ro'), 52)
  assert.equal(makeEstimate({ audience: 500, fill: 0.7, cap: 100, seed: 'x' }).to_send, 100)
  assert.deepEqual(makeEstimate({ audience: 10, fill: 0.9, cap: 100, seed: 'x' }), { near: null, range: [null, null], to_send: null, capacity: 'red' })
})

test('no reward is about money', () => {
  assert.ok(validateBrief(brief({ reward: 'merch_discount' })).length)
  assert.deepEqual(validateBrief(brief({ reward: 'merch' })), [])
})

test('campaign type is required', () => {
  for (const type of ['sample', 'merch', 'challenge']) assert.deepEqual(validateBrief(brief({ type })), [], type)
  assert.ok(validateBrief(brief({ type: 'raffle' })).length)
})

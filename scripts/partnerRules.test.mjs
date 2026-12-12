// Run: node --test scripts/partnerRules.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { INTERESTS, allowedSwitches, blockReason, hasAlcohol, makeEstimate, showCount, syntheticAudience, validateBrief, validateProfile } from '../src/lib/partnerRules.ts'

const brief = ({ title = 'Play at the arcade', body = 'Two free rounds today.', ...over } = {}) => ({
  partner_name: 'Aryo', activation_zone: 'aryo-gaming', objective: 'footfall', interests: ['gaming'], language: 'any',
  duration_min: 10, reward: 'none', alert_cap: 200,
  copy: { en: { title, body }, ro: { title: 'Joacă la sală', body: 'Două runde gratis.' } },
  ...over,
})

test('switches by age', () => {
  assert.deepEqual(allowedSwitches('14-15'), [])
  assert.deepEqual(allowedSwitches('16-17'), ['personalised_quests', 'location'])
  assert.deepEqual(allowedSwitches('18+'), ['personalised_quests', 'location', 'partner_offers'])
})

test('profile validation', () => {
  assert.deepEqual(validateProfile({ age_band: '18+', interests: ['rock'], language: 'ro' }), [])
  assert.ok(validateProfile({ age_band: '', interests: [], language: 'ro' }).length)
  assert.ok(validateProfile({ age_band: '18+', interests: INTERESTS.slice(0, 6), language: 'ro' }).length)
  assert.ok(validateProfile({ age_band: '18+', interests: ['knitting'], language: 'ro' }).length)
})

test('small counts are hidden, others rounded to 10', () => {
  assert.equal(showCount(49, 's'), null)
  const n = showCount(123, 's')
  assert.equal(n % 10, 0)
  assert.ok(Math.abs(n - 123) <= 10)
  assert.equal(n, showCount(123, 's'))
})

test('alcohol', () => {
  for (const t of ['Bere rece', 'ȘAMPANIE gratis', 'free Cocktail']) assert.ok(hasAlcohol(brief({ title: t })), t)
  for (const t of ['Vino la joc', 'Begin here', 'Winter games']) assert.ok(!hasAlcohol(brief({ title: t })), t)
})

test('invalid briefs', () => {
  assert.deepEqual(validateBrief(brief()), [])
  for (const bad of [{ title: '   ' }, { title: 'x'.repeat(41) }, { body: 'x'.repeat(141) }, { interests: INTERESTS.slice(0, 6) },
    { alert_cap: 10000 }, { alert_cap: 49 }, { duration_min: 31 }, { partner_name: ' ' }]) {
    assert.ok(validateBrief(brief(bad)).length, JSON.stringify(bad))
  }
})

test('simulated audience shrinks with targeting', () => {
  assert.equal(syntheticAudience([1000], [], 'any'), 300)
  assert.equal(syntheticAudience([1000, 100], [], 'any'), 330)
  assert.equal(syntheticAudience([1000], ['gaming'], 'ro'), 52) // floor(1000 * .3 * .25 * .7)
})

test('block order', () => {
  const b = brief()
  assert.equal(blockReason({ audience: 500, fill: 0.8, brief: b, emergency: false }), 'density')
  assert.equal(blockReason({ audience: 49, fill: 0.2, brief: b, emergency: false }), 'audience')
  assert.equal(blockReason({ audience: 500, fill: 0.2, brief: b, emergency: true }), 'emergency')
  assert.equal(blockReason({ audience: 500, fill: 0.2, brief: brief({ title: 'Bere' }), emergency: false }), 'alcohol')
  assert.equal(blockReason({ audience: 500, fill: 0.2, brief: b, emergency: false }), null)
})

test('estimate', () => {
  const e = makeEstimate({ audience: 500, fill: 0.7, alert_cap: 100, seed: 'x' })
  assert.equal(e.to_send, 100)
  assert.equal(e.capacity, 'amber')
  assert.ok(e.range[0] < e.near && e.near < e.range[1])
  assert.deepEqual(makeEstimate({ audience: 10, fill: 0.9, alert_cap: 100, seed: 'x' }), { near: null, range: [null, null], to_send: null, capacity: 'red' })
})

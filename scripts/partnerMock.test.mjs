// Run: node --test scripts/partnerMock.test.mjs
// The mock imports app modules without extensions, so it is loaded through Vite.
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.BroadcastChannel = undefined // an open channel would keep the test process alive

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { mockPartner: p } = await vite.ssrLoadModule('/src/mock/partner.ts')
const rules = await vite.ssrLoadModule('/src/mock/tapRules.ts')
const game = await vite.ssrLoadModule('/src/mock/store.ts')

beforeEach(() => {
  store.clear()
  game.resetState()
})

const allOn = { personalised_quests: true, location: true, partner_offers: true }
const allOff = { personalised_quests: false, location: false, partner_offers: false }
const input = { age_band: '18+', interests: ['gaming'], language: 'en', switches: allOn }
const brief = (over = {}) => ({
  partner_name: 'Aryo', activation_zone: 'aryo-gaming', objective: 'footfall', interests: [], language: 'any',
  duration_min: 10, reward: 'none', alert_cap: 200,
  copy: { en: { title: 'Play now', body: 'Two free rounds.' }, ro: { title: 'Joacă', body: 'Două runde gratis.' } },
  ...over,
})
const adult = (band) => p.saveProfile(band, input)
const tapAt = (band, zone) =>
  rules.tap({ event_id: crypto.randomUUID(), band_id: band, zone_id: zone, type: 'totem', ts: Date.now(), source: 'audience' })
const live = async (over) => {
  const r = await p.submit('partner-1', brief(over))
  assert.equal(r.result, 'pending', JSON.stringify(r))
  assert.equal((await p.opsDecide(r.campaign_id, 'approve')).result, 'ok')
  return r.campaign_id
}
const offered = async (band) => {
  await adult(band)
  tapAt(band, 'aryo-gaming')
  await live()
  await p.tick('t')
  return (await p.getMine(band)).offer
}
const storedOffers = () => JSON.parse(store.get('questline:partner:v1')).offers

test('only opted-in adults who are near get an offer, once', async () => {
  await adult('a')
  tapAt('a', 'aryo-gaming')
  await p.saveProfile('b', { ...input, age_band: '16-17' })
  tapAt('b', 'aryo-gaming')
  await adult('c') // never tapped
  await live()
  await p.tick('t')
  await p.tick('t')
  assert.ok((await p.getMine('a')).offer)
  assert.equal((await p.getMine('b')).offer, null)
  assert.equal((await p.getMine('b')).profile.switches.partner_offers, false)
  assert.equal((await p.getMine('c')).offer, null)
  assert.equal(storedOffers().length, 1)
})

test('switching consent off withdraws the card', async () => {
  const offer = await offered('a')
  await p.saveProfile('a', { ...input, switches: allOff })
  assert.equal((await p.getMine('a')).offer, null)
  assert.equal(await p.answerOffer(offer.offer_id, 'a', true), false)
})

test('an answer is counted once', async () => {
  const offer = await offered('a')
  assert.equal(await p.answerOffer(offer.offer_id, 'a', true), true)
  assert.equal(await p.answerOffer(offer.offer_id, 'a', true), false)
  assert.equal((await p.getMine('a')).offer, null)
})

test('the kill switch hides the card', async () => {
  await offered('a')
  rules.setEmergency('Move away')
  assert.equal((await p.getMine('a')).offer, null)
})

test('approving twice is refused', async () => {
  const id = await live()
  assert.equal((await p.opsDecide(id, 'approve')).result, 'refused')
})

test('invalid brief is not stored', async () => {
  assert.equal((await p.submit('partner-1', brief({ alert_cap: 10000 }))).result, 'rejected')
  assert.equal((await p.submit('partner-1', brief({ activation_zone: 'center-stage' }))).result, 'rejected')
  assert.deepEqual(await p.partnerCampaigns('partner-1'), [])
})

test('alcohol is blocked and shown to the partner', async () => {
  const r = await p.submit('partner-1', brief({ copy: { en: { title: 'Free beer', body: 'x' }, ro: { title: 'x', body: 'x' } } }))
  assert.equal(r.reason, 'alcohol')
  assert.equal((await p.partnerCampaigns('partner-1'))[0].status, 'blocked')
})

test('second estimate within 10 s is too_soon', async () => {
  const q = { activation_zone: 'aryo-gaming', interests: [], language: 'any', alert_cap: 200 }
  assert.ok((await p.estimate('partner-1', q)).near >= 50)
  assert.equal(await p.estimate('partner-1', q), 'too_soon')
})

test('simulated recipients fill the impact counts without passing the cap', async () => {
  await live({ alert_cap: 60 })
  for (let i = 0; i < 20; i++) await p.tick('t')
  const [c] = await p.opsCampaigns()
  assert.equal(c.sim.sent, 60)
  assert.ok(c.impact.sent >= 50)
  assert.equal(c.impact.visited, null)
})

test('delete removes profile and log', async () => {
  await adult('a')
  await p.deleteProfile('a')
  const mine = await p.getMine('a')
  assert.equal(mine.profile, null)
  assert.deepEqual(mine.log, [])
})

test('corrupt storage does not crash', async () => {
  store.set('questline:partner:v1', '{')
  assert.deepEqual(await p.partnerCampaigns('partner-1'), [])
})

test('partners do not see exact simulated counts, ops does', async () => {
  await live()
  await p.tick('t')
  assert.equal('sim' in (await p.partnerCampaigns('partner-1'))[0], false)
  assert.equal((await p.opsCampaigns())[0].sim.sent, 10)
})

test('order and repeats of interests do not give a new noise draw', async () => {
  const q = { activation_zone: 'aryo-gaming', language: 'any', alert_cap: 1000 }
  const near = []
  for (const [i, interests] of [['art', 'rock'], ['rock', 'art'], ['art', 'art', 'rock']].entries()) {
    near.push((await p.estimate('p' + i, { ...q, interests })).near)
  }
  assert.equal(new Set(near).size, 1, near.join())
})

test('noise depends on a secret the partner does not have', async () => {
  const id = await live({ alert_cap: 85 }) // 85 sits on a rounding boundary, so the noise shows
  for (let i = 0; i < 9; i++) await p.tick('t')
  const seen = new Set()
  for (let i = 0; i < 20; i++) {
    const d = JSON.parse(store.get('questline:partner:v1'))
    store.set('questline:partner:v1', JSON.stringify({ ...d, secret: 'secret-' + i }))
    seen.add((await p.partnerCampaigns('partner-1')).find((c) => c.campaign_id === id).impact.sent)
  }
  assert.ok(seen.size > 1)
})

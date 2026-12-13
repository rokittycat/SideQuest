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
const load = (m) => vite.ssrLoadModule(m)
const { mockPartner: p, resetPartner } = await load('/src/mock/partner.ts')
const rules = await load('/src/mock/tapRules.ts')
const game = await load('/src/mock/store.ts')
const engine = await load('/src/engine/engine.ts')
const { PARTNERS } = await load('/src/lib/partners.ts')
const { ENTITIES, ENTITY_BY_ID, entityId, walkMinutes } = await load('/src/lib/entities.ts')
const { nearEntities } = await load('/src/lib/partnerRules.ts')
const { ledQuests } = await load('/src/lib/ledQuests.ts')

const HOT = entityId('ursus-beer-station')
// a brand a short walk from the hot bar, away from the full main stage
const [partnerName, stand] = PARTNERS.flatMap((x) => x.stands.map((s) => [x.name, s])).find(
  ([, s]) =>
    Math.hypot(s.x - ENTITY_BY_ID[HOT].x, s.y - ENTITY_BY_ID[HOT].y) <= 300 &&
    nearEntities(s, ENTITIES.filter((z) => z.kind !== 'stand')).every((z) => z.id !== entityId('center-stage')),
)

const text = (title, disclaimer = '') => ({ title, body: 'Come by.', disclaimer })
const brief = (over = {}) => ({
  type: 'sample',
  partner_name: partnerName, stand_id: stand.id, interests: ['gaming'], language: 'any', reward: 'sample', cap: 200,
  copy: { en: text('Free beer tasting', 'Drink responsibly.'), ro: text('Degustare') }, ...over,
})
const fan = (band, age = '18+', interest = 'gaming', on = true) =>
  p.saveProfile(band, { age_band: age, interests: [interest], language: 'en', switches: { personalised_quests: false, location: false, partner_offers: on } })
const tapAt = (band, entity) =>
  rules.tap({ event_id: crypto.randomUUID(), band_id: band, entity_id: entity, type: 'totem', ts: Date.now(), source: 'audience' })
const flag = (value) => game.update((d) => void (d.entities[HOT].flag = value))
const open = () => game.getState().quests.filter((q) => q.campaign_id && q.status === 'approved')
const live = async (over) => {
  const r = await p.submit('partner-1', brief(over))
  assert.equal(r.result, 'pending', JSON.stringify(r))
  assert.equal((await p.opsDecide(r.campaign_id, 'approve')).result, 'ok')
  return r.campaign_id
}
const launched = async () => {
  const id = await live()
  flag('bottleneck')
  await p.tick('t')
  return id
}

beforeEach(() => {
  store.clear()
  resetPartner()
  // without the demo set; the holdout is tested on its own (targeting.test.mjs)
  store.set('questline:partner:v4', JSON.stringify({ campaigns: [], profiles: {}, holdout: 0 }))
  game.resetState()
  game.update((d) => void (d.entities[stand.id].fill = 0.3)) // room at the stand
})

test('no wording filter, shape still checked, approve once', async () => {
  assert.equal((await p.submit('x', brief({ cap: 49 }))).result, 'rejected')
  assert.equal((await p.submit('x', brief({ partner_name: 'Someone else' }))).result, 'rejected')
  const id = await live()
  assert.equal((await p.opsDecide(id, 'approve')).result, 'refused')
})

test('launches only on a bottleneck, once, and pauses for an emergency', async () => {
  await live()
  await p.tick('t')
  assert.equal(open().length, 0)
  flag('bottleneck')
  await p.tick('t')
  await p.tick('t')
  assert.equal(open().length, 1)
  assert.equal(open()[0].window_min, Math.ceil(walkMinutes(HOT, stand.id) * 1.5) + 2)
  rules.setEmergency('Move away')
  await p.tick('t')
  assert.equal(open().length, 0)
})

test('only an opted-in adult who fits gets it, by tap or pop-up, once', async () => {
  await fan('a')
  await fan('minor', '16-17')
  await fan('rock', '18+', 'rock')
  await fan('early')
  tapAt('early', HOT)
  await launched()
  const r = tapAt('a', HOT)
  assert.equal(r.result, 'quest')
  assert.equal(r.quest.partner.name, partnerName)
  assert.equal(r.quest.partner.disclaimer.en, 'Drink responsibly.')
  assert.equal((await p.popup('a')).offer_id, r.offer_id)
  for (const band of ['minor', 'rock', 'nobody']) {
    assert.equal(tapAt(band, HOT).result, 'ok', band)
    assert.equal(await p.popup(band), null, band)
  }
  assert.ok((await p.popup('early')).offer_id)
})

test('accept, then tap the stand', async () => {
  await fan('a')
  await launched()
  const { offer_id } = tapAt('a', HOT)
  assert.equal(rules.questAccept(offer_id, 'a').result, 'accepted')
  assert.equal(tapAt('a', stand.id).result, 'quest_complete')
})

test('opting out removes the pop-up and blocks accept', async () => {
  await fan('a')
  await launched()
  const { offer_id } = tapAt('a', HOT)
  await fan('a', '18+', 'gaming', false)
  assert.equal(await p.popup('a'), null)
  assert.equal(rules.questAccept(offer_id, 'a').result, 'closed')
})

test('a paused quest cannot be accepted, and a relaunch is not offered twice', async () => {
  await fan('a')
  await launched()
  const { offer_id } = tapAt('a', HOT)
  flag('none')
  await p.tick('t')
  assert.equal(rules.questAccept(offer_id, 'a').result, 'closed')
  flag('bottleneck')
  await p.tick('t')
  assert.equal(open().length, 1)
  assert.equal(await p.popup('a'), null)
})

test('a partner quest does not disturb the crowd engine', async () => {
  await launched()
  game.update((d) => {
    d.entities[HOT].flag = 'bottleneck'
    assert.equal(engine.propose(d, Date.now()).proposals.length, 1)
    engine.advance(d, 3, { v: 0 })
  })
  assert.equal(open()[0].accepts, 0)
  assert.equal(game.getState().impact.people_moved, 0)
})

test('partners see hidden small counts and crowd patterns for their own stand only', async () => {
  await fan('a')
  const id = await launched()
  tapAt('a', HOT)
  const [c] = await p.partnerCampaigns(stand.id)
  assert.equal(c.launched, true)
  assert.equal(c.results.offered, null)
  const patterns = await p.patterns(stand.id, id)
  assert.ok(patterns.length >= 1 && patterns[0].history.length >= 1)
  assert.deepEqual(await p.patterns('kaf-nope', id), [])
  const q = { stand_id: stand.id, interests: [], language: 'any', cap: 200 }
  assert.ok((await p.estimate('partner-1', q)).capacity)
  assert.equal(await p.estimate('partner-1', q), 'too_soon')
})

test('corrupt storage does not crash', async () => {
  store.set('questline:partner:v4', '{"campaigns":null}')
  assert.ok(Array.isArray(await p.partnerCampaigns(stand.id)))
})

test('a stage cannot be a partner stand', async () => {
  assert.equal((await p.submit('x', brief({ partner_name: 'The Fool', stand_id: entityId('the-fool') }))).result, 'rejected')
})

test('the pop-up reaches fans at the crowded bar\'s reader, not those at the next bar', async () => {
  await fan('there')
  await fan('beside')
  await fan('front')
  tapAt('there', HOT)
  tapAt('beside', entityId('ursus-remix')) // about 55 m away: near is the reader itself, or a phone within 40 m
  tapAt('front', entityId('the-fool'))
  await launched()
  assert.equal(await p.popup('front'), null)
  assert.equal(await p.popup('beside'), null)
  assert.ok(await p.popup('there'))
})

test('no completion once the fan is no longer eligible', async () => {
  await fan('a')
  await launched()
  const { offer_id } = tapAt('a', HOT)
  rules.questAccept(offer_id, 'a')
  await fan('a', '16-17')
  assert.equal(tapAt('a', stand.id).result, 'ok')
})

const capTo = (n) => {
  const d = JSON.parse(store.get('questline:partner:v4'))
  d.campaigns[0].cap = n
  store.set('questline:partner:v4', JSON.stringify(d))
}
const accepted = async (band) => {
  const r = tapAt(band, HOT)
  assert.equal(r.result, 'quest')
  assert.equal(rules.questAccept(r.offer_id, band).result, 'accepted')
}

test('accepting reserves nothing; arrivals use up the stock and then end the campaign', async () => {
  await fan('a')
  await fan('b')
  const id = await launched()
  capTo(1)
  await accepted('a')
  await accepted('b')
  assert.equal(tapAt('a', stand.id).result, 'quest_complete')
  const late = tapAt('b', stand.id)
  assert.equal(late.result, 'ok')
  assert.equal(late.note, 'ran_out')
  await p.tick('t')
  assert.equal((await p.partnerCampaigns(stand.id)).find((c) => c.campaign_id === id).status, 'closed')
})

test('the partner switches a campaign off and on', async () => {
  await fan('a')
  await fan('b')
  const id = await launched()
  await accepted('a')
  const open_offer = tapAt('b', HOT)
  assert.equal(await p.setEnabled(stand.id, id, false), true)
  assert.equal(open().length, 0)
  assert.equal(rules.questAccept(open_offer.offer_id, 'b').result, 'closed')
  assert.equal(tapAt('a', stand.id).note, 'ran_out')
  await p.tick('t')
  assert.equal(open().length, 0)
  assert.equal(await p.setEnabled(stand.id, id, true), true)
  await p.tick('t')
  assert.equal(open().length, 1)
})

test('only your own approved campaigns can be switched', async () => {
  const r = await p.submit('x', brief())
  assert.equal(await p.setEnabled(stand.id, r.campaign_id, true), false)
  const id = await live()
  assert.equal(await p.setEnabled('someone-else', id, false), false)
})

test('the LED wall always shows crowd quests and rotates partner ones', () => {
  const q = (id, campaign_id) => ({ quest_id: id, campaign_id, status: 'approved' })
  const all = [q('p1', 'a'), q('p1b', 'a'), q('p2', 'b'), q('p3', 'c'), q('c1', null)]
  const at = (t) => ledQuests(all, t).map((x) => x.quest_id)
  assert.deepEqual(at(0), ['c1', 'p1'])
  assert.deepEqual(at(10_000), ['c1', 'p2'])
  assert.equal(ledQuests(all.slice(0, 4), 0).length, 1, 'two cards with long text do not fit the wall')
  assert.equal(ledQuests([...all, q('c2', null)], 0).length, 2)
})

const set = (id, patch) => game.update((d) => void Object.assign(d.entities[id], patch))

test('brand crowds rise and fall', () => {
  const wave = { base: 0.6, amp: 0.33, period_min: 12, phase: 0 }
  assert.equal(engine.brandFill(wave, 0), 0.6)
  assert.ok(engine.brandFill(wave, 3) > 0.9 && engine.brandFill(wave, 9) < 0.3)
})

test('a crowded brand launches another brand, a stage never does', async () => {
  await live()
  const source = PARTNERS.flatMap((x) => x.stands).find((s) => s.id !== stand.id && walkMinutes(s.id, stand.id) <= 5)
  set(source.id, { fill: 0.85 })
  set(entityId('center-stage'), { fill: 0.99 })
  set(stand.id, { fill: 0.5 })
  await p.tick('t')
  assert.ok(open().some((q) => q.from_entity === source.id))
  assert.ok(!open().some((q) => q.from_entity === entityId('center-stage')))
})

test('launched quests hold between 70% and 80%, and the crowd engine leaves them alone', async () => {
  await launched()
  set(HOT, { flag: 'none', wait_min: 1, fill: 0.72 })
  set(stand.id, { fill: 0.65 })
  await p.tick('t')
  assert.equal(open().length, 1)
  set(HOT, { fill: 0.6 })
  await p.tick('t')
  assert.equal(open().length, 0)
})

const demo = () => resetPartner()

test('the demo set is there after a reset, with history', async () => {
  demo()
  const list = await p.partnerCampaigns(entityId('kaf'))
  assert.equal(list.length, 3)
  assert.ok(list.every((c) => c.demo && c.status === 'live' && c.results.offered >= 50 && c.results.completed >= 50))
  assert.equal(list[0].trend.length, 16)
  assert.equal((await p.patterns(entityId('kaf'), list[0].campaign_id))[0].past.length, 8)
  await p.setEnabled(entityId('kaf'), list[0].campaign_id, false)
  demo()
  assert.ok((await p.partnerCampaigns(entityId('kaf'))).every((c) => c.status === 'live'))
})

test('simulated fans are offered quests, and only some arrive', async () => {
  demo()
  // the demo set, with a fixed seed and no holdout: otherwise a random secret and random quest ids redraw who is held
  // out on every run, and with about 20 offers some draws leave no accepted fan who fails to arrive (flaky under load)
  store.set('questline:partner:v4', JSON.stringify({ secret: 'partner-mock-test-seed', holdout: 0 }))
  flag('bottleneck')
  game.update((d) => {
    for (const z of ENTITIES) {
      if (z.kind === 'stand') d.entities[z.id].fill = 0.3
      if (z.kind === 'bar') d.entities[z.id].flag = 'bottleneck'
      if (z.kind === 'activation') d.entities[z.id].fill = 0.85
    }
  })
  const state = () => game.getState()
  for (let i = 0; i < 40; i++) {
    await p.tick('t')
    // skip the 3-minute cooldown, so there are enough offers to see every outcome
    game.update((d) => {
      for (const b of Object.values(d.bands)) b.last_interrupt_at = null
    })
  }
  const of = (s) => state().offers.filter((o) => o.state === s).length
  assert.ok(of('accepted') > 0 && of('declined') > 0, 'some accept, some do not')
  game.update((d) => {
    for (const o of d.offers) if (o.state === 'accepted') o.accepted_at -= 600_000
  })
  await p.tick('t')
  assert.ok(of('completed') > 0, 'some arrive')
  assert.ok(of('accepted') > 0, 'some never do')
  assert.ok(state().quests.find((q) => q.campaign_id).partner.demo)
})

test('pausing and relaunching reuses the same quest record', async () => {
  await launched()
  const id = open()[0].quest_id
  const total = () => game.getState().quests.length
  const before = total()
  for (let i = 0; i < 20; i++) {
    flag('none')
    await p.tick('t')
    flag('bottleneck')
    await p.tick('t')
  }
  assert.equal(total(), before)
  assert.equal(open()[0].quest_id, id)
})

test('arriving at a crowded brand stand still completes', async () => {
  await fan('a')
  await launched()
  rules.questAccept(tapAt('a', HOT).offer_id, 'a')
  set(stand.id, { fill: 0.95 })
  assert.equal(tapAt('a', stand.id).result, 'quest_complete')
})

test('a shared location is kept until the location switch goes off', async () => {
  const saved = () => JSON.parse(store.get('questline:partner:v4')).locations?.a
  const at = { lat: 43.9647, lon: 28.6440, accuracy_m: 5, ts: Date.now() }
  await p.saveProfile('a', { age_band: '18+', interests: ['gaming'], language: 'en', switches: { personalised_quests: true, location: true, partner_offers: true } })
  assert.equal((await p.shareLocation('a', at)).result, 'ok')
  await fan('b') // any later write to the partner state
  await p.tick('t')
  assert.deepEqual(saved(), at)
  assert.equal((await p.shareLocation('nobody', at)).result, 'rejected')
  await fan('a') // location switch off
  assert.equal(saved(), undefined)
})

test('ops sees the phones that shared a location in the last 2 minutes, without band ids', async () => {
  const on = { personalised_quests: true, location: true, partner_offers: true }
  for (const band of ['a', 'b']) await p.saveProfile(band, { age_band: '18+', interests: ['gaming'], language: 'en', switches: on })
  await p.shareLocation('a', { lat: 43.9647, lon: 28.644, accuracy_m: 5, ts: Date.now() })
  await p.shareLocation('b', { lat: 43.965, lon: 28.645, accuracy_m: 5, ts: Date.now() })
  assert.equal((await p.opsLocations()).length, 2)
  assert.ok((await p.opsLocations()).every((x) => !('band_id' in x) && Number.isFinite(x.lat) && Number.isFinite(x.lon)))
  const d = JSON.parse(store.get('questline:partner:v4'))
  d.locations.b.ts = Date.now() - 3 * 60_000 // stale
  store.set('questline:partner:v4', JSON.stringify(d))
  assert.equal((await p.opsLocations()).length, 1)
})

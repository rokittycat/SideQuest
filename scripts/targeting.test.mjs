// Run: node --test scripts/targeting.test.mjs
// Per-person targeting (docs/targeting.md): the pure rules, then the mock end to end through tap() and the host tick.
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'
import {
  HOLDOUT_SHARE, NEAR_PHONE_M, decide, exclusion, inHoldout, lift, phoneCounts, reasonCounts, reasonText, score,
} from '../src/lib/targeting.ts'
import { SPONSORS, alcoholAt, competes, isAlcoholQuest } from '../src/lib/sponsors.ts'
import { partnerLift } from '../src/lib/partnerRules.ts'

const target = (over = {}) => ({
  quest_id: 'q1', partner: true, campaign: true, alcohol: false, interests: [], language: 'any', source_wait_min: 15, walk_min: 3,
  dest: { x: 100, y: 0 }, ...over,
})
const profile = (over = {}) => ({
  band_id: 'b', age_band: '18+', interests: [], language: 'en',
  switches: { personalised_quests: true, location: true, partner_offers: true }, ...over,
})
const fan = (band_id, over = {}) => ({
  band_id, profile: profile({ band_id }), tap_ms: 30_000, phone: null, phone_m: null, offers_tonight: 0,
  last_offer_ms: null, decided: false, ...over,
})

test('hard rules: near, opted in, 18+ for partner items, language, audience, once per quest, cooldown', () => {
  const t = target({ interests: ['hip-hop'], language: 'ro' })
  const ro = (over) => fan('b', { profile: profile({ language: 'ro', ...over }) })
  assert.equal(exclusion(t, ro({ interests: ['hip-hop'] })), null)
  assert.equal(exclusion(t, ro({}), null), null, 'chose no interests: into anything')
  assert.equal(exclusion(t, { ...ro({}), tap_ms: null }), 'not_near')
  assert.equal(exclusion(t, { ...ro({}), tap_ms: null, phone_m: NEAR_PHONE_M }), null, 'a phone within 40 m is near')
  assert.equal(exclusion(t, { ...ro({}), tap_ms: null, phone_m: NEAR_PHONE_M + 1 }), 'not_near')
  assert.equal(exclusion(t, { ...ro({}), decided: true }), 'decided')
  assert.equal(exclusion(t, { ...ro({}), last_offer_ms: 60_000 }), 'cooldown')
  assert.equal(exclusion(t, { ...ro({}), last_offer_ms: 4 * 60_000 }), null)
  assert.equal(exclusion(t, ro({ age_band: '16-17', switches: { partner_offers: false } })), 'under_18')
  assert.equal(exclusion(t, ro({ switches: { partner_offers: false } })), 'not_opted_in')
  assert.equal(exclusion(t, fan('b')), 'language')
  assert.equal(exclusion(t, ro({ interests: ['rock'] })), 'audience')
  assert.equal(exclusion(t, { ...ro({}), profile: null }), 'no_profile')
})

test('a crowd quest needs no profile at the reader; alcohol never goes to under-18s or unknown ages', () => {
  const crowd = target({ partner: false })
  assert.equal(exclusion(crowd, fan('x', { profile: null })), null)
  assert.equal(exclusion(crowd, fan('x', { profile: profile({ age_band: '16-17' }) })), null)
  const bar = target({ partner: false, alcohol: true })
  assert.equal(exclusion(bar, fan('x', { profile: profile({ age_band: '16-17' }) })), 'alcohol_under_18')
  assert.equal(exclusion(bar, fan('x', { profile: profile({ age_band: '14-15' }) })), 'alcohol_under_18')
  assert.equal(exclusion(bar, fan('x', { profile: null })), 'no_profile')
  assert.equal(exclusion(bar, fan('x')), null)
})

test('the score explains itself: interest fit, just joined, a short walk, fewest offers', () => {
  const t = target({ interests: ['hip-hop', 'trap'] })
  const best = score(t, fan('a', { profile: profile({ interests: ['hip-hop'] }), tap_ms: 20_000 }))
  assert.deepEqual(best.reasons, ['near_tap', 'likes:hip-hop', 'just_joined', 'walk:3', 'first_tonight'])
  assert.equal(reasonText(best.reasons, 'Ursus Beer Station'),
    'at the Ursus Beer Station reader · likes hip-hop · just joined the queue · 3 min walk · first offer tonight')
  const tired = score(t, fan('b', { profile: profile({ interests: ['hip-hop'] }), tap_ms: 20_000, offers_tonight: 2 }))
  const stale = score(t, fan('c', { profile: profile({ interests: ['hip-hop'] }), tap_ms: 4 * 60_000 }))
  const noFit = score(t, fan('d', { tap_ms: 20_000 }))
  assert.ok(best.score > tired.score && best.score > stale.score && best.score > noFit.score)
  // a phone close to the destination is a shorter walk than the source's
  const near = score(t, fan('e', { tap_ms: null, phone: { x: 90, y: 0 }, phone_m: 10 }))
  assert.ok(near.reasons.includes('near_phone') && near.reasons.includes('walk:1'))
  // interests are used only with consent: crowd quests need personalised quests on
  const crowd = target({ partner: false, interests: ['hip-hop'] })
  const off = profile({ interests: ['hip-hop'], switches: { personalised_quests: false, location: false, partner_offers: false } })
  assert.ok(!score(crowd, fan('f', { profile: off })).reasons.some((r) => r.startsWith('likes')))
})

test('the engine sizes how many; the ranking picks which, best first', () => {
  const t = target({ interests: ['hip-hop'] })
  const pool = [
    fan('fit', { profile: profile({ interests: ['hip-hop'] }) }),
    fan('plain'),
    fan('tired', { offers_tonight: 3 }),
    fan('kid', { profile: profile({ age_band: '16-17' }) }),
    fan('far', { tap_ms: null }),
  ]
  const d = decide(t, pool, 2, 'seed', 0)
  assert.deepEqual(d.offered.map((p) => p.band_id), ['fit', 'plain'])
  assert.equal(d.ranked_out, 1)
  assert.deepEqual(d.excluded, { under_18: 1, not_near: 1 })
  assert.equal(decide(t, pool, 0, 'seed', 0).offered.length, 0)
})

test('about 10% of eligible fans are held out at random per quest, reproducibly', () => {
  const bands = Array.from({ length: 4000 }, (_, i) => `band-${i}`)
  const held = bands.filter((b) => inHoldout('s', 'q1', b)).length / bands.length
  assert.ok(Math.abs(held - HOLDOUT_SHARE) < 0.015, `held ${held}`)
  assert.equal(inHoldout('s', 'q1', 'band-7'), inHoldout('s', 'q1', 'band-7'))
  const other = bands.filter((b) => inHoldout('s', 'q1', b) !== inHoldout('s', 'q2', b)).length
  assert.ok(other > 400, 'a different quest holds out different fans')
  // the held out never get it, and say whether they would have
  const pool = bands.slice(0, 200).map((b) => fan(b))
  const d = decide(target(), pool, 1000, 's')
  assert.ok(d.holdout.length > 5 && d.holdout.every((h) => h.would_offer))
  assert.ok(!d.offered.some((o) => d.holdout.some((h) => h.band_id === o.band_id)))
  assert.equal(d.offered.length + d.holdout.length, 200)
})

test('lift compares arrivals among the offered with the comparable holdout', () => {
  const rows = [
    ...Array.from({ length: 10 }, (_, i) => ({ group: 'offered', arrived_at: i < 4 ? 1 : null })),
    ...Array.from({ length: 5 }, (_, i) => ({ group: 'holdout', would_offer: true, arrived_at: i < 1 ? 1 : null })),
    { group: 'holdout', would_offer: false, arrived_at: 1 }, // would not have been offered: not comparable
  ]
  assert.deepEqual(lift(rows), { offered: { fans: 10, arrived: 4 }, holdout: { fans: 5, arrived: 1 }, lift_pts: 20 })
  const withWelcome = [...rows, { group: 'offered', reasons: ['welcome'], arrived_at: 1 }]
  assert.deepEqual(lift(withWelcome).offered, { fans: 10, arrived: 4 }, 'welcome quests are left out')
  const d = decide(target(), [fan('new', { welcome: true })], 5, 's', 1)
  assert.equal(d.offered[0].band_id, 'new', 'a welcome quest is never held out')
  const crowd = decide(target({ partner: false, campaign: false }), [fan('x'), fan('y')], 5, 's', 1)
  assert.equal(crowd.holdout.length, 0, 'a crowd quest ops approved is never held out')
  assert.equal(lift([]).lift_pts, null)
  assert.deepEqual(reasonCounts([['near_tap', 'walk:2'], ['near_tap', 'walk:4', 'likes:trap']]), { near_tap: 2, walk: 2, 'likes:trap': 1 })
})

test('phones count at the nearest place within 40 m, from the last 2 minutes', () => {
  const places = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 60, y: 0 }]
  const counts = phoneCounts([
    { x: 5, y: 0, age_ms: 1000 }, { x: 35, y: 0, age_ms: 1000 }, { x: 31, y: 0, age_ms: 1000 },
    { x: 200, y: 0, age_ms: 1000 }, { x: 0, y: 0, age_ms: 3 * 60_000 },
  ], places)
  assert.deepEqual(counts, { a: 1, b: 2 }) // 31 m from a is 29 m from b: the nearest wins
})

test('sponsor categories: never from a sponsor to its competitor; alcohol is flagged', () => {
  const id = (name) => Object.entries(SPONSORS).find(([, s]) => s.brand === name)[0]
  const URSUS = '31cc3063-2191-4b79-a297-1d706b2e13df'
  const REMIX = '80b9474f-8671-4e66-beef-e764a4b2697d'
  assert.ok(!competes(URSUS, REMIX), 'same brand')
  assert.ok(!competes(URSUS, '1612e1d1-d3cc-48dc-904a-6431f50e100f'), 'the Beer Garden pours Ursus')
  assert.ok(competes(id('Burgr Factory'), id('Cartofisserie')), 'food to food')
  assert.ok(!competes(URSUS, id('Aryo')), 'beer to gaming is fine')
  assert.ok(!competes(URSUS, '5040acff-0a4a-4181-accd-6b44a3a4ad59'), 'a stage has no sponsor')
  assert.ok(alcoholAt(id('Altos')) && alcoholAt(URSUS) && !alcoholAt(id('KAF')))
  assert.ok(isAlcoholQuest({ to_entity: id('Altos'), partner: null }))
  assert.ok(isAlcoholQuest({ to_entity: id('KAF'), partner: { alcohol: true } }))
  assert.ok(!isAlcoholQuest({ to_entity: id('KAF'), partner: null }))
})

// ---------- the mock, end to end ----------
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.BroadcastChannel = undefined
const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const load = (m) => vite.ssrLoadModule(m)
const { mockPartner: p, resetPartner } = await load('/src/mock/partner.ts')
const rules = await load('/src/mock/tapRules.ts')
const game = await load('/src/mock/store.ts')
const { ENTITY_BY_ID, entityId } = await load('/src/lib/entities.ts')

const HOT = entityId('ursus-beer-station')
const ALTOS = entityId('nuba-2')
const AryoGaming = entityId('aryo-gaming')
const tapAt = (band, entity) =>
  rules.tap({ event_id: crypto.randomUUID(), band_id: band, entity_id: entity, type: 'totem', ts: Date.now(), source: 'audience' })
const person = (band, age = '18+', over = {}) => p.saveProfile(band, {
  age_band: age, interests: [], language: 'en',
  switches: { personalised_quests: age !== '14-15', location: age !== '14-15', partner_offers: age === '18+' }, ...over,
})
const crowdQuest = (to, cap = 10) => game.update((d) => {
  const q = {
    quest_id: crypto.randomUUID(), from_entity: HOT, to_entity: to, title: 'Shorter queue', body: 'Go', copy: {},
    window_min: 8, cap, accepts: 0, completed: 0, declined: 0, status: 'approved', risk_tier: 'low',
    expires_at: Date.now() + 600_000, created_at: Date.now(), closed_at: null, closed_reason: null,
  }
  d.quests.push(q)
  return q
})
const setHoldout = (share) => {
  const d = JSON.parse(store.get('questline:partner:v4') ?? '{}')
  store.set('questline:partner:v4', JSON.stringify({ ...d, holdout: share }))
}
// a latitude and longitude this many metres east of a place (inverse of lib/phones.ts toMapPoint)
const lonLat = async (entity, east) => {
  const { toMapPoint } = await load('/src/lib/phones.ts')
  const z = ENTITY_BY_ID[entity]
  const o = toMapPoint(0, 0)
  const k = toMapPoint(0, 1).x - o.x
  return { lat: z.lat, lon: z.lng + east / k }
}

beforeEach(() => {
  store.clear()
  resetPartner()
  store.set('questline:partner:v4', JSON.stringify({ campaigns: [], profiles: {}, holdout: 0 }))
  game.resetState()
  game.update((d) => { for (const z of Object.values(d.entities)) z.fill = 0.2 })
})

test('mock: an offer carries its reasons and is logged; a fan is offered a quest once', async () => {
  await person('a')
  crowdQuest(AryoGaming)
  const r = tapAt('a', HOT)
  assert.equal(r.result, 'quest')
  const offer = game.getState().offers.find((o) => o.offer_id === r.offer_id)
  assert.ok(offer.reasons.includes('near_tap') && offer.reasons.includes('just_joined'))
  const row = game.getState().targeting.rows[0]
  assert.equal(row.group, 'offered')
  rules.questDecline(r.offer_id, 'a')
  game.update((d) => void (d.bands.a.last_interrupt_at = 0))
  assert.equal(tapAt('a', HOT).result, 'ok', 'one offer per quest')
})

test('mock: a quest to an alcohol stand never reaches an under-18 or an unknown age', async () => {
  await person('teen', '16-17')
  await person('adult')
  crowdQuest(ALTOS)
  assert.equal(tapAt('teen', HOT).result, 'ok')
  assert.equal(tapAt('stranger', HOT).result, 'ok')
  assert.equal(tapAt('adult', HOT).result, 'quest')
  const last = Object.values(game.getState().targeting.last)[0]
  assert.equal(last.excluded.alcohol_under_18 + last.excluded.no_profile, 2)
})

test('mock: the engine\'s cap is the number of slots; the better fit wins it', async () => {
  await person('fan', '18+', { interests: ['gaming'] })
  await person('other', '18+', { interests: ['rock'] })
  const q = crowdQuest(AryoGaming, 1)
  // both are in the queue; the crowd quest to the gaming tent is targeted at gaming fans (personalised quests on)
  game.update((d) => {
    const t = Date.now() - 60_000
    d.audience.push({ band_id: 'fan', entity_id: HOT, ts: t }, { band_id: 'other', entity_id: HOT, ts: t })
  })
  const { targetFor } = await load('/src/mock/targeting.ts')
  assert.deepEqual(targetFor(game.getState(), q).interests, [], 'a crowd quest has no partner audience')
  // without an audience they tie on score; with one slot, the host round gives it to exactly one
  await p.tick('t')
  const offers = game.getState().offers.filter((o) => o.quest_id === q.quest_id)
  assert.equal(offers.length, 1)
  assert.equal(game.getState().targeting.last[q.quest_id].ranked_out, 1)
})

test('mock: a partner audience ranks the fitting fan first, and a phone within 40 m counts as near', async () => {
  const r = await p.submit('partner-1', {
    type: 'challenge', partner_name: 'Girl Code', stand_id: entityId('girl-code'), interests: ['gaming'], language: 'any',
    reward: 'fast_lane', cap: 50, copy: { en: { title: 'Play', body: 'Come by.', disclaimer: '' }, ro: { title: 'Joacă', body: 'Vino.', disclaimer: '' } },
  })
  assert.equal(r.result, 'pending', JSON.stringify(r))
  await p.opsDecide(r.campaign_id, 'approve')
  await person('gamer', '18+', { interests: ['gaming'] })
  await person('rocker', '18+', { interests: ['rock'] })
  await p.shareLocation('gamer', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  await p.shareLocation('rocker', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  game.update((d) => void (d.entities[HOT].flag = 'bottleneck'))
  await p.tick('t')
  const offered = game.getState().offers.map((o) => o.band_id)
  assert.deepEqual(offered, ['gamer'], 'rock is outside the partner\'s audience')
  assert.deepEqual(await p.phoneCounts(), { [HOT]: 2 })
  const summary = await p.opsTargeting()
  assert.equal(summary.quests[0].offered, 1)
  assert.equal(summary.quests[0].excluded.audience, 1)
  assert.equal(summary.quests[0].reasons.near_phone, 1)
})

const launchGirlCode = async () => {
  const r = await p.submit('partner-1', {
    type: 'sample', partner_name: 'Girl Code', stand_id: entityId('girl-code'), interests: [], language: 'any', reward: 'sample', cap: 50,
    copy: { en: { title: 'Free sample', body: 'Come by.', disclaimer: '' }, ro: { title: 'Mostră', body: 'Vino.', disclaimer: '' } },
  })
  assert.equal(r.result, 'pending', JSON.stringify(r))
  await p.opsDecide(r.campaign_id, 'approve')
  game.update((d) => void (d.entities[HOT].flag = 'bottleneck'))
  await p.tick('t')
  const q = game.getState().quests.find((x) => x.campaign_id === r.campaign_id && x.from_entity === HOT && x.status === 'approved')
  assert.ok(q, 'launched from the hot bar')
  return q
}

test('mock: held-out fans get nothing, are logged, and their arrivals count for the lift', async () => {
  setHoldout(1) // everyone who can be held out is
  await person('a')
  // a's first quest since linking is a welcome quest, never held out
  const first = crowdQuest(entityId('hype-play'))
  const welcome = tapAt('a', HOT)
  assert.equal(welcome.result, 'quest')
  assert.ok(game.getState().offers.find((o) => o.offer_id === welcome.offer_id).reasons.includes('welcome'))
  rules.opsCloseQuest(first.quest_id)
  game.update((d) => void (d.bands.a.last_interrupt_at = 0))
  const q = await launchGirlCode()
  assert.equal(tapAt('a', HOT).result, 'ok')
  const row = game.getState().targeting.rows.find((x) => x.band_id === 'a' && x.quest_id === q.quest_id)
  assert.equal(row.group, 'holdout')
  tapAt('a', entityId('girl-code')) // went anyway
  const summary = await p.opsTargeting()
  const mine = summary.quests.find((x) => x.quest_id === q.quest_id)
  assert.deepEqual(mine.lift.holdout, { fans: 1, arrived: 1 })
  assert.equal(mine.offered, 0)
  const [c] = await p.partnerCampaigns(entityId('girl-code'))
  assert.equal(c.lift, undefined, 'a partner sees no lift below 50 fans a group (ops see the exact counts)')
})

test('mock: in a night with a feed, held-out simulated fans still arrive at the base rate, and a new night starts a new log', async () => {
  const mocks = (await load('/src/data/mocks.json')).default
  const sim = await load('/src/mock/simulation.ts')
  setHoldout(1)
  const q = await launchGirlCode()
  const fans = mocks.fans.filter((f) => f.partner_offers && f.age_band === '18+').slice(0, 80)
  for (const f of fans) await person(f.band_id)
  game.update((d) => {
    d.feed = { tab_id: 'feed', at: Date.now(), taps: {} } // the director's night: /admin's fans tap for real
    for (const f of fans) d.audience.push({ band_id: f.band_id, entity_id: HOT, ts: Date.now() - 30_000 })
  })
  await p.tick('t')
  const held = () => game.getState().targeting.rows.filter((r) => r.quest_id === q.quest_id && r.group === 'holdout')
  assert.ok(held().length >= 60, `held out: ${held().length}`)
  // the fans had time to walk over
  game.update((d) => { for (const r of d.targeting.rows) r.at -= 3 * 60_000 })
  await p.tick('t')
  const arrived = held().filter((r) => r.arrived_at !== null).length
  assert.ok(arrived > 0 && arrived < held().length / 4, `about one in ten arrive anyway: ${arrived} of ${held().length}`)
  const summary = await p.opsTargeting()
  assert.equal(summary.quests.find((x) => x.quest_id === q.quest_id).lift.holdout.arrived, arrived)
  sim.restartNight()
  assert.equal(game.getState().targeting.rows.length, 0, 'the next night compares its own fans')
})

test('a partner sees the lift only from 50 fans a group, rounded; arrivals keep their rate', () => {
  assert.equal(partnerLift({ offered: { fans: 200, arrived: 100 }, holdout: { fans: 49, arrived: 5 }, lift_pts: 39.8 }, 's'), null)
  const l = partnerLift({ offered: { fans: 200, arrived: 100 }, holdout: { fans: 60, arrived: 6 }, lift_pts: 40.04 }, 's')
  assert.equal(l.offered.fans % 10, 0)
  assert.ok(l.holdout.fans >= 50)
  assert.equal(l.offered.arrived, Math.round(l.offered.fans / 2))
  assert.equal(l.lift_pts, 40)
})

test('mock: /demo/ path: an ops-approved Ursus time-shift quest reaches the demo fan near Ursus, never held out or ranked out', async () => {
  setHoldout(1)
  await person('demo-fan', '18+', { interests: ['rock'] }) // adult, partner perks on, as the fan app's onboarding sets it
  // the demo fan already had its first quest (the welcome one), so nothing here is a welcome exemption
  const first = crowdQuest(entityId('hype-play'))
  assert.equal(tapAt('demo-fan', HOT).result, 'quest')
  rules.opsCloseQuest(first.quest_id)
  game.update((d) => void (d.bands['demo-fan'].last_interrupt_at = Date.now() - 4 * 60_000))
  // ten simulated fans also queued at Ursus a minute ago
  game.update((d) => {
    for (let i = 0; i < 10; i++) d.audience.push({ band_id: `queued-${i}`, entity_id: HOT, ts: Date.now() - 60_000 })
  })
  // the planner's time-shift quest (src/engine/v2/adapter.ts): Ursus → an activation, a partner item, approved by ops
  const q = game.update((d) => {
    const quest = {
      quest_id: crypto.randomUUID(), from_entity: HOT, to_entity: AryoGaming, title: 'Come back later', body: 'Play now, skip the line after',
      copy: {}, window_min: 12, cap: 40, accepts: 0, completed: 0, declined: 0, status: 'approved', risk_tier: 'medium',
      partner: { demo: true, alcohol: false, name: 'Aryo Gaming', reward: 'fast_lane', disclaimer: { en: '', ro: '' } },
      expires_at: Date.now() + 600_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    }
    d.quests.push(quest)
    return quest
  })
  await p.shareLocation('demo-fan', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  const r = tapAt('demo-fan', HOT)
  assert.equal(r.result, 'quest', JSON.stringify(r))
  assert.equal(r.quest.quest_id, q.quest_id)
  assert.equal(game.getState().targeting.last[q.quest_id].ranked_out, 0)
  assert.ok(!game.getState().targeting.rows.some((x) => x.quest_id === q.quest_id && x.group === 'holdout'), 'a crowd quest has no holdout')
})

test('mock: the /demo/ quest also reaches the demo fan by phone alone, through the pop-up', async () => {
  setHoldout(1)
  await person('demo-fan', '18+')
  await p.shareLocation('demo-fan', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  const q = crowdQuest(AryoGaming, 40)
  const pop = await p.popup('demo-fan')
  assert.equal(pop?.quest.quest_id, q.quest_id)
  assert.ok(game.getState().offers.find((o) => o.offer_id === pop.offer_id).reasons.includes('near_phone'))
})

test('mock: on Approve, a linked fan with location on near Ursus gets the quest at once, ahead of 50 simulated fans, and keeps the slot', async () => {
  const sim = await load('/src/mock/simulation.ts')
  await person('real-fan', '18+')
  await p.shareLocation('real-fan', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  game.update((d) => {
    // not the fan's first quest, so the welcome rule plays no part
    d.offers.push({ offer_id: 'old', quest_id: 'old', band_id: 'real-fan', state: 'declined', shown_at: 0, accepted_at: null, completed_at: null, deadline_at: null, expires_at: 0 })
    // 50 simulated fans tapped the Ursus reader in the last minute, all of them just joined the queue
    for (let i = 0; i < 50; i++) d.audience.push({ band_id: `sim-${i}`, entity_id: HOT, ts: Date.now() - 1000 * i })
    d.entities[HOT].wait_min = 18
  })
  const q = game.update((d) => {
    const quest = {
      quest_id: crypto.randomUUID(), from_entity: HOT, to_entity: entityId('energy-games-roller-rink'), title: 'Skate now', body: 'Go',
      copy: {}, window_min: 8, cap: 9, accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
      expires_at: Date.now() + 120_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    }
    d.quests.push(quest)
    return quest
  })
  assert.equal(rules.opsApprove(q.quest_id).result, 'approved')
  // no tap and no tick: the phone's next poll shows it
  const pop = await p.popup('real-fan')
  assert.equal(pop?.quest.quest_id, q.quest_id, 'offered at approval')
  assert.ok(game.getState().offers.find((o) => o.offer_id === pop.offer_id).reasons.includes('near_phone'))
  assert.equal(game.getState().offers.filter((o) => o.quest_id === q.quest_id).length, 9, 'the other slots went to simulated fans')
  // one countdown: the phone's card ends when the quest ends, the same moment /led and /ops count down to
  const ends = game.getState().quests.find((x) => x.quest_id === q.quest_id).expires_at
  assert.equal(pop.quest.expires_at, ends, 'the phone counts down to the end of the quest')
  assert.equal(ends % 1000, 0, 'on a whole second, so screens ticking on whole seconds show the same number')
  assert.ok(game.getState().offers.filter((o) => o.quest_id === q.quest_id).every((o) => o.expires_at === ends), 'every card of it too')
  // the engine's simulated crowd fills the cap on its own, but not the slot the real phone holds
  game.update((d) => void (d.sim.running = true))
  // a small quest fills over FILL_SPREAD_MIN festival minutes (src/engine/engine.ts): give it 80 real seconds
  for (let i = 0; i < 40; i++) sim.feedTick('feed', 2)
  const now = game.getState().quests.find((x) => x.quest_id === q.quest_id)
  assert.equal(now.accepts, 8, 'simulated agents filled every other slot')
  assert.equal(now.status, 'approved')
  assert.equal(rules.questAccept(pop.offer_id, 'real-fan').result, 'accepted')
  assert.equal(game.getState().quests.find((x) => x.quest_id === q.quest_id).accepts, 9)
})

test('mock: a crowd card ends with its quest (ended: window); a partner card keeps its own window', async () => {
  await person('f')
  const q = crowdQuest(AryoGaming)
  const r = tapAt('f', HOT)
  assert.equal(r.result, 'quest')
  const quest = game.getState().quests.find((x) => x.quest_id === q.quest_id)
  assert.equal(r.quest.expires_at, quest.expires_at)
  assert.ok(quest.expires_at - Date.now() > quest.window_min * 60_000, 'longer than the walking window')
  game.update((d) => rules.closeQuest(d, d.quests.find((x) => x.quest_id === q.quest_id), 'closed_expired', 'time window ended'))
  assert.equal(game.getState().offers.find((o) => o.offer_id === r.offer_id).ended, 'window')
  const { makeOffer } = await load('/src/mock/targeting.ts')
  const pq = { ...quest, quest_id: 'pq', campaign_id: 'c', window_min: 5, expires_at: Date.now() + 86_400_000 }
  const o = makeOffer({ offers: [], quests: [pq], bands: {} }, pq, 'f', [], 1_000)
  assert.equal(o.expires_at, 1_000 + 5 * 60_000, 'a partner card lasts its own window')
})

const proposeAndApprove = (to) => {
  const q = game.update((d) => {
    const quest = {
      quest_id: crypto.randomUUID(), from_entity: HOT, to_entity: to, title: 'Shorter queue', body: 'Go', copy: {},
      window_min: 8, cap: 8, accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
      expires_at: Date.now() + 120_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    }
    d.quests.push(quest)
    return quest
  })
  assert.equal(rules.opsApprove(q.quest_id).result, 'approved')
  return q
}

test('mock: an 18+ fan with perks on taps the source after Approve and gets the crowd quest, not the partner campaign there', async () => {
  await person('perks-fan', '18+')
  const partnerQ = await launchGirlCode() // a live partner campaign from the same bar
  const crowd = proposeAndApprove(entityId('hype-play'))
  const r = tapAt('perks-fan', HOT)
  assert.equal(r.result, 'quest', JSON.stringify(r))
  assert.equal(r.quest.quest_id, crowd.quest_id, 'the crowd quest wins at its source')
  assert.notEqual(r.quest.quest_id, partnerQ.quest_id)
})

test('mock: a partner card already waiting at the source gives way to the approved crowd quest', async () => {
  await person('perks-fan', '18+')
  await p.shareLocation('perks-fan', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  const partnerQ = await launchGirlCode()
  await p.tick('t') // the host's round picks the fan for the partner card (phone near the bar)
  assert.ok(game.getState().offers.some((o) => o.band_id === 'perks-fan' && o.quest_id === partnerQ.quest_id && o.state === 'shown'))
  await p.shareLocation('perks-fan', null).catch(() => {})
  await p.saveProfile('perks-fan', { age_band: '18+', interests: [], language: 'en', switches: { personalised_quests: true, location: false, partner_offers: true } })
  game.update((d) => void (d.bands['perks-fan'].last_interrupt_at = null))
  const crowd = proposeAndApprove(entityId('hype-play')) // the fan is not near at approval: decided at the tap
  const r = tapAt('perks-fan', HOT)
  assert.equal(r.quest?.quest_id, crowd.quest_id, JSON.stringify(r))
  const pop = await p.popup('perks-fan')
  assert.equal(pop?.quest.quest_id, crowd.quest_id, 'the phone shows the crowd quest too')
})

test('mock: the /demo/ step 5 path end to end: Approve at Ursus Remix, the phone shows the crowd card, tap, accept, arrive', async () => {
  const REMIX = entityId('ursus-remix')
  // linked in the fan app: 18+, perks and location on; Move me here puts the phone at the bar
  await person('presenter', '18+')
  await p.shareLocation('presenter', { ...(await lonLat(REMIX, 3)), accuracy_m: 10, ts: Date.now() })
  // a partner campaign is live from the same bar, and simulated fans queue there
  const cid = (await p.submit('partner-1', {
    type: 'sample', partner_name: 'Girl Code', stand_id: entityId('girl-code'), interests: [], language: 'any', reward: 'sample', cap: 50,
    copy: { en: { title: 'Free sample', body: 'Come by.', disclaimer: '' }, ro: { title: 'Mostră', body: 'Vino.', disclaimer: '' } },
  })).campaign_id
  await p.opsDecide(cid, 'approve')
  game.update((d) => {
    d.quests.push({
      quest_id: crypto.randomUUID(), from_entity: REMIX, to_entity: entityId('girl-code'), campaign_id: cid, title: 'Free sample', body: 'Come by.',
      copy: {}, window_min: 5, cap: 1_000_000, accepts: 0, completed: 0, declined: 0, status: 'approved', risk_tier: 'low',
      partner: { demo: true, alcohol: false, name: 'Girl Code', reward: 'sample', promo_until: Date.now() + 600_000, disclaimer: { en: '', ro: '' } },
      expires_at: Date.now() + 600_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    })
    for (let i = 0; i < 30; i++) d.audience.push({ band_id: `q-${i}`, entity_id: REMIX, ts: Date.now() - 2000 * i })
  })
  const q = game.update((d) => {
    const quest = {
      quest_id: crypto.randomUUID(), from_entity: REMIX, to_entity: AryoGaming, title: 'Shorter queue', body: 'Go', copy: {},
      window_min: 8, cap: 15, accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
      expires_at: Date.now() + 120_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    }
    d.quests.push(quest)
    return quest
  })
  // the fan app's popup poll shows the welcome partner card first (near_phone, welcome)
  const welcome = await p.popup('presenter')
  assert.ok(welcome && welcome.quest.campaign_id === cid, JSON.stringify(welcome))
  assert.ok(game.getState().offers.find((o) => o.offer_id === welcome.offer_id).reasons.includes('welcome'))
  assert.equal(rules.opsApprove(q.quest_id).result, 'approved')
  // the phone's next poll shows the crowd card (no tap needed): the cooldown doesn't block it, the partner card is withdrawn
  const pop = await p.popup('presenter')
  assert.equal(pop?.quest.quest_id, q.quest_id, 'the crowd card, not the partner campaign')
  const old = game.getState().offers.find((o) => o.offer_id === welcome.offer_id)
  assert.deepEqual([old.state, old.ended], ['expired', 'replaced'])
  assert.deepEqual(game.getState().targeting.last[q.quest_id].excluded, {}, 'no cooldown exclusion')
  // DEMO Tap wristband at the bar hands over the same card
  const r = tapAt('presenter', REMIX)
  assert.equal(r.result, 'quest', JSON.stringify(r))
  assert.equal(r.offer_id, pop.offer_id)
  assert.equal(rules.questAccept(r.offer_id, 'presenter').result, 'accepted')
  // Start quest, walk, tap at Aryo Gaming
  const done = tapAt('presenter', AryoGaming)
  assert.equal(done.result, 'quest_complete', JSON.stringify(done))
  assert.equal(done.quest_id, q.quest_id)
})

test('mock: a partner card the fan did not take does not hold back the approved crowd quest (cooldown)', async () => {
  await person('perks-fan', '18+')
  await p.shareLocation('perks-fan', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  const partnerQ = await launchGirlCode()
  const card1 = await p.popup('perks-fan') // a partner card pops up first
  assert.equal(card1?.quest.quest_id, partnerQ.quest_id)
  rules.questDecline(card1.offer_id, 'perks-fan')
  const crowd = proposeAndApprove(AryoGaming) // seconds later
  const pop = await p.popup('perks-fan')
  assert.equal(pop?.quest.quest_id, crowd.quest_id, 'the crowd quest is offered despite the cooldown')
  // an accepted card still holds the cooldown
  await person('busy', '18+')
  await p.shareLocation('busy', { ...(await lonLat(HOT, 3)), accuracy_m: 10, ts: Date.now() })
  game.update((d) => void d.offers.push({ offer_id: 'b1', quest_id: partnerQ.quest_id, band_id: 'busy', state: 'accepted', shown_at: Date.now() - 1000, accepted_at: Date.now(), completed_at: null, deadline_at: Date.now() + 60_000, expires_at: Date.now() + 60_000 }))
  game.update((d) => void (d.bands.busy = { band_id: 'busy', hype_level: 0, last_interrupt_at: Date.now() - 1000 }))
  const crowd2 = proposeAndApprove(entityId('hype-play'))
  assert.ok(!game.getState().offers.some((o) => o.band_id === 'busy' && o.quest_id === crowd2.quest_id))
})

test('mock: the simulated crowd takes an approved crowd quest from a bar other than the hot bar, after the real phone', async () => {
  const sim = await load('/src/mock/simulation.ts')
  const REMIX = entityId('ursus-remix')
  await person('presenter', '18+')
  await p.shareLocation('presenter', { ...(await lonLat(REMIX, 3)), accuracy_m: 10, ts: Date.now() })
  game.update((d) => { d.sim.running = true; d.feed = { tab_id: 'feed', at: Date.now(), taps: {} } })
  const q = game.update((d) => {
    const quest = {
      quest_id: crypto.randomUUID(), from_entity: REMIX, to_entity: AryoGaming, title: 'Shorter queue', body: 'Go', copy: {},
      window_min: 8, cap: 28, accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
      expires_at: Date.now() + 120_000, created_at: Date.now(), closed_at: null, closed_reason: null,
    }
    d.quests.push(quest)
    return quest
  })
  assert.equal(rules.opsApprove(q.quest_id).result, 'approved')
  const pop = await p.popup('presenter')
  assert.equal(pop?.quest.quest_id, q.quest_id, 'the real phone first')
  sim.feedTick('feed', 2) // a few festival minutes, as the director's ticks do
  sim.feedTick('feed', 2)
  const now = game.getState().quests.find((x) => x.quest_id === q.quest_id)
  assert.ok(now.accepts > 1, `the simulated crowd takes it too: ${now.accepts}`)
  assert.ok(now.completed > 0, 'and arrivals follow')
  assert.ok(now.accepts <= q.cap - 1, 'the real phone keeps its slot')
  assert.equal(rules.questAccept(pop.offer_id, 'presenter').result, 'accepted')
})

test('mock: a card that ends early carries the real reason', async () => {
  await person('f')
  const q = crowdQuest(AryoGaming)
  const r = tapAt('f', HOT)
  assert.equal(r.result, 'quest')
  game.update((d) => rules.closeQuest(d, d.quests.find((x) => x.quest_id === q.quest_id), 'closed_expired', 'queue back to normal'))
  assert.equal(game.getState().offers.find((o) => o.offer_id === r.offer_id).ended, 'cleared', 'the planner closed it: the queue cleared')
  const { endedReason } = await load('/src/lib/targeting.ts')
  const base = { campaign_id: null, accepts: 0, cap: 8 }
  assert.equal(endedReason({ ...base, status: 'closed_full', closed_reason: 'cap reached' }), 'filled')
  assert.equal(endedReason({ ...base, status: 'closed_full', closed_reason: 'Hype Play is full now' }), 'dest_full')
  assert.equal(endedReason({ ...base, status: 'closed_by_ops', closed_reason: 'ended by ops' }), 'ops')
  assert.equal(endedReason({ ...base, status: 'closed_by_ops', closed_reason: 'better destination found' }), 'replaced')
  // the planner closes with closed_expired (src/engine/v2/adapter.ts): its own reason still shows, not "time ran out"
  assert.equal(endedReason({ ...base, status: 'closed_expired', closed_reason: 'queue back to normal' }), 'cleared')
  assert.equal(endedReason({ ...base, status: 'closed_expired', closed_reason: 'better destination found' }), 'replaced')
  assert.equal(endedReason({ ...base, status: 'closed_expired', closed_reason: 'time window ended' }), 'window')
  assert.equal(endedReason({ ...base, campaign_id: 'c', status: 'closed_by_ops', closed_reason: 'switched off by the partner' }), 'partner')
  assert.equal(endedReason({ ...base, campaign_id: 'c', status: 'approved', closed_reason: null }), 'profile')
})

test('mock: no partner campaign launches from a competitor in the same category', async () => {
  resetPartner() // the demo set: food stands next to each other
  const { SPONSORS: S, competes: c } = await load('/src/lib/sponsors.ts')
  game.update((d) => {
    for (const id of Object.keys(S)) Object.assign(d.entities[id], { fill: 0.9, flag: 'bottleneck' })
  })
  // stands with room so campaigns can launch somewhere
  game.update((d) => { for (const id of Object.keys(S)) if (S[id].category === 'food') d.entities[id].fill = 0.3 })
  await p.tick('t')
  const launched = game.getState().quests.filter((q) => q.campaign_id && q.status === 'approved')
  assert.ok(!launched.some((q) => c(q.from_entity, q.to_entity)))
})

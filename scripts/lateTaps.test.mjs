// Run: node --test scripts/lateTaps.test.mjs
// Taps kept offline (mock side of supabase/migrations/0024_late_taps.sql, same cases as late_taps.test.sql).
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
globalThis.BroadcastChannel = undefined

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const load = (m) => vite.ssrLoadModule(m)
const rules = await load('/src/mock/tapRules.ts')
const game = await load('/src/mock/store.ts')
const { entityId } = await load('/src/lib/entities.ts')

const MIN = 60_000
const HOT = entityId('ursus-beer-station')
const QUIET = entityId('aryo-gaming')
let n = 0
const tap = (over) => rules.tap({ event_id: `e${++n}`, band_id: 'band-a', entity_id: HOT, type: 'totem', source: 'audience', ts: Date.now(), ...over })

beforeEach(() => game.resetState())

test('the clock check is on the send time; a tap kept offline is late, not wrong', () => {
  const now = Date.now()
  assert.equal(tap({ ts: now - 11 * MIN }).reason, 'clock_skew', 'without sent_at, 11 minutes old is still rejected')
  assert.equal(tap({ ts: now - 40 * MIN, sent_at: now }).result, 'ok', 'kept offline 40 minutes: accepted')
  assert.equal(tap({ ts: now - MIN, sent_at: now - 11 * MIN }).reason, 'clock_skew', 'a sender clock 11 minutes off')
  assert.equal(tap({ ts: now + 20 * MIN, sent_at: now }).reason, 'clock_skew', 'made after it was sent')
  assert.equal(tap({ ts: now - 13 * 60 * MIN, sent_at: now }).reason, 'too_old', 'more than 12 hours late')
  assert.deepEqual(rules.captureTime({ source: 'audience', ts: now - 25 * MIN, sent_at: now + 5 * MIN }, now), { at: now - 30 * MIN },
    'the capture time moves onto the server clock by the sender offset')
})

test('a late tap starts no quest and is not presence', () => {
  game.update((d) => {
    d.quests.push({
      quest_id: 'q1', from_entity: HOT, to_entity: QUIET, title: '', body: '', window_min: 5, cap: 100, accepts: 0, completed: 0, declined: 0,
      status: 'approved', risk_tier: 'medium', created_at: Date.now(), expires_at: Date.now() + 10 * MIN, closed_at: null, closed_reason: null,
    })
  })
  const r = tap({ band_id: 'band-late', ts: Date.now() - 30 * MIN, sent_at: Date.now() })
  assert.equal(r.result, 'ok')
  const d = game.getState()
  assert.equal(d.bands['band-late'].last_tap, undefined)
  assert.equal(d.audience.filter((a) => a.band_id === 'band-late').length, 0)
})

test('a completion made in time but synced after the deadline still counts; one made after does not', () => {
  const now = Date.now()
  game.update((d) => {
    d.quests.push({
      quest_id: 'q2', from_entity: HOT, to_entity: QUIET, title: '', body: '', window_min: 5, cap: 100, accepts: 1, completed: 0, declined: 0,
      status: 'closed_expired', risk_tier: 'medium', created_at: now - 30 * MIN, expires_at: now - 10 * MIN, closed_at: now, closed_reason: 'x',
    })
    d.offers.push({ offer_id: 'o2', quest_id: 'q2', band_id: 'band-c', state: 'expired', shown_at: now - 21 * MIN,
      accepted_at: now - 20 * MIN, completed_at: null, deadline_at: now - 15 * MIN, expires_at: now - 16 * MIN })
    d.offers.push({ offer_id: 'o3', quest_id: 'q2', band_id: 'band-d', state: 'expired', shown_at: now - 21 * MIN,
      accepted_at: null, completed_at: null, deadline_at: null, expires_at: now - 16 * MIN })
  })
  assert.equal(tap({ band_id: 'band-c', entity_id: QUIET, ts: now - 5 * MIN, sent_at: now }).result, 'ok', 'made after the deadline')
  assert.equal(tap({ band_id: 'band-c', entity_id: QUIET, ts: now - 21 * MIN, sent_at: now }).result, 'ok', 'made before the accept')
  assert.equal(tap({ band_id: 'band-c', entity_id: QUIET, ts: now - 16 * MIN, sent_at: now }).result, 'quest_complete', 'made before it')
  assert.equal(game.getState().offers.find((o) => o.offer_id === 'o2').state, 'completed')
  assert.equal(tap({ band_id: 'band-d', entity_id: QUIET, ts: now - 18 * MIN, sent_at: now }).result, 'ok', 'never accepted: no completion')
})

test('an offline backlog replayed at once is not cut by the rate limit; taps made within 10 s still are', () => {
  const now = Date.now()
  for (let i = 1; i <= 8; i++) {
    const r = tap({ band_id: 'band-e', entity_id: QUIET, ts: now - 10 * i * MIN, sent_at: now })
    assert.notEqual(r.result, 'rejected', `replayed tap ${i}: ${JSON.stringify(r)}`)
  }
  const base = now - 3 * 60 * MIN
  for (let i = 1; i <= 5; i++) tap({ band_id: 'band-e', entity_id: QUIET, ts: base + i * 1000, sent_at: now })
  assert.equal(tap({ band_id: 'band-e', entity_id: QUIET, ts: base + 6000, sent_at: now }).reason, 'rate_limited')
  // without sent_at the window is still by arrival
  for (let i = 0; i < 5; i++) tap({ band_id: 'band-f', entity_id: QUIET })
  assert.equal(tap({ band_id: 'band-f', entity_id: QUIET }).reason, 'rate_limited')
})

test('ops alerts name places in English: "Quest to Ferris wheel closed", never the Romanian name', () => {
  const wheel = entityId('ferris-wheel')
  game.update((d) => {
    const q = { quest_id: 'qf', from_entity: HOT, to_entity: wheel, title: '', body: '', copy: {}, window_min: 5, cap: 10, accepts: 0, completed: 0,
      declined: 0, status: 'approved', risk_tier: 'medium', created_at: Date.now(), expires_at: Date.now() + 60_000, closed_at: null, closed_reason: null }
    d.quests.push(q)
    rules.closeQuest(d, q, 'closed_full', 'cap reached')
  })
  assert.equal(game.getState().alerts[0].text, 'Quest to Ferris wheel closed: cap reached')
})

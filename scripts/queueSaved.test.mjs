// Run: node --test scripts/queueSaved.test.mjs
// "Queue min saved (est.)" on the /ops impact card: fixed per person when they arrive on a crowd quest,
// so it holds still while nobody moves, and partner campaigns do not add to it (src/engine/distill.ts).
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.BroadcastChannel = undefined // Node's own would keep the process alive

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { distill, SAVED_CAP_MIN } = await vite.ssrLoadModule('/src/engine/distill.ts')
const { walkMinutes, SCENARIO } = await vite.ssrLoadModule('/src/lib/entities.ts')
const game = await vite.ssrLoadModule('/src/mock/store.ts')
const sim = await vite.ssrLoadModule('/src/mock/simulation.ts')
const { impactCounts } = await vite.ssrLoadModule('/src/lib/impact.ts')

const HOT = SCENARIO.hot_bar_entity
const QUIET = SCENARIO.quiet_entity

function draft(waits) {
  const d = structuredClone(game.initialState())
  for (const [id, w] of Object.entries(waits)) d.entities[id].wait_min = w
  return d
}

test('the total changes only when someone arrives, not as the queues change', () => {
  const d = draft({ [HOT]: 20, [QUIET]: 2 })
  const credited = {}
  const moves = [{ quest_id: 'q1', from_entity: HOT, to_entity: QUIET, completed: 12 }]
  distill(d, moves, credited)
  const once = d.impact.queue_min_saved
  assert.ok(once > 0)
  for (let i = 0; i < 50; i++) {
    d.entities[HOT].wait_min = 22 - i * 0.3 // the queue keeps moving, the movers do not
    d.sim.clock += 0.5
    distill(d, moves, credited)
  }
  assert.equal(d.impact.queue_min_saved, once)
  assert.equal(d.impact.people_moved, 12)
})

test('each new arrival is credited once, at the gap when they arrive, less the walk, capped', () => {
  const d = draft({ [HOT]: 15, [QUIET]: 3 })
  const credited = {}
  const walk = walkMinutes(HOT, QUIET)
  distill(d, [{ quest_id: 'q1', from_entity: HOT, to_entity: QUIET, completed: 2 }], credited)
  assert.equal(d.impact.queue_min_saved, 2 * Math.max(0, 15 - 3 - walk))
  d.entities[HOT].wait_min = 60 // an absurd queue is capped per person
  distill(d, [{ quest_id: 'q1', from_entity: HOT, to_entity: QUIET, completed: 3 }], credited)
  assert.equal(d.impact.queue_min_saved, 2 * Math.max(0, 15 - 3 - walk) + Math.min(SAVED_CAP_MIN, 60 - 3 - walk))
})

test('a host that missed earlier arrivals credits only the new ones', () => {
  const d = draft({ [HOT]: 15, [QUIET]: 3 })
  d.impact = { people_moved: 10, queue_min_saved: 50 }
  distill(d, [{ quest_id: 'q1', from_entity: HOT, to_entity: QUIET, completed: 11 }], {})
  assert.equal(d.impact.people_moved, 11)
  assert.equal(d.impact.queue_min_saved, 50 + Math.max(0, 15 - 3 - walkMinutes(HOT, QUIET)))
})

test('in the mock night: holds still across host ticks while partner campaigns keep completing', () => {
  game.update((d) => {
    d.sim.running = true
    d.sim.held = false
    d.quests = [
      { quest_id: 'crowd', from_entity: HOT, to_entity: QUIET, status: 'closed_full', accepts: 14, completed: 12, declined: 0, created_at: 1, expires_at: 2, closed_at: 2, closed_reason: 'cap reached', cap: 14, campaign_id: null, title: '', body: '', risk_tier: 'low', window_min: 5 },
      { quest_id: 'brand', from_entity: HOT, to_entity: QUIET, status: 'approved', accepts: 0, completed: 0, declined: 0, created_at: 1, expires_at: Date.now() + 3_600_000, closed_at: null, closed_reason: null, cap: 999, campaign_id: 'c1', title: '', body: '', risk_tier: 'low', window_min: 5 },
    ]
  })
  sim.feedTick('t', 1)
  sim.hostTick('t')
  const first = game.getState().impact
  assert.equal(first.people_moved, 12)
  assert.equal(first.people_moved, impactCounts(game.getState().quests, game.getState().offers).moved, 'the card and the estimate count the same people')
  for (let i = 0; i < 40; i++) {
    game.update((d) => {
      // a partner campaign card completes every tick: not a crowd move
      d.offers.push({ offer_id: `o${i}`, quest_id: 'brand', band_id: `b${i}`, state: 'completed', shown_at: 1, expires_at: 2, completed_at: Date.now() })
      d.quests[1].completed += 1
    })
    sim.feedTick('t', 1)
    sim.hostTick('t')
  }
  const later = game.getState()
  assert.ok(later.sim.clock > game.START_CLOCK + 10, 'the festival clock moved on')
  assert.deepEqual(later.impact, first)
})

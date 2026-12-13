// Run: node --test scripts/questSpread.test.mjs
// The simulated crowd joins a small crowd quest over FILL_SPREAD_MIN festival minutes (src/engine/engine.ts), so an
// approved quest stays on the board while people walk over, and the quiet place fills as they arrive.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
globalThis.BroadcastChannel = undefined // Node's own would keep the process alive

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const engine = await vite.ssrLoadModule('/src/engine/engine.ts')
const game = await vite.ssrLoadModule('/src/mock/store.ts')
const sim = await vite.ssrLoadModule('/src/mock/simulation.ts')
const { SCENARIO } = await vite.ssrLoadModule('/src/lib/entities.ts')
const HOT = SCENARIO.hot_bar_entity
const QUIET = SCENARIO.quiet_entity

const quest = (over) => ({ quest_id: 'q', from_entity: 'some-bar', to_entity: QUIET, status: 'approved', accepts: 0, completed: 0, declined: 0, created_at: Date.now(), expires_at: Date.now() + 3_600_000, closed_at: null, closed_reason: null, cap: 17, campaign_id: null, title: '', body: '', risk_tier: 'low', window_min: 5, ...over })

test('a small quest from another bar fills over about 10 festival minutes, and people arrive along the way', () => {
  const d = { quests: [quest()] }
  const carries = {}
  const at = []
  for (let m = 0; m < 12; m++) {
    for (let i = 0; i < 4; i++) engine.followOtherQuests(d, 0.25, carries)
    at.push([d.quests[0].accepts, d.quests[0].completed])
  }
  assert.ok(at[0][0] <= 2, `after 1 festival minute only a few joined: ${at[0]}`)
  assert.ok(at[7][0] < 17, `still room after 8 festival minutes: ${at[7]}`)
  assert.equal(at[11][0], 17, 'full by 12 festival minutes')
  assert.ok(at[4][1] > 0, `arrivals start before it is full: ${at[4]}`)
  assert.ok(at[11][1] >= 14 && at[11][1] <= 17, `about 85% arrive: ${at[11]}`)
})

test('a hot-bar quest spreads the same way', () => {
  const d = structuredClone(game.initialState())
  d.quests = [quest({ from_entity: HOT })]
  const carry = { v: 0 }
  engine.advance(d, 0.25, carry)
  for (let i = 0; i < 3; i++) engine.advance(d, 0.25, carry)
  assert.ok(d.quests[0].accepts <= 2, `after 1 festival minute only a few joined: ${d.quests[0].accepts}`)
  for (let i = 0; i < 45; i++) engine.advance(d, 0.25, carry)
  assert.equal(d.quests[0].accepts, 17)
  assert.ok(d.quests[0].completed >= 14)
})

// the quiet place's fill wobbles a little with the clock: compare with the same night without the quest
function quietFillAfter(withQuest) {
  const d = structuredClone(game.initialState())
  d.quests = withQuest ? [quest({ from_entity: 'some-bar' })] : []
  const carry = { v: 0 }
  const carries = {}
  for (let i = 0; i < 48; i++) {
    engine.followOtherQuests(d, 0.25, carries)
    engine.advance(d, 0.25, carry)
  }
  return d.entities[QUIET].fill
}

test('a quest from another bar to the quiet place fills it as people arrive', () => {
  const rise = quietFillAfter(true) - quietFillAfter(false)
  assert.ok(rise > 0.012, `about 15 arrivals out of 900: ${rise}`)
})

test('a big quest (v1, cap 600) still fills at the full rate', () => {
  const d = { quests: [quest({ cap: 600 })] }
  const carries = {}
  for (let i = 0; i < 10; i++) engine.followOtherQuests(d, 0.1, carries)
  assert.equal(d.quests[0].accepts, engine.AGENTS_PER_SIM_MIN)
})

test('in the mock at presenter pace, an approved small quest stays active for at least 30 s of real time', () => {
  game.update((d) => {
    d.sim.running = true
    d.sim.held = false
    d.sim.pace = 0.5
    d.sim.speed = 1
    d.quests = [quest({ quest_id: 'live', from_entity: 'remix-bar' })]
  })
  let activeFor = 0
  for (let s = 0; s < 120; s++) {
    sim.feedTick('t', 1) // one real second
    sim.hostTick('t')
    const q = game.getState().quests.find((x) => x.quest_id === 'live')
    if (q.status !== 'approved') break
    activeFor = s + 1
  }
  const q = game.getState().quests.find((x) => x.quest_id === 'live')
  assert.ok(activeFor >= 30, `active for ${activeFor} s`)
  assert.equal(q.status, 'closed_full', 'and it still closes when the cap is reached')
  assert.ok(q.completed >= 14 && q.completed <= q.accepts)
})

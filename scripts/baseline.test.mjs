// Run: node --test scripts/baseline.test.mjs
// The /ops wait chart: the dashed "without quests (model)" line is never under the actual wait. Quests only take
// people out of the queue, so the card must not read as if they made it longer (before, during or after the peak).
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

test("the engine's no-quest line has the same floor as the actual wait", () => {
  const d = structuredClone(game.initialState())
  const carry = { v: 0 }
  for (let i = 0; i < 130; i++) {
    engine.advance(d, 0.5, carry)
    const p = d.history[d.history.length - 1]
    assert.ok(p.forecast_no_quest >= p.actual, `at ${p.clock}: model ${p.forecast_no_quest} under actual ${p.actual}`)
  }
})

test('in the mock night, with a quest moving people, every chart point has the model at or above the actual wait', () => {
  game.update((d) => {
    d.sim.running = true
    d.sim.held = false
    d.quests = [{ quest_id: 'crowd', from_entity: SCENARIO.hot_bar_entity, to_entity: SCENARIO.quiet_entity, status: 'approved', accepts: 0, completed: 0, declined: 0, created_at: Date.now(), expires_at: Date.now() + 3_600_000, closed_at: null, closed_reason: null, cap: 40, campaign_id: null, title: '', body: '', risk_tier: 'low', window_min: 5 }]
  })
  for (let i = 0; i < 400 && game.getState().sim.clock < game.START_CLOCK + engine.RUN_MIN; i++) {
    sim.feedTick('t', 1)
    sim.hostTick('t')
  }
  const d = game.getState()
  assert.ok(d.sim.clock >= game.START_CLOCK + engine.RUN_MIN - 0.01, 'the night ran to its end')
  assert.ok(d.history.length > 50)
  for (const p of d.history) assert.ok(p.forecast_no_quest >= p.actual, `at ${p.clock}: model ${p.forecast_no_quest} under actual ${p.actual}`)
})

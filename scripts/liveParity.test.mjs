// Run: node --test scripts/liveParity.test.mjs
// Live (Supabase) mode holds the mock's rules (TS side of supabase/migrations/0028_live_parity.sql, tested in
// supabase/tests/live_parity.test.sql): the planner's close, and the simulated crowd on quests from any bar.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { closer } = await vite.ssrLoadModule('/src/host/hostLoop.ts')
const { followOtherQuests } = await vite.ssrLoadModule('/src/engine/engine.ts')
const { SCENARIO } = await vite.ssrLoadModule('/src/lib/entities.ts')

function fakeRpc(missing = false) {
  const calls = []
  const rpc = async (fn, args) => {
    calls.push(fn)
    if (missing && fn === 'host_close_quest') throw Object.assign(new Error('Could not find the function public.host_close_quest(p_passcode, p_quest_id, p_reason) in the schema cache'), { code: 'not_found' })
    return args
  }
  return { rpc, calls }
}
const auth = () => ({ p_passcode: 'x' })

test("the planner's close is host_close_quest (closed_expired); other closes stay ops closes", async () => {
  const { rpc, calls } = fakeRpc()
  const close = closer(rpc, auth)
  await close({ quest_id: 'q1', reason: 'queue back to normal', status: 'closed_expired' })
  await close({ quest_id: 'q2', reason: 'ended by ops' })
  assert.deepEqual(calls, ['host_close_quest', 'ops_close_quest'])
})

test('before migration 0028 the host falls back to the ops close, and stops asking', async () => {
  const { rpc, calls } = fakeRpc(true)
  const close = closer(rpc, auth)
  await close({ quest_id: 'q1', reason: 'queue back to normal', status: 'closed_expired' })
  await close({ quest_id: 'q2', reason: 'better destination found', status: 'closed_expired' })
  assert.deepEqual(calls, ['host_close_quest', 'ops_close_quest', 'ops_close_quest'])
})

test('a real error is not swallowed', async () => {
  const rpc = async () => { throw Object.assign(new Error('Wrong passcode'), { code: 'auth' }) }
  await assert.rejects(closer(rpc, auth)({ quest_id: 'q', reason: 'r', status: 'closed_expired' }), /Wrong passcode/)
})

test('the simulated crowd follows approved crowd quests from the other bars, not partner quests or the hot bar', () => {
  const q = (id, over) => ({ quest_id: id, from_entity: 'some-bar', to_entity: 'x', status: 'approved', accepts: 0, completed: 0, cap: 600, campaign_id: null, ...over })
  const d = { quests: [q('other'), q('hot', { from_entity: SCENARIO.hot_bar_entity }), q('brand', { campaign_id: 'c' }), q('waiting', { status: 'proposed' })] }
  const carries = {}
  for (let i = 0; i < 10; i++) followOtherQuests(d, 0.1, carries) // one festival minute
  const [other, hot, brand, waiting] = d.quests
  assert.equal(other.accepts, 60)
  assert.ok(other.completed > 0 && other.completed <= other.accepts)
  assert.equal(hot.accepts, 0, 'advance() moves the hot bar crowd itself')
  assert.equal(brand.accepts, 0)
  assert.equal(waiting.accepts, 0)
})

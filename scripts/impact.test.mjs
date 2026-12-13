// Run: node --test scripts/impact.test.mjs
// The impact card names the places the crowd quests came from, not the scenario's bar.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { impactSources } = await vite.ssrLoadModule('/src/lib/impact.ts')

const q = (id, over) => ({ quest_id: id, from_entity: 'remix', to_entity: 'aryo', status: 'approved', accepts: 0, completed: 0, created_at: 1, campaign_id: null, ...over })

test('titled from the quests that went live, newest first, each place once', () => {
  assert.deepEqual(impactSources([
    q('a', { from_entity: 'remix', created_at: 1 }),
    q('b', { from_entity: 'cooler', status: 'closed_expired', accepts: 4, created_at: 2 }),
    q('c', { from_entity: 'remix', status: 'closed_full', completed: 3, created_at: 3 }),
  ]), ['remix', 'cooler'])
})

test('proposals nobody approved, and partner campaigns, do not count', () => {
  assert.deepEqual(impactSources([
    q('p', { status: 'proposed' }),
    q('x', { status: 'closed_by_ops', from_entity: 'beer' }),
    q('k', { campaign_id: 'kaf', from_entity: 'cartof' }),
  ]), [])
})

const { impactCounts, movedLabel } = await vite.ssrLoadModule('/src/lib/impact.ts')

test('people moved counts crowd quests only: partner campaigns never, and nothing before a crowd quest', () => {
  const kaf = q('kaf', { campaign_id: 'kaf', completed: 8, accepts: 12 })
  const proposed = q('p', { status: 'proposed' })
  assert.deepEqual(impactCounts([kaf, proposed], [{ quest_id: 'kaf', state: 'completed' }]), { live: false, moved: 0, withApp: 0, simulated: 0 })
})

test('a crowd quest: app arrivals from completed offers, the rest is the simulated crowd', () => {
  const crowd = q('c', { completed: 9, accepts: 19 })
  const kaf = q('kaf', { campaign_id: 'kaf', completed: 12 })
  const offers = [{ quest_id: 'c', state: 'completed' }, { quest_id: 'c', state: 'accepted' }, { quest_id: 'kaf', state: 'completed' }]
  assert.deepEqual(impactCounts([crowd, kaf], offers), { live: true, moved: 9, withApp: 1, simulated: 8 })
})

test('"1 person moved", plural otherwise', () => {
  assert.equal(movedLabel(1), 'Person moved')
  assert.equal(movedLabel(0), 'People moved')
  assert.equal(movedLabel(21), 'People moved')
})

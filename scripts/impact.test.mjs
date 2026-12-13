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

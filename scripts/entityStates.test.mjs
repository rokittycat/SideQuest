// Run: node --test scripts/entityStates.test.mjs
// A database or saved mock state older than the app knows fewer places. No screen may crash on that.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
globalThis.BroadcastChannel = undefined

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { ENTITIES, entityId } = await vite.ssrLoadModule('/src/lib/entities.ts')
const { withAllEntities } = await vite.ssrLoadModule('/src/lib/entityStates.ts')

const old = { [entityId('center-stage')]: { entity_id: entityId('center-stage'), fill: 0.92, wait_min: 1, flag: 'none' } }

test('every place the app knows gets numbers, and the gap is reported', () => {
  const r = withAllEntities(old)
  assert.equal(r.outdated, true)
  assert.equal(r.entities[entityId('center-stage')].fill, 0.92, 'real numbers are kept')
  for (const z of ENTITIES) assert.equal(typeof r.entities[z.id].wait_min, 'number', z.id)
  assert.equal(withAllEntities(r.entities).outdated, false)
})

test('the mock survives state saved before the places were added', async () => {
  store.set('questline:state:v6', JSON.stringify({ entities: old, quests: [], offers: [], bands: {} }))
  const { getState } = await vite.ssrLoadModule('/src/mock/store.ts')
  for (const z of ENTITIES) assert.ok(getState().entities[z.id], z.id)
})

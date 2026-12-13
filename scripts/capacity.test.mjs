// Run: node --test scripts/capacity.test.mjs
// Screens say "over capacity" from occupancy and capacity, never the engine's clamped 100%.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { fillText, isOverCapacity } = await vite.ssrLoadModule('/src/lib/capacity.ts')

test('170 people where 120 fit is over capacity, with the real numbers', () => {
  assert.equal(fillText(170, 120), 'over capacity: 170 of 120 (142%)')
  assert.equal(isOverCapacity(170, 120), true)
})

test('within capacity it is a plain share', () => {
  assert.equal(fillText(60, 120), '50% full')
  assert.equal(fillText(120, 120), '100% full')
  assert.equal(isOverCapacity(120, 120), false)
  assert.equal(fillText(5, 0), '')
})

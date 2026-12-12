// Run: node --test scripts/idleFill.test.mjs
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

globalThis.BroadcastChannel = undefined // an open channel would keep the test process alive

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { initialState } = await vite.ssrLoadModule('/src/mock/store.ts')
const { entityId } = await vite.ssrLoadModule('/src/lib/entities.ts')
const { advance } = await vite.ssrLoadModule('/src/engine/engine.ts')

test('the arena starts and stays about 5% full outside a show', () => {
  const d = initialState()
  assert.equal(d.entities[entityId('nibiru-arena')].fill, 0.05)
  const carry = { v: 0 }
  for (let i = 0; i < 300; i++) {
    advance(d, 0.1, carry) // 30 simulated minutes, past the headliner
    const fill = d.entities[entityId('nibiru-arena')].fill
    assert.ok(fill > 0.035 && fill < 0.065, `fill ${fill} at step ${i}`)
  }
})

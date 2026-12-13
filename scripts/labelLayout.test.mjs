// Run: node --test scripts/labelLayout.test.mjs
// Map labels stay inside the frame, and a lower-priority label moves or loses its second line instead of covering another.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { layoutLabels } = await vite.ssrLoadModule('/src/components/labelLayout.ts')
const view = { x: 0, y: 0, width: 400, height: 300 }
const L = (id, x, y, side, priority = 0, title = 'Beer Garden', metric = '~9 min') => ({ id, x, y, r: 11, side, title, metric, priority })

test('a label that would be cut at the left edge moves to the other side', () => {
  const out = layoutLabels([L('bg', 20, 100, 'left')], view)
  assert.equal(out.bg.anchor, 'start')
  assert.ok(out.bg.x > 20)
  assert.equal(out.bg.showMetric, true)
})

test('two labels that would collide: the higher priority keeps its place, the other moves or drops its second line', () => {
  const out = layoutLabels([
    L('aryo', 200, 150, 'right', 0.2, 'Aryo Gaming', '22% full'),
    L('ursus', 200, 165, 'right', 3, 'Ursus Beer Station', '~11 min'),
  ], view)
  assert.deepEqual([out.ursus.anchor, out.ursus.showMetric], ['start', true], 'the flagged bar keeps its side and both lines')
  const moved = out.aryo.anchor !== 'start' || out.aryo.y !== 149 || !out.aryo.showMetric
  assert.ok(moved, JSON.stringify(out.aryo))
})

test('a label with room keeps its preferred side and both lines', () => {
  const out = layoutLabels([L('fool', 200, 150, 'below')], view)
  assert.deepEqual(out.fool, { x: 200, y: 173, anchor: 'middle', showMetric: true })
})

// Run: node --test scripts/mapFrame.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import zones from '../src/data/zones.json' with { type: 'json' }
import { frameAround, rotatePoint, TAP_ROTATION } from '../src/lib/mapFrame.ts'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

test('rotatePoint turns clockwise on screen, like SVG rotate()', () => {
  const p = rotatePoint({ x: 1, y: 0 }, 90)
  close(p.x, 0)
  close(p.y, 1)
})

test('frameAround adds padding on each side', () => {
  const f = frameAround([{ x: 0, y: 0 }, { x: 10, y: 20 }], { top: 1, right: 2, bottom: 3, left: 4 })
  assert.deepEqual(f, { x: -4, y: -1, width: 16, height: 24 })
})

test('/tap view: main stage on top, taller than wide', () => {
  // game places only: a brand may sit beyond the stage
  const pts = zones.zones.filter((z) => z.kind !== 'stand').map((z) => ({ id: z.id, ...rotatePoint(z, TAP_ROTATION) }))
  const top = pts.reduce((a, b) => (b.y < a.y ? b : a))
  assert.equal(top.id, 'center-stage')
  const f = frameAround(pts, { top: 0, right: 0, bottom: 0, left: 0 })
  assert.ok(f.height / f.width > 1.5, `${f.width} x ${f.height}`)
})

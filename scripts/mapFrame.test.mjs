// Run: node --test scripts/mapFrame.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import entities from '../src/data/entities.json' with { type: 'json' }
import { frameAround, pickEntity, rotatePoint, TAP_ROTATION } from '../src/lib/mapFrame.ts'

const entityId = (publicId) => entities.entities.find((e) => e.public_id === publicId).id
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
  const pts = entities.entities.filter((z) => z.kind !== 'stand').map((z) => ({ id: z.id, ...rotatePoint(z, TAP_ROTATION) }))
  const top = pts.reduce((a, b) => (b.y < a.y ? b : a))
  assert.equal(top.id, entityId('center-stage'))
  const f = frameAround(pts, { top: 0, right: 0, bottom: 0, left: 0 })
  assert.ok(f.height / f.width > 1.5, `${f.width} x ${f.height}`)
})

test('a tap on a game place is not taken by a brand dot beside it', () => {
  const entities = [{ id: 'bar', kind: 'bar', x: 0, y: 0 }, { id: 'brand', kind: 'stand', x: 13, y: 0 }]
  assert.equal(pickEntity({ x: 9, y: 0 }, entities), 'bar', 'inside the bar dot, though the brand is closer')
  assert.equal(pickEntity({ x: 20, y: 0 }, entities), 'brand')
})

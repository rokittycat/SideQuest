// Run: node --test scripts/phones.test.mjs
// Phone telemetry on the ops map: shared positions placed with the site projection, and the simulated
// phones taken from the same simulated people the heatmap draws.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { toMapPoint, simDots, simPhones, SIM_PHONES_MAX } = await vite.ssrLoadModule('/src/lib/phones.ts')
const { ENTITIES, entityId } = await vite.ssrLoadModule('/src/lib/entities.ts')

const stateWith = (fill) => ({ entities: Object.fromEntries(ENTITIES.map((z) => [z.id, { fill }])) })

test('a shared position lands where the place is on the map', () => {
  const ursus = ENTITIES.find((z) => z.id === entityId('ursus-beer-station'))
  const p = toMapPoint(ursus.lat, ursus.lng)
  assert.ok(Math.hypot(p.x - ursus.x, p.y - ursus.y) < 1, `${JSON.stringify(p)} vs ${ursus.x},${ursus.y}`)
})

test('the heatmap dots are where they always were (16 per full place, seeded around it)', () => {
  const rand = (seed) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x) }
  const dots = simDots(ENTITIES, stateWith(0.5))
  const z = ENTITIES[3], zi = 3
  const mine = dots.filter((d) => d.entity_id === z.id)
  assert.equal(mine.length, 8)
  const ang = rand(zi * 100 + 2) * Math.PI * 2, rad = 14 + rand(zi * 100 + 2 + 50) * 16
  assert.ok(Math.abs(mine[2].x - (z.x + Math.cos(ang) * rad)) < 1e-9 && Math.abs(mine[2].y - (z.y + Math.sin(ang) * rad)) < 1e-9)
})

test('simulated phones are some of those same dots, more where it is fuller, capped', () => {
  const dots = simDots(ENTITIES, stateWith(0.5))
  const phones = simPhones(ENTITIES, stateWith(0.5))
  assert.ok(phones.length > 0 && phones.length < dots.length)
  assert.ok(phones.every((p) => dots.some((d) => d.x === p.x && d.y === p.y)), 'every phone sits on a heatmap dot')
  assert.equal(simPhones(ENTITIES, stateWith(0)).length, 0)
  assert.ok(simPhones(ENTITIES, stateWith(1)).length > phones.length)
  assert.ok(simPhones(ENTITIES, stateWith(1)).length <= SIM_PHONES_MAX)
})

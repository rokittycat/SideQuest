// Run: node --test scripts/demoData.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'))
const BRANDS = 'treevi-bao-house burgr-factory cartofisserie-2 lidl-2 girl-code noriel enterprise scena-2 hama padel-court-2 nuba-2 sound-waves kaf buzz-over bt'.split(' ')

test('the demo set is the 11 game places plus 15 brands, copied unchanged', () => {
  const demo = read('demo-data/entities.json')
  const raw = new Map(read('nibiru-data/entities.json').map((e) => [e.public_id, e]))
  assert.equal(demo.length, 26)
  for (const e of demo) assert.deepEqual(e, raw.get(e.public_id), e.public_id)
  assert.ok(demo.every((e) => !e.is_dummy))
  const zones = read('demo-data/zones.json').zones
  assert.equal(zones.length, 26)
  assert.deepEqual(zones.filter((z) => z.kind === 'stand').map((z) => z.id).sort(), [...BRANDS].sort())
})

test('only the demo weekend events, with the headliner', () => {
  const events = read('demo-data/events.json')
  assert.equal(events.length, 8)
  assert.ok(events.every((e) => /^2026-09-0[45]/.test(e.start)))
  assert.ok(events.some((e) => e.id === 298))
})

test('every brand gets crowded and has room at some point', () => {
  for (const z of read('demo-data/zones.json').zones.filter((x) => x.kind === 'stand')) {
    assert.ok(z.wave.base + z.wave.amp >= 0.85, z.id)
    assert.ok(z.wave.base - z.wave.amp < 0.55, z.id)
    assert.equal(z.idle_fill, z.wave.base, z.id)
    assert.ok(z.capacity > 0 && z.wave.period_min >= 8, z.id)
  }
})

test('the partners are the 15 brands', () => {
  const partners = read('src/data/partners.json')
  assert.deepEqual(partners.flatMap((p) => p.stands.map((s) => s.id)).sort(), [...BRANDS].sort())
})

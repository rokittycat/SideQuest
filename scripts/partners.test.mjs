// Run: node --test scripts/partners.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import partners from '../src/data/partners.json' with { type: 'json' }

test('every real entity is a partner, one entry per name', () => {
  assert.equal(partners.length, 158)
  assert.equal(new Set(partners.map((p) => p.name)).size, 158)
  assert.equal(partners.reduce((n, p) => n + p.stands.length, 0), 175)
  for (const name of ['Ursus Beer Station', 'Jagermeister', 'Aryo Gaming / No Name Lounge']) assert.ok(partners.some((p) => p.name === name), name)
  for (const s of partners.flatMap((p) => p.stands)) assert.ok(s.id && s.label && Number.isFinite(s.x) && Number.isFinite(s.y), s.id)
})

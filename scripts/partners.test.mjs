// Run: node --test scripts/partners.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasAlcohol } from '../src/lib/partnerRules.ts'
import { PARTNERS } from '../src/lib/partners.ts'

test('every listed partner can submit a campaign', () => {
  assert.ok(PARTNERS.length > 5)
  assert.equal(new Set(PARTNERS).size, PARTNERS.length)
  const copy = { en: { title: 'Hello', body: 'Come by.' }, ro: { title: 'Salut', body: 'Treci pe la noi.' } }
  for (const partner_name of PARTNERS) {
    assert.ok(partner_name.length <= 60, partner_name)
    assert.ok(!hasAlcohol({ partner_name, copy }), partner_name)
  }
})

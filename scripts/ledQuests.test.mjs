// Run: node --test scripts/ledQuests.test.mjs
// The LED wall never shows a quest that promotes alcohol, and shows how many spots a crowd quest has left.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { ledQuests, spotsLeft, questReward, questWalk } = await vite.ssrLoadModule('/src/lib/ledQuests.ts')
const { entityId } = await vite.ssrLoadModule('/src/lib/entities.ts')

const quest = (id, over) => ({
  quest_id: id, from_entity: entityId('ursus-beer-station'), to_entity: entityId('aryo-gaming'), title: '', body: '', window_min: 5,
  cap: 40, accepts: 12, completed: 0, declined: 0, status: 'approved', risk_tier: 'medium', created_at: 0, expires_at: 1e15,
  closed_at: null, closed_reason: null, ...over,
})

test('a quest to an alcohol place, or marked alcohol, never goes on the wall', () => {
  const toBar = quest('bar', { to_entity: entityId('ursus-remix') })
  const marked = quest('marked', { campaign_id: 'c', partner: { name: 'X', demo: true, reward: 'sample', alcohol: true, disclaimer: { en: '', ro: '' } } })
  const fine = quest('fine')
  assert.deepEqual(ledQuests([toBar, marked, fine], 0).map((q) => q.quest_id), ['fine'])
  assert.deepEqual(ledQuests([toBar], 0), [])
})

test('spots left counts down for crowd quests; a partner quest has no cap on it', () => {
  assert.equal(spotsLeft(quest('a')), 28)
  assert.equal(spotsLeft(quest('b', { accepts: 50 })), 0)
  assert.equal(spotsLeft(quest('c', { campaign_id: 'k' })), null)
})

test('the reward and walk come from the approved quest record, the same on the LED and the ops card', () => {
  const partner = { demo: true, name: 'Hype Play', reward: 'sample', item: { en: 'a free play-zone token', ro: 'un jeton' }, disclaimer: { en: '', ro: '' } }
  const q = quest('qr', { partner, walk_min: 6 })
  assert.equal(questReward(q), 'Free play-zone token')
  assert.equal(questWalk(q, 4), 6, 'the quest says 6 min: no screen recomputes 4')
  assert.equal(questReward(quest('qg', { partner: { ...partner, item: undefined } })), 'Free sample', 'older quests: the generic label')
  assert.equal(questReward(quest('qn', { partner: null })), null)
  assert.equal(questWalk(quest('qw', {}), 3.6), 4, 'without walk_min: the fallback, rounded')
})

test('English screens name Roata Panoramică "Ferris wheel"; other places keep their own name', async () => {
  const { displayName, entityName } = await vite.ssrLoadModule('/src/lib/entities.ts')
  assert.equal(displayName(entityId('ferris-wheel')), 'Ferris wheel')
  assert.equal(entityName(entityId('ferris-wheel')), 'Roata Panoramică')
  assert.equal(displayName(entityId('aryo-gaming')), entityName(entityId('aryo-gaming')))
})

// Run: node --test scripts/impact.test.mjs
// The impact card names the places the crowd quests came from, not the scenario's bar.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, entries: [] },
})
after(() => vite.close())
const { impactSources, funderResults } = await vite.ssrLoadModule('/src/lib/impact.ts')
const { FUNDERS } = await vite.ssrLoadModule('/src/lib/partners.ts')

const q = (id, over) => ({ quest_id: id, from_entity: 'remix', to_entity: 'aryo', status: 'approved', accepts: 0, completed: 0, created_at: 1, campaign_id: null, ...over })

test('titled from the quests that went live, newest first, each place once', () => {
  assert.deepEqual(impactSources([
    q('a', { from_entity: 'remix', created_at: 1 }),
    q('b', { from_entity: 'cooler', status: 'closed_expired', accepts: 4, created_at: 2 }),
    q('c', { from_entity: 'remix', status: 'closed_full', completed: 3, created_at: 3 }),
  ]), ['remix', 'cooler'])
})

test('proposals nobody approved, and partner campaigns, do not count', () => {
  assert.deepEqual(impactSources([
    q('p', { status: 'proposed' }),
    q('x', { status: 'closed_by_ops', from_entity: 'beer' }),
    q('k', { campaign_id: 'kaf', from_entity: 'cartof' }),
  ]), [])
})

const { impactCounts, movedLabel } = await vite.ssrLoadModule('/src/lib/impact.ts')

test('people moved counts crowd quests only: partner campaigns never, and nothing before a crowd quest', () => {
  const kaf = q('kaf', { campaign_id: 'kaf', completed: 8, accepts: 12 })
  const proposed = q('p', { status: 'proposed' })
  assert.deepEqual(impactCounts([kaf, proposed], [{ quest_id: 'kaf', state: 'completed' }]), { live: false, moved: 0, withApp: 0, simulated: 0 })
})

test('a crowd quest: app arrivals from completed offers, the rest is the simulated crowd', () => {
  const crowd = q('c', { completed: 9, accepts: 19 })
  const kaf = q('kaf', { campaign_id: 'kaf', completed: 12 })
  const offers = [{ quest_id: 'c', state: 'completed' }, { quest_id: 'c', state: 'accepted' }, { quest_id: 'kaf', state: 'completed' }]
  assert.deepEqual(impactCounts([crowd, kaf], offers), { live: true, moved: 9, withApp: 1, simulated: 8 })
})

test('"1 person moved", plural otherwise', () => {
  assert.equal(movedLabel(1), 'Person moved')
  assert.equal(movedLabel(0), 'People moved')
  assert.equal(movedLabel(21), 'People moved')
})

test('an activation partner sees its crowd quests: moved as on the impact card, items given on arrival, and their cost', () => {
  const item = { name: 'Aryo Gaming', reward: 'sample', item: { en: 'a free 15-minute gaming session', ro: '' } }
  const quests = [
    q('a', { completed: 13, accepts: 14, reward_lei: 10, partner: item }),
    q('b', { to_entity: 'hype', completed: 5, accepts: 5, reward_lei: 8 }), // another partner's place
    q('c', { campaign_id: 'k', completed: 40 }), // a partner campaign, not a crowd quest
    q('d', { status: 'proposed' }), // never went out
  ]
  const offers = [{ quest_id: 'a', state: 'completed' }, { quest_id: 'a', state: 'shown' }]
  const r = funderResults('aryo', quests, offers)
  assert.equal(r.quests, 1)
  assert.equal(r.moved, 13)
  assert.equal(r.withApp, 1)
  assert.equal(r.rewards, 13)
  assert.equal(r.cost_lei, 130)
  assert.equal(r.rows[0].item, 'a free 15-minute gaming session')
  // with one crowd quest tonight, the numbers are the /ops impact card's
  const ops = impactCounts(quests.filter((x) => x.quest_id === 'a'), offers)
  assert.equal(r.moved, ops.moved)
  assert.equal(r.withApp, ops.withApp)
  // a quest without the partner's item moves people but gives nothing and costs nothing
  assert.deepEqual([funderResults('hype', quests, offers).rewards, funderResults('hype', quests, offers).cost_lei], [0, 0])
  assert.deepEqual(FUNDERS.map((f) => f.name), ['Aryo Gaming', 'Hype Play', 'Energy Games Roller Rink'])
})

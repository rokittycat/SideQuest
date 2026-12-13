// Run: node --test scripts/demoNight.test.mjs
// The demo director (src/mock/director.ts): two "tabs" (two module graphs, loaded by two Vite
// servers) share localStorage, a BroadcastChannel bus and navigator.locks, as two browser tabs do.
// Only the director writes; the other tab's calls run there. Also the night's clean restart.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

// BroadcastChannel: delivers a copy to every other open channel of the same name, asynchronously.
const bus = new Map()
globalThis.BroadcastChannel = class {
  constructor(name) {
    this.name = name
    this.listeners = new Set()
    if (!bus.has(name)) bus.set(name, new Set())
    bus.get(name).add(this)
  }
  addEventListener(_type, fn) {
    this.listeners.add(fn)
  }
  postMessage(data) {
    for (const ch of bus.get(this.name)) {
      if (ch === this) continue
      const copy = structuredClone(data)
      setTimeout(() => ch.listeners.forEach((fn) => fn({ data: copy })), 1)
    }
  }
  close() {
    bus.get(this.name).delete(this)
  }
}

// navigator.locks: one holder per name and a queue; crash() is a closed tab handing the lock on.
const locks = new Map()
const fakeLocks = {
  request(name, opts, cb) {
    if (typeof opts === 'function') [cb, opts] = [opts, {}]
    const q = locks.get(name) ?? locks.set(name, { held: false, queue: [] }).get(name)
    if (opts.ifAvailable && q.held) return Promise.resolve(cb(null))
    return new Promise((resolve) => {
      const grant = () => {
        q.held = true
        resolve(cb({ name }))
      }
      if (!q.held) grant()
      else q.queue.push(grant)
    })
  },
  crash(name) {
    const q = locks.get(name)
    q.held = false
    q.queue.shift()?.()
  },
}
Object.defineProperty(globalThis, 'navigator', { value: { locks: fakeLocks }, configurable: true })

const servers = []
async function tab() {
  const vite = await createServer({
    configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, entries: [] },
  })
  servers.push(vite)
  const load = (m) => vite.ssrLoadModule(m)
  return {
    director: await load('/src/mock/director.ts'),
    backend: (await load('/src/backend/mock.ts')).mockBackend,
    partner: (await load('/src/mock/partner.ts')).mockPartner,
    sim: await load('/src/mock/simulation.ts'),
    night: await load('/src/mock/night.ts'),
    store: await load('/src/mock/store.ts'),
    entities: await load('/src/lib/entities.ts'),
    engine: await load('/src/engine/engine.ts'),
  }
}
after(async () => {
  for (const ch of [...bus.values()].flatMap((s) => [...s])) ch.close()
  await Promise.all(servers.map((s) => s.close()))
})

const settle = () => new Promise((r) => setTimeout(r, 20))
const read = () => JSON.parse(store.get('questline:state:v6'))
const A = await tab()
const B = await tab()

test('the first tab to join leads; the next waits in line', async () => {
  A.director.joinDirector()
  await settle()
  B.director.joinDirector()
  await settle()
  assert.equal(A.director.getRole(), 'leader')
  assert.equal(B.director.getRole(), 'follower')
})

test("a follower's commands run on the director, so nothing it sends is lost", async () => {
  await B.backend.resetState()
  await B.backend.setRunning(true)
  assert.equal(read().sim.running, true)
  // the director keeps writing (its host tick) while the follower sends: both survive
  const hot = A.entities.entityId('ursus-beer-station')
  const replies = []
  for (let i = 0; i < 5; i++) {
    A.sim.hostTick('director')
    replies.push(await B.backend.tap({ event_id: `e${i}`, band_id: `band-${i}`, entity_id: hot, type: 'totem', ts: Date.now(), source: 'phone' }))
  }
  assert.ok(replies.every((r) => r.result === 'ok' || r.result === 'quest'), JSON.stringify(replies))
  assert.equal(read().tap_log.length, 5)
  assert.equal(read().sim.running, true)
  // partner calls too, including errors
  const profile = await B.partner.saveProfile('band-0', {
    age_band: '18+', interests: [], language: 'en', switches: { personalised_quests: false, location: false, partner_offers: true },
  })
  assert.equal(profile.band_id, 'band-0')
  await assert.rejects(B.partner.saveProfile('band-1', { age_band: 'nope', interests: [], language: 'en', switches: {} }))
})

test('pace, hold and status are commands; hold freezes the clock', async () => {
  await B.backend.demo.setPace(0.5)
  await B.backend.demo.setHold(true)
  const before = read().sim.clock
  A.sim.feedTick('director', 10)
  assert.equal(read().sim.clock, before)
  await B.backend.demo.setHold(false)
  A.sim.claimNight('director')
  A.sim.feedTick('director', 2) // 2 s at 1x speed and 0.5 pace: 0.5 festival minutes
  assert.ok(Math.abs(read().sim.clock - before - 2 * A.engine.SIM_MIN_PER_SEC * 0.5) < 1e-9)
  const s = await B.backend.demo.status()
  assert.equal(s.pace, 0.5)
  assert.equal(s.running, true)
  await assert.rejects(B.backend.demo.setPace(3))
})

test('a retry with the same id is answered from memory, not run twice (a slow director)', async () => {
  let runs = 0
  A.director.command('test.count', () => ++runs)
  const ch = new BroadcastChannel(A.director.RPC_CHANNEL)
  const replies = []
  ch.addEventListener('message', (e) => e.data.kind === 'res' && replies.push(e.data))
  const replied = async (n) => {
    for (let i = 0; i < 200 && replies.length < n; i++) await settle()
  }
  ch.postMessage({ kind: 'req', id: 'same-id', name: 'test.count', args: [] })
  ch.postMessage({ kind: 'req', id: 'same-id', name: 'test.count', args: [] })
  await replied(2)
  ch.postMessage({ kind: 'req', id: 'same-id', name: 'test.count', args: [] })
  await replied(3)
  ch.close()
  assert.equal(runs, 1)
  assert.deepEqual(replies.map((r) => [r.id, r.ok, r.value]), [['same-id', true, 1], ['same-id', true, 1], ['same-id', true, 1]])
})

test('when the director closes, the next tab takes over and runs commands itself', async () => {
  fakeLocks.crash('questline-director-v1')
  await settle()
  assert.equal(B.director.getRole(), 'leader')
  await B.backend.setRunning(false)
  assert.equal(read().sim.running, false)
})

test('a restarted night keeps profiles and earned rewards, and nothing else', async () => {
  const s = B.store
  s.resetState()
  B.sim.setRunning(true)
  B.sim.claimNight('director')
  // a real fan's completed partner quest, a demo fan's, and an open crowd quest
  const now = Date.now()
  s.update((d) => {
    const q = (id, extra) => ({
      quest_id: id, from_entity: 'a', to_entity: 'b', title: '', body: '', window_min: 5, cap: 10, accepts: 1, completed: 1, declined: 0,
      status: 'approved', risk_tier: 'low', created_at: now, expires_at: now + 1e6, closed_at: null, closed_reason: null, ...extra,
    })
    d.quests.push(q('mine', { campaign_id: 'c1' }), q('demo', { campaign_id: 'c1' }), q('crowd', {}))
    const o = (id, quest_id, band_id) => ({
      offer_id: id, quest_id, band_id, state: 'completed', shown_at: now, accepted_at: now, completed_at: now, deadline_at: now, expires_at: now,
    })
    d.offers.push(o('o1', 'mine', 'my-band'), o('o2', 'demo', '4b4276a8-14dd-441f-8db4-835a32d7e37f'))
    d.bands['my-band'] = { band_id: 'my-band', hype_level: 0, last_interrupt_at: now, last_tap: { entity_id: 'a', at: now } }
    d.tap_log.push({ event_id: 'old', band_id: 'my-band', at: now, reply: { result: 'ok', tap_id: 't', entity: { entity_id: 'a', wait_min: 1 } } })
    d.sim.clock = s.START_CLOCK + B.engine.RUN_MIN
  })
  B.sim.restartNight()
  const d = read()
  assert.equal(d.sim.clock, s.START_CLOCK)
  assert.equal(d.sim.night, 2)
  assert.equal(d.sim.running, true)
  assert.deepEqual(d.offers.map((o) => o.offer_id), ['o1'])
  assert.deepEqual(d.quests.map((q) => q.quest_id), ['mine'])
  assert.equal(d.quests[0].status, 'closed_expired')
  assert.equal(d.bands['my-band'].last_interrupt_at, null)
  assert.equal(d.history.length, 0)
  assert.deepEqual(d.impact, { people_moved: 0, queue_min_saved: 0 })
  assert.equal(d.tap_log.length, 1, 'the tap log stays, so an old replay is still recognised')
})

test('storage cleared while the demo runs, or a reset: a clean night that runs, with no stale feed', async () => {
  store.delete('questline:state:v6')
  store.delete('questline:partner:v4')
  assert.equal(B.night.startIfNoState(), true)
  let d = read()
  assert.equal(d.sim.running, true)
  assert.equal(d.sim.clock, B.store.START_CLOCK)
  assert.deepEqual(d.feed?.taps ?? {}, {})
  assert.equal(d.feed?.tab_id ?? 'director', 'director', 'the feed belongs to the director, so it moves the night on')
  assert.equal(B.night.startIfNoState(), false, 'with saved state it does nothing')
  B.sim.feedTick('director', 4)
  assert.ok(read().sim.clock > B.store.START_CLOCK, 'and the night moves')
  // the same through the command a static page sends
  await B.backend.setRunning(false)
  await B.backend.demo.reset()
  d = read()
  assert.equal(d.sim.running, true)
  assert.equal(d.sim.clock, B.store.START_CLOCK)
  assert.equal(d.quests.length, 0)
})

test('a night a presenter drives stops on its last minute (Night over, held); Skip never crosses into the next night', async () => {
  const s = B.store
  await B.backend.demo.reset() // a presenter's Reset: this night is driven
  B.sim.claimNight('director')
  const end = s.getState().sim.clock + B.engine.RUN_MIN
  s.update((d) => {
    d.sim.clock = end
  })
  const night = s.getState().sim.night
  await B.night.tickNow()
  await B.night.tickNow()
  const after = s.getState().sim
  assert.equal(after.held, true, 'held at the end')
  assert.equal(after.night, night, 'no new night by itself')
  assert.ok(Math.abs(after.clock - end) < 1e-9, 'the clock stays on the last minute')
  assert.equal(B.night.status().over, true)
  await B.backend.demo.skip()
  assert.equal(B.night.status().skipping, false, 'Skip at the end of the night does nothing')
  assert.equal(s.getState().sim.night, night)
  // Restart is explicit
  await B.backend.demo.restartNight()
  assert.equal(s.getState().sim.night, night + 1)
  assert.equal(s.getState().sim.held, false)
})

test('an ops approval marks the night as driven; a night nobody drives is not', async () => {
  const s = B.store
  B.night.freshNight() // a first visit: nobody drives
  assert.ok(!s.getState().sim.driven)
  s.update((d) => {
    d.quests.push({ quest_id: 'qd', from_entity: B.entities.entityId('ursus-beer-station'), to_entity: B.entities.entityId('aryo-gaming'),
      title: '', body: '', copy: {}, window_min: 5, cap: 10, accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
      created_at: Date.now(), expires_at: Date.now() + 60_000, closed_at: null, closed_reason: null })
  })
  await B.backend.opsApprove('qd')
  assert.equal(s.getState().sim.driven, true)
})

test('a burst of director writes costs a follower one read and one render, and it ends on the last write', async () => {
  // B leads now; A's store is a follower's
  let renders = 0
  const stop = A.store.subscribe(() => renders++)
  for (let i = 0; i < 20; i++) B.store.update((d) => { d.sim.clock = 1400 + i })
  await new Promise((r) => setTimeout(r, 700))
  stop()
  assert.ok(renders >= 1 && renders <= 2, `renders: ${renders}`)
  assert.equal(A.store.getState().sim.clock, 1419)
})

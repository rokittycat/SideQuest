// Run: node --test scripts/overwatch.test.mjs
// Overwatch: the snapshot, the actions, the checks on the model's reply and the fallbacks.
// Loaded through Vite, like the mock (app modules import without extensions).
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}
globalThis.BroadcastChannel = undefined

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const load = (m) => vite.ssrLoadModule(m)
const { initialState } = await load('/src/mock/store.ts')
const { entityId, SCENARIO } = await load('/src/lib/entities.ts')
const { buildSnapshot, RULES, findHolding, engineOf } = await load('/src/overwatch/snapshot.ts')
// The wait-ahead figure is a trend under the v1 rule and a forecast peak under the v2 planner. Overwatch reads
// the engine from the night (engineOf): the test night has no planner hold fields, so it reads as v1.
const ENGINE = 'v1'
const AHEAD_SHORT = 'on the 10 minute trend'
const AT_APPROVAL = 'The trend at approval said'
const { buildActions, expectQuest } = await load('/src/overwatch/actions.ts')
const { checkBriefing, checkAnswer, getBriefing, ask, templateBriefing, unsupportedNumbers, plantedReply, pendingOf, briefingBadge, approvalLine, ofThisNight, chooseBriefing, UPDATING_MAX_MS } = await load('/src/overwatch/briefing.ts')
const { addEntry, measure, readLog, settle } = await load('/src/overwatch/log.ts')
const { RUN_MIN } = await load('/src/engine/engine.ts')
const { footprint, plan, draftCopy, briefFor, checkAdvice, advise } = await load('/src/overwatch/partnerPlan.ts')
const { validateBrief } = await load('/src/lib/partnerRules.ts')
const { PARTNERS } = await load('/src/lib/partners.ts')

const HOT = SCENARIO.hot_bar_entity
const QUIET = SCENARIO.quiet_entity
const BAND = '4b4276a8-14dd-441f-8db4-835a32d7e37f'

/** The demo night at 22:20 with Ursus forecast at 21 min and a quest from it waiting for approval. */
function busyNight() {
  const d = initialState()
  d.sim.clock = SCENARIO.start_clock + 20
  d.sim.running = true
  Object.assign(d.entities[HOT], { wait_min: 7, forecast_wait_10: 21, flag: 'bottleneck', confidence: 0.7, queue_len: 56, fill: 0.32, occupancy: 80 })
  d.bands[BAND] = { band_id: BAND, hype_level: 1, last_interrupt_at: null, last_tap: { entity_id: HOT, at: Date.now() } }
  d.quests.push({
    quest_id: 'q-1', from_entity: HOT, to_entity: QUIET, title: 't', body: 'b', copy: {}, window_min: 5, cap: 600,
    accepts: 0, completed: 0, declined: 0, status: 'proposed', risk_tier: 'medium',
    expires_at: Date.now() + 120_000, created_at: Date.now(), closed_at: null, closed_reason: null,
  })
  d.offers.push({ offer_id: 'o-1', quest_id: 'q-1', band_id: BAND, state: 'shown', shown_at: 0, accepted_at: null, completed_at: null, deadline_at: null, expires_at: 0 })
  return d
}

const pending = {
  campaign_id: 'c-1', partner_id: 'p', partner_name: 'KAF', stand_id: entityId('kaf'), type: 'sample', reward: 'sample', cap: 200,
  interests: [], language: 'any', status: 'pending', created_at: 0, approved_at: null, launched: false, promoted: false,
  results: { offered: null, accepted: null, declined: null, completed: null }, trend: [],
  estimate: { near: 120, range: [90, 150], to_send: 120, capacity: 'green' },
  copy: { en: { title: 'x', body: 'y', disclaimer: '' }, ro: { title: 'x', body: 'y', disclaimer: '' } },
}

test('the engine is read from the night, not the tab: the planner writes hold on the bars', () => {
  const d = busyNight()
  assert.equal(engineOf(d), 'v1')
  for (const z of Object.values(d.entities)) z.hold = null
  assert.equal(engineOf(d), 'v2')
  assert.equal(buildSnapshot(d, []).engine.picker, 'planner (v2)')
  assert.match(buildSnapshot(d, []).definitions.ahead_min, /planner/)
})

test('the snapshot holds counts only: no wristband or offer ids', () => {
  const s = buildSnapshot(busyNight(), [pending])
  const json = JSON.stringify(s)
  assert.ok(!json.includes(BAND), 'no band id')
  assert.ok(!json.includes('o-1') && !json.includes('q-1'), 'no offer or quest ids')
  assert.equal(s.clock, '22:20')
  const ursus = s.queues.find((q) => q.place === 'Ursus Beer Station')
  assert.deepEqual([ursus.wait_min, ursus.ahead_min, ursus.trend], [7, 21, 'rising'])
  assert.equal(s.quests[0].ref, 'Q1')
  assert.equal(s.quests[0].sent, 1)
  assert.equal(s.partner_campaigns[0].status, 'waiting for ops')
})

test('targeting counts per quest and the holdout comparison, by ref and in words, never ids', () => {
  const lift = { offered: { fans: 40, arrived: 22 }, holdout: { fans: 5, arrived: 1 }, lift_pts: 35 }
  const t = {
    quests: [{ quest_id: 'q-1', from_entity: HOT, to_entity: QUIET, campaign_id: null, partner_name: null, status: 'proposed', offered: 40, holdout: 5,
      eligible: 12, ranked_out: 3, excluded: { cooldown: 4, not_opted_in: 2 }, reasons: { near_tap: 30, 'likes:hip-hop': 9, walk: 40 }, lift }],
    lift, phones: {},
  }
  const s = buildSnapshot(busyNight(), [], 0, t)
  // 5 held out is too few to say: no lift figure
  assert.deepEqual(s.targeting.quests[0].arrived, { offered: '22 of 40', held_out: '1 of 5', lift_pts: null, note: 'too few held out to say (under 30)' })
  assert.equal(s.targeting.quests[0].quest, 'Q1')
  assert.deepEqual(s.targeting.quests[0].excluded, { 'had an offer in the last 3 minutes': 4, 'not opted in': 2 })
  assert.equal(s.targeting.quests[0].why_offered['at the Ursus Beer Station reader'], 30)
  assert.equal(s.targeting.quests[0].why_offered['likes hip-hop'], 9)
  assert.ok(!JSON.stringify(s.targeting).includes('q-1'))
  assert.equal(buildSnapshot(busyNight(), []).targeting, null)
})

test('exactly full is "at capacity", not over it; only above capacity is a safety item', () => {
  const d = busyNight()
  Object.assign(d.entities[entityId('cartofisserie-2')], { fill: 1, occupancy: 120 })
  const r = buildSnapshot(d, []).risks.find((x) => x.place === 'Cartofisserie')
  assert.equal(r.level, 'warn')
  assert.match(r.text, /at capacity: 120 of 120 \(100%\)/)
  assert.doesNotMatch(r.text, /over capacity/)
  d.entities[entityId('cartofisserie-2')].occupancy = 120.4 // rounds to 120: still at capacity, as on the ops figures
  assert.match(buildSnapshot(d, []).risks.find((x) => x.place === 'Cartofisserie').text, /at capacity/)
})

test('over capacity is read from occupancy and capacity, not the clamped fill, and goes to the safety officer', () => {
  const d = busyNight()
  Object.assign(d.entities[entityId('cartofisserie-2')], { fill: 1, occupancy: 170 })
  const r = buildSnapshot(d, []).risks.find((x) => x.place === 'Cartofisserie')
  assert.equal(r.level, 'safety')
  assert.match(r.text, /over capacity: 170 of 120 \(142%\)/)
  assert.ok(buildActions(d, [], buildSnapshot(d, []).risks).some((a) => a.title === 'Flag for the safety officer: Cartofisserie'))
})

test('risk rules: 90–100% is near capacity (no safety flag), full, bottleneck, quiet, sets', () => {
  const d = busyNight()
  d.entities[entityId('cartofisserie-2')].fill = 0.92
  d.entities[entityId('cartofisserie-2')].occupancy = 110
  const snap = buildSnapshot(d, [])
  const risks = snap.risks
  const stage = risks.find((r) => r.place === 'Nibiru Central Stage')
  assert.equal(stage.level, 'warn') // 92% of 3,000: near capacity, not over it
  assert.match(stage.text, /near capacity: 2,760 of 3,000 \(92%\)/)
  assert.ok(!risks.some((r) => r.level === 'safety'), 'nothing is over capacity: no safety item')
  assert.ok(!buildActions(d, [], risks).some((a) => a.level === 'safety'), 'no "flag for the safety officer" under capacity')
  assert.ok(!/safety officer/i.test(templateBriefing(snap, buildActions(d, [], risks)).summary))
  assert.equal(risks.find((r) => r.place === 'Cartofisserie').rule, 'density_full')
  assert.ok(risks.some((r) => r.rule === 'queue_bottleneck' && r.place === 'Ursus Beer Station'))
  d.entities[entityId('center-stage')].occupancy = 3100
  assert.equal(buildSnapshot(d, []).risks[0].level, 'safety', 'over capacity comes first')
  d.sim.clock = SCENARIO.headliner_end_clock - 6
  const set = buildSnapshot(d, []).risks.find((r) => r.rule === 'set_ending')
  assert.match(set.text, /Smiley ends in 6 min/)
  assert.equal(RULES.NEAR_FILL, 0.9)
})

test('actions: the engine’s proposed quest, with effect and cost from the engine model', () => {
  const d = busyNight()
  Object.assign(d.entities[entityId('center-stage')], { fill: 1, occupancy: 3100 }) // over capacity: a safety item
  const s = buildSnapshot(d, [pending])
  const actions = buildActions(d, [pending], s.risks)
  const quest = actions.find((a) => a.kind === 'approve_quest')
  assert.equal(quest.quest_id, 'q-1')
  // 10 festival minutes left in the run: 60 people a minute, 0.03 min off the wait each
  assert.equal(quest.expect.people, 600)
  assert.equal(quest.expect.wait_cut_min, 18)
  assert.match(quest.effect, /Up to 600 people/)
  assert.match(quest.cost, /No partner cost/)
  // a planner quest with the destination partner's item as the reward says who pays
  // reward and walk words come from the quest record (questReward, questWalk), as on the LED and the ops card
  d.quests[0].partner = { demo: true, name: 'Aryo Gaming', reward: 'ride_pass', item: { en: 'a free 15-minute gaming session', ro: '' }, disclaimer: { en: '', ro: '' } }
  d.quests[0].reward_lei = 12
  d.quests[0].walk_min = 7
  const paid = buildActions(d, [], s.risks).find((a) => a.kind === 'approve_quest')
  assert.match(paid.cost, /One free 15-minute gaming session per arrival, funded by Aryo Gaming \(demo data\)\. The planner values it at 12 lei/)
  assert.match(paid.headline, /Reward: Free 15-minute gaming session, funded by Aryo Gaming/)
  assert.match(paid.reason, /7 min walk/)
  delete d.quests[0].walk_min
  delete d.quests[0].partner
  const safety = actions.find((a) => a.level === 'safety')
  assert.equal(safety.kind, 'staff_task')
  assert.match(safety.cost, /only raises the flag/)
  assert.match(safety.title, /^Flag for the safety officer/)
  assert.ok(actions.indexOf(safety) < actions.indexOf(quest), 'safety comes first')
  assert.ok(actions.some((a) => a.kind === 'approve_campaign' && a.campaign_id === 'c-1'))
  assert.deepEqual(actions.map((a) => a.ref), actions.map((_, i) => `A${i + 1}`))
  // a bottleneck with an open quest gets no extra till task; without one the v1 rule suggests one (v2 holds instead)
  assert.ok(!actions.some((a) => a.key.startsWith('staff:bottleneck')))
  d.quests[0].status = 'closed_by_ops'
  assert.equal(buildActions(d, [], buildSnapshot(d, []).risks).some((a) => a.key.startsWith('staff:bottleneck')), ENGINE === 'v1')
})

test('actions: no quest approvals during an emergency; suggests ending a quest into a filling place', () => {
  const d = busyNight()
  d.emergency = 'Move calmly'
  assert.ok(!buildActions(d, [], buildSnapshot(d, []).risks).some((a) => a.kind === 'approve_quest'))
  d.emergency = null
  d.quests[0].status = 'approved'
  d.entities[QUIET].fill = 0.74
  const end = buildActions(d, [], buildSnapshot(d, []).risks).find((a) => a.kind === 'end_quest')
  assert.match(end.title, /End quest Q1/)
})

test('the model reply check: refs must exist and numbers must be in the facts', () => {
  const d = busyNight()
  const s = buildSnapshot(d, [pending])
  const actions = buildActions(d, [pending], s.risks)
  const ref = actions.find((a) => a.kind === 'approve_quest').ref
  const good = { summary: 'Ursus Beer Station is at 7 min, forecast 21 min in 10 min.', recommend: [{ ref, why: 'Forecast 21 min; Aryo Gaming has room.' }], watch: '' }
  const ok = checkBriefing(good, s, actions)
  assert.ok(ok.ok, JSON.stringify(ok.problems))
  assert.equal(ok.value.recommend[0].key, 'quest:q-1')
  assert.equal(checkBriefing({ ...good, recommend: [{ ref: 'A99', why: 'x' }] }, s, actions).ok, false)
  const invented = checkBriefing({ ...good, summary: 'Ursus wait will hit 47 min.' }, s, actions)
  assert.equal(invented.ok, false)
  assert.match(invented.problems.join(), /47/)
  assert.equal(checkBriefing({ nope: 1 }, s, actions).ok, false)
  assert.deepEqual(unsupportedNumbers('22:20, 2,760 people, 92%', [22, 20, 2760, 92]), [])
  // "I don't have that data" when the model says so
  const none = checkAnswer({ answer: 'whatever', refs: [], has_data: false }, s, actions)
  assert.equal(none.value.text, "I don't have that data.")
  assert.equal(checkAnswer({ answer: `Do ${ref}.`, refs: ['A42'], has_data: true }, s, actions).ok, false)
})

const reply = (obj) => async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }] }), { status: 200 })

test('fallback: no key (503), rate limit, timeout, invalid reply → template briefing with a reason', async () => {
  const d = busyNight()
  Object.assign(d.entities[entityId('center-stage')], { fill: 1, occupancy: 3100 }) // over capacity: a safety item
  const s = buildSnapshot(d, [])
  const actions = buildActions(d, [], s.risks)
  const cases = [
    [async () => new Response('{}', { status: 503 }), 'not reachable'],
    [async () => new Response('{}', { status: 429 }), 'rate-limited'],
    [(_, init) => new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))), 'longer than'],
    [reply({ summary: 'Ursus at 99 min', recommend: [], watch: '' }), 'checks'],
    [async () => new Response('not json', { status: 200 }), 'checks'],
  ]
  for (const [fetchImpl, note] of cases) {
    const b = await getBriefing(s, actions, { fetchImpl, timeoutMs: 50 })
    assert.equal(b.source, 'template')
    assert.match(b.note, new RegExp(note))
    // a quest waits: the approval line first, verbatim; then the safety flag (never "no action needed")
    assert.match(b.summary, /^Approve the quest Ursus Beer Station → Aryo Gaming: up to 600 people move\. Also flag for the safety officer: Nibiru Central Stage/)
    assert.doesNotMatch(b.summary, /simulated/i)
    // reads in 5 seconds: 3 sentences, about 45 words at most
    assert.ok(b.summary.split(/(?<=\.)\s+/).length <= 3 && b.summary.split(/\s+/).length <= 45, b.summary)
  }
  // a briefing must not contradict the cards: it names the quest waiting for approval, never says no action is
  // needed while cards wait, and never opens with the crowd being simulated
  for (const [summary, problem] of [
    ['No action is needed right now. Nibiru Central Stage is at 92%.', /does not mention the quest waiting|no action is needed/],
    ['The crowd is simulated tonight. Approve Ursus Beer Station to Aryo Gaming.', /opens with the crowd being simulated/],
  ]) {
    const b = await getBriefing(s, actions, { fetchImpl: reply({ summary, recommend: [] }) })
    assert.equal(b.source, 'template', summary)
    assert.match(b.rejected.problems.join(), problem)
  }
  // (1) while a quest waits, the first sentence is ours verbatim and the model writes only the rest
  const lead = approvalLine(actions)
  const m1 = await getBriefing(s, actions, { fetchImpl: reply({ summary: 'Ursus Beer Station is at 7 min, 21 min forecast.', recommend: [] }) })
  assert.equal(m1.source, 'model')
  assert.equal(m1.summary, `${lead} Ursus Beer Station is at 7 min, 21 min forecast.`)
  const m2 = await getBriefing(s, actions, { fetchImpl: reply({ summary: `${lead} Aryo Gaming has room.`, recommend: [] }) })
  assert.equal(m2.summary, `${lead} Aryo Gaming has room.`, 'a repeated first sentence is not doubled')
  // the approval line does not count against the sentence limit: two sentences after it pass, three do not
  const m3 = await getBriefing(s, actions, { fetchImpl: reply({ summary: 'Ursus Beer Station is at 7 min. Aryo Gaming has room.', recommend: [] }) })
  assert.equal(m3.source, 'model', JSON.stringify(m3.rejected))
  const m4 = await getBriefing(s, actions, { fetchImpl: reply({ summary: 'Ursus Beer Station is at 7 min. Aryo Gaming has room. Go now.', recommend: [] }) })
  assert.match(m4.rejected.problems.join(), /3 sentences after the approval line \(at most 2\)/)
  // a loose copy of the approval line is dropped, not counted
  const m5 = await getBriefing(s, actions, { fetchImpl: reply({ summary: 'Approve the quest from Ursus Beer Station to Aryo Gaming now. Ursus Beer Station is at 7 min. Aryo Gaming has room.', recommend: [] }) })
  assert.equal(m5.source, 'model', JSON.stringify(m5.rejected))
  assert.equal(m5.summary, `${lead} Ursus Beer Station is at 7 min. Aryo Gaming has room.`)
  // (3) a rejection note or briefing from night 1 at 22:23 is gone in night 2, and after a reset to 22:00
  const note = { night: 1, clock_min: 1343 }
  assert.equal(ofThisNight(note, 1, 1350), true)
  assert.equal(ofThisNight(note, 2, 1350), false)
  assert.equal(ofThisNight(note, 1, 1320), false)
  assert.equal(ofThisNight(null, 1, 1350), false)
  // (4) never "no action is needed" while any card waits, safety included
  const safe = busyNight()
  safe.quests = []
  safe.entities[entityId('center-stage')].occupancy = 3100 // over capacity: the only safety story
  const ss = buildSnapshot(safe, [])
  const safeActions = buildActions(safe, [], ss.risks)
  assert.ok(safeActions.some((a) => a.level === 'safety') && !safeActions.some((a) => a.kind === 'approve_quest'))
  assert.equal(approvalLine(safeActions), null)
  assert.match(templateBriefing(ss, safeActions).summary, /^Flag for the safety officer: Nibiru Central Stage\./)
  const noAction = await getBriefing(ss, safeActions, { fetchImpl: reply({ summary: 'Nibiru Central Stage is at 92%. No further action is needed.', recommend: [] }) })
  assert.equal(noAction.source, 'template')
  assert.match(noAction.rejected.problems.join(), /no action is needed/)
  // no safety item: the template leads with the proposal itself
  const quiet = busyNight()
  quiet.entities[entityId('center-stage')].fill = 0.5
  quiet.entities[entityId('center-stage')].occupancy = 1500
  const qs = buildSnapshot(quiet, [])
  assert.match(templateBriefing(qs, buildActions(quiet, [], qs.risks)).summary, /^Approve the quest Ursus Beer Station → Aryo Gaming: up to 600 people move\./)
  // a new proposal (or one decided) changes the pending key, so the panel drops the older briefing
  const before = pendingOf(actions)
  assert.notEqual(before, pendingOf(actions.filter((a) => a.kind !== 'approve_quest')))
  assert.equal(before, pendingOf([...actions].reverse()))
  // the badge: 'Updating…' while the fresh briefing is pending or in flight; 'Offline briefing' only after a failed call
  assert.equal(briefingBadge('model', false, true), 'updating') // proposals changed, fresh call about to go
  assert.equal(briefingBadge('model', true, true), 'updating') // the call is in flight
  assert.equal(briefingBadge('template', true, false), 'updating') // retrying after a failure
  assert.equal(briefingBadge('template', false, true), 'offline') // the last call failed, timed out or was rate-limited
  assert.equal(briefingBadge('template', false, false, true), 'template') // Gemini answered, the checks turned it down
  assert.equal(briefingBadge('template', false, true, true), 'template')
  assert.equal(briefingBadge('model', false, false), 'gemini')
  assert.equal(briefingBadge(null, false, false), null)
  // a long reply is rejected like an invented number
  const long = Array.from({ length: 5 }, () => 'Ursus Beer Station is at 7 min now and rising.').join(' ')
  const tooLong = await getBriefing(s, actions, { fetchImpl: reply({ summary: long, recommend: [] }) })
  assert.equal(tooLong.source, 'template')
  assert.match(tooLong.rejected.problems.join(), /too long/)
  const good = await getBriefing(s, actions, { fetchImpl: reply({ summary: 'Ursus Beer Station: 7 min now, 21 min forecast.', recommend: [{ ref: actions[0].ref, why: '92% of capacity.' }], watch: '' }) })
  assert.equal(good.source, 'model')
  assert.equal(good.recommend[0].key, actions[0].key)
  // the demo's planted reply goes through the same checks and is rejected, visibly
  const planted = await getBriefing(s, actions, plantedReply(s, actions))
  assert.equal(planted.source, 'template')
  assert.equal(planted.rejected.planted, true)
  assert.match(planted.rejected.problems.join(), /unknown action A\d+/)
  assert.match(planted.rejected.problems.join(), /numbers not in the facts/)
})

test('a failed or rate-limited refresh keeps the last good Gemini briefing with its time; "Offline" only if there never was one', async () => {
  const keys = new Set(['quest:q-1'])
  const good = { source: 'model', night: 1, clock_min: 1335, pending: 'quest:q-1', recommend: [{ key: 'quest:q-1' }] }
  const failed = { source: 'template', night: 1, clock_min: 1338, pending: 'quest:q-1', recommend: [] }
  const base = { night: 1, clockMin: 1338, pending: 'quest:q-1', keys, loading: false }
  // the refresh at 22:18 failed: the 22:15 Gemini text stays, labelled with its own time
  assert.deepEqual(chooseBriefing({ ...base, last: failed, good }), { show: 'good', badge: 'gemini' })
  // the cards changed since: the live template, and not "Offline" (Gemini answered before)
  assert.deepEqual(chooseBriefing({ ...base, pending: '', keys: new Set(), last: failed, good }), { show: 'template', badge: 'template' })
  // a call in flight: "Updating…" (the panel cuts the call at UPDATING_MAX_MS)
  assert.equal(chooseBriefing({ ...base, pending: '', keys: new Set(), last: failed, good, loading: true }).badge, 'updating')
  assert.ok(UPDATING_MAX_MS <= 8000)
  // never a good one this run: "Offline briefing"; a reset drops the old night's good one
  assert.deepEqual(chooseBriefing({ ...base, last: failed, good: null }), { show: 'template', badge: 'offline' })
  assert.equal(chooseBriefing({ ...base, night: 2, last: { ...failed, night: 2 }, good }).badge, 'offline')
  // a reply the checks turned down is not "offline" either
  assert.equal(chooseBriefing({ ...base, last: { ...failed, rejected: { problems: [] } }, good: null }).badge, 'template')
  // a reply that stalls half-way through its body is cut by the client timeout too
  const d = busyNight()
  const s = buildSnapshot(d, [])
  const stall = async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) })
  const b = await getBriefing(s, buildActions(d, [], s.risks), { fetchImpl: stall, timeoutMs: 50 })
  assert.equal(b.source, 'template')
  assert.match(b.note, /longer than/)
})

test('Ask Overwatch offline answers from the snapshot for a named place', async () => {
  const d = busyNight()
  const s = buildSnapshot(d, [])
  const actions = buildActions(d, [], s.risks)
  const a = await ask('Why Ursus Beer Station?', s, actions, [], { fetchImpl: async () => new Response('', { status: 503 }) })
  assert.equal(a.source, 'template')
  assert.match(a.text, new RegExp(`Ursus Beer Station: 32% full .* 7 min wait, 21 min ${AHEAD_SHORT}`))
  const none = await ask('What is the weather?', s, actions, [], { fetchImpl: async () => new Response('', { status: 503 }) })
  assert.match(none.text, /I don't have that data/)
  assert.ok(templateBriefing(s, actions).recommend.length > 0)
})

test('closed loop: an approved quest is measured against what was expected', () => {
  store.clear()
  const d = busyNight()
  const action = buildActions(d, [], buildSnapshot(d, []).risks).find((a) => a.kind === 'approve_quest')
  const entries = addEntry({
    key: action.key, title: action.title, kind: action.kind, suggested: '22:20', decided: '22:20', decided_min: d.sim.clock,
    decision: 'approved', quest_id: 'q-1', expect: action.expect,
  })
  Object.assign(d.quests[0], { status: 'approved', accepts: 420, completed: 360 })
  d.entities[HOT].wait_min = 8
  assert.equal(measure(entries[0], d).final, false)
  assert.match(measure(entries[0], d).text, /360 of 600 expected arrived at Aryo Gaming \(420 accepted\)/)
  d.sim.clock = SCENARIO.start_clock + RUN_MIN // the run is over
  const m = measure(entries[0], d)
  assert.equal(m.final, true)
  assert.match(m.text, new RegExp(`${AT_APPROVAL} 21 min by 22:30: 13 min below it`))
  const settled = settle(entries, d)
  assert.equal(settled[0].result, m.text)
  // the demo loops: the next run keeps the last run's frozen result, even though its quests are gone
  Object.assign(d.sim, { clock: SCENARIO.start_clock, night: 2 })
  d.quests = []
  assert.equal(settle(readLog(), d), null)
  assert.equal(readLog()[0].result, m.text)
  // two runs later it goes
  d.sim.night = 3
  assert.deepEqual(settle(readLog(), d), [])
  // a reset (time went back in the same run, or the run count went back) clears the log
  addEntry({ key: 'k', title: 't', kind: 'staff_task', suggested: '22:20', decided: '22:20', decided_min: SCENARIO.start_clock + 5, night: 3, decision: 'dismissed' })
  assert.deepEqual(settle(readLog(), d), [])
  addEntry({ key: 'k', title: 't', kind: 'staff_task', suggested: '22:20', decided: '22:20', decided_min: SCENARIO.start_clock, night: 3, decision: 'dismissed' })
  d.sim.night = 1
  assert.deepEqual(settle(readLog(), d), [])
})

test('partner copilot: footprint from earlier evenings, plan inside the rules, drafts that pass validateBrief', async () => {
  const d = initialState()
  for (const p of PARTNERS) {
    const stand = p.stands[0]
    const f = footprint(p.name, stand, d)
    const pl = plan(f, stand, d)
    assert.ok(pl.stock >= 50 && pl.stock <= 1000)
    for (const type of ['sample', 'merch', 'challenge']) {
      const brief = briefFor(p.name, stand, type, pl.stock, draftCopy(p.name, type, pl.source, pl.walk_min))
      assert.deepEqual(validateBrief(brief), [], `${p.name} ${type}`)
    }
  }
  const kaf = PARTNERS.find((p) => p.name === 'KAF')
  const f = footprint('KAF', kaf.stands[0], d)
  assert.ok(f.past.visits > 0 && f.past.best_hours.length > 0)
  assert.ok(!JSON.stringify(f).includes(BAND))
  const pl = plan(f, kaf.stands[0], d)
  const brief = briefFor('KAF', kaf.stands[0], 'sample', pl.stock, draftCopy('KAF', 'sample', pl.source, pl.walk_min))
  // too long, or an invented number: rejected; fallback keeps the template draft
  assert.equal(checkAdvice({ summary: 'ok', en: { title: 'x'.repeat(41), body: 'b' }, ro: { title: 't', body: 'b' } }, f, pl, brief).ok, false)
  assert.equal(checkAdvice({ summary: 'You will get 9999 visits', en: { title: 't', body: 'b' }, ro: { title: 't', body: 'b' } }, f, pl, brief).ok, false)
  const off = await advise(f, pl, brief, { fetchImpl: async () => new Response('', { status: 503 }) })
  assert.equal(off.source, 'template')
  assert.deepEqual(off.copy, brief.copy)
})

test('v2 hold: a flagged bar with no quest is explained, with the planner’s reason when it gives one', () => {
  const d = busyNight()
  assert.deepEqual(findHolding(d, 'v2'), [], 'a quest is waiting: not holding')
  d.quests = []
  assert.deepEqual(findHolding(d, 'v1'), [], 'v1 never holds')
  const [h] = findHolding(d, 'v2')
  assert.deepEqual([h.place, h.wait_min, h.ahead_min, h.reason], ['Ursus Beer Station', 7, 21, null])
  d.alerts.unshift({ id: 'a', ts: Date.now(), sim_clock: d.sim.clock, level: 'info', text: 'Ursus Beer Station: holding, people sent now would return to a 12-min queue' })
  assert.match(findHolding(d, 'v2')[0].reason, /return to a 12-min queue/)
})

test('expected effect never promises a wait below the engine floor', () => {
  const d = busyNight()
  d.entities[HOT].forecast_wait_10 = 6
  const e = expectQuest(d, d.quests[0])
  assert.equal(e.wait_cut_min, 3)
})

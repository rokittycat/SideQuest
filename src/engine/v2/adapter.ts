// Runs a v2 demo night on a LiveState draft: advances the crowd model (./world.ts), publishes zone
// numbers, history and impact, and asks the planner (./planner.ts) once per sim minute for quests
// to open and close. Same output shape as the v1 engine, plus `close`.
import type { Proposal, QuestClose } from '../engine'
import type { DemoScenario } from '../scenarios'
import { isOpenQuest, type LiveState, type QuestKind } from '../../lib/types'
import { ZONES, ZONE_BY_ID, zoneName } from '../../lib/zones'
import { DEFAULT_PARAMS, newMemory, plan, type NewQuest, type OpenQuest, type PlanResult, type PlannerMemory, type PlannerParams } from './planner'
import { TUNED_PARAMS } from './tuned'
import { DT, World, type WorldInit, type WorldQuest } from './world'

export interface V2State {
  scenario: DemoScenario
  params: PlannerParams
  mem: PlannerMemory
  world: World
  shadow: World // the same night without quests: the "without quests" line and the minutes saved
  last: PlanResult | null
  lastPlanClock: number | null
  impactBase: LiveState['impact']
  carry: Record<string, { acc: number; done: number }> // fractional simulated accepts per quest
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const wobble = (t: number, seed: number, amp: number) => Math.sin(t * 0.9 + seed) * amp

/** Starts the night. A host that takes over mid-night resumes from the published zone numbers. */
export function createV2State(scenario: DemoScenario, d: LiveState, params: Partial<PlannerParams> = TUNED_PARAMS): V2State {
  const p = scenario.profile
  const mu = Object.fromEntries(p.bars.map((b) => [b, p.service_rate[b] ?? ZONE_BY_ID[b]?.service_rate ?? 8]))
  const fresh = Math.abs(d.sim.clock - scenario.start_clock) < 1e-6
  const init: WorldInit = fresh
    ? {}
    : {
        wait: Object.fromEntries(p.bars.map((b) => [b, d.zones[b]?.wait_min ?? 0])),
        fill: Object.fromEntries(p.activations.map((a) => [a, d.zones[a]?.fill ?? 0])),
      }
  return {
    scenario,
    params: { ...DEFAULT_PARAMS, ...params },
    mem: newMemory(),
    world: new World(p, mu, d.sim.clock, scenario.set_end_clock, init),
    shadow: new World(p, mu, d.sim.clock, scenario.set_end_clock, init),
    last: null,
    lastPlanClock: null,
    impactBase: fresh ? { people_moved: 0, queue_min_saved: 0 } : { ...d.impact },
    carry: {},
  }
}

const toKind = (k: NewQuest['kind']): QuestKind => (k === 'bar' ? 'substitute' : 'time_shift')

function plannerKind(kind: QuestKind | null | undefined, to: string): OpenQuest['kind'] {
  if (kind) return kind === 'substitute' ? 'bar' : 'activation'
  return ZONE_BY_ID[to]?.kind === 'bar' ? 'bar' : 'activation'
}

function copy(q: NewQuest, waitNow: number) {
  const f = zoneName(q.from_zone)
  const t = zoneName(q.to_zone)
  const walk = Math.max(1, Math.round(q.walk_min))
  const reward = q.reward_lei > 0 ? ` for ${q.reward_lei} lei activation credit` : ''
  const rewardRo = q.reward_lei > 0 ? ` pentru ${q.reward_lei} lei credit la activări` : ''
  if (q.kind === 'bar') {
    return {
      en: { title: `Skip the queue: ${t}`, body: `${f}: ~${waitNow} min wait. ${t} is ${walk} min away and much shorter: tap there within ${q.window_min} min${reward}.` },
      ro: { title: `Sari peste coadă: ${t}`, body: `${f}: ~${waitNow} min de așteptare. ${t} e la ${walk} min și are coadă mult mai mică: atinge brățara acolo în ${q.window_min} min${rewardRo}.` },
    }
  }
  return {
    en: { title: `Side quest: ${t}`, body: `${f} is packed right now (~${waitNow} min). Go to ${t} (${walk} min) and tap within ${q.window_min} min${reward}. The bar will be much quieter when you're back.` },
    ro: { title: `Misiune: ${t}`, body: `${f} e plin acum (~${waitNow} min). Mergi la ${t} (${walk} min) și atinge brățara în ${q.window_min} min${rewardRo}. Barul va fi mult mai liber când te întorci.` },
  }
}

/** Moves the crowd model forward and lets live quests win people over; books the accepts on the quests. */
function advanceWorld(st: V2State, d: LiveState) {
  const bars = st.scenario.profile.bars
  const live = d.quests.filter((q) => q.status === 'approved' && bars.includes(q.from_zone))
  const wq: (WorldQuest & { liveFrom: number })[] = live.map((q) => ({
    id: q.quest_id, from_zone: q.from_zone, to_zone: q.to_zone, reward_lei: q.reward_lei, cap: q.cap,
    accepts: q.accepts + (st.carry[q.quest_id]?.acc ?? 0), liveFrom: q.live_from_clock ?? -Infinity,
  }))
  const gained: Record<string, number> = {}
  while (st.world.clock + DT <= d.sim.clock + 1e-9) {
    const now = st.world.clock
    const got = st.world.step(wq.filter((q) => q.liveFrom <= now + 1e-9))
    for (const [id, n] of Object.entries(got)) gained[id] = (gained[id] ?? 0) + n
    st.shadow.step([])
  }
  for (const q of live) {
    const g = gained[q.quest_id]
    if (!g) continue
    const c = (st.carry[q.quest_id] ??= { acc: 0, done: 0 })
    const acc = c.acc + g
    const done = c.done + g * World.COMPLETE
    q.accepts += Math.floor(acc)
    q.completed = Math.min(q.accepts, q.completed + Math.floor(done))
    c.acc = acc - Math.floor(acc)
    c.done = done - Math.floor(done)
  }
}

function publishZones(st: V2State, d: LiveState) {
  const { world, scenario: sc } = st
  const p = sc.profile
  const t = d.sim.clock - sc.start_clock
  ZONES.forEach((z, i) => {
    const s = d.zones[z.id]
    if (!s) return
    if (p.bars.includes(z.id)) {
      s.wait_min = world.wait(z.id)
      s.queue_len = Math.round(world.L[z.id])
      s.fill = clamp(world.fill(z.id), 0, 1)
      s.occupancy = Math.round(s.fill * z.capacity)
      const last = st.last
      s.forecast_wait_10 = last ? last.peak[z.id] : s.wait_min
      s.flag = last?.flags[z.id] ? 'bottleneck' : 'none'
      // a monotone map of the margin over T_on, not a calibrated probability (algorithms/04)
      s.confidence = last?.flags[z.id] ? Math.min(0.95, 0.5 + (last.peak[z.id] - st.params.T_on) / 20) : 0
      return
    }
    if (p.activations.includes(z.id)) s.fill = clamp(world.fill(z.id), 0, 1)
    else if (sc.stage_fill[z.id] !== undefined) s.fill = sc.stage_fill[z.id] * world.stageLeft(z.id)
    else s.fill = clamp(0.45 + wobble(t, i, 0.04), 0, 1)
    s.wait_min = 1
    s.queue_len = 0
    s.forecast_wait_10 = s.wait_min
    s.occupancy = Math.round(s.fill * z.capacity)
    if ((z.kind === 'activation' || z.kind === 'stage') && s.fill < 0.3) {
      s.flag = 'quiet'
      s.confidence = 0.7
    } else {
      s.flag = 'none'
      s.confidence = 0
    }
  })
}

function publishImpact(st: V2State, d: LiveState) {
  const bars = st.scenario.profile.bars
  const busiest = (w: World) => Math.max(...bars.map((b) => w.wait(b)))
  d.impact = {
    people_moved: st.impactBase.people_moved + Math.round(st.world.stats.moved),
    queue_min_saved: st.impactBase.queue_min_saved + (st.shadow.stats.queue_pmin - st.world.stats.queue_pmin),
  }
  const last = d.history[d.history.length - 1]
  if (!last || d.sim.clock - last.clock >= 0.5) {
    d.history = [...d.history, { clock: d.sim.clock, actual: busiest(st.world), forecast_no_quest: busiest(st.shadow) }].slice(-120)
  }
}

export function stepV2(st: V2State, d: LiveState, dtSimMin: number): { proposals: Proposal[]; alerts: string[]; close: QuestClose[] } {
  const proposals: Proposal[] = []
  const close: QuestClose[] = []
  const p = st.scenario.profile
  d.sim.clock += dtSimMin
  const clock = d.sim.clock

  advanceWorld(st, d)

  // a quest lives `pace` sim minutes after it went live (the database's own limit is wall-clock)
  for (const q of d.quests) {
    if (q.status === 'approved' && p.bars.includes(q.from_zone) && q.live_from_clock != null && clock - q.live_from_clock > st.params.pace) {
      close.push({ quest_id: q.quest_id, reason: 'planned window done' })
    }
  }

  if (!d.emergency && (st.lastPlanClock === null || clock - st.lastPlanClock >= 1 - 1e-9)) {
    st.lastPlanClock = clock
    const closing = new Set(close.map((c) => c.quest_id))
    const open: OpenQuest[] = d.quests
      .filter((q) => isOpenQuest(q) && !closing.has(q.quest_id) && p.bars.includes(q.from_zone))
      .map((q) => ({ id: q.quest_id, from_zone: q.from_zone, to_zone: q.to_zone, accepts: q.accepts, kind: plannerKind(q.kind, q.to_zone) }))
    const res = plan({ t: clock, set_end: st.scenario.set_end_clock, ...st.world.observe() }, open, p, st.mem, st.params)
    st.last = res
    for (const c of res.close) close.push({ quest_id: c.id, reason: c.reason === 'source_cleared' ? 'queue back to normal' : 'better destination found' })
    for (const q of res.create) {
      const c = copy(q, Math.round(st.world.wait(q.from_zone)))
      proposals.push({
        from_zone: q.from_zone,
        to_zone: q.to_zone,
        reward_lei: q.reward_lei,
        title: c.en.title,
        body: c.en.body,
        copy: c,
        risk_tier: q.risk_tier,
        kind: toKind(q.kind),
        window_min: q.window_min,
        cap: q.cap,
        alert: `${zoneName(q.from_zone)} forecast to reach ${Math.round(res.peak[q.from_zone])} min. ` +
          `Move ${q.cap} people → ${zoneName(q.to_zone)} (${q.kind === 'bar' ? 'substitute bar' : 'come back later'}), ` +
          `${q.reward_lei ? q.reward_lei + ' lei' : 'info only'}, ${q.risk_tier} risk${q.risk_tier === 'low' ? ', auto-approved' : ''}.`,
      })
    }
  }

  publishZones(st, d)
  publishImpact(st, d)
  return { proposals, alerts: [], close }
}

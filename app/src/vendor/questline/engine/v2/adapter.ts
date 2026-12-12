// Connects the v2 planner to the sim host (mock and Supabase). Same Proposal shape the server
// expects, plus the quests to close. The planner also sets forecast / flag / confidence on the bars.
import type { Proposal } from '../engine'
import { isOpenQuest, type LiveState } from '../../lib/types'
import { SCENARIO, ENTITY_BY_ID, entityId, entityName } from '../../lib/entities'
import { newMemory, plan, type NewQuest, type PlannerMemory, type PlannerObs, type PlannerParams } from './planner'
import { PROFILES, type EventProfile } from './profiles'
import { TUNED_PARAMS } from './tuned'

export interface V2State {
  profile: EventProfile
  params: Partial<PlannerParams>
  mem: PlannerMemory
  lastPlanClock: number | null
  setEndClock: number // when the headliner's set ends (sim clock, minutes)
  lastQueue: Record<string, { clock: number; L: number }>
  planned: Record<string, number> // "from->to" -> planned life in sim minutes
  liveSince: Record<string, number> // quest_id -> sim clock when first seen approved
  bars: Record<string, { forecast_wait_10: number; flag: 'bottleneck' | 'none'; confidence: number }>
}

// The app gives no money rewards, so the planner may only choose "information only".
const PARAMS: Partial<PlannerParams> = { ...TUNED_PARAMS, rewards: [0] }

export function createV2State(): V2State {
  return { profile: PROFILES.nibiru, params: PARAMS, mem: newMemory(), lastPlanClock: null, setEndClock: SCENARIO.headliner_end_clock, lastQueue: {}, planned: {}, liveSince: {}, bars: {} }
}

/** Join rate from consecutive queue lengths (fluid queue: lambda = mu + dL/dt). With real
 *  taps, replace by queue-entry reader taps / reach (doc 04). */
function joinRate(st: V2State, b: string, clock: number, L: number, mu: number) {
  const prev = st.lastQueue[b]
  st.lastQueue[b] = { clock, L }
  if (!prev || clock - prev.clock <= 0) return 0.75 * mu
  const rate = mu + (L - prev.L) / (clock - prev.clock)
  if (L < 0.5 && prev.L < 0.5) return Math.min(rate, st.mem.lam[b] ?? 0.75 * mu) // empty queue hides lambda
  return Math.max(0, rate)
}

function copy(q: NewQuest, waitNow: number) {
  const f = entityName(q.from_entity)
  const t = entityName(q.to_entity)
  const walk = Math.max(1, Math.round(q.walk_min))
  const bar = q.kind === 'bar'
  return {
    en: {
      title: bar ? `Skip the queue: ${t}` : `Side quest: ${t}`,
      body: bar
        ? `${f}: ~${waitNow} min wait. ${t} is ${walk} min away and much shorter: tap there within ${q.window_min} min.`
        : `${f} is packed right now (~${waitNow} min). Go to ${t} (${walk} min) and tap within ${q.window_min} min. The bar will be quieter when you're back.`,
    },
    ro: {
      title: bar ? `Sari peste coadă: ${t}` : `Misiune: ${t}`,
      body: bar
        ? `${f}: ~${waitNow} min de așteptare. ${t} e la ${walk} min și are coadă mult mai mică: atinge brățara acolo în ${q.window_min} min.`
        : `${f} e plin acum (~${waitNow} min). Mergi la ${t} (${walk} min) și atinge brățara în ${q.window_min} min. Barul va fi mai liber când te întorci.`,
    },
  }
}

export function proposeV2(d: LiveState, st: V2State): { proposals: Proposal[]; alerts: string[]; close: { quest_id: string; reason: string }[] } {
  // The planner and its walk matrix use public_id; the live state uses UUIDs.
  const publicId = (id: string) => ENTITY_BY_ID[id]?.public_id ?? id
  const proposals: Proposal[] = []
  const alerts: string[] = []
  const close: { quest_id: string; reason: string }[] = []
  const clock = d.sim.clock
  const p = st.profile

  // the clock went back: the night was reset
  if (st.lastPlanClock !== null && clock < st.lastPlanClock) Object.assign(st, createV2State())

  // quests past their planned life (counted from approval): close them
  for (const q of d.quests) {
    if (q.campaign_id || q.status !== 'approved' || !p.bars.includes(publicId(q.from_entity))) continue
    const since = (st.liveSince[q.quest_id] ??= clock)
    if (clock - since >= (st.planned[`${q.from_entity}->${q.to_entity}`] ?? 5)) close.push({ quest_id: q.quest_id, reason: 'planned window done' })
  }
  // the simulation rewrites every entity each tick, so put the last forecast back
  for (const [id, v] of Object.entries(st.bars)) Object.assign(d.entities[id], v)
  if (d.emergency) return { proposals, alerts, close }
  if (st.lastPlanClock !== null && clock - st.lastPlanClock < 1) return { proposals, alerts, close } // plan once per sim minute
  st.lastPlanClock = clock

  const obs: PlannerObs = { t: clock, set_end: st.setEndClock, bars: {}, activations: {} }
  for (const b of p.bars) {
    const id = entityId(b)
    const z = ENTITY_BY_ID[id]
    const s = d.entities[id]
    const mu = p.service_rate[b] ?? z?.service_rate ?? 8
    obs.bars[b] = { wait: s.wait_min, mu, join_rate: joinRate(st, b, clock, s.wait_min * mu, mu), cap: p.bar_capacity[b] ?? z.capacity }
  }
  for (const a of p.activations) obs.activations[a] = { fill: d.entities[entityId(a)]?.fill ?? 0 }

  const closing = new Set(close.map((c) => c.quest_id))
  const open = d.quests
    .filter((q) => !q.campaign_id && isOpenQuest(q) && !closing.has(q.quest_id) && p.bars.includes(publicId(q.from_entity)))
    .map((q) => ({ id: q.quest_id, from_entity: publicId(q.from_entity), to_entity: publicId(q.to_entity), accepts: q.accepts,
      kind: (ENTITY_BY_ID[q.to_entity]?.kind === 'bar' ? 'bar' : 'activation') as 'bar' | 'activation' }))

  const res = plan(obs, open, p, st.mem, st.params)

  for (const b of p.bars) {
    const id = entityId(b)
    st.bars[id] = {
      forecast_wait_10: res.peak[b],
      flag: res.flags[b] ? 'bottleneck' : 'none',
      // how far over the threshold, not a probability
      confidence: res.flags[b] ? Math.min(0.95, 0.5 + (res.peak[b] - (st.params.T_on ?? 12)) / 20) : 0,
    }
    Object.assign(d.entities[id], st.bars[id])
  }
  for (const c of res.close) close.push({ quest_id: c.id, reason: c.reason === 'source_cleared' ? 'queue back to normal' : 'better destination found' })

  for (const q of res.create) {
    const ids = { ...q, from_entity: entityId(q.from_entity), to_entity: entityId(q.to_entity) }
    const waitNow = Math.round(d.entities[ids.from_entity].wait_min)
    const c = copy(ids, waitNow)
    proposals.push({
      from_entity: ids.from_entity,
      to_entity: ids.to_entity,
      title: c.en.title,
      body: c.en.body,
      copy: c,
      risk_tier: q.risk_tier,
      window_min: q.window_min,
      cap: q.cap,
      alert: `${entityName(ids.from_entity)} forecast to reach ${Math.round(res.peak[q.from_entity])} min. ` +
        `Move ${q.cap} people → ${entityName(ids.to_entity)} (${q.kind === 'bar' ? 'substitute bar' : 'come back later'}), ` +
        `${q.risk_tier} risk.`,
    })
    st.planned[`${ids.from_entity}->${ids.to_entity}`] = q.life_min
  }
  return { proposals, alerts, close }
}

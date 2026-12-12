// Drop-in for src/engine/engine.ts propose(): same inputs (LiveState draft, now) and the same
// Proposal shape, plus the quests to close (call ops_close_quest / closeQuest for each).
//
// Wiring (src/mock/simulation.ts or src/backend/supabase.ts), replacing `propose(draft, now)`:
//   import { proposeV2, createV2State } from '../../algorithms/engine/adapter'
//   const v2 = createV2State('nibiru')            // once, module level ('beach-please' for the worst case)
//   const { proposals, alerts, close } = proposeV2(draft, now, v2)
//   for (const c of close) closeQuest(...) / rpc('ops_close_quest', ...)
// The planner also writes forecast_wait_10 / flag / confidence into draft.entities for the bars.
import type { Proposal } from '../../src/engine/engine'
import { isOpenQuest, type LiveState } from '../../src/lib/types'
import { SCENARIO, ENTITY_BY_ID, entityId, entityName } from '../../src/lib/entities'
import { newMemory, plan, type NewQuest, type PlannerMemory, type PlannerObs, type PlannerParams } from './planner'
import { PROFILES, type EventProfile } from './profiles'
import { TUNED_PARAMS } from './tuned'

export interface V2State {
  profile: EventProfile
  params: Partial<PlannerParams>
  mem: PlannerMemory
  lastPlanClock: number | null
  lastQueue: Record<string, { clock: number; L: number }>
  created: Record<string, { clock: number; life: number }> // quest_id -> when we proposed it
  setEndClock: number
}

export function createV2State(profile: 'nibiru' | 'beach-please' = 'nibiru', params: Partial<PlannerParams> = TUNED_PARAMS): V2State {
  return {
    profile: PROFILES[profile],
    params,
    mem: newMemory(),
    lastPlanClock: null,
    lastQueue: {},
    created: {},
    setEndClock: SCENARIO.headliner_end_clock, // the demo night's set end (sim clock, minutes)
  }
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
  const reward = q.reward_lei > 0 ? ` for ${q.reward_lei} lei drink credit` : ''
  const rewardRo = q.reward_lei > 0 ? ` pentru ${q.reward_lei} lei credit la băuturi` : ''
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

export function proposeV2(d: LiveState, now: number, st: V2State): { proposals: Proposal[]; alerts: string[]; close: { quest_id: string; reason: string }[] } {
  const proposals: Proposal[] = []
  const alerts: string[] = []
  const close: { quest_id: string; reason: string }[] = []
  const clock = d.sim.clock
  const p = st.profile

  // quests past their planned life: close them (the database keeps them 10 min by default)
  for (const q of d.quests) {
    const c = st.created[q.quest_id]
    if (c && isOpenQuest(q) && q.status === 'approved' && clock - c.clock >= c.life) {
      close.push({ quest_id: q.quest_id, reason: 'planned window done' })
    }
  }
  if (d.emergency) return { proposals, alerts, close }
  if (st.lastPlanClock !== null && clock - st.lastPlanClock < 1) return { proposals, alerts, close } // plan once per sim minute
  st.lastPlanClock = clock

  const obs: PlannerObs = { t: clock, set_end: st.setEndClock, bars: {}, activations: {} }
  // The planner and its walk matrix use public_id; the live state uses UUIDs.
  const publicId = (id: string) => ENTITY_BY_ID[id]?.public_id ?? id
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
    .filter((q) => isOpenQuest(q) && !closing.has(q.quest_id) && p.bars.includes(publicId(q.from_entity)))
    .map((q) => ({ id: q.quest_id, from_entity: publicId(q.from_entity), to_entity: publicId(q.to_entity), accepts: q.accepts,
      kind: (ENTITY_BY_ID[q.to_entity]?.kind === 'bar' ? 'bar' : 'activation') as 'bar' | 'activation' }))

  const res = plan(obs, open, p, st.mem, st.params)

  for (const b of p.bars) {
    const s = d.entities[entityId(b)]
    s.forecast_wait_10 = res.peak[b]
    s.flag = res.flags[b] ? 'bottleneck' : 'none'
    // confidence: share of a surge-scaled ensemble that crosses T_on would be better (doc 04);
    // for now a monotone map of the margin over the threshold, labelled as such on /ops
    s.confidence = res.flags[b] ? Math.min(0.95, 0.5 + (res.peak[b] - (st.params.T_on ?? 12)) / 20) : 0
  }
  for (const c of res.close) close.push({ quest_id: c.id, reason: c.reason === 'source_cleared' ? 'queue back to normal' : 'better destination found' })

  for (const q of res.create) {
    const ids = { ...q, from_entity: entityId(q.from_entity), to_entity: entityId(q.to_entity) }
    const waitNow = Math.round(d.entities[ids.from_entity].wait_min)
    const c = copy(ids, waitNow)
    proposals.push({
      from_entity: ids.from_entity,
      to_entity: ids.to_entity,
      reward_lei: q.reward_lei,
      title: c.en.title,
      body: c.en.body,
      copy: c,
      risk_tier: q.risk_tier,
      window_min: q.window_min,
      cap: q.cap,
      alert: `${entityName(ids.from_entity)} forecast to reach ${Math.round(res.peak[q.from_entity])} min. ` +
        `Move ${q.cap} people → ${entityName(ids.to_entity)} (${q.kind === 'bar' ? 'substitute bar' : 'come back later'}), ` +
        `${q.reward_lei ? q.reward_lei + ' lei' : 'info only'}, ${q.risk_tier} risk.`,
    })
    // created clock is keyed later by the caller's quest_id; we key by from->to until then
    st.created[`${ids.from_entity}->${ids.to_entity}@${clock}`] = { clock, life: q.life_min }
  }
  return { proposals, alerts, close }
}

/** Call after the caller has created the quests from `proposals`, so planned lives can be enforced. */
export function registerCreated(st: V2State, quest_id: string, from: string, to: string, clock: number) {
  for (const [key, v] of Object.entries(st.created)) {
    if (key.startsWith(`${from}->${to}@`)) {
      st.created[quest_id] = v
      delete st.created[key]
      return
    }
  }
  st.created[quest_id] = { clock, life: 5 }
}

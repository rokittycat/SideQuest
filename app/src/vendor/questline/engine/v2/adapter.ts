// Connects the v2 planner to the sim host (mock and Supabase). Same Proposal shape the server
// expects, plus the quests to close. The planner also sets forecast / flag / confidence on the bars.
import { SET_END_MIN, type Proposal } from '../engine'
import { isOpenQuest, type LiveState } from '../../lib/types'
import { alcoholAt, competes } from '../../lib/sponsors'
import { SCENARIO, ENTITY_BY_ID, entityId, entityName } from '../../lib/entities'
import { newMemory, plan, type HoldReason, type NewQuest, type PlannerMemory, type PlannerObs, type PlannerParams } from './planner'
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
  shownSince: Record<string, number> // quest_id -> sim clock when first seen as a proposal or quest (a shown card stays put for MIN_LIFE_MIN)
  holdSent: Record<string, number> // bar -> return wait in the last 'holding' alert (alerts once per hold, again on a material change)
  bars: Record<string, { forecast_wait_10: number; flag: 'bottleneck' | 'none'; confidence: number; hold: string | null }>
}

// The planner sizes the reward in lei (its model of what a partner's free item is worth). Fans never see lei:
// the reward on the card is the partner's own item at the destination (ACTIVATION_ITEM), funded by that partner.
const PARAMS: Partial<PlannerParams> = { ...TUNED_PARAMS }

// Scripted /admin night: the set ends SET_END_MIN minutes after the night starts (engine.ts). The planner is given that published time.
const SCRIPTED_SET_END = SCENARIO.start_clock + SET_END_MIN

// Crowd quests always wait for an operator. They stay open at least this long (sim minutes) before the planner may close them.
const MIN_LIFE_MIN = 6

type Item = { name: string; reward: 'sample' | 'merch' | 'fast_lane' | 'ride_pass'; en: string; ro: string }
// 'sample' = a free try of the activation; 'ride_pass' only for the ride
const ACTIVATION_ITEM: Record<string, Item> = {
  'aryo-gaming': { name: 'Aryo Gaming', reward: 'sample', en: 'a free 15-minute gaming session', ro: 'o sesiune gratuită de gaming de 15 minute' },
  'hype-play': { name: 'Hype Play', reward: 'sample', en: 'a free play-zone token', ro: 'un jeton gratuit pentru zona de joacă' },
  'energy-games-roller-rink': { name: 'Energy Games Roller Rink', reward: 'sample', en: 'a free skate rental', ro: 'închiriere gratuită de patine' },
  'ferris-wheel': { name: 'Ferris wheel', reward: 'ride_pass', en: 'a free ride', ro: 'o tură gratuită' },
}

export function createV2State(): V2State {
  return { profile: PROFILES.nibiru, params: PARAMS, mem: newMemory(), lastPlanClock: null, setEndClock: SCRIPTED_SET_END, lastQueue: {}, planned: {}, shownSince: {}, holdSent: {}, bars: {} }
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

const hhmm = (clock: number) => {
  const m = Math.round(clock) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Why the planner has not sent anyone yet, grounded only in its own forecast. */
function holdText(h: HoldReason, clock: number) {
  const back = Math.round(h.return_in_min)
  const when = h.act_in_min === null ? 'not within the next 45 min' : h.act_in_min < 1 ? 'now' : `at about ${hhmm(clock + h.act_in_min)}`
  return `Holding: people sent now would be back in about ${back} min (${hhmm(clock + back)}) to a ${Math.round(h.return_wait)}-min queue. ` +
    `A time-shift is only sent when returns land on a queue under ${Math.round(h.limit)} min: ${when}.`
}

function copy(q: NewQuest, waitNow: number, item: Item | undefined) {
  const f = entityName(q.from_entity)
  const t = entityName(q.to_entity)
  const walk = Math.max(1, Math.round(q.walk_min))
  const bar = q.kind === 'bar'
  const gift = q.reward_lei > 0 && item ? item : null
  const en = gift ? ` ${item!.name} gives you ${gift.en}.` : ''
  const ro = gift ? ` ${item!.name} îți oferă ${gift.ro}.` : ''
  return {
    en: {
      title: bar ? `Skip the queue: ${t}` : `Side quest: ${t}`,
      body: bar
        ? `${f}: ~${waitNow} min wait. ${t} is ${walk} min away and much shorter: tap there within ${q.window_min} min.${en}`
        : `${f} is packed right now (~${waitNow} min). Go to ${t} (${walk} min) and tap within ${q.window_min} min.${en} The bar will be quieter when you're back.`,
    },
    ro: {
      title: bar ? `Sari peste coadă: ${t}` : `Misiune: ${t}`,
      body: bar
        ? `${f}: ~${waitNow} min de așteptare. ${t} e la ${walk} min și are coadă mult mai mică: atinge brățara acolo în ${q.window_min} min.${ro}`
        : `${f} e plin acum (~${waitNow} min). Mergi la ${t} (${walk} min) și atinge brățara în ${q.window_min} min.${ro} Barul va fi mai liber când te întorci.`,
    },
  }
}

export function proposeV2(d: LiveState, st: V2State): { proposals: Proposal[]; alerts: string[]; close: { quest_id: string; reason: string; status?: 'closed_expired' }[] } {
  // The planner and its walk matrix use public_id; the live state uses UUIDs.
  const publicId = (id: string) => ENTITY_BY_ID[id]?.public_id ?? id
  const proposals: Proposal[] = []
  const alerts: string[] = []
  const close: { quest_id: string; reason: string; status?: 'closed_expired' }[] = []
  const clock = d.sim.clock
  const p = st.profile

  // the clock went back: the night was reset
  if (st.lastPlanClock !== null && clock < st.lastPlanClock) Object.assign(st, createV2State())

  // An approved quest is never closed here because of its age: its window is the countdown ops and the LED show, and the
  // simulation ends it at that time, when it is full, or when ops closes it. The planner only withdraws it if its source cleared.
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

  for (const q of open) st.shownSince[q.id] ??= clock
  const res = plan(obs, open, p, st.mem, st.params)

  // An approved quest is never swapped for a better destination. A card still waiting for approval keeps its target, reward
  // and countdown for MIN_LIFE_MIN. Either way the planner only takes it back sooner if it became invalid: the source is no
  // longer congested (source_cleared), or, for a card not yet approved, the target is full.
  const sticky = new Set<string>()
  const proposedIds = new Set(d.quests.filter((q) => q.status === 'proposed').map((q) => q.quest_id)) // a pending card whose source cleared is invalid: withdraw it at once
  for (const q of d.quests) {
    if (q.campaign_id || !isOpenQuest(q)) continue
    if (q.status === 'approved') { sticky.add(q.quest_id); continue }
    const age = clock - (st.shownSince[q.quest_id] ?? clock)
    const targetFull = (d.entities[q.to_entity]?.fill ?? 0) >= 0.95
    if (age < MIN_LIFE_MIN && !targetFull) sticky.add(q.quest_id)
  }
  const keepFrom = new Set<string>()
  res.close = res.close.filter((c) => {
    if (c.reason !== 'better_destination' || !sticky.has(c.id)) return true
    keepFrom.add(open.find((o) => o.id === c.id)!.from_entity)
    return false
  })
  res.create = res.create.filter((c) => !keepFrom.has(c.from_entity))

  for (const b of p.bars) {
    const id = entityId(b)
    st.bars[id] = {
      // the forecast shown never sits below the return queue named in a holding message (the return is later than the horizon)
      forecast_wait_10: Math.max(res.peak[b], res.hold[b]?.return_wait ?? 0),
      flag: res.flags[b] ? 'bottleneck' : 'none',
      // how far over the threshold, not a probability
      confidence: res.flags[b] ? Math.min(0.95, 0.5 + (res.peak[b] - (st.params.T_on ?? 12)) / 20) : 0,
      hold: res.hold[b] ? holdText(res.hold[b], clock) : null,
    }
    const h = res.hold[b]
    // one alert per bar per hold: re-armed only when the flag clears or a quest is created from this bar
    if (!res.flags[b] || res.create.some((c) => c.from_entity === b)) delete st.holdSent[id]
    else if (h && st.holdSent[id] === undefined) {
      st.holdSent[id] = h.return_wait
      alerts.push(`${entityName(id)}: holding, people sent now would return to a ${Math.round(h.return_wait)}-min queue. ${holdText(h, clock).replace(/^Holding: /, '')}`)
    }
    Object.assign(d.entities[id], st.bars[id])
  }
  for (const c of res.close) {
    const src = c.reason === 'source_cleared'
    // a pending card may be taken back after its minimum life; an approved quest only when its source cleared
    if (src || clock - (st.shownSince[c.id] ?? -Infinity) >= MIN_LIFE_MIN) close.push({ quest_id: c.id, reason: src ? 'queue back to normal' : 'better destination found', status: 'closed_expired' })
  }

  for (const q of res.create) {
    const ids = { ...q, from_entity: entityId(q.from_entity), to_entity: entityId(q.to_entity) }
    const waitNow = Math.round(d.entities[ids.from_entity].wait_min)
    // a sponsor's place never sends people to a competitor in its category (targeting would refuse to offer it)
    if (competes(ids.from_entity, ids.to_entity)) continue
    const item = ACTIVATION_ITEM[q.to_entity]
    const c = copy(ids, waitNow, item)
    const reward = q.reward_lei > 0 && item
    proposals.push({
      from_entity: ids.from_entity,
      to_entity: ids.to_entity,
      title: c.en.title,
      body: c.en.body,
      copy: c,
      risk_tier: 'medium', // a crowd quest always waits for one operator click; the planner's own tier is not used for approval
      window_min: q.window_min,
      walk_min: Math.max(1, Math.round(q.walk_min)), // the walk the copy states (copy() above)
      cap: q.cap,
      reward_lei: q.reward_lei,
      partner: reward
        ? { demo: true, alcohol: alcoholAt(ids.to_entity), name: item.name, reward: item.reward, item: { en: item.en, ro: item.ro }, disclaimer: { en: `${item.name} funds this item. Demo data, not a real offer.`, ro: `${item.name} oferă acest articol. Date demo, nu o ofertă reală.` } }
        : null,
      alert: `${entityName(ids.from_entity)} forecast to reach ${Math.round(res.peak[q.from_entity])} min. ` +
        `Move ${q.cap} people → ${entityName(ids.to_entity)} (${q.kind === 'bar' ? 'substitute bar' : 'come back later'}), ` +
        `${q.reward_lei > 0 && item ? `reward: ${item.en} (partner item, planner value ${q.reward_lei} lei)` : 'information only'}.`,
    })
    st.planned[`${ids.from_entity}->${ids.to_entity}`] = q.life_min
  }
  return { proposals, alerts, close }
}

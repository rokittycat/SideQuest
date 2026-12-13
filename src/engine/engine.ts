// The crowd-steering engine for the scripted demo night. Pure functions over a LiveState draft,
// shared by the in-browser mock and by the sim host that publishes to Supabase.
//   advance(): sense + predict   (entity numbers, flags, simulated agents following a quest)
//   propose(): the v1 rule picker. ./pick.ts chooses between it and ./v2 (URL ?engine=).
// Quest lifecycle (expiry, caps, density block) is NOT here: it is enforced server-side.
import { isOpenQuest, type LiveState, type Quest, type Wave } from '../lib/types'
import { SCENARIO, ENTITIES, entityId, walkMinutes, entityName } from '../lib/entities'

export const AGENTS_PER_SIM_MIN = 60
// Minutes off the hot bar's wait for each person a quest moves away (Overwatch quotes the same number)
export const WAIT_CUT_PER_PERSON = 0.03
export const FLAG_FORECAST_MIN = 17
export const QUEST_CAP = 600
export const REPROPOSE_AFTER_MS = 60_000
// Simulated minutes per real second at 1×: 1 real minute is 30 festival minutes
export const SIM_MIN_PER_SEC = 0.5
// One run of the simulation, in festival minutes from the start of the night
export const RUN_MIN = 60

const HEADLINER = SCENARIO.headliner_entity
const HOT_BAR = SCENARIO.hot_bar_entity
const QUIET = SCENARIO.quiet_entity
// The scripted night is one hour, 21:58-22:58. The headliner's set ends at minute 2 (22:00): the Ursus queue starts
// to build two minutes later (the walk), peaks at minute 12, holds two minutes and drains slowly (the simulator's own curve) to normal by minute 44.
// SCENARIO.headliner_end_clock (23:45) is the real timetable; the demo compresses it to fit the hour.
export const SET_END_MIN = 2
/** The hot bar's wait never shows under 3 min (a few people are always served), with or without quests. */
const HOT_WAIT_FLOOR = 3
const HEADLINER_END = SET_END_MIN

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const wobble = (t: number, seed: number, amp: number) => Math.sin(t * 0.9 + seed) * amp

// The run gives each entity category a turn to get crowded: a stand from minute 0, an activation
// from 10, the bar from 20. Stages stay busy behind it all; they never send people.
const CROWDED_STAND = entityId('cartofisserie-2')
const CROWDED_RIDE = entityId('ferris-wheel')
const CAMPAIGN_STANDS = new Set(['kaf', 'enterprise', 'burgr-factory'].map(entityId)) // kept quiet: room for visitors
/** 0.92 full between two minutes (filling over 2), otherwise the calm level. */
const turn = (t: number, from: number, to: number, calm: number) =>
  t >= from && t < to ? calm + (0.92 - calm) * clamp(from === 0 ? 1 : (t - from) / 2, 0, 1) : calm

/** A brand's simulated crowd at minute t of the night. */
export const brandFill = (w: Wave, t: number) => clamp(w.base + w.amp * Math.sin((2 * Math.PI * t) / w.period_min + w.phase), 0, 1)

export interface Proposal {
  from_entity: string
  to_entity: string
  title: string
  body: string
  copy: Quest['copy']
  risk_tier: Quest['risk_tier']
  window_min: number
  cap: number
  alert: string
  /** v2: the reward is the partner's own item at the destination, sized by the planner. Not set on v1 quests. */
  partner?: Quest['partner']
  reward_lei?: number
  walk_min?: number
}

export interface CarryRef {
  v: number
  /** Fractions of a fan per quest (joining, and arriving under the key `<quest_id>:in`), carried between ticks. */
  q?: Record<string, number>
}

/**
 * Simulated fans join an approved crowd quest at most at its cap over this many festival minutes, so a small quest
 * (the v2 planner's caps are about 17) stays on the board while people set off and walk over: 10 festival minutes are
 * 40 s at the presenter's 0.5 pace. A big quest (v1, cap 600) keeps the full AGENTS_PER_SIM_MIN.
 */
export const FILL_SPREAD_MIN = 10
/** Share of the simulated fans who set off and arrive. */
const ARRIVE_SHARE = 0.85

/** One approved crowd quest's simulated fans over dtSimMin: joins at the spread rate, then arrivals (carried, so a slow trickle still arrives). */
function followQuest(q: Quest, dtSimMin: number, carries: Record<string, number>) {
  const rate = Math.min(AGENTS_PER_SIM_MIN, q.cap / FILL_SPREAD_MIN)
  const c = (carries[q.quest_id] ?? 0) + rate * dtSimMin
  const whole = Math.floor(c)
  carries[q.quest_id] = c - whole
  const joined = Math.min(q.cap, q.accepts + whole) - q.accepts
  q.accepts += joined
  const a = (carries[`${q.quest_id}:in`] ?? 0) + joined * ARRIVE_SHARE
  const arrived = Math.floor(a)
  carries[`${q.quest_id}:in`] = a - arrived
  q.completed = Math.min(q.accepts, q.completed + arrived)
}

const RISE_MIN = 6
const HOLD_MIN = 2
const DECAY_MIN = 32
const smooth = (x: number) => x * x * (3 - 2 * x)
/** The Ursus queue after the set ends: rises from minute SET_END+2 to a 22 min peak, holds, then decays to normal. */
function hotBarBaseline(t: number) {
  const rise0 = SET_END_MIN + 2
  const x = clamp((t - rise0) / RISE_MIN, 0, 1)
  const y = clamp((t - (rise0 + RISE_MIN + HOLD_MIN)) / DECAY_MIN, 0, 1)
  const wait = 2 + 20 * smooth(x) * (1 - smooth(y))
  // Forecast confidence builds over the first minutes of the trend
  const rising = t >= rise0 - 1 && t < rise0 + RISE_MIN
  const slope = rising ? ((20 * 6 * x * (1 - x)) / RISE_MIN) * clamp((t - (rise0 - 1)) / 3, 0, 1) : 0
  return { wait, slope }
}

export function questCopy(from: string, to: string, wait: number) {
  const f = entityName(from)
  const t = entityName(to)
  const walk = walkMinutes(from, to)
  const en = {
    title: `Side quest: ${t}`,
    body: `${f}: ~${wait} min wait. ${t} is ${walk} min away: tap there within 5 min.`,
  }
  const ro = {
    title: `Misiune: ${t}`,
    body: `${f}: ~${wait} min de așteptare. ${t} e la ${walk} min distanță: atinge brățara acolo în 5 min.`,
  }
  return { title: en.title, body: en.body, copy: { en, ro } }
}

function movedFromHotBar(d: LiveState) {
  return d.quests.filter((q) => !q.campaign_id && q.from_entity === HOT_BAR && q.status !== 'proposed').reduce((n, q) => n + q.accepts, 0)
}

/**
 * advance() moves the simulated crowd only for quests from the hot bar (its queue maths). The v2 planner also proposes
 * quests from the other bars: their simulated fans follow an approved crowd quest at the same rate (accepts and
 * arrivals only). `carries` holds the fractions of a fan per quest between calls. Used by the mock and the Supabase feed.
 */
export function followOtherQuests(d: LiveState, dtSimMin: number, carries: Record<string, number>) {
  for (const q of d.quests) {
    if (q.campaign_id || q.status !== 'approved' || q.from_entity === HOT_BAR) continue
    followQuest(q, dtSimMin, carries)
  }
}

export function advance(d: LiveState, dtSimMin: number, carry: CarryRef) {
  d.sim.clock += dtSimMin
  const t = d.sim.clock - SCENARIO.start_clock
  const afterHeadliner = Math.max(0, t - HEADLINER_END)

  // Simulated agents follow an active quest away from the bottleneck
  for (const q of d.quests) {
    if (q.campaign_id || q.status !== 'approved' || q.from_entity !== HOT_BAR) continue
    followQuest(q, dtSimMin, (carry.q ??= {}))
  }

  const moved = movedFromHotBar(d)
  const base = hotBarBaseline(t)
  const hotWait = Math.max(HOT_WAIT_FLOOR, base.wait - moved * WAIT_CUT_PER_PERSON)
  const questActive = d.quests.some((q) => !q.campaign_id && q.status === 'approved' && q.from_entity === HOT_BAR)
  const hotForecast = clamp(hotWait + base.slope * 10 * (questActive ? 0.3 : 1), 0, 30)
  // the quiet place fills as people arrive there on any crowd quest (no faster than before: arrivals <= accepts)
  const arrivedQuiet = d.quests.filter((q) => !q.campaign_id && q.to_entity === QUIET).reduce((n, q) => n + q.completed, 0)
  const quietFill = clamp(0.22 + arrivedQuiet / 900 + wobble(t, 4, 0.01), 0, 1)

  ENTITIES.forEach((z, i) => {
    const s = d.entities[z.id]
    if (z.id === HEADLINER) {
      s.fill = clamp(t < HEADLINER_END ? 0.92 : 0.92 - afterHeadliner * 0.05, 0.4, 1)
      s.wait_min = 1
    } else if (z.id === HOT_BAR) {
      s.wait_min = hotWait
      s.forecast_wait_10 = hotForecast
      s.fill = clamp(hotWait / 22, 0.1, 1)
    } else if (z.id === CROWDED_STAND) {
      s.fill = turn(t, 0, 10, 0.4)
      s.wait_min = 1
    } else if (z.id === CROWDED_RIDE) {
      s.fill = turn(t, 10, 20, 0.45)
      s.wait_min = 1
    } else if (CAMPAIGN_STANDS.has(z.id)) {
      s.fill = 0.3
      s.wait_min = 1
    } else if (z.id === QUIET) {
      s.fill = quietFill
      s.wait_min = 1 + quietFill * 3
    } else if (z.kind === 'bar') {
      s.wait_min = 6 + Math.min(3, afterHeadliner * 0.4) + wobble(t, i, 0.6)
      s.fill = clamp(s.wait_min / 22, 0.1, 1)
    } else if (z.wave) {
      s.fill = Math.min(0.75, brandFill(z.wave, t)) // only a category's turn makes a stand crowded
      s.wait_min = 1
    } else if (z.idle_fill != null) {
      // Nothing on: a few people around, unaffected by the headliner ending elsewhere
      s.fill = clamp(z.idle_fill + wobble(t, i, 0.005), 0, 1)
      s.wait_min = 1
    } else {
      s.fill = clamp(0.45 + Math.min(0.15, afterHeadliner * 0.02) + wobble(t, i, 0.04), 0, 1)
      s.wait_min = 1
    }
    if (z.id !== HOT_BAR) s.forecast_wait_10 = s.wait_min + (z.kind === 'bar' && t > 6 && t < 12 ? 2 : 0)

    if (s.forecast_wait_10 >= FLAG_FORECAST_MIN) {
      s.flag = 'bottleneck'
      s.confidence = clamp(0.5 + (s.forecast_wait_10 - FLAG_FORECAST_MIN) / 20, 0.5, 0.95)
    } else if ((z.kind === 'activation' || z.kind === 'stage') && s.fill < 0.3) {
      s.flag = 'quiet'
      s.confidence = 0.7
    } else {
      s.flag = 'none'
      s.confidence = 0
    }
    // Spec 4.4: density = occupancy / capacity; queue length from wait and service rate (Little's Law)
    s.occupancy = Math.round(s.fill * z.capacity)
    s.queue_len = z.service_rate ? Math.round(s.wait_min * z.service_rate) : 0
  })

  // Impact (people moved, queue minutes saved) is not worked out here: ./distill.ts does it from the arrivals.

  const last = d.history[d.history.length - 1]
  if (!last || d.sim.clock - last.clock >= 0.5) {
    d.history = [
      ...d.history,
      // the same floor as the actual wait: without it the no-quest line sat under the actual one before and after the peak
      { clock: d.sim.clock, actual: hotWait, forecast_no_quest: clamp(Math.max(HOT_WAIT_FLOOR, base.wait), 0, 30) },
    ].slice(-120)
  }
}

// Rule-based quest picker: for each bottleneck with no open or recent quest, send people to the
// emptiest activation entity below 50% full. The LLM (when added) only writes the copy, never the destination.
export function propose(d: LiveState, now: number): { proposals: Proposal[]; alerts: string[] } {
  const proposals: Proposal[] = []
  const alerts: string[] = []
  if (d.emergency) return { proposals, alerts }
  for (const z of ENTITIES) {
    const s = d.entities[z.id]
    if (s.flag !== 'bottleneck') continue
    const open = d.quests.some((q) => !q.campaign_id && q.from_entity === z.id && isOpenQuest(q))
    const recent = d.quests.some((q) => !q.campaign_id && q.from_entity === z.id && now - q.created_at < REPROPOSE_AFTER_MS)
    if (open || recent) continue
    const dest = ENTITIES.filter((c) => c.kind === 'activation' && c.quest_allowed && d.entities[c.id].fill < 0.5).sort(
      (a, b) => d.entities[a.id].fill - d.entities[b.id].fill,
    )[0]
    if (!dest) {
      alerts.push(`Bottleneck at ${z.name}, no destination below density cap`)
      continue
    }
    const wait = Math.round(Math.min(s.forecast_wait_10, 25))
    proposals.push({
      from_entity: z.id,
      to_entity: dest.id,
      ...questCopy(z.id, dest.id, wait),
      risk_tier: QUEST_CAP > 500 ? 'medium' : 'low',
      window_min: 5,
      cap: QUEST_CAP,
      alert: `Bottleneck forming at ${z.name}: forecast ${Math.round(s.forecast_wait_10)} min, ${Math.round(s.forecast_wait_10 - FLAG_FORECAST_MIN)} min over the limit. Quest proposed → ${dest.name}.`,
    })
  }
  return { proposals, alerts }
}

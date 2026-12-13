// Overwatch, step 1: the situation snapshot. A pure function of what /ops already shows (the
// LiveState and the ops view of partner campaigns). Counts only: no wristband ids, no profiles.
// The same object is shown to ops ("What Overwatch sees") and sent to the language model.
import type { OpsCampaignView, TargetingSummary } from '../backend/partnerTypes'
import { RUN_MIN, SIM_MIN_PER_SEC } from '../engine/engine'
import { ENGINE } from '../engine/pick'
import { ENTITIES, ENTITY_BY_ID, SCENARIO, entityId, formatClock } from '../lib/entities'
import type { EntityKind, LiveState } from '../lib/types'
import { simPhones } from '../lib/phones'
import { fillText, isOverCapacity } from '../lib/capacity'
import { reasonText, type Lift } from '../lib/targeting'
import { SETS } from './sets'

/** English names for places whose own name is Romanian, as the LED's English lines use them. */
const ENGLISH: Record<string, string> = { 'ferris-wheel': 'Ferris wheel' }
/** A place as Overwatch names it: the English name when there is one. */
export const placeName = (id: string) => {
  const z = ENTITY_BY_ID[id]
  return (z && ENGLISH[z.public_id]) ?? z?.name ?? 'unknown place'
}

/** Risk rules. Each has a fixed threshold; docs/overwatch.md lists them. */
export const RULES = {
  /** At or above this share of capacity (and not over it) a place reads "near capacity": a warning, not a safety flag. */
  NEAR_FILL: 0.9,
  /** The density cap: quests stop sending people to a place this full (tapRules DENSITY_CAP). */
  FULL_FILL: 0.8,
  /** A queue is growing fast when the 10 minute forecast is this many minutes above the wait now. */
  RISING_MIN: 4,
  /** A set that ends within this many minutes is flagged: its crowd heads for the bars. */
  SET_END_SOON_MIN: 15,
}

export type Level = 'safety' | 'warn' | 'info'

export interface Risk {
  key: string
  level: Level
  rule: 'density_safety' | 'density_full' | 'queue_bottleneck' | 'queue_rising' | 'quiet' | 'set_ending'
  place: string
  text: string
}

export interface QueueRow {
  place: string
  kind: EntityKind
  wait_min: number
  /** The wait ahead: v1's trend line, or the v2 planner's forecast peak (see AHEAD). */
  ahead_min: number
  people_waiting: number
  trend: 'rising' | 'steady' | 'falling'
}

export interface ZoneRow {
  place: string
  kind: EntityKind
  fill_pct: number
  people: number
  capacity: number
}

export interface QuestRow {
  ref: string // short, stable within the run: Q1, Q2 ...
  from: string
  to: string
  status: 'waiting for approval' | 'live' | 'closed'
  closed_reason: string | null
  sent: number
  accepted: number
  walked: number // tapped in at the destination
  declined: number
  cap: number
  started: string
}

export interface CampaignRow {
  partner: string
  stand: string
  type: string
  reward: string
  status: 'waiting for ops' | 'live' | 'on screen now' | 'switched off'
  /** Counts under 50 are not shown (null), as on the rest of /ops. */
  offered: number | null
  accepted: number | null
  visits: number | null
  stock: number
  stock_left: number | null
}

/** How one quest's offers were targeted (Targeting's fixed rules): counts and reasons, never who. */
export interface TargetingRow {
  quest: string
  offered: number
  held_out: number
  /** From the latest decision: fans near the source who passed the rules, and those ranked below the free slots. */
  eligible: number
  ranked_out: number
  /** Why other fans near the source could not get it, counted. */
  excluded: Record<string, number>
  /** Why the offered fans were picked, counted (several reasons per fan). */
  why_offered: Record<string, number>
  arrived: LiftRow
}
export interface LiftRow {
  offered: string
  held_out: string
  /** Percentage points; null while fewer than LIFT_MIN_HELD_OUT are held out ("too few to say"). */
  lift_pts: number | null
  note?: string
}

/** Below this many held-out fans a difference in arrival rates is noise: say "too few to say", not a number. */
export const LIFT_MIN_HELD_OUT = 30

export interface Holding {
  place: string
  wait_min: number
  ahead_min: number
  /** The planner's own reason when it gives one (EntityState.hold), otherwise null. */
  reason: string | null
  /** From the reason: the queue people sent now would return to, and the planner's limit for returns (min). */
  return_queue_min: number | null
  limit_min: number | null
  /** One line for the panel. */
  short: string
}

export interface Snapshot {
  /** What the numbers are: the scripted demo night, or taps from real fans. */
  data: string
  definitions: Record<string, string>
  clock: string
  clock_min: number
  run: { running: boolean; minutes_left: number }
  emergency: string | null
  queues: QueueRow[]
  zones: ZoneRow[]
  sets: { stage: string; title: string; starts: string; ends: string; status: 'on now' | 'next' | 'ended'; minutes: number }[]
  quests: QuestRow[]
  partner_campaigns: CampaignRow[]
  impact: { people_moved: number }
  /** Which picker proposes quests, and where it has flagged a rush but not proposed one yet. */
  engine: { picker: string; holding: Holding[] }
  /** Counts only: Overwatch never sees a position. */
  phones: { sharing_location: number | null; simulated_on_map: number }
  /** Targeting's per-quest counts and the holdout comparison; null while not loaded. */
  targeting: { quests: TargetingRow[]; all_quests: LiftRow } | null
  risks: Risk[]
}

/**
 * Which engine runs the night. The director tab decides, by its own ?engine=, so this tab's URL may differ:
 * read it from the shared state when it shows (the v2 planner writes EntityState.hold on the bars, null when
 * not holding; the v1 rule never does), else from this tab.
 */
export function engineOf(state: LiveState): 'v1' | 'v2' {
  const bars = ENTITIES.filter((z) => z.kind === 'bar').map((z) => state.entities[z.id]).filter(Boolean)
  if (bars.some((b) => b.hold !== undefined)) return 'v2'
  if (bars.some((b) => b.flag === 'bottleneck')) return 'v1'
  return ENGINE
}

let running: 'v1' | 'v2' = ENGINE
/** Called by buildSnapshot: the wording below follows the engine that runs the night. */
export function setRunningEngine(e: 'v1' | 'v2') {
  running = e
}
export const runningEngine = () => running

/** How to name the "wait ahead" figure: it is a trend line under the v1 rule and a forecast under the v2 planner. */
export const AHEAD = {
  says: (n: number) => (running === 'v2' ? `the planner forecasts a ${n} min peak` : `trend says ${n} min in 10 min`),
  short: (n: number) => (running === 'v2' ? `${n} min forecast peak` : `${n} min on the 10 minute trend`),
  get atApproval() {
    return running === 'v2' ? "The planner's forecast at approval was" : 'The trend at approval said'
  },
}

// Said to the model with every snapshot, so it names each figure for what it is.
export const DEFINITIONS = {
  get ahead_min() {
    return running === 'v2'
      ? "the planner's forecast of the peak wait over the next minutes (a queue model with the join rate estimated from the taps); a model forecast, not a guarantee"
      : "a trend line, the wait now plus the last minute's rise carried 10 minutes on; not a probabilistic forecast"
  },
  fill_pct: 'people against the set capacity of the place, not people per square metre',
  get bottleneck() {
    return running === 'v2' ? "a bar the planner flags: its forecast peak is above the planner's threshold" : 'a bar whose 10 minute trend is at or above 17 min'
  },
  get destination() {
    return running === 'v2'
      ? 'the planner picks the destination that saves the most expected queue-minutes without passing the density cap'
      : 'the quest engine (rule v1) sends people to the emptiest activation (a game place) under 50% full; stages, bars and brand stands are never destinations'
  },
  phones: 'sharing_location: real phones whose owners turned location on (a count; positions are never sent here). simulated_on_map: simulated phones drawn on the ops map',
  offers: 'a quest is offered to the next eligible fans who tap the source reader: opted in, 18+ for partner items, never twice in 3 minutes',
  targeting:
    'who gets an offer is decided by fixed rules (near the source reader or phone, interests, walking minutes), not by the language model. About 10% of the fans who qualify are held out as a comparison group and get no offer. arrived: how many of each group tapped in at the destination; lift_pts: the arrival rate of the offered minus that of the held out, in percentage points, given only from 30 held-out fans (else "too few to say"). Tonight both groups are simulated demo fans. A fan\'s first quest since linking (welcome) is never held out and is left out of the comparison',
}

export function liftRow(l: Lift): LiftRow {
  const enough = l.holdout.fans >= LIFT_MIN_HELD_OUT && l.offered.fans > 0
  return {
    offered: `${l.offered.arrived} of ${l.offered.fans}`,
    held_out: `${l.holdout.arrived} of ${l.holdout.fans}`,
    lift_pts: enough ? l.lift_pts : null,
    ...(enough ? {} : { note: `too few held out to say (under ${LIFT_MIN_HELD_OUT})` }),
  }
}

const EXCLUDED_WORD: Record<string, string> = {
  not_near: 'not near the source',
  decided: 'already offered or held out',
  cooldown: 'had an offer in the last 3 minutes',
  no_profile: 'no profile',
  not_opted_in: 'not opted in',
  under_18: 'under 18',
  alcohol_under_18: 'under 18 (alcohol)',
  language: 'language',
  audience: "outside the partner's audience",
}
function targetingRows(t: TargetingSummary, state: LiveState, refs: Map<string, string>, name: (id: string) => string) {
  return t.quests
    .filter((q) => !q.campaign_id && refs.has(q.quest_id) && state.quests.some((x) => x.quest_id === q.quest_id))
    .map((q): TargetingRow => {
      const why: Record<string, number> = {}
      for (const [code, n] of Object.entries(q.reasons)) why[code === 'walk' ? 'a short walk' : reasonText([code], name(q.from_entity))] = n
      const excluded: Record<string, number> = {}
      for (const [code, n] of Object.entries(q.excluded)) excluded[EXCLUDED_WORD[code] ?? code.replace(/_/g, ' ')] = n
      return { quest: refs.get(q.quest_id)!, offered: q.offered, held_out: q.holdout, eligible: q.eligible, ranked_out: q.ranked_out, excluded, why_offered: why, arrived: liftRow(q.lift) }
    })
}

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
const pct = (f: number) => Math.round(f * 100)

/** Short refs for crowd quests, in the order they were created this run. */
export function questRefs(state: LiveState): Map<string, string> {
  const crowd = state.quests.filter((q) => !q.campaign_id).sort((a, b) => a.created_at - b.created_at)
  return new Map(crowd.map((q, i) => [q.quest_id, `Q${i + 1}`]))
}

const STATUS: Record<string, QuestRow['status']> = { proposed: 'waiting for approval', approved: 'live' }

export function buildSnapshot(
  state: LiveState,
  campaigns: OpsCampaignView[] | undefined,
  sharedPhones?: number | null,
  targeting?: TargetingSummary | null,
): Snapshot {
  setRunningEngine(engineOf(state))
  const clock = state.sim.clock
  const refs = questRefs(state)
  const name = placeName

  const queues: QueueRow[] = ENTITIES.filter((z) => z.service_rate).map((z) => {
    const s = state.entities[z.id]
    const gap = s.forecast_wait_10 - s.wait_min
    return {
      place: placeName(z.id),
      kind: z.kind,
      wait_min: round(s.wait_min),
      ahead_min: round(s.forecast_wait_10),
      people_waiting: s.queue_len,
      trend: gap >= 1 ? 'rising' : gap <= -1 ? 'falling' : 'steady',
    }
  })

  const zones: ZoneRow[] = ENTITIES.map((z) => {
    const s = state.entities[z.id]
    return { place: placeName(z.id), kind: z.kind, fill_pct: z.capacity ? Math.round((s.occupancy / z.capacity) * 100) : pct(s.fill), people: s.occupancy, capacity: z.capacity }
  }).sort((a, b) => b.fill_pct - a.fill_pct)

  const sets = SETS.map((e) => {
    const status: 'on now' | 'next' | 'ended' = clock < e.start ? 'next' : clock < e.end ? 'on now' : 'ended'
    const minutes = Math.round(status === 'next' ? e.start - clock : status === 'on now' ? e.end - clock : clock - e.end)
    return { stage: name(e.entity_id), title: e.title, starts: formatClock(e.start), ends: formatClock(e.end), status, minutes }
  }).filter((s) => s.status !== 'ended' || s.minutes <= 30)

  const quests: QuestRow[] = state.quests
    .filter((q) => !q.campaign_id)
    .map((q) => {
      const offers = state.offers.filter((o) => o.quest_id === q.quest_id).length
      return {
        ref: refs.get(q.quest_id)!,
        from: name(q.from_entity),
        to: name(q.to_entity),
        status: STATUS[q.status] ?? 'closed',
        closed_reason: q.closed_reason,
        // simulated agents accept without a phone card, so "sent" is never below the answers
        sent: Math.max(offers, q.accepts + q.declined),
        accepted: q.accepts,
        walked: q.completed,
        declined: q.declined,
        cap: q.cap,
        started: formatClock(clockAt(state, q.created_at)),
      }
    })

  const partner_campaigns: CampaignRow[] = (campaigns ?? [])
    .filter((c) => c.status === 'pending' || c.status === 'live' || (c.status === 'paused' && !c.demo))
    .map((c) => ({
      partner: c.partner_name,
      stand: name(c.stand_id),
      type: c.type,
      reward: c.reward,
      status: c.status === 'pending' ? 'waiting for ops' : c.status === 'paused' ? 'switched off' : c.promoted ? 'on screen now' : 'live',
      offered: c.results?.offered ?? null,
      accepted: c.results?.accepted ?? null,
      visits: c.results?.completed ?? null,
      stock: c.cap,
      stock_left: c.results?.completed == null ? null : Math.max(0, c.cap - c.results.completed),
    }))

  return {
    data:
      state.feed || state.sim.running
        ? `simulated crowd: the scripted demo night (${formatClock(SCENARIO.start_clock)} to ${formatClock(SCENARIO.start_clock + RUN_MIN)}${(state.sim.night ?? 1) > 1 ? `, run ${state.sim.night}` : ''}), plus any phones tapping`
        : 'live state, simulation not running',
    definitions: { ...DEFINITIONS },
    clock: formatClock(clock),
    clock_min: round(clock, 2),
    run: { running: state.sim.running, minutes_left: Math.max(0, round(SCENARIO.start_clock + RUN_MIN - clock)) },
    emergency: state.emergency,
    queues,
    zones,
    sets,
    quests,
    partner_campaigns,
    impact: { people_moved: state.impact.people_moved },
    engine: { picker: running === 'v2' ? 'planner (v2)' : 'rule (v1)', holding: findHolding(state) },
    phones: { sharing_location: sharedPhones ?? null, simulated_on_map: simPhones(ENTITIES, state).length },
    targeting: targeting ? { quests: targetingRows(targeting, state, refs, name), all_quests: liftRow(targeting.lift) } : null,
    risks: findRisks(state, sets),
  }
}

/** Festival clock at a wall-clock moment, from the current sim speed and presenter pace. */
function clockAt(state: LiveState, at: number): number {
  const secs = (Date.now() - at) / 1000
  return state.sim.running ? state.sim.clock - secs * SIM_MIN_PER_SEC * state.sim.speed * (state.sim.pace ?? 1) : state.sim.clock
}

/** v2 only: flagged bars with no quest open from them. v1 proposes at once, so it never holds. */
export function findHolding(state: LiveState, engine: 'v1' | 'v2' = engineOf(state)): Holding[] {
  if (engine !== 'v2' || state.emergency) return []
  return ENTITIES.filter((z) => z.kind === 'bar' && state.entities[z.id]?.flag === 'bottleneck')
    .filter((z) => !state.quests.some((q) => !q.campaign_id && q.from_entity === z.id && (q.status === 'proposed' || q.status === 'approved')))
    .map((z) => {
      const s = state.entities[z.id]
      // the planner's own words (EntityState.hold); older states only had its alert naming the bar
      const said = s.hold ?? state.alerts.find((a) => Date.now() - a.ts < 120_000 && a.text.includes(z.name) && /hold|wait|return|come back/i.test(a.text))?.text
      const back = said?.match(/to an? (\d+)-min queue/)?.[1]
      const limit = said?.match(/under (\d+) min/)?.[1]
      const h = {
        place: placeName(z.id), wait_min: Math.round(s.wait_min), ahead_min: Math.round(s.forecast_wait_10), reason: said ?? null,
        return_queue_min: back ? Number(back) : null, limit_min: limit ? Number(limit) : null,
      }
      return { ...h, short: holdLine(h) }
    })
    .sort((a, b) => b.ahead_min - a.ahead_min)
}

function holdLine(h: Omit<Holding, 'short'>): string {
  if (h.return_queue_min != null && h.limit_min != null)
    return `Holding ${h.place}: anyone sent away now would come back to a ${h.return_queue_min}-min queue. A quest goes out when the line will be under ${h.limit_min} min on their return.`
  return `Holding ${h.place}: a ${h.ahead_min} min peak is coming; a quest goes out once sending people away pays off.`
}

export function findRisks(state: LiveState, sets: Snapshot['sets']): Risk[] {
  const risks: Risk[] = []
  for (const z of ENTITIES) {
    const s = state.entities[z.id]
    if (!s) continue
    const people = `${s.occupancy.toLocaleString('en-US')} of ${z.capacity.toLocaleString('en-US')}`
    // from occupancy and capacity, not the engine's fill (clamped at 100%): over capacity is the safety story
    // the same words as the ops figures (lib/capacity.ts): over capacity only above it; exactly full is "at capacity"
    if (isOverCapacity(s.occupancy, z.capacity)) {
      risks.push({ key: `safety:${z.id}`, level: 'safety', rule: 'density_safety', place: placeName(z.id), text: `${placeName(z.id)} is ${fillText(s.occupancy, z.capacity)}.` })
    } else if (z.capacity > 0 && Math.round(s.occupancy) === z.capacity) {
      risks.push({ key: `full:${z.id}`, level: 'warn', rule: 'density_full', place: placeName(z.id), text: `${placeName(z.id)} is at capacity: ${z.capacity} of ${z.capacity} (100%). Quests no longer send people there.` })
    } else if (z.capacity > 0 && s.occupancy / z.capacity >= RULES.NEAR_FILL) {
      // 90–100% is near capacity: only above capacity is a safety flag
      risks.push({ key: `full:${z.id}`, level: 'warn', rule: 'density_full', place: placeName(z.id), text: `${placeName(z.id)} is near capacity: ${people} (${Math.round((s.occupancy / z.capacity) * 100)}%). Quests no longer send people there.` })
    } else if (s.fill >= RULES.FULL_FILL) {
      risks.push({ key: `full:${z.id}`, level: 'warn', rule: 'density_full', place: placeName(z.id), text: `${placeName(z.id)} is ${pct(s.fill)}% of its set capacity (${people}). Quests no longer send people there.` })
    }
    if (s.flag === 'bottleneck') {
      risks.push({
        key: `bottleneck:${z.id}`, level: 'warn', rule: 'queue_bottleneck', place: placeName(z.id),
        text: `${placeName(z.id)}: ${Math.round(s.wait_min)} min wait now, ${AHEAD.says(Math.round(s.forecast_wait_10))}.`,
      })
    } else if (z.service_rate && s.forecast_wait_10 - s.wait_min >= RULES.RISING_MIN) {
      risks.push({
        key: `rising:${z.id}`, level: 'warn', rule: 'queue_rising', place: placeName(z.id),
        text: `${placeName(z.id)} queue is growing: ${Math.round(s.wait_min)} min now, ${AHEAD.short(Math.round(s.forecast_wait_10))}.`,
      })
    }
    if (s.flag === 'quiet' && z.quest_allowed) {
      risks.push({
        key: `quiet:${z.id}`, level: 'info', rule: 'quiet', place: placeName(z.id),
        text: `${placeName(z.id)} is quiet: ${pct(s.fill)}% full, room for ${Math.max(0, Math.round(RULES.FULL_FILL * z.capacity) - s.occupancy)} people.`,
      })
    }
  }
  for (const set of sets) {
    if (set.status === 'on now' && set.minutes <= RULES.SET_END_SOON_MIN) {
      risks.push({
        key: `set:${set.title}`, level: 'info', rule: 'set_ending', place: set.stage,
        text: `${set.title} ends in ${set.minutes} min (${set.ends}): expect a rush at the nearest bars.`,
      })
    }
  }
  const order: Record<Level, number> = { safety: 0, warn: 1, info: 2 }
  return risks.sort((a, b) => order[a.level] - order[b.level])
}

/** Every number the snapshot states, for checking the model's reply. */
export function factNumbers(value: unknown, out: number[] = []): number[] {
  if (typeof value === 'number') out.push(value)
  else if (typeof value === 'string') for (const m of value.matchAll(/\d+(?:[.,]\d+)?/g)) out.push(Number(m[0].replace(',', '')))
  else if (Array.isArray(value)) value.forEach((v) => factNumbers(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => factNumbers(v, out))
  return out
}

export const HOT_BAR = SCENARIO.hot_bar_entity
export const QUIET_PLACE = SCENARIO.quiet_entity
export { entityId }

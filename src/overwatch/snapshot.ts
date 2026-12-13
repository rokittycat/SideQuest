// Overwatch, step 1: the situation snapshot. A pure function of what /ops already shows (the
// LiveState and the ops view of partner campaigns). Counts only: no wristband ids, no profiles.
// The same object is shown to ops ("What Overwatch sees") and sent to the language model.
import type { OpsCampaignView } from '../backend/partnerTypes'
import { RUN_MIN } from '../engine/engine'
import { ENGINE } from '../engine/pick'
import { ENTITIES, ENTITY_BY_ID, SCENARIO, entityId, formatClock } from '../lib/entities'
import type { EntityKind, LiveState } from '../lib/types'
import { simPhones } from '../lib/phones'
import { SETS } from './sets'

/** Risk rules. Each has a fixed threshold; docs/overwatch.md lists them. */
export const RULES = {
  /** At or above this share of capacity a large area gets a staff safety check. */
  SAFETY_FILL: 0.9,
  /** Only areas this big: a full stand of 120 people is busy, not a crush risk. */
  SAFETY_MIN_CAPACITY: 1000,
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
  /** Trend line: the wait now plus the last minute's rise, carried 10 minutes on (crowd.ts). */
  trend_10_min: number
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
  /** Counts only: Overwatch never sees a position. */
  phones: { sharing_location: number | null; simulated_on_map: number }
  risks: Risk[]
}

// Said to the model with every snapshot, so it names each figure for what it is.
export const DEFINITIONS = {
  trend_10_min: "a trend line, the wait now plus the last minute's rise carried 10 minutes on; not a probabilistic forecast",
  fill_pct: 'people against the set capacity of the place, not people per square metre',
  bottleneck: 'a bar whose 10 minute trend is at or above 17 min',
  destination:
    ENGINE === 'v2'
      ? "the planner (?engine=v2) picks the destination that saves the most expected queue-minutes without passing the density cap"
      : 'the quest engine (rule v1) sends people to the emptiest activation (a game place) under 50% full; stages, bars and brand stands are never destinations',
  phones: 'sharing_location: real phones whose owners turned location on (a count; positions are never sent here). simulated_on_map: simulated phones drawn on the ops map',
  offers: 'a quest is offered to the next eligible fans who tap the source reader: opted in, 18+ for partner items, never twice in 3 minutes',
}

const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
const pct = (f: number) => Math.round(f * 100)

/** Short refs for crowd quests, in the order they were created this run. */
export function questRefs(state: LiveState): Map<string, string> {
  const crowd = state.quests.filter((q) => !q.campaign_id).sort((a, b) => a.created_at - b.created_at)
  return new Map(crowd.map((q, i) => [q.quest_id, `Q${i + 1}`]))
}

const STATUS: Record<string, QuestRow['status']> = { proposed: 'waiting for approval', approved: 'live' }

export function buildSnapshot(state: LiveState, campaigns: OpsCampaignView[] | undefined, sharedPhones?: number | null): Snapshot {
  const clock = state.sim.clock
  const refs = questRefs(state)
  const name = (id: string) => ENTITY_BY_ID[id]?.name ?? 'unknown place'

  const queues: QueueRow[] = ENTITIES.filter((z) => z.service_rate).map((z) => {
    const s = state.entities[z.id]
    const gap = s.forecast_wait_10 - s.wait_min
    return {
      place: z.name,
      kind: z.kind,
      wait_min: round(s.wait_min),
      trend_10_min: round(s.forecast_wait_10),
      people_waiting: s.queue_len,
      trend: gap >= 1 ? 'rising' : gap <= -1 ? 'falling' : 'steady',
    }
  })

  const zones: ZoneRow[] = ENTITIES.map((z) => {
    const s = state.entities[z.id]
    return { place: z.name, kind: z.kind, fill_pct: pct(s.fill), people: s.occupancy, capacity: z.capacity }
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
    data: state.feed || state.sim.running ? 'simulated crowd: the scripted demo night (22:00 to 22:30), plus any phones tapping' : 'live state, simulation not running',
    definitions: DEFINITIONS,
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
    phones: { sharing_location: sharedPhones ?? null, simulated_on_map: simPhones(ENTITIES, state).length },
    risks: findRisks(state, sets),
  }
}

/** Festival clock at a wall-clock moment, from the current sim speed (1 real second = 0.5 festival min at 1x). */
function clockAt(state: LiveState, at: number): number {
  const secs = (Date.now() - at) / 1000
  return state.sim.running ? state.sim.clock - secs * 0.5 * state.sim.speed : state.sim.clock
}

export function findRisks(state: LiveState, sets: Snapshot['sets']): Risk[] {
  const risks: Risk[] = []
  for (const z of ENTITIES) {
    const s = state.entities[z.id]
    if (!s) continue
    const people = `${s.occupancy.toLocaleString('en-US')} of ${z.capacity.toLocaleString('en-US')}`
    if (s.fill >= RULES.SAFETY_FILL && z.capacity >= RULES.SAFETY_MIN_CAPACITY) {
      risks.push({ key: `safety:${z.id}`, level: 'safety', rule: 'density_safety', place: z.name, text: `${z.name} is at ${pct(s.fill)}% of its set capacity (${people} people).` })
    } else if (s.fill >= RULES.FULL_FILL) {
      risks.push({ key: `full:${z.id}`, level: 'warn', rule: 'density_full', place: z.name, text: `${z.name} is ${pct(s.fill)}% of its set capacity (${people}). Quests no longer send people there.` })
    }
    if (s.flag === 'bottleneck') {
      risks.push({
        key: `bottleneck:${z.id}`, level: 'warn', rule: 'queue_bottleneck', place: z.name,
        text: `${z.name}: ${Math.round(s.wait_min)} min wait now, trend says ${Math.round(s.forecast_wait_10)} min in 10 min.`,
      })
    } else if (z.service_rate && s.forecast_wait_10 - s.wait_min >= RULES.RISING_MIN) {
      risks.push({
        key: `rising:${z.id}`, level: 'warn', rule: 'queue_rising', place: z.name,
        text: `${z.name} queue is growing: ${Math.round(s.wait_min)} min now, ${Math.round(s.forecast_wait_10)} min on the 10 minute trend.`,
      })
    }
    if (s.flag === 'quiet' && z.quest_allowed) {
      risks.push({
        key: `quiet:${z.id}`, level: 'info', rule: 'quiet', place: z.name,
        text: `${z.name} is quiet: ${pct(s.fill)}% full, room for ${Math.max(0, Math.round(RULES.FULL_FILL * z.capacity) - s.occupancy)} people.`,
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

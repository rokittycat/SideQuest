// Overwatch, step 2: recommended actions. Deterministic. Overwatch does not pick quests itself: the
// quest engine (src/engine/, run by the sim host) proposes them and the partner rules launch partner
// offers. Overwatch puts a reason, an expected effect and a cost on each, with numbers from the same
// models the simulation uses, and adds staff tasks for what software must not do (safety).
import type { OpsCampaignView } from '../backend/partnerTypes'
import mocks from '../data/mocks.json'
import { AGENTS_PER_SIM_MIN, FLAG_FORECAST_MIN, RUN_MIN, WAIT_CUT_PER_PERSON } from '../engine/engine'
import { ENTITY_BY_ID, SCENARIO, walkMinutes } from '../lib/entities'
import { questReward, questWalk } from '../lib/ledQuests'
import { REWARD_LABEL, TYPE_LABEL } from '../lib/partnerLabels'
import type { LiveState, Quest } from '../lib/types'
import { AHEAD, RULES, engineOf, placeName, questRefs, type Level, type Risk } from './snapshot'

export type ActionKind = 'approve_quest' | 'end_quest' | 'approve_campaign' | 'staff_task'

export interface Expect {
  from: string
  to: string
  people: number
  wait_cut_min: number
  wait_now_min: number
  forecast_min: number
  /** Where the expectation comes from, in words. */
  model: string
}

export interface Action {
  /** Stable across ticks, e.g. quest:<id>. The log and the UI use it. */
  key: string
  /** Short reference for the language model: A1, A2 ... Valid only with the list it came with. */
  ref: string
  kind: ActionKind
  level: Level
  title: string
  /** One line for the card, with one number; reason, effect and cost are behind "Why, effect and cost". */
  headline: string
  reason: string
  effect: string
  cost: string
  quest_id?: string
  campaign_id?: string
  expect?: Expect
}

/** A quest stops sending people at 80% (DENSITY_CAP); Overwatch suggests ending it a little before. */
export const END_QUEST_FILL = 0.7
/** The engine stops a hot bar's wait from falling below this (engine.ts advance). */
const MIN_WAIT = 3
/** A quest runs for 10 festival-minutes of walking at most (QUEST_DURATION_MS is 10 real minutes). */
const QUEST_MIN = 10

// Past nights (demo-data mocks): the share of partner offers that ended in a visit to the stand.
const PAST = mocks.history.reduce((a, h) => ({ offered: a.offered + h.offered, completed: a.completed + h.completed }), { offered: 0, completed: 0 })
export const PAST_VISIT_RATE = PAST.offered ? PAST.completed / PAST.offered : 0

const pct = (f: number) => Math.round(f * 100)
const name = placeName
const ORDER: Record<ActionKind, number> = { staff_task: 0, approve_quest: 1, end_quest: 2, approve_campaign: 3 }
const LEVEL: Record<Level, number> = { safety: 0, warn: 1, info: 2 }

/** What approving this quest should do, from the engine's own model of the hot bar. */
export function expectQuest(state: LiveState, q: Quest): Expect {
  const s = state.entities[q.from_entity]
  const z = ENTITY_BY_ID[q.from_entity]
  const minutesLeft = Math.max(0, SCENARIO.start_clock + RUN_MIN - state.sim.clock)
  const minutes = Math.min(QUEST_MIN, minutesLeft || QUEST_MIN)
  let people: number
  let cut: number
  let model: string
  if (q.from_entity === SCENARIO.hot_bar_entity) {
    // the simulated crowd follows a quest at AGENTS_PER_SIM_MIN people a minute
    people = Math.min(q.cap, Math.round(AGENTS_PER_SIM_MIN * minutes))
    cut = people * WAIT_CUT_PER_PERSON
    model = `Simulation model: ${AGENTS_PER_SIM_MIN} people a minute follow a quest (a fixed rate, not a measured uptake), each taking ${WAIT_CUT_PER_PERSON} min off the wait.`
  } else {
    // elsewhere: at most the people waiting; each one off the line saves 1 / service rate minutes (Little's Law)
    people = Math.min(q.cap, s.queue_len)
    cut = people / (z?.service_rate || 8)
    model = `At most the ${s.queue_len} people waiting, each saving 1/${z?.service_rate || 8} min (queue served at ${z?.service_rate || 8} a minute).`
  }
  cut = Math.max(0, Math.min(s.forecast_wait_10 - MIN_WAIT, cut))
  return {
    from: name(q.from_entity),
    to: name(q.to_entity),
    people,
    wait_cut_min: Math.round(cut),
    wait_now_min: Math.round(s.wait_min),
    forecast_min: Math.round(s.forecast_wait_10),
    model,
  }
}

export function buildActions(state: LiveState, campaigns: OpsCampaignView[] | undefined, risks: Risk[]): Action[] {
  const out: Omit<Action, 'ref' | 'headline'>[] = []
  const engine = engineOf(state)
  const refs = questRefs(state)
  const crowd = state.quests.filter((q) => !q.campaign_id)
  const open = (place: string) => crowd.filter((q) => (q.status === 'proposed' || q.status === 'approved') && (q.from_entity === place || q.to_entity === place))

  if (!state.emergency) {
    for (const q of crowd.filter((x) => x.status === 'proposed')) {
      const e = expectQuest(state, q)
      const s = state.entities[q.from_entity]
      const dest = state.entities[q.to_entity]
      out.push({
        key: `quest:${q.quest_id}`, kind: 'approve_quest', level: 'warn', quest_id: q.quest_id, expect: e,
        title: `Approve quest ${refs.get(q.quest_id)}: ${e.from} → ${e.to}`,
        reason:
          `${e.from}: ${e.wait_now_min} min wait, ${AHEAD.says(e.forecast_min)}` +
          (s.flag !== 'bottleneck' ? '' : engine === 'v2' ? ' (flagged by the planner)' : ` (${Math.max(0, e.forecast_min - FLAG_FORECAST_MIN)} min over the ${FLAG_FORECAST_MIN} min bottleneck line)`) +
          `. ${e.to} is ${pct(dest.fill)}% full, ${questWalk(q, walkMinutes(q.from_entity, q.to_entity))} min walk.`,
        effect:
          `Up to ${e.people} people move (cap ${q.cap}); ${e.from} wait ${e.wait_cut_min ? `−${e.wait_cut_min} min, about ${Math.max(MIN_WAIT, e.forecast_min - e.wait_cut_min)} min instead of ${e.forecast_min}` : 'about the same'}. ` +
          `On the LED wall, and offered to the next eligible fans who tap ${e.from}'s reader.`,
        cost: `${questCost(q)} Closes by itself if ${e.to} reaches ${pct(RULES.FULL_FILL)}% full.`,
      })
    }

    for (const q of crowd.filter((x) => x.status === 'approved')) {
      const fill = state.entities[q.to_entity]?.fill ?? 0
      if (fill < END_QUEST_FILL) continue
      out.push({
        key: `end:${q.quest_id}`, kind: 'end_quest', level: 'warn', quest_id: q.quest_id,
        title: `End quest ${refs.get(q.quest_id)}: ${name(q.to_entity)} is filling up`,
        reason: `${name(q.to_entity)} is ${pct(fill)}% full; the quest closes by itself at ${pct(RULES.FULL_FILL)}%. ${q.accepts} accepted, ${q.completed} arrived so far.`,
        effect: `Stops sending new people now. ${q.completed} people already moved stay counted.`,
        cost: 'No cost. People already on their way keep their reward.',
      })
    }
  }

  for (const r of risks) {
    const id = r.key.split(':')[1]
    if (r.rule === 'density_safety') {
      const leading = open(id).filter((q) => q.to_entity === id)
      out.push({
        key: `staff:${r.key}`, kind: 'staff_task', level: 'safety',
        title: `Flag for the safety officer: ${r.place}`,
        reason: r.text,
        effect: `The safety officer decides what to do there. ${leading.length ? `${leading.length} quest(s) still lead there: consider ending them.` : 'No quest or offer sends people there now.'}`,
        cost: 'A person decides. Overwatch only raises the flag.',
      })
    } else if (r.rule === 'queue_bottleneck' && engine === 'v1' && !state.emergency && open(id).every((q) => q.from_entity !== id)) {
      // (under the v2 planner a flagged bar with no quest is a deliberate hold, explained in the briefing)
      const s = state.entities[id]
      out.push({
        key: `staff:${r.key}`, kind: 'staff_task', level: 'warn',
        title: `Staff: open another till at ${r.place}`,
        reason: `${r.text} No quest is drawing people away${crowd.some((q) => q.from_entity === id) ? ' right now' : ' yet'}.`,
        effect: `One more till serves about ${ENTITY_BY_ID[id]?.service_rate ?? 8} more people a minute; ${s.queue_len} are waiting.`,
        cost: 'Staff action. Overwatch never does this by itself.',
      })
    }
  }

  for (const c of campaigns ?? []) {
    if (c.status !== 'pending') continue
    const near = c.estimate?.near
    const expected = c.estimate?.to_send == null ? null : Math.round(c.estimate.to_send * PAST_VISIT_RATE)
    out.push({
      key: `campaign:${c.campaign_id}`, kind: 'approve_campaign', level: 'info', campaign_id: c.campaign_id,
      title: `Approve partner campaign: ${c.partner_name} ${TYPE_LABEL[c.type].toLowerCase()}`,
      reason: `${near == null ? 'Under 50' : near} matching people near ${name(c.stand_id)} now; area ${c.estimate?.capacity === 'green' ? 'has room' : c.estimate?.capacity === 'amber' ? 'is getting busy' : 'is full'}.`,
      effect:
        `Launches by itself when a place within 5 min walk is crowded and the stand has room.` +
        (expected != null ? ` Past nights, ${pct(PAST_VISIT_RATE)}% of offers led to a visit: about ${expected} visits.` : ''),
      cost: `Partner-funded: up to ${c.cap} × ${REWARD_LABEL[c.reward].toLowerCase()} (their stock).`,
    })
  }

  return out
    .sort((a, b) => LEVEL[a.level] - LEVEL[b.level] || ORDER[a.kind] - ORDER[b.kind])
    .map((a, i) => ({ ...a, ref: `A${i + 1}`, headline: headline(state, a) }))
}

function headline(state: LiveState, a: Omit<Action, 'ref' | 'headline'>): string {
  const q = a.quest_id ? state.quests.find((x) => x.quest_id === a.quest_id) : undefined
  if (a.kind === 'approve_quest' && a.expect) {
    const e = a.expect
    const cut = e.wait_cut_min ? `, ${e.from} wait −${e.wait_cut_min} min` : ''
    const reward = q ? questReward(q) : null
    const pay = reward && q?.partner ? ` Reward: ${reward}, funded by ${q.partner.name}.` : ''
    return `Up to ${e.people} people move${cut}.${pay}`
  }
  return a.reason.match(/^[^.]*\d[^.]*\./)?.[0] ?? a.reason.split('. ')[0].replace(/\.?$/, '.')
}

/** Who pays for a quest's reward: none, or the destination partner's own item, one per arrival (demo data). */
export function questCost(q: LiveState['quests'][number]): string {
  const reward = questReward(q)
  if (!q.partner || !reward) return 'No partner cost: information only.'
  const value = (q as { reward_lei?: number }).reward_lei // the planner's proposal carries it; not every backend keeps it
  const lei = value ? ` The planner values it at ${value} lei.` : ''
  return `One ${reward.toLowerCase()} per arrival, funded by ${q.partner.name}${q.partner.demo ? ' (demo data)' : ''}.${lei}`
}

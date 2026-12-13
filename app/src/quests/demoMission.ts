// "Try your first quest" (Local demo only): find a quest that is live right now, put your dot at the
// place it starts from and tap your wristband there, so the quest is offered.
// It never changes the night's pace: the night is shared with the other demo tabs (/ops, /led).
// A fan with partner perks on gets a partner quest first; anyone else a crowd quest first.
// A quest whose source queue is worth leaving (GOOD_QUEUE_MIN) comes first; otherwise the best of that
// kind at any queue length, and the card then sells the perk, not the escape. If none is live yet, it
// waits at normal pace.
import type { Edition } from '@map/core/data.js'
import { getState } from '@vendor/mock/store'
import { mode } from '../live/mode'
import { placeIdOf } from '../live/entityIds'
import { position } from '../map/usePosition'
import { destinationOf } from '../map/crowd'
import { LEAD_MIN } from './missionCopy'

const PREFER = 'ursus-beer-station'
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export type DemoMissionResult = 'tapped' | 'not_local' | 'no_mission' | 'stopped'

type Source = { place: string; wait: number }

/** A source queue worth leaving, in minutes: the same bar as the card's lead line. */
export const GOOD_QUEUE_MIN = LEAD_MIN

/** Where an approved quest of this kind starts, the longest queue first (Ursus Beer Station on a tie), or null. */
function sourceOf(ed: Edition, partner: boolean): Source | null {
  const s = getState()
  const from = s.quests
    .filter((q) => !!q.campaign_id === partner && q.status === 'approved' && ed.placeById.has(placeIdOf(q.from_entity)))
    .map((q) => ({ place: placeIdOf(q.from_entity), wait: s.entities[q.from_entity]?.wait_min ?? 0 }))
    .sort((a, b) => b.wait - a.wait || Number(b.place === PREFER) - Number(a.place === PREFER))
  return from[0] ?? null
}

/** Where a live partner quest starts, the longest queue first, or null. */
export const partnerMissionSource = (ed: Edition) => sourceOf(ed, true)

/**
 * The quest to tap into: the fan's preferred kind first, then the other. Each list is longest queue
 * first, so a source queue worth leaving (GOOD_QUEUE_MIN, also the card's lead rule) wins whenever
 * one is live; below it the card drops the lead and sells the perk.
 */
export const firstQuestSource = (ed: Edition, partnerFirst: boolean): Source | null =>
  sourceOf(ed, partnerFirst) ?? sourceOf(ed, !partnerFirst)

export async function startDemoMission(
  quest: { tapAt(placeId: string): Promise<void> },
  ed: Edition,
  opts: { partnerFirst?: boolean; timeoutMs?: number; signal?: AbortSignal; sleep?: (ms: number) => Promise<void> } = {},
): Promise<DemoMissionResult> {
  if (mode !== 'local') return 'not_local' // Live: the festival's own sim host runs the crowd, not this phone
  const sleep = opts.sleep ?? realSleep
  const until = opts.timeoutMs == null ? Infinity : Date.now() + opts.timeoutMs
  let source = firstQuestSource(ed, opts.partnerFirst ?? true)
  while (!source) {
    if (opts.signal?.aborted) return 'stopped'
    if (Date.now() >= until) return 'no_mission'
    await sleep(500)
    source = firstQuestSource(ed, opts.partnerFirst ?? true)
  }
  if (opts.signal?.aborted) return 'stopped'
  position.setPos(destinationOf(ed.placeById.get(source.place)!))
  await quest.tapAt(source.place)
  return 'tapped'
}

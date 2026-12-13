// Distils the taps into the two history views on /ops: the wait chart and the impact card.
// Waits come from the crowd taps (./crowd.ts); people moved are the arrivals on crowd quests (the same count the card shows).
import { SCENARIO, ENTITY_BY_ID, walkMinutes } from '../lib/entities'
import type { HistoryPoint, LiveState } from '../lib/types'

/** Arrivals on one crowd quest so far (partner campaigns are not moves). */
export interface Move {
  quest_id?: string
  from_entity: string
  to_entity: string
  completed: number
}

/** Most queue minutes one person can be credited with: the hot bar's scripted peak is 22 min. */
export const SAVED_CAP_MIN = 20

/** Arrivals per quest this host has already credited. Kept by the caller between ticks; empty after a handover. */
export type Credited = Record<string, number>

const HOT = SCENARIO.hot_bar_entity
const key = (m: Move) => m.quest_id ?? `${m.from_entity}>${m.to_entity}`

/**
 * Updates d.impact and d.history. Returns the new chart point, or null if it is too soon for one.
 * Queue minutes saved is fixed per person when they arrive: the wait they left minus the wait where they went,
 * less the walk, capped at SAVED_CAP_MIN. The total changes only when someone arrives, never with the clock.
 */
export function distill(d: LiveState, moves: Move[], credited: Credited = {}): HistoryPoint | null {
  const wait = (id: string) => d.entities[id]?.wait_min ?? 0
  const saving = (m: Move) =>
    Math.min(SAVED_CAP_MIN, Math.max(0, wait(m.from_entity) - wait(m.to_entity) - walkMinutes(m.from_entity, m.to_entity)))
  const moved = moves.reduce((n, m) => n + m.completed, 0)
  const gained = moved - d.impact.people_moved
  if (gained > 0) {
    const fresh = moves.map((m) => ({ m, n: Math.max(0, m.completed - (credited[key(m)] ?? 0)) }))
    const freshSum = fresh.reduce((n, f) => n + f.n, 0)
    // a host that missed earlier arrivals (a handover) cannot tell which quest the new ones came from: use the average
    const add =
      freshSum === gained
        ? fresh.reduce((n, f) => n + f.n * saving(f.m), 0)
        : (gained * moves.reduce((n, m) => n + m.completed * saving(m), 0)) / moved
    d.impact = { people_moved: moved, queue_min_saved: d.impact.queue_min_saved + add }
  }
  for (const m of moves) credited[key(m)] = m.completed

  const last = d.history[d.history.length - 1]
  if (last && d.sim.clock - last.clock < 0.5) return null
  // without the quests, those people would still be in the hot bar's line
  const left = moves.filter((m) => m.from_entity === HOT).reduce((n, m) => n + m.completed, 0)
  const point = { clock: d.sim.clock, actual: wait(HOT), forecast_no_quest: wait(HOT) + left / (ENTITY_BY_ID[HOT]?.service_rate || 8) }
  d.history = [...d.history, point].slice(-120)
  return point
}

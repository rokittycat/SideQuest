// Distils the taps into the two history views on /ops: the wait chart and the impact card.
// Waits come from the crowd taps (./crowd.ts); people moved are the fans whose tap completed a quest.
import { SCENARIO, ENTITY_BY_ID, walkMinutes } from '../lib/entities'
import type { HistoryPoint, LiveState } from '../lib/types'

export interface Move {
  from_entity: string
  to_entity: string
  completed: number
}

const HOT = SCENARIO.hot_bar_entity

/** Updates d.impact and d.history. Returns the new chart point, or null if it is too soon for one. */
export function distill(d: LiveState, moves: Move[]): HistoryPoint | null {
  const wait = (id: string) => d.entities[id]?.wait_min ?? 0
  const moved = moves.reduce((n, m) => n + m.completed, 0)
  const gained = moved - d.impact.people_moved
  if (gained > 0) {
    // each new person saved the gap between the queue they left and the one they went to, less the walk (doc 07)
    const gap = moves.reduce((n, m) => n + m.completed * Math.max(0, wait(m.from_entity) - wait(m.to_entity) - walkMinutes(m.from_entity, m.to_entity)), 0) / moved
    d.impact = { people_moved: moved, queue_min_saved: d.impact.queue_min_saved + gained * gap }
  }

  const last = d.history[d.history.length - 1]
  if (last && d.sim.clock - last.clock < 0.5) return null
  // without the quests, those people would still be in the hot bar's line
  const left = moves.filter((m) => m.from_entity === HOT).reduce((n, m) => n + m.completed, 0)
  const point = { clock: d.sim.clock, actual: wait(HOT), forecast_no_quest: wait(HOT) + left / (ENTITY_BY_ID[HOT]?.service_rate || 8) }
  d.history = [...d.history, point].slice(-120)
  return point
}

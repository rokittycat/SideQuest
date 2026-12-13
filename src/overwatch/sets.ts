// Tonight's sets as festival clocks (minutes since 00:00; after midnight counts on past 1440).
import { SCENARIO } from '../lib/entities'

const NIGHT = SCENARIO.headliner_event.start.slice(0, 10) // 2026-09-04
const day0 = Date.parse(`${NIGHT}T00:00:00Z`)
const clockOf = (s: string) => (Date.parse(s.replace(' ', 'T') + 'Z') - day0) / 60_000

export interface SetTime {
  title: string
  entity_id: string
  start: number
  end: number
}

// The same story as the /ops header: the set at the headliner stage ended as the night starts, and the
// headliner (Smiley) is next. Other venues' events are left out so the briefing names nothing else.
const head = SCENARIO.headliner_event
export const SETS: SetTime[] = [
  { title: 'the previous set', entity_id: SCENARIO.headliner_entity, start: SCENARIO.start_clock - 60, end: SCENARIO.start_clock },
  { title: head.title.split(' @ ')[0], entity_id: SCENARIO.headliner_entity, start: clockOf(head.start), end: clockOf(head.end) },
]

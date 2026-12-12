// Tonight's sets (4 September, the demo night) from the NIBIRU event list in demo-data/events.json,
// as festival clocks (minutes since 00:00; after midnight counts on past 1440).
import events from '../../demo-data/events.json'
import { SCENARIO, entityId } from '../lib/entities'

const NIGHT = SCENARIO.headliner_event.start.slice(0, 10) // 2026-09-04
const day0 = Date.parse(`${NIGHT}T00:00:00Z`)
const clockOf = (s: string) => (Date.parse(s.replace(' ', 'T') + 'Z') - day0) / 60_000

// Where each venue in the event list is on the map
const STAGE: Record<string, string> = { 'Nibiru Promenade': 'center-stage', 'The Beer Garden': 'beer-garden' }

export interface SetTime {
  title: string
  entity_id: string
  start: number
  end: number
}

export const SETS: SetTime[] = events
  .filter((e) => e.start.startsWith(NIGHT) && STAGE[e.location])
  .map((e) => ({ title: e.title.split(' @ ')[0], entity_id: entityId(STAGE[e.location]), start: clockOf(e.start), end: clockOf(e.end) }))
  .sort((a, b) => a.start - b.start)

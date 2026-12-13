// Local demo only: while a quest card is open, the night holds for the fan.
// The vendored mock re-checks each partner launch on every tick and closes it (expiring the shown offer)
// as soon as the crowd at the source moves, so a fan reading the card for 20 s could press Start on a
// dead offer. Hold (the demo director's) freezes the festival clock and the crowd while taps, accepts
// and offers keep working, and the night stays "running" for every other screen.
// Live is untouched: the festival's sim host runs there, and an early close shows as "This offer ended".
import { getState } from '@vendor/mock/store'
import { backend, mode } from '../live/mode'
import type { Flow } from './questFlow'

/** Local demo: hold from the card through the quest and its completion screen; Done (back to idle) releases. */
export const keepsHold = (flow: Flow, cardOpen: boolean) =>
  cardOpen || flow.s === 'accepting' || flow.s === 'active' || flow.s === 'pending' || flow.s === 'complete'

/** Returns update(open): call it with whether an offer card is open. Releases only a Hold it set itself. */
export function offerHold() {
  let held = false
  return async (open: boolean) => {
    if (mode !== 'local' || !backend.demo) return
    const sim = getState().sim
    if (open && !held && sim.running && !sim.held) {
      held = true
      await backend.demo.setHold(true)
    } else if (!open && held) {
      held = false
      if (getState().sim.held) await backend.demo.setHold(false)
    }
  }
}

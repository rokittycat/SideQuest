// Local demo only: while a mission card is open, the festival clock waits for the fan.
// The vendored mock re-checks each partner launch on every tick and closes it (expiring the shown offer)
// as soon as the crowd at the source moves, so a fan reading the card for 20 s could press Start on a
// dead offer. Freezing the crowd while the card is open keeps the offer good until its own timer ends.
// Live is untouched: the festival's sim host runs there, and an early close shows as "This offer ended".
import { getState } from '@vendor/mock/store'
import { backend, mode } from '../live/mode'

/** Returns update(open): call it with whether an offer card is open. Resumes only a clock it paused itself. */
export function offerHold() {
  let held = false
  return async (open: boolean) => {
    if (mode !== 'local') return
    if (open && !held && getState().sim.running) {
      held = true
      await backend.setRunning(false)
    } else if (!open && held) {
      held = false
      await backend.setRunning(true)
    }
  }
}

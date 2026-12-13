// The fan app alone has no START button to press: a night that never started starts by itself.
import { getState } from '@vendor/mock/store'
import { SCENARIO } from '@vendor/lib/entities'
import { backend } from './mode'

export async function startNightIfNew() {
  const s = getState()
  if (!s.sim.running && !s.feed && s.sim.clock === SCENARIO.start_clock) await backend.setRunning(true)
}

// Local mode: this tab plays both of Alexa's roles: /admin (feedTick: moves the night on and sends its taps)
// and /ops (hostTick: works the crowd out from the taps, decides quests and delivers offers).
import { getState } from '@vendor/mock/store'
import { SCENARIO } from '@vendor/lib/entities'
import { backend } from './mode'

/**
 * Local plays the night at a quarter of /admin's pace, so a fan exploring the app alone gets about
 * 4 real minutes of night at 1x (40 s at 10x) instead of 1. The night itself is unchanged.
 */
export const LOCAL_PACE = 0.25

export async function localTick(tab_id: string, realSeconds: number) {
  await backend.feedTick(tab_id, realSeconds * LOCAL_PACE)
  await backend.hostTick(tab_id)
}

/** The fan app alone has no START button to press: a night that never started starts by itself. */
export async function startNightIfNew() {
  const s = getState()
  if (!s.sim.running && !s.feed && s.sim.clock === SCENARIO.start_clock) await backend.setRunning(true)
}

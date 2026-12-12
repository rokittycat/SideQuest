// Local mode: this tab plays both of Alexa's roles: /admin (feedTick: moves the night on and sends its taps)
// and /ops (hostTick: works the crowd out from the taps, decides quests and delivers offers).
import { backend } from './mode'

export async function localTick(tab_id: string, realSeconds: number) {
  await backend.feedTick(tab_id, realSeconds)
  await backend.hostTick(tab_id)
}

// The split between the two screens: /admin turns its simulated crowd into taps, /ops turns
// the latest taps back into crowd numbers and a short forecast.
import { ENTITIES } from '../lib/entities'
import type { LiveState } from '../lib/types'

export const TAP_PEOPLE = 5 // one simulated tap stands for this many people
export type TapCounts = Record<string, number>

// Real fans: one fan stands for FAN_PEOPLE people for FAN_WINDOW_MIN festival minutes (game_config on the database).
export const FAN_PEOPLE = 10
export const FAN_WINDOW_MIN = 10

export interface FanCounts {
  source: 'sim' | 'fans' // 'fans': a real event, no simulated crowd
  people_per_fan: number
  counts: Record<string, number>
}

const FLAG_FORECAST_MIN = 17
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function toTaps(d: LiveState): TapCounts {
  return Object.fromEntries(ENTITIES.map((z) => [z.id, Math.round(d.entities[z.id].occupancy / TAP_PEOPLE)]))
}

/** Recent waits per entity, for the trend. */
export type Trend = Record<string, { clock: number; wait: number }[]>

export function fromTaps(d: LiveState, taps: TapCounts, trend: Trend, fans?: FanCounts) {
  const onlyFans = fans?.source === 'fans'
  for (const z of ENTITIES) {
    const s = d.entities[z.id]
    if (!s || (!onlyFans && taps[z.id] === undefined)) continue
    const simulated = onlyFans ? 0 : taps[z.id] * TAP_PEOPLE
    s.occupancy = Math.round(simulated + (fans?.counts[z.id] ?? 0) * (fans?.people_per_fan ?? 0))
    s.fill = clamp(s.occupancy / z.capacity, 0, 1)
    s.wait_min = z.kind === 'bar' ? s.fill * 22 : z.kind === 'activation' ? 1 + s.fill * 3 : 1
    s.queue_len = z.service_rate ? Math.round(s.wait_min * z.service_rate) : 0

    // forecast: today's wait plus the last minute's rise, carried 10 minutes on
    let seen = (trend[z.id] ??= [])
    if (seen.length && d.sim.clock < seen[seen.length - 1].clock) seen = trend[z.id] = [] // reset
    seen.push({ clock: d.sim.clock, wait: s.wait_min })
    while (seen.length > 2 && d.sim.clock - seen[1].clock >= 1) seen.shift()
    const span = d.sim.clock - seen[0].clock
    const slope = span >= 0.5 ? Math.max(0, (s.wait_min - seen[0].wait) / span) : 0
    s.forecast_wait_10 = clamp(s.wait_min + slope * 10, 0, 30)

    const quiet = (z.kind === 'activation' || z.kind === 'stage') && s.fill < 0.3
    const hot = s.forecast_wait_10 >= FLAG_FORECAST_MIN
    s.flag = hot ? 'bottleneck' : quiet ? 'quiet' : 'none'
    s.confidence = hot ? clamp(0.5 + (s.forecast_wait_10 - FLAG_FORECAST_MIN) / 20, 0.5, 0.95) : quiet ? 0.7 : 0
  }
}

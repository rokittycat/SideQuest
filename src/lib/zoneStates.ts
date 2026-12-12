// The screens read numbers for every place they know. A database that has not had the latest migrations
// (or old saved mock state) knows fewer: fill the gap with empty numbers and report it.
import type { ZoneState } from './types'
import { ZONES } from './zones'

const empty = (zone_id: string): ZoneState => ({
  zone_id, occupancy: 0, queue_len: 0, wait_min: 0, forecast_wait_10: 0, flag: 'none', confidence: 0, audience_taps: 0, fill: 0,
})

export function withAllZones(zones: Record<string, ZoneState> = {}): { zones: Record<string, ZoneState>; outdated: boolean } {
  const missing = ZONES.filter((z) => !zones[z.id])
  if (!missing.length) return { zones, outdated: false }
  return { zones: { ...zones, ...Object.fromEntries(missing.map((z) => [z.id, empty(z.id)])) }, outdated: true }
}

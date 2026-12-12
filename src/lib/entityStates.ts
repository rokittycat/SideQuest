// The screens read numbers for every place they know. A database that has not had the latest migrations
// (or old saved mock state) knows fewer: fill the gap with empty numbers and report it.
import type { EntityState } from './types'
import { ENTITIES } from './entities'

const empty = (entity_id: string): EntityState => ({
  entity_id, occupancy: 0, queue_len: 0, wait_min: 0, forecast_wait_10: 0, flag: 'none', confidence: 0, audience_taps: 0, fill: 0,
})

export function withAllEntities(entities: Record<string, EntityState> = {}): { entities: Record<string, EntityState>; outdated: boolean } {
  const missing = ENTITIES.filter((z) => !entities[z.id])
  if (!missing.length) return { entities, outdated: false }
  return { entities: { ...entities, ...Object.fromEntries(missing.map((z) => [z.id, empty(z.id)])) }, outdated: true }
}

// Alexa's backend keys places by entity UUID; the map and this app key them by the readable slug
// (the entity's public_id, which is also the map place id). Convert here, at the boundary, and nowhere else.
import { ENTITIES } from '@vendor/lib/entities'
import type { EntityState } from '@vendor/lib/types'

const PLACE_BY_ENTITY = new Map(ENTITIES.map((e) => [e.id, e.public_id]))
const ENTITY_BY_PLACE = new Map(ENTITIES.map((e) => [e.public_id, e.id]))

/** The map place id for a backend entity UUID (unknown ids pass through). */
export const placeIdOf = (entityId: string): string => PLACE_BY_ENTITY.get(entityId) ?? entityId

/** The backend entity UUID for a map place id (unknown ids pass through). */
export const entityIdOf = (placeId: string): string => ENTITY_BY_PLACE.get(placeId) ?? placeId

/** Live entity numbers re-keyed by map place id. */
export function byPlace(entities: Record<string, EntityState> | null | undefined): Record<string, EntityState> {
  const out: Record<string, EntityState> = {}
  for (const [id, s] of Object.entries(entities ?? {})) out[placeIdOf(id)] = s
  return out
}

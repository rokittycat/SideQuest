// One status per place: free, busy, packed or unknown. Always shown as word + shape + colour.
import type { Edition, Place } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { entityLevel } from '@vendor/lib/entities'
import { GAME_ZONES } from '../app/edition'
import { densityAt, destinationOf } from './crowd'

export type Status = 'free' | 'busy' | 'packed' | 'unknown'
const RANK: Record<Status, number> = { unknown: -1, free: 0, busy: 1, packed: 2 }
const FROM_LEVEL = { ok: 'free', busy: 'busy', bad: 'packed' } as const

export const STATUS_WORD: Record<Status, string> = { free: 'Free', busy: 'Busy', packed: 'Packed', unknown: 'Unknown' }

function fromDensity(d: number | null): Status {
  if (d == null) return 'unknown'
  return d >= 2.0 ? 'packed' : d >= 1.0 ? 'busy' : 'free'
}

export function placeStatus(place: Pick<Place, 'id'>, entity: EntityState | undefined, density: number | null): Status {
  const heat = fromDensity(density)
  if (!GAME_ZONES.has(place.id) || !entity) return heat
  const engine: Status = FROM_LEVEL[entityLevel(entity)]
  return RANK[heat] > RANK[engine] ? heat : engine
}

/** Places that get a status on the map: game places plus the categories people queue at. */
const STATUS_CATS = new Set(['stage', 'bar', 'food', 'coffee', 'ride', 'gate', 'topup', 'toilet'])

export function statusesFor(ed: Edition, entities: Record<string, EntityState> | null, field: Field | null): Record<string, Status> {
  const out: Record<string, Status> = {}
  for (const p of ed.places) {
    if (!GAME_ZONES.has(p.id) && !STATUS_CATS.has(p.cat)) continue
    const [x, y] = destinationOf(p)
    out[p.id] = placeStatus(p, entities?.[p.id], field ? densityAt(field, x, y) : null)
  }
  return out
}

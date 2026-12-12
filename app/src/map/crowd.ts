// The simulated crowd: game places from the engine's live numbers, everything else from
// the map's demo profile. Labelled "Simulated crowd" wherever it is shown.
import type { Edition, Place } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { ENTITY_BY_ID } from '@vendor/lib/entities'
import { entityIdOf } from '../live/entityIds'
import { GAME_ZONES } from '../app/edition'

const CAP = 4
// Same radii and peaks as map/web/core/heat.js demoHeat, used at half amplitude.
const PROFILE: Record<string, [number, number]> = {
  bar: [12, 1.6], food: [9, 1.1], coffee: [7, 0.8], ride: [12, 1.2], gate: [16, 2.0], topup: [6, 0.9], toilet: [8, 1.2],
}

/** Where people stand for a place: the crowd point of a stage, else its entrance, else the pin. */
export function destinationOf(p: Pick<Place, 'x' | 'y' | 'crowdX' | 'crowdY' | 'entry'>): [number, number] {
  if (p.crowdX != null && p.crowdY != null) return [p.crowdX, p.crowdY]
  if (p.entry) return [p.entry[0], p.entry[1]]
  return [p.x, p.y]
}

function addBlob(f: Field, cx: number, cy: number, sigma: number, peak: number) {
  const reach = 2.5 * sigma
  const c0 = Math.max(0, Math.floor((cx - reach - f.x0) / f.cell)), c1 = Math.min(f.w - 1, Math.ceil((cx + reach - f.x0) / f.cell))
  const r0 = Math.max(0, Math.floor((cy - reach - f.y0) / f.cell)), r1 = Math.min(f.h - 1, Math.ceil((cy + reach - f.y0) / f.cell))
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const i = r * f.w + c
    if (!f.mask[i]) continue
    const dx = f.x0 + (c + 0.5) * f.cell - cx, dy = f.y0 + (r + 0.5) * f.cell - cy
    f.values[i] += peak * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))
  }
}

export function crowdField(ed: Edition, field: Field, entities: Record<string, EntityState> | null, clock: number): Field {
  field.values.fill(0)
  ed.places.forEach((p, n) => {
    const z = entities?.[p.id]
    if (GAME_ZONES.has(p.id)) {
      if (!z) return
      const cap = ENTITY_BY_ID[entityIdOf(p.id)]?.capacity ?? 200
      const sigma = Math.min(30, Math.max(6, Math.sqrt(cap / 6)))
      const [x, y] = destinationOf(p)
      addBlob(field, x, y, sigma, 3.2 * z.fill)
      return
    }
    const prof = PROFILE[p.cat]
    if (!prof) return
    const [rad, peak] = prof
    const phase = Math.sin(clock / 3 + n * 1.7) * 0.5 + 0.5
    const [x, y] = destinationOf(p)
    addBlob(field, x, y, rad / 1.6, 0.5 * peak * (0.35 + 0.65 * phase))
  })
  const v = field.values
  for (let i = 0; i < v.length; i++) if (v[i] > CAP) v[i] = CAP
  return field
}

/** The densest of the 3 x 3 field cells around a point (0 off the field). */
export function densityAt(f: Field, x: number, y: number): number {
  const c = Math.floor((x - f.x0) / f.cell), r = Math.floor((y - f.y0) / f.cell)
  let max = 0
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc
    if (rr < 0 || cc < 0 || rr >= f.h || cc >= f.w) continue
    max = Math.max(max, f.values[rr * f.w + cc])
  }
  return max
}

// Status words shown on the map and the tap sheet.
import type { Entity, LiveState } from './types'

export const STATUS = { ok: ['free', 'Free'], busy: ['busy', 'Busy'], bad: ['packed', 'Packed'] } as const

/** "~4 min" at a bar, "62% full" elsewhere. */
export const metricOf = (z: Entity, state: LiveState) =>
  z.kind === 'bar'
    ? `~${Math.round(state.entities[z.id]?.wait_min ?? 0)} min`
    : `${Math.round((state.entities[z.id]?.fill ?? 0) * 100)}% full`

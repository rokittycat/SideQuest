// The crowd heat field, built once per edition and cropped to the festival site.
// The map's createField covers the whole walk grid (1.8 x 1.75 km with the town, 197k cells at 4 m) and
// scans all of it to build its mask; refilling and repainting that every second was the app's top cost.
import type { WalkGrid } from '@map/core/walkgrid.js'
import { createField, type Field } from '@map/core/heat.js'

type Box = [number, number, number, number]

/** The 4 m heat field over `box` only (on the full field's cells), with its walkable mask. Build once. */
export function heatTemplate(walk: WalkGrid, box: Box, cell = 4): Field {
  const full = createField(walk, cell)
  const c0 = Math.max(0, Math.floor((box[0] - full.x0) / full.cell)), c1 = Math.min(full.w, Math.ceil((box[2] - full.x0) / full.cell))
  const r0 = Math.max(0, Math.floor((box[1] - full.y0) / full.cell)), r1 = Math.min(full.h, Math.ceil((box[3] - full.y0) / full.cell))
  const w = Math.max(1, c1 - c0), h = Math.max(1, r1 - r0)
  const mask = new Uint8Array(w * h)
  for (let r = 0; r < h; r++) mask.set(full.mask.subarray((r0 + r) * full.w + c0, (r0 + r) * full.w + c0 + w), r * w)
  return { w, h, cell: full.cell, x0: full.x0 + c0 * full.cell, y0: full.y0 + r0 * full.cell, mask, values: new Float32Array(w * h) }
}

/** A field to fill this tick: the template's shape and mask, its own zeroed values. */
export const freshField = (t: Field): Field => ({ ...t, values: new Float32Array(t.w * t.h) })

/** Fades values to 0 over the outer `metres` of the field, so the crop never shows as an edge. */
export function fadeEdges(f: Field, metres: number): Field {
  const n = Math.max(1, Math.round(metres / f.cell))
  for (let r = 0; r < f.h; r++) for (let c = 0; c < f.w; c++) {
    const d = Math.min(r, c, f.h - 1 - r, f.w - 1 - c)
    if (d < n) f.values[r * f.w + c] *= d / n
  }
  return f
}

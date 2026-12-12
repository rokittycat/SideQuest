import type { Edition } from '@map/core/data.js'
import { buildWalkGrid, type WalkGrid } from '@map/core/walkgrid.js'

const grids = new WeakMap<Edition, WalkGrid>()
/** The 2 m walk grid, built once per edition (crowd field and routing share it). */
export function walkGridOf(ed: Edition): WalkGrid {
  let g = grids.get(ed)
  if (!g) grids.set(ed, (g = buildWalkGrid(ed, 2)))
  return g
}

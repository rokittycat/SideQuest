// Walking routes on the 2 m walk grid, steered around crowds.
import type { Edition } from '@map/core/data.js'
import { WALK, idx, type WalkGrid } from '@map/core/walkgrid.js'
import { astar, pathLength } from '@map/core/astar.js'
import type { Field } from '@map/core/heat.js'
import { walkGridOf } from './grid'

export const WALK_M_PER_MIN = 60 // 1.0 m/s, same as algorithms/data/entity-walk.json

export interface Route { path: [number, number][]; metres: number; minutes: number }
export interface Router { grid: WalkGrid; routeTo(from: [number, number], to: [number, number], field?: Field | null): Route | null }

export function createRouter(ed: Edition, grid: WalkGrid = walkGridOf(ed)): Router {
  const g = grid
  return {
    grid: g,
    routeTo(from, to, field) {
      if (idx(g, from[0], from[1]) < 0 || idx(g, to[0], to[1]) < 0) return null
      let cost: ((i: number) => number) | undefined
      if (field) {
        const k = Math.max(1, Math.round(field.cell / g.cell))
        cost = (i) => {
          const r = Math.floor(Math.floor(i / g.w) / k), c = Math.floor((i % g.w) / k)
          const d = r < field.h && c < field.w ? field.values[r * field.w + c] : 0
          return 1 + 1.5 * Math.min(d, 4)
        }
      }
      const path = astar(g, from, to, cost)
      if (!path || path.length === 0) return null
      // A start or end more than 6 m from anything walkable is not a walk (e.g. the sea).
      const [sx, sy] = path[0], [ex, ey] = path[path.length - 1]
      if (Math.hypot(sx - from[0], sy - from[1]) > 6 || Math.hypot(ex - to[0], ey - to[1]) > 6) return null
      // Finish on the exact destination when it is walkable.
      if (g.cells[idx(g, to[0], to[1])] === WALK) path[path.length - 1] = [to[0], to[1]]
      if (path.length === 1) path.push([to[0], to[1]])
      const metres = pathLength(path)
      return { path, metres, minutes: metres / WALK_M_PER_MIN }
    },
  }
}

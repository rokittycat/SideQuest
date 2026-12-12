// Walking routes on the 2 m walk grid, steered around crowds.
import type { Edition } from '@map/core/data.js'
import { WALK, idx, type WalkGrid } from '@map/core/walkgrid.js'
import { astar, pathLength } from '@map/core/astar.js'
import type { Field } from '@map/core/heat.js'
import { walkGridOf } from './grid'
import { blockedBy, footprintsAt, footprintsOf, insidePoly, type Footprints } from './footprints'
import { surfaceOf, type SurfaceLayer } from './surface'

type XY = [number, number]
export const WALK_M_PER_MIN = 60 // 1.0 m/s, same as algorithms/data/entity-walk.json
/** Minutes shown for a walk: nearest whole minute, at least 1 (the sheet and the walking capsule agree). */
export const walkMinutes = (metres: number) => Math.max(1, Math.round(metres / WALK_M_PER_MIN))

export interface Route { path: XY[]; metres: number; minutes: number }
export interface Router { grid: WalkGrid; routeTo(from: XY, to: XY, field?: Field | null): Route | null }

const CLEAR_M = 1.5 // a cell centre closer than this to a stand or stage: a 2.8 m grid step from it could clip the stand
const NEAR_COST = 20 // walk there only when there is no other way (narrow alleys, the stand you are going to)
const CROWD_MAX_DETOUR = 1.2 // a route around crowds may be at most 20% longer than the plain one

/**
 * `footprints` and `surface` default to the edition's own when the grid is too; pass a grid alone (tests) for
 * open, paved ground. Surface (surface.ts) makes grass and sand cost more, so routes keep to the walkways.
 * Workaround, app side: the map's walk grid marks a cell walkable when its centre is, and some closed stands
 * are painted walkable by a later open area or gate (reported to the map owners), so routes here also
 * respect the exact footprints (footprints.ts).
 */
export function createRouter(ed: Edition, grid?: WalkGrid, footprints?: Footprints, surface?: SurfaceLayer): Router {
  const g = grid ?? walkGridOf(ed)
  const fp = footprints ?? (grid ? { polys: [], walls: [], gates: [] } : footprintsOf(ed))
  const ground = surface ?? (grid ? null : surfaceOf(ed, g))
  const { owner, near } = footprintCells(g, fp)
  return {
    grid: g,
    routeTo(from, to, field) {
      const plain = plan(from, to, null)
      if (!field || !plain) return plain
      // Light crowd avoidance: take the way round a busy area only when it is not much longer.
      const around = plan(from, to, field)
      return around && around.metres <= plain.metres * CROWD_MAX_DETOUR ? around : plain
    },
  }

  function plan(from: XY, to: XY, field: Field | null): Route | null {
      if (idx(g, from[0], from[1]) < 0 || idx(g, to[0], to[1]) < 0) return null
      // The stand or stage you start or end in may be walked through; every other one is solid.
      const inside = new Set([...footprintsAt(fp, from), ...footprintsAt(fp, to)])
      const ownIdx = new Set(fp.polys.map((p, k) => (inside.has(p.id) ? k + 1 : 0)).filter(Boolean))
      let crowd: ((i: number) => number) | undefined
      if (field) {
        // The field may cover only part of the grid (heatField.ts crops it to the site): place by metres.
        crowd = (i) => {
          const x = g.x0 + ((i % g.w) + 0.5) * g.cell, y = g.y0 + (Math.floor(i / g.w) + 0.5) * g.cell
          const c = Math.floor((x - field.x0) / field.cell), r = Math.floor((y - field.y0) / field.cell)
          const d = r >= 0 && c >= 0 && r < field.h && c < field.w ? field.values[r * field.w + c] : 0
          return 1 + 1.5 * Math.min(d, 4)
        }
      }
      const cost = (i: number) => {
        if (owner[i] && !ownIdx.has(owner[i])) return Infinity
        return (crowd ? crowd(i) : 1) * (ground ? ground.cost[i] : 1) * (near[i] && !ownIdx.has(near[i]) ? NEAR_COST : 1)
      }
      const path = astar(g, from, to, cost)
      if (!path || path.length === 0) return null
      // A start or end more than 6 m from anything walkable is not a walk (e.g. the sea).
      const [sx, sy] = path[0], [ex, ey] = path[path.length - 1]
      if (Math.hypot(sx - from[0], sy - from[1]) > 6 || Math.hypot(ex - to[0], ey - to[1]) > 6) return null
      // Start and finish on the exact points when they are walkable (not the centres of their grid cells).
      if (g.cells[idx(g, from[0], from[1])] === WALK) path[0] = [from[0], from[1]]
      if (g.cells[idx(g, to[0], to[1])] === WALK) path[path.length - 1] = [to[0], to[1]]
      if (path.length === 1) path.push([to[0], to[1]])
      const pulled = pullString(g, path, cost, (a, b) => !blockedBy(fp, a, b, inside))
      const metres = pathLength(pulled)
      return { path: pulled, metres, minutes: metres / WALK_M_PER_MIN }
  }
}

/**
 * Straightens the A* grid path (8 directions, so a "staircase") into the few straight legs a person walks.
 * A corner is skipped only when the straight line is clear the whole way (walkable, no corner cutting,
 * no other enclosure) and costs no more crowd than the steps it replaces, so the detour around a crowd
 * stays. The map's astar.js is shared with the map renderer, so this lives here.
 */
export function pullString(g: WalkGrid, path: XY[], cost?: (i: number) => number, clear?: (a: XY, b: XY) => boolean): XY[] {
  if (path.length < 3) return path.slice()
  const enc = g.enclosure
  const encAt = (p: XY) => (enc ? enc[idx(g, p[0], p[1])] ?? 0 : 0)
  const allowed = new Set([0, encAt(path[0]), encAt(path[path.length - 1])])
  // Crowd cost of each leg of the original path, and running totals.
  const sum = [0]
  for (let k = 1; k < path.length; k++) sum.push(sum[k - 1] + legCost(g, path[k - 1], path[k], cost))
  const out: XY[] = [path[0]]
  let i = 0
  while (i < path.length - 1) {
    let j = path.length - 1
    for (; j > i + 1; j--) {
      const c = clearCost(g, path[i], path[j], allowed, cost)
      if (c <= sum[j] - sum[i] + 1e-6 && (!clear || clear(path[i], path[j]))) break
    }
    out.push(path[j])
    i = j
  }
  return out
}

/** Crowd cost of walking a straight leg: metres, each weighted by the cell it crosses. */
function legCost(g: WalkGrid, a: XY, b: XY, cost?: (i: number) => number): number {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (!cost) return L
  const n = Math.max(1, Math.ceil(L / (g.cell / 4)))
  let s = 0
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n
    s += cost(idx(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
  }
  return (s * L) / n
}

/**
 * The crowd cost of the straight line a→b, or Infinity when it is not clear. Walks every grid cell the line
 * touches (supercover), so a line that only grazes a blocked cell, or squeezes diagonally between two, fails.
 */
function clearCost(g: WalkGrid, a: XY, b: XY, allowed: Set<number>, cost?: (i: number) => number): number {
  const ok = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= g.w || r >= g.h) return false
    const i = r * g.w + c
    return g.cells[i] === WALK && allowed.has(g.enclosure ? g.enclosure[i] : 0)
  }
  const fx = (a[0] - g.x0) / g.cell, fy = (a[1] - g.y0) / g.cell, tx = (b[0] - g.x0) / g.cell, ty = (b[1] - g.y0) / g.cell
  let c = Math.floor(fx), r = Math.floor(fy)
  const c1 = Math.floor(tx), r1 = Math.floor(ty)
  const dx = tx - fx, dy = ty - fy, sx = Math.sign(dx), sy = Math.sign(dy)
  const ddx = dx ? Math.abs(1 / dx) : Infinity, ddy = dy ? Math.abs(1 / dy) : Infinity
  let mx = dx ? (sx > 0 ? c + 1 - fx : fx - c) * ddx : Infinity
  let my = dy ? (sy > 0 ? r + 1 - fy : fy - r) * ddy : Infinity
  if (!ok(c, r)) return Infinity
  while (c !== c1 || r !== r1) {
    const enter = Math.min(mx, my) // where the line leaves this cell, as a fraction of a→b
    if (enter > 1 - 1e-9) break // float drift: b is reached
    if (Math.abs(mx - my) < 1e-9) {
      // Through a grid corner: both side cells must be open, as in astar.js (no corner cutting).
      if (!ok(c + sx, r) || !ok(c, r + sy)) return Infinity
      c += sx; r += sy; mx += ddx; my += ddy
    } else if (mx < my) { c += sx; mx += ddx } else { r += sy; my += ddy }
    if (!ok(c, r)) return Infinity
  }
  return legCost(g, a, b, cost)
}

/**
 * Per grid cell: `owner` = 1 + the footprint whose inside holds the cell centre, `near` = 1 + a footprint
 * within CLEAR_M of it (0 = none).
 */
function footprintCells(g: WalkGrid, fp: Footprints): { owner: Uint16Array; near: Uint16Array } {
  const owner = new Uint16Array(g.w * g.h), near = new Uint16Array(g.w * g.h)
  fp.polys.forEach((p, k) => {
    const c0 = Math.max(0, Math.floor((p.box[0] - CLEAR_M - g.x0) / g.cell)), c1 = Math.min(g.w - 1, Math.floor((p.box[2] + CLEAR_M - g.x0) / g.cell))
    const r0 = Math.max(0, Math.floor((p.box[1] - CLEAR_M - g.y0) / g.cell)), r1 = Math.min(g.h - 1, Math.floor((p.box[3] + CLEAR_M - g.y0) / g.cell))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * g.w + c, q: XY = [g.x0 + (c + 0.5) * g.cell, g.y0 + (r + 0.5) * g.cell]
      if (insidePoly(q, p.poly)) { owner[i] = k + 1; near[i] = k + 1 } else if (!near[i] && edgeDist(q, p.poly) < CLEAR_M) near[i] = k + 1
    }
  })
  return { owner, near }
}

function edgeDist(p: XY, poly: XY[]): number {
  let m = Infinity
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
    const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)) : 0
    m = Math.min(m, Math.hypot(ax + t * dx - p[0], ay + t * dy - p[1]))
  }
  return m
}

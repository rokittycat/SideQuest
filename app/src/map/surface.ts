// What the ground is made of, per walk-grid cell, as a walking cost: routes keep to the paved walkways
// and cut across grass or sand only when the paved way is much longer.
import type { Edition } from '@map/core/data.js'
import type { WalkGrid } from '@map/core/walkgrid.js'

type XY = [number, number]
export type Surface = 'paved' | 'sand' | 'grass'

/** Map data ground types (map/data, ground[].type). Anything else walkable counts as paved. */
export const SURFACE_OF: Record<string, Surface> = {
  alee: 'paved', 'piațetă': 'paved', beton: 'paved', 'terasă': 'paved', nisip: 'sand', 'iarbă': 'grass',
}
/** Cost per metre relative to a paved walkway. */
export const SURFACE_COST: Record<Surface, number> = { paved: 1, sand: 1.6, grass: 2.5 }
const CODE: Record<Surface, number> = { paved: 0, sand: 1, grass: 2 }
const BY_CODE: Surface[] = ['paved', 'sand', 'grass']

export interface SurfaceLayer { code: Uint8Array; cost: Float32Array }

/**
 * Per cell: the ground polygons painted in data order (later wins, as in the map's walk grid), so a walkway
 * drawn over a lawn is paved. Streets outside the site and open floors (Arena, Beer Garden) count as paved.
 */
export function surfaceOf(ed: Edition, g: WalkGrid): SurfaceLayer {
  const code = new Uint8Array(g.w * g.h) // 0 = paved
  const ground = (ed as unknown as { ground: { type?: string; walk?: boolean; poly: XY[] }[] }).ground
  for (const p of ground) {
    const s = p.walk ? SURFACE_OF[p.type ?? ''] : undefined
    fillPoly(g, p.poly, s ? CODE[s] : 0, code)
  }
  const buildings = (ed as unknown as { buildings: { poly: XY[]; open?: boolean; sketch?: boolean }[] }).buildings
  for (const b of buildings) if (b.open && !b.sketch) fillPoly(g, b.poly, CODE.paved, code)
  const cost = new Float32Array(code.length)
  for (let i = 0; i < code.length; i++) cost[i] = SURFACE_COST[BY_CODE[code[i]]]
  return { code, cost }
}

export const surfaceAt = (layer: SurfaceLayer, i: number): Surface => BY_CODE[layer.code[i]]

/** Cells whose centre is inside the polygon (the same rule as the map's walk grid). */
function fillPoly(g: WalkGrid, pts: XY[], v: number, arr: Uint8Array) {
  let ymin = Infinity, ymax = -Infinity
  for (const p of pts) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]) }
  const r0 = Math.max(0, Math.floor((ymin - g.y0) / g.cell)), r1 = Math.min(g.h - 1, Math.ceil((ymax - g.y0) / g.cell))
  const xs: number[] = []
  for (let r = r0; r <= r1; r++) {
    const yc = g.y0 + (r + 0.5) * g.cell
    xs.length = 0
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xa, ya] = pts[j], [xb, yb] = pts[i]
      if ((ya <= yc && yc < yb) || (yb <= yc && yc < ya)) xs.push(xa + ((yc - ya) * (xb - xa)) / (yb - ya))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - g.x0) / g.cell - 0.5)), c1 = Math.min(g.w - 1, Math.floor((xs[k + 1] - g.x0) / g.cell - 0.5))
      if (c1 >= c0) arr.fill(v, r * g.w + c0, r * g.w + c1 + 1)
    }
  }
}

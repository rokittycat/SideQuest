// The real footprints a walking route must never cross, as exact geometry (the 2 m walk grid is coarser:
// a cell counts as walkable when its centre is, so a line between two cell centres can clip a corner).
import type { Edition } from '@map/core/data.js'

type XY = [number, number]
interface Poly { id: string; poly: XY[]; box: [number, number, number, number] }
export interface Footprints {
  /** Closed buildings (stands, stages, bars, vending, boxes) and block zones. */
  polys: Poly[]
  /** Fences and walls (site perimeter, enclosures, railway), one entry per straight piece. */
  walls: { id: string; a: XY; b: XY }[]
  /** Open gates in those walls: a wall may be crossed within GATE_M of one. */
  gates: XY[][]
}
const GATE_M = 3.5 // the walk grid paints an open gate 3 cells (6 m) wide

const boxOf = (pts: XY[]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return [x0, y0, x1, y1]
}

interface EdLike {
  buildings: { id: string; poly: XY[]; open?: boolean; staffWalk?: boolean; sketch?: boolean }[]
  zones?: { id?: string; poly: XY[]; block?: boolean }[]
  barriers?: { id?: string; line: XY[]; kind?: string }[]
  openings?: { line: XY[]; status?: string }[]
}

export function footprintsOf(ed: Edition): Footprints {
  const e = ed as unknown as EdLike
  const polys: Poly[] = []
  for (const b of e.buildings) if (!b.open && !b.staffWalk && !b.sketch) polys.push({ id: b.id, poly: b.poly, box: boxOf(b.poly) })
  ;(e.zones ?? []).forEach((z, k) => { if (z.block) polys.push({ id: z.id ?? `zone-${k}`, poly: z.poly, box: boxOf(z.poly) }) })
  const walls: Footprints['walls'] = []
  ;(e.barriers ?? []).forEach((br, k) => {
    for (let i = 1; i < br.line.length; i++) walls.push({ id: br.id ?? `${br.kind}-${k}`, a: br.line[i - 1], b: br.line[i] })
  })
  const gates = (e.openings ?? []).filter((o) => o.status === 'open').map((o) => o.line)
  return { polys, walls, gates }
}

export function insidePoly(p: XY, poly: XY[]): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/** Where segments ab and cd cross (proper or touching), as the fraction along ab, or null. */
function cross(a: XY, b: XY, c: XY, d: XY): number | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1]
  const den = rx * sy - ry * sx
  if (Math.abs(den) < 1e-12) return null
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}

const distToLine = (p: XY, line: XY[]) => {
  let m = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
    const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)) : 0
    m = Math.min(m, Math.hypot(ax + t * dx - p[0], ay + t * dy - p[1]))
  }
  return m
}

/**
 * The first footprint the straight walk a→b goes into or through, or null when it is clear.
 * `inside` lists footprints the route starts or ends in (you may walk out of the one you are in).
 */
export function blockedBy(fp: Footprints, a: XY, b: XY, inside: Set<string> = new Set()): string | null {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1])
  for (const p of fp.polys) {
    if (inside.has(p.id) || p.box[0] > x1 || p.box[2] < x0 || p.box[1] > y1 || p.box[3] < y0) continue
    // Inside if an end is inside, or the segment crosses an edge and some part of it is inside.
    if (insidePoly(a, p.poly) || insidePoly(b, p.poly)) return p.id
    const ts: number[] = []
    for (let i = 0, j = p.poly.length - 1; i < p.poly.length; j = i++) { const t = cross(a, b, p.poly[j], p.poly[i]); if (t != null) ts.push(t) }
    if (ts.length < 2) continue
    ts.sort((m, n) => m - n)
    for (let k = 1; k < ts.length; k++) {
      const t = (ts[k - 1] + ts[k]) / 2
      if (ts[k] - ts[k - 1] > 1e-6 && insidePoly([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p.poly)) return p.id
    }
  }
  for (const w of fp.walls) {
    if (Math.min(w.a[0], w.b[0]) > x1 || Math.max(w.a[0], w.b[0]) < x0 || Math.min(w.a[1], w.b[1]) > y1 || Math.max(w.a[1], w.b[1]) < y0) continue
    const t = cross(a, b, w.a, w.b)
    if (t == null) continue
    const p: XY = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    if (!fp.gates.some((g) => distToLine(p, g) <= GATE_M)) return w.id
  }
  return null
}

/** Footprints that contain p (a route may start or end inside one: a stage's crowd point, an open bar). */
export const footprintsAt = (fp: Footprints, p: XY) => new Set(fp.polys.filter((q) => insidePoly(p, q.poly)).map((q) => q.id))

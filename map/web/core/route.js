// Turn an A* grid path into the route people see: straight legs, never through a closed footprint.
// Same idea as the fan app's router (app/docs/routing.md): join path points with the longest straight leg
// that (1) stays on walkable cells, sampled every half metre so it cannot cut a grid corner, (2) stays in
// one enclosure, and (3) keeps clear of every closed footprint (stands, bars, stages, block zones) by the
// clearance. The legs are drawn as they are; renderers only round the corners by a metre or two.
import { idx, WALK } from './walkgrid.js'
import { astar } from './astar.js'

const CLEAR = 0.6   // metres a straightened leg keeps from a closed footprint's edge

// Closed footprints with their bounding boxes, cached per edition object.
const cache = new WeakMap()
function footprints(ed) {
  if (cache.has(ed)) return cache.get(ed)
  const polys = [
    ...ed.buildings.filter((b) => !b.open && !b.staffWalk).map((b) => b.poly),
    ...(ed.zones || []).filter((z) => z.block).map((z) => z.poly),
  ]
  const fps = polys.map((poly) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    return { poly, box: [x0 - CLEAR, y0 - CLEAR, x1 + CLEAR, y1 + CLEAR] }
  })
  cache.set(ed, fps)
  return fps
}

function inside([px, py], poly) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function segSeg(a, b, c, d) {
  // Distance between segments ab and cd (0 when they cross).
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const d1 = cross(a, b, c), d2 = cross(a, b, d), d3 = cross(c, d, a), d4 = cross(c, d, b)
  if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0
  const pd = (p, q, r) => {
    const dx = r[0] - q[0], dy = r[1] - q[1], L = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / L))
    return Math.hypot(q[0] + t * dx - p[0], q[1] + t * dy - p[1])
  }
  return Math.min(pd(a, c, d), pd(b, c, d), pd(c, a, b), pd(d, a, b))
}
// Does the leg a-b come within the clearance of a closed footprint? Footprints the route starts or ends
// in (a stand's own counter) are ignored, as the fan app does.
function hitsFootprint(fps, a, b, skip, clear = CLEAR) {
  const bx0 = Math.min(a[0], b[0]), by0 = Math.min(a[1], b[1]), bx1 = Math.max(a[0], b[0]), by1 = Math.max(a[1], b[1])
  for (const f of fps) {
    if (skip.has(f) || f.box[0] > bx1 || f.box[2] < bx0 || f.box[1] > by1 || f.box[3] < by0) continue
    const p = f.poly
    if (inside(a, p) || inside(b, p)) return true
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (segSeg(a, b, p[j], p[i]) < clear) return true
  }
  return false
}
function clearOnGrid(g, a, b, enc) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.5))
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n
    const i = idx(g, x, y)
    if (i < 0 || g.cells[i] !== WALK) return false
    if (g.enclosure && g.enclosure[i] !== enc && g.enclosure[i] !== 0) return false
  }
  return true
}

// Footprints at either end of the route (the stand you walk to, the counter you leave): within 3 m.
function endFootprints(fps, path) {
  const ends = [path[0], path[path.length - 1]]
  return new Set(fps.filter((f) => ends.some((e) => inside(e, f.poly) || f.poly.some((q, i) => segSeg(e, e, f.poly[(i + f.poly.length - 1) % f.poly.length], q) < 3))))
}

export function straighten(g, path, ed) {
  if (!path || path.length < 3) return path
  const fps = footprints(ed)
  const skip = endFootprints(fps, path)
  const out = [path[0]]
  let i = 0
  while (i < path.length - 1) {
    const enc = g.enclosure ? g.enclosure[idx(g, ...path[i])] || 0 : 0
    let j = i + 1
    // Extend the leg while it stays clear; tolerate a few blocked points ahead (a leg that clears again
    // after a corner), then stop.
    for (let k = i + 2, miss = 0; k < path.length && miss < 8; k++) {
      if (clearOnGrid(g, path[i], path[k], enc) && !hitsFootprint(fps, path[i], path[k], skip)) { j = k; miss = 0 } else miss++
    }
    out.push(path[j])
    i = j
  }
  return out
}

// For tests: legs that cross a closed footprint (other than the ones at the route's ends).
export function footprintHits(path, ed) {
  const fps = footprints(ed)
  const skip = endFootprints(fps, path)
  let n = 0
  for (let i = 1; i < path.length; i++) if (hitsFootprint(fps, path[i - 1], path[i], skip, 0.001)) n++
  return n
}

// Cells next to a blocked cell (a stand's wall, the fence) cost more, so A* keeps a step off them.
const edgeCost = new WeakMap()
function nearBlock(g) {
  if (edgeCost.has(g)) return edgeCost.get(g)
  const k = new Float32Array(g.w * g.h).fill(1)
  for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) {
    const i = r * g.w + c
    if (g.cells[i] !== WALK) continue
    for (let dr = -1; dr <= 1 && k[i] === 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const nr = r + dr, nc = c + dc
      if (nr >= 0 && nc >= 0 && nr < g.h && nc < g.w && g.cells[nr * g.w + nc] !== WALK) { k[i] = 4; break }
    }
  }
  edgeCost.set(g, k)
  return k
}

// The route from a to b ([x, y] local metres): A* off the edges, then straight legs. extraCost(i) is an
// optional per-cell multiplier (crowds). Null when there is no way.
export function findRoute(g, ed, a, b, extraCost) {
  const k = nearBlock(g)
  const p = astar(g, a, b, extraCost ? (i) => k[i] * extraCost(i) : (i) => k[i])
  return p && straighten(g, p, ed)
}

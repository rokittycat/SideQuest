// A* on the walk grid: 8-connected, no corner cutting. Returns [[x,y],...] in metres or null.
// cost(i) optional per-cell multiplier >= 1 (e.g. crowd density); Infinity blocks the cell.
import { WALK, idx, cellXY } from './walkgrid.js'

// Connected walkable areas (4-connected, which is what A* can reach without cutting corners), cached per
// grid: label per cell and the size of each label.
const comps = new WeakMap()
function components(g) {
  if (comps.has(g)) return comps.get(g)
  const lab = new Int32Array(g.w * g.h), size = [0], stack = []
  for (let s = 0; s < lab.length; s++) {
    if (g.cells[s] !== WALK || lab[s]) continue
    const L = size.length; size.push(0); lab[s] = L; stack.push(s)
    while (stack.length) {
      const i = stack.pop(); size[L]++
      const r = Math.floor(i / g.w), c = i % g.w
      for (const j of [c > 0 ? i - 1 : -1, c < g.w - 1 ? i + 1 : -1, r > 0 ? i - g.w : -1, r < g.h - 1 ? i + g.w : -1]) {
        if (j >= 0 && !lab[j] && g.cells[j] === WALK) { lab[j] = L; stack.push(j) }
      }
    }
  }
  const out = { lab, size }
  comps.set(g, out)
  return out
}
const POCKET = 200   // cells (800 m²): a walkable area smaller than this is a gap between buildings, not a way

// The endpoint's cell, or the nearest walkable cell that belongs to a real walkable area (not a sealed
// pocket between buildings, where a route could neither start nor end).
export function nearestWalkable(g, i, maxR = 40) {
  if (i < 0) return -1
  const { lab, size } = components(g)
  const ok = (j) => g.cells[j] === WALK && size[lab[j]] >= POCKET
  if (ok(i)) return i
  const r0 = Math.floor(i / g.w), c0 = i % g.w
  for (let rad = 1; rad <= maxR; rad++) {
    let best = -1, bd = Infinity
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
      if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue
      const r = r0 + dr, c = c0 + dc
      if (r < 0 || c < 0 || r >= g.h || c >= g.w) continue
      const j = r * g.w + c, d = dr * dr + dc * dc
      if (ok(j) && d < bd) { bd = d; best = j }
    }
    if (best >= 0) return best
  }
  return -1
}

export function astar(g, from, to, cost) {
  const s = nearestWalkable(g, idx(g, from[0], from[1])), t = nearestWalkable(g, idx(g, to[0], to[1]))
  if (s < 0 || t < 0) return null
  const N = g.w * g.h, gs = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1)
  const closed = new Uint8Array(N), heap = new Heap()
  // Enclosures (walled, ticketed: Arena, Beer Garden) are only entered by routes that start or end inside them.
  const enc = g.enclosure, es = enc ? enc[s] : 0, et = enc ? enc[t] : 0
  const tr = Math.floor(t / g.w), tc = t % g.w
  const hfun = (i) => { const dr = Math.abs(Math.floor(i / g.w) - tr), dc = Math.abs((i % g.w) - tc); return Math.max(dr, dc) + (Math.SQRT2 - 1) * Math.min(dr, dc) }
  gs[s] = 0; heap.push(s, hfun(s))
  while (heap.size) {
    const i = heap.pop()
    if (i === t) break
    if (closed[i]) continue
    closed[i] = 1
    const r = Math.floor(i / g.w), c = i % g.w
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue
      const nr = r + dr, nc = c + dc
      if (nr < 0 || nc < 0 || nr >= g.h || nc >= g.w) continue
      const j = nr * g.w + nc
      if (g.cells[j] !== WALK || closed[j]) continue
      if (enc && enc[j] && enc[j] !== es && enc[j] !== et) continue
      if (dr && dc && (g.cells[r * g.w + nc] !== WALK || g.cells[nr * g.w + c] !== WALK)) continue
      const k = cost ? cost(j) : 1
      if (!isFinite(k)) continue
      const ng = gs[i] + (dr && dc ? Math.SQRT2 : 1) * k
      if (ng < gs[j]) { gs[j] = ng; came[j] = i; heap.push(j, ng + hfun(j)) }
    }
  }
  if (!isFinite(gs[t])) return null
  const path = []
  for (let i = t; i >= 0; i = came[i]) path.push(cellXY(g, i))
  return simplify(path.reverse(), g)
}

export const pathLength = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0)

// Drop collinear grid steps so the drawn route is smooth and short to serialise.
function simplify(p) {
  if (p.length < 3) return p
  const out = [p[0]]
  for (let i = 1; i < p.length - 1; i++) {
    const a = out[out.length - 1], b = p[i], c = p[i + 1]
    if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) > 1e-6) out.push(b)
  }
  out.push(p[p.length - 1])
  return out
}

class Heap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(k, v) {
    const K = this.k, V = this.v
    let i = K.length; K.push(k); V.push(v)
    while (i > 0) { const p = (i - 1) >> 1; if (V[p] <= v) break; K[i] = K[p]; V[i] = V[p]; i = p }
    K[i] = k; V[i] = v
  }
  pop() {
    const K = this.k, V = this.v, top = K[0], lk = K.pop(), lv = V.pop()
    if (K.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= K.length) break
        if (c + 1 < K.length && V[c + 1] < V[c]) c++
        if (V[c] >= lv) break
        K[i] = K[c]; V[i] = V[c]; i = c
      }
      K[i] = lk; V[i] = lv
    }
    return top
  }
}

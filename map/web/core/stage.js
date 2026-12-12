import { centroid } from './project.js'

// Which way a stage faces, from the data: towards where its audience stands (crowdX/Y), else the
// place's `face` ([dx, dy], the stage front; its entry_src says where it came from, and the
// 'official-camera' ones are a camera direction, not a surveyed front). The result is snapped to the nearest side of the footprint's
// own axes, so the stage house always sits square on its deck. Null when neither is known.
export function stageFront(ed, b) {
  const p = ed.places.find((q) => q.building === b.id && q.cat === 'stage') || ed.places.find((q) => q.building === b.id)
  let v = null
  if (p?.crowdX != null) { const c = centroid(b.poly); v = [p.crowdX - c[0], p.crowdY - c[1]] }
  else if (Array.isArray(p?.face) && p.face.length === 2) v = p.face
  if (!v) return null
  const L = Math.hypot(v[0], v[1]) || 1
  v = [v[0] / L, v[1] / L]
  let best = v, bestDot = -Infinity
  for (const a of axes(b.poly)) for (const sgn of [1, -1]) {
    const dot = sgn * (a[0] * v[0] + a[1] * v[1])
    if (dot > bestDot) { bestDot = dot; best = [sgn * a[0], sgn * a[1]] }
  }
  return best
}
// The footprint's main axes: the direction of its longest edges (length-weighted, mod 90°) and its normal.
function axes(poly) {
  let sx = 0, sy = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), t = 4 * Math.atan2(dy, dx)
    sx += L * Math.cos(t); sy += L * Math.sin(t)
  }
  const t = Math.atan2(sy, sx) / 4
  return [[Math.cos(t), Math.sin(t)], [-Math.sin(t), Math.cos(t)]]
}

// The stage's footprint in its own frame: u = across the front (left to right seen from the crowd),
// v = towards the crowd. Gives the centre, width (along u) and depth (along v).
export function stageFrame(poly, front) {
  const [fx, fy] = front, ux = fy, uy = -fx
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
  for (const [x, y] of poly) {
    const u = x * ux + y * uy, v = x * fx + y * fy
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
  }
  const at = (u, v) => [u * ux + v * fx, u * uy + v * fy]
  return { u0, u1, v0, v1, width: u1 - u0, depth: v1 - v0, at, ux, uy, fx, fy }
}

// Footprint edges that face the crowd (outward normal within ~45° of the front).
export function frontEdges(poly, front) {
  let area = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
  const ccw = area > 0, out = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy)
    if (L < 0.5) continue
    const nx = ccw ? dy / L : -dy / L, ny = ccw ? -dx / L : dx / L
    if (nx * front[0] + ny * front[1] > 0.7) out.push([a, b])
  }
  return out
}

// The stage as drawn on the map, shared by 2D and 3D so both show the same thing:
//   deck   a rectangle across the footprint in the stage's own frame (traced: the smoothed outline)
//   house  the stage house at the back of the deck, facing the crowd: back wall line, roof quad,
//          the front line (the only accent), and the two PA tower squares either side
// The house is a symbol scaled from the footprint and facing, not surveyed structure.
export function stageSymbol(ed, b) {
  const p = ed.places.find((q) => q.building === b.id && q.cat === 'stage')
  const deck = smoothFootprint(b.poly, p?.err_m)
  const front = stageFront(ed, b)
  if (!front) return { deck, house: null }
  const f = stageFrame(deck, front)
  const [cx, cy] = centroid(deck)
  const cu = cx * f.ux + cy * f.uy
  // Where the centre line across the stage meets the deck: its back and front there.
  const vs = []
  for (let i = 0; i < deck.length; i++) {
    const [ax, ay] = deck[i], [bx, by] = deck[(i + 1) % deck.length]
    const ua = ax * f.ux + ay * f.uy, ub = bx * f.ux + by * f.uy
    if ((ua - cu) * (ub - cu) > 0 || ua === ub) continue
    const k = (cu - ua) / (ub - ua)
    vs.push((ax + (bx - ax) * k) * f.fx + (ay + (by - ay) * k) * f.fy)
  }
  const dBack = vs.length ? Math.min(...vs) : f.v0, dFront = vs.length ? Math.max(...vs) : f.v1
  const dd = dFront - dBack
  const quad = (u0, u1, v0, v1) => [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)]
  // Drawn deck: a clean rectangle across the footprint's width and its depth at the centre line,
  // not the traced outline (whose wobbles are tracing noise, ±8 m on the BP Main Stage).
  const hw = Math.min(f.width * 0.42, Math.max(6, dd * 1.4)) / 2
  const half = Math.min(Math.max(cu - f.u0, f.u1 - cu), hw * 1.8)     // the stage and its wings, not the whole traced area
  const rect = quad(Math.max(f.u0, cu - half), Math.min(f.u1, cu + half), dBack, dFront)
  const depth = Math.min(dd * 0.62, Math.max(4, hw * 0.9))
  const vb = dBack + Math.min(dd * 0.08, 2), vf = vb + depth
  const tw = Math.max(1.4, hw * 0.16)
  return {
    deck: rect, traced: deck,
    house: {
      cu, hw, vb, vf, quad, frame: f,
      roof: quad(cu - hw, cu + hw, vb, vf),
      frontLine: [f.at(cu - hw, vf), f.at(cu + hw, vf)],
      towers: [cu - hw - tw * 1.6, cu + hw + tw * 0.6].map((u) => quad(u, u + tw, vf - tw, vf)),
      tw,
    },
  }
}

// Douglas–Peucker within half the position error (max 4 m), then one gentle corner cut.
// Footprints with no error (NIBIRU's own model) are returned as they are.
export function smoothFootprint(poly, err) {
  if (!err || poly.length < 6) return poly
  const tol = Math.min(4, err / 2)
  const dp = (pts) => {
    if (pts.length < 3) return pts
    const [a, b] = [pts[0], pts[pts.length - 1]]
    let iMax = 0, dMax = 0
    for (let i = 1; i < pts.length - 1; i++) {
      const d = segDist(pts[i], a, b)
      if (d > dMax) { dMax = d; iMax = i }
    }
    return dMax <= tol ? [a, b] : [...dp(pts.slice(0, iMax + 1)).slice(0, -1), ...dp(pts.slice(iMax))]
  }
  const closed = [...poly, poly[0]]
  let s = dp(closed).slice(0, -1)
  if (s.length < 4) s = poly
  const out = []
  for (let i = 0; i < s.length; i++) {
    const a = s[i], b = s[(i + 1) % s.length]
    out.push([a[0] * 0.82 + b[0] * 0.18, a[1] * 0.82 + b[1] * 0.18], [a[0] * 0.18 + b[0] * 0.82, a[1] * 0.18 + b[1] * 0.82])
  }
  return out
}
function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0
  return Math.hypot(ax + t * dx - px, ay + t * dy - py)
}

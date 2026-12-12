// Which way a stage faces, from the data: the place's official facing vector (`face` as [dx, dy]),
// else the direction to where its audience stands (crowdX/Y). Returns null when neither is known.
import { centroid } from './project.js'

export function stageFront(ed, b) {
  const p = ed.places.find((q) => q.building === b.id && q.cat === 'stage') || ed.places.find((q) => q.building === b.id)
  let v = null
  if (Array.isArray(p?.face) && p.face.length === 2) v = p.face
  else if (p?.crowdX != null) { const c = centroid(b.poly); v = [p.crowdX - c[0], p.crowdY - c[1]] }
  if (!v) return null
  const L = Math.hypot(v[0], v[1]) || 1
  return [v[0] / L, v[1] / L]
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

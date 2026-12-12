// Detailed 3D models for the 'full' preset of render3d/map3d.js (and the fences, which both presets draw).
// Every model is built from the data: footprints, heights, the stand's front (its entry), the building's
// `model` type from NIBIRU's own scene (wheel, court_b, court_p, skate, vending), the surveyed fence and
// gates (barriers, openings), and ops facts such as the wheel's published height. Nothing is placed where
// the data has nothing. World axes as in map3d.js: local (x, y) -> (x, h, -y).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { centroid } from '../core/project.js'
import { PIN_COLORS } from '../editions/themes.js'

const STAND = new Set(['food', 'coffee', 'bar', 'shop', 'topup', 'atm', 'activity', 'ride', 'info', 'police', 'medical', 'toilet', 'service', 'tickets', 'locker', 'checkin', 'cupreturn'])

// ------------------------------------------------------------------ geometry helpers
const shapeOf = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
export function extrude(pts, h, base = 0) {
  const g = new THREE.ExtrudeGeometry(shapeOf(pts), { depth: h, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  g.translate(0, base, 0)
  return g.index ? g.toNonIndexed() : g
}
function paint(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
function paintBlock(g, top, side) {
  const T = new THREE.Color(top), S = new THREE.Color(side), n = g.attributes.normal, cnt = g.attributes.position.count, a = new Float32Array(cnt * 3)
  for (let i = 0; i < cnt; i++) { const c = n.getY(i) > 0.5 ? T : S; a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}
// A box between two ground points (a wall, a rail, a post row), from height y0 to y1, `t` thick.
function wallSeg([ax, ay], [bx, by], y0, y1, t) {
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy)
  if (L < 0.05) return null
  const nx = (-dy / L) * t / 2, ny = (dx / L) * t / 2
  return extrude([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]], y1 - y0, y0)
}
function scalePoly(poly, k) {
  const [cx, cy] = centroid(poly)
  return poly.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k])
}
function area(poly) {
  let a = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
  return a / 2
}
// The footprint's main axes (length-weighted edge directions, mod 90°).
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
function extent(poly, [ux, uy]) {
  let lo = Infinity, hi = -Infinity
  for (const [x, y] of poly) { const u = x * ux + y * uy; lo = Math.min(lo, u); hi = Math.max(hi, u) }
  return [lo, hi]
}
// The footprint edge whose outward normal points most along `dir`: [a, b, normal].
function frontEdge(poly, dir) {
  const ccw = area(poly) > 0
  let best = null, bestDot = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy)
    if (L < 0.8) continue
    const n = ccw ? [dy / L, -dx / L] : [-dy / L, dx / L]
    const dot = (n[0] * dir[0] + n[1] * dir[1]) * Math.min(1, L / 2)
    if (dot > bestDot) { bestDot = dot; best = [a, b, n] }
  }
  return best
}
const merge = (gs) => (gs.length ? mergeGeometries(gs.filter(Boolean)) : null)

// ------------------------------------------------------------------ textures (procedural, tiny)
function canvasTex(w, h, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
// Paving: 2 m tiles in pale grey, multiplied by each surface's colour.
export const pavingTexture = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 3
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke() }
  for (let r = 0; r < 4; r++) for (let i = 0; i <= 2; i++) { const x = i * 64 + (r % 2) * 32; g.beginPath(); g.moveTo(x, r * 32); g.lineTo(x, r * 32 + 32); g.stroke() }
}, 0.25)
// Grass: soft mottling.
export const grassTexture = () => canvasTex(128, 128, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h)
  let s = 7
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + rnd() * 0.07})`; g.fillRect(rnd() * w, rnd() * h, 2, 2) }
}, 0.08)
// Geodesic dome skin: white panels with gold seams.
const domeTexture = () => canvasTex(256, 128, (g, w, h) => {
  g.fillStyle = '#f4efe6'; g.fillRect(0, 0, w, h)
  g.strokeStyle = '#c9a046'; g.lineWidth = 2.5
  for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(i * w / 12, 0); g.lineTo(i * w / 12 + w / 24, h); g.stroke(); g.beginPath(); g.moveTo(i * w / 12 + w / 12, 0); g.lineTo(i * w / 12 + w / 24, h); g.stroke() }
  for (let j = 1; j < 4; j++) { g.beginPath(); g.moveTo(0, j * h / 4); g.lineTo(w, j * h / 4); g.stroke() }
})

// ------------------------------------------------------------------ stands
// A stand: a body, a roof that overhangs it, and on its front (the side its entry is on) a striped
// awning in the stand's category colour and a lit counter. Front unknown: body and roof only.
export function standParts(b, place, t) {
  const h = Math.min(6, Math.max(2.6, b.h || 3))
  const roofH = Math.max(0.25, h * 0.08)
  const bodyH = h - roofH
  const blocks = [[extrude(b.poly, bodyH), t.kiosk.body, t.kiosk.wall], [extrude(scalePoly(b.poly, 1.07), roofH, bodyH), t.kiosk.roof, t.kiosk.roofEdge]]
  const awnings = [], glow = []
  const c = centroid(b.poly)
  const to = place?.entry ? [place.entry[0] - c[0], place.entry[1] - c[1]] : null
  if (to && Math.hypot(...to) > 0.3) {
    const e = frontEdge(b.poly, to)
    if (e) {
      const [a, bb, n] = e, col = PIN_COLORS[place.cat] && PIN_COLORS[place.cat] !== 'accent' && PIN_COLORS[place.cat] !== 'ink' ? PIN_COLORS[place.cat] : t.accent
      // At night the awnings are lit fabric, not signal colours: toned towards the stand's wall.
      const awn = t.mode === 'dark' ? '#' + new THREE.Color(col).lerp(new THREE.Color(t.kiosk.wall), 0.4).getHexString() : col
      const top = bodyH * 0.86, drop = Math.min(0.8, h * 0.2), out = Math.min(1.4, 0.35 * Math.hypot(bb[0] - a[0], bb[1] - a[1]) + 0.5)
      awnings.push(awning(a, bb, n, top, top - drop, out, awn, t.kiosk.stripe))
      const k = 0.06
      glow.push(wallSeg([a[0] + n[0] * k, a[1] + n[1] * k], [bb[0] + n[0] * k, bb[1] + n[1] * k], 0.95, 1.2, 0.05))
    }
  }
  return { blocks, awnings, glow }
}
function awning(a, b, n, y0, y1, out, col, stripe) {
  const N = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.6))
  const pos = [], cols = [], C1 = new THREE.Color(col), C2 = new THREE.Color(stripe)
  for (let i = 0; i < N; i++) {
    const p0 = [a[0] + (b[0] - a[0]) * i / N, a[1] + (b[1] - a[1]) * i / N], p1 = [a[0] + (b[0] - a[0]) * (i + 1) / N, a[1] + (b[1] - a[1]) * (i + 1) / N]
    const q = [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0] + n[0] * out, y1, p1[1] + n[1] * out], [p0[0] + n[0] * out, y1, p0[1] + n[1] * out]]
    const c = i % 2 ? C2 : C1
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][1], -q[k][2]); cols.push(c.r, c.g, c.b) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
  g.computeVertexNormals()
  return g
}
export const isStand = (b, place) => !!place && STAND.has(place.cat) && !b.open && !b.model && Math.abs(area(b.poly)) < 400

// ------------------------------------------------------------------ rides and courts (by NIBIRU's model type)
// Returns { blocks: [[geo, top, side]], lit: [geo], glass: [geo], extra: [Object3D] } or null.
export function special(b, ed, t) {
  const m = b.model
  if (m === 'wheel') return wheel(b, ed, t)
  if (m === 'court_b' || m === 'court_p') return court(b, t, m === 'court_p')
  if (m === 'skate') return rink(b, t)
  if (m === 'vending') return { blocks: [[extrude(scalePoly(b.poly, 0.9), 1.9), t.kiosk.body, '#c0263a']], lit: [], glass: [], extra: [] }
  return null
}
function wheel(b, ed, t) {
  // Height from the published ride facts (ops.rides notes '40 m'), else the footprint's long side.
  const ride = (ed.ops?.rides || []).find((r) => r.place && ed.placeById.get(r.place)?.building === b.id)
  const hM = Number(/(\d+)\s*m\b/.exec(ride?.notes || '')?.[1]) || null
  const [A, Bx] = axes(b.poly), [a0, a1] = extent(b.poly, A), [b0, b1] = extent(b.poly, Bx)
  const plane = a1 - a0 >= b1 - b0 ? A : Bx, axle = plane === A ? Bx : A
  const H = hM || Math.max(20, Math.max(a1 - a0, b1 - b0) * 1.6)
  const R = H / 2 - 1.2, [cx, cy] = centroid(b.poly), hub = new THREE.Vector3(cx, R + 1.6, -cy)
  const grp = new THREE.Group()
  const white = new THREE.MeshLambertMaterial({ color: t.ride.frame })
  const rot = Math.atan2(-plane[1], plane[0])     // wheel plane along `plane` (world XZ, Z = -y)
  const wheelG = new THREE.Group(); wheelG.position.copy(hub); wheelG.rotation.y = rot
  for (const z of [-1.2, 1.2]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.28, 6, 64), white); rim.position.z = z; wheelG.add(rim)
    const inner = new THREE.Mesh(new THREE.TorusGeometry(R * 0.35, 0.18, 6, 32), white); inner.position.z = z; wheelG.add(inner)
  }
  const N = 24, spokes = [], cabins = []
  for (let i = 0; i < N; i++) {
    const ang = (i / N) * Math.PI * 2, x = Math.cos(ang) * R, y = Math.sin(ang) * R
    for (const z of [-1.2, 1.2]) {
      const s = new THREE.CylinderGeometry(0.07, 0.07, R, 4); s.rotateZ(ang - Math.PI / 2); s.translate(x / 2, y / 2, z); spokes.push(s)
    }
    const cab = new THREE.BoxGeometry(1.5, 1.7, 2.2); cab.translate(x, y - 1.1, 0)
    cabins.push(paint(cab.toNonIndexed(), t.ride.cabins[i % t.ride.cabins.length]))
  }
  wheelG.add(new THREE.Mesh(mergeGeometries(spokes), white))
  wheelG.add(new THREE.Mesh(mergeGeometries(cabins), new THREE.MeshLambertMaterial({ vertexColors: true })))
  const lights = new THREE.Mesh(new THREE.TorusGeometry(R + 0.35, 0.12, 4, 96), new THREE.MeshBasicMaterial({ color: t.ride.lights }))
  wheelG.add(lights)
  grp.add(wheelG)
  // A-frame legs either side of the wheel, down to the footprint.
  const legs = []
  for (const side of [-1, 1]) for (const s of [-1, 1]) {
    const foot = new THREE.Vector3(cx + plane[0] * s * R * 0.55 + axle[0] * side * 3.2, 0, -(cy + plane[1] * s * R * 0.55 + axle[1] * side * 3.2))
    const top = hub.clone().add(new THREE.Vector3(axle[0] * side * 1.6, 0, -axle[1] * side * 1.6))
    const L = foot.distanceTo(top), g = new THREE.CylinderGeometry(0.35, 0.5, L, 6)
    g.translate(0, L / 2, 0)
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), top.clone().sub(foot).normalize())
    g.applyQuaternion(q); g.translate(foot.x, foot.y, foot.z); legs.push(g)
  }
  grp.add(new THREE.Mesh(mergeGeometries(legs), white))
  grp.traverse((o) => { if (o.isMesh) o.castShadow = true })
  return { blocks: [[extrude(b.poly, 0.6), t.kiosk.roof, t.kiosk.wall]], lit: [], glass: [], extra: [grp] }
}
function court(b, t, padel) {
  const [A, Bx] = axes(b.poly), [a0, a1] = extent(b.poly, A), [b0, b1] = extent(b.poly, Bx)
  const at = (u, v) => [u * A[0] + v * Bx[0], u * A[1] + v * Bx[1]]
  const lines = [], inset = 0.6
  const ring = (u0, u1, v0, v1) => [[at(u0, v0), at(u1, v0)], [at(u1, v0), at(u1, v1)], [at(u1, v1), at(u0, v1)], [at(u0, v1), at(u0, v0)]]
  const long = a1 - a0 >= b1 - b0
  for (const [p, q] of ring(a0 + inset, a1 - inset, b0 + inset, b1 - inset)) lines.push(wallSeg(p, q, 0.42, 0.45, 0.12))
  const mu = (a0 + a1) / 2, mv = (b0 + b1) / 2
  lines.push(long ? wallSeg(at(mu, b0 + inset), at(mu, b1 - inset), 0.42, 0.45, 0.12) : wallSeg(at(a0 + inset, mv), at(a1 - inset, mv), 0.42, 0.45, 0.12))
  const glass = []
  if (padel) for (let i = 0; i < b.poly.length; i++) glass.push(wallSeg(b.poly[i], b.poly[(i + 1) % b.poly.length], 0.4, 3.4, 0.1))
  return { blocks: [[extrude(b.poly, 0.4), padel ? t.ride.padel : t.ride.court, t.kiosk.wall]], lit: lines, glass, extra: [] }
}
function rink(b, t) {
  const boards = []
  for (let i = 0; i < b.poly.length; i++) boards.push(wallSeg(b.poly[i], b.poly[(i + 1) % b.poly.length], 0.3, 1.4, 0.25))
  return { blocks: [[extrude(b.poly, 0.3), t.ride.rink, t.kiosk.wall], [merge(boards), t.kiosk.body, t.kiosk.wall]], lit: [], glass: [], extra: [] }
}

// ------------------------------------------------------------------ fence, walls, gates
// The surveyed site fence as mesh panels on posts, the arena and Beer Garden walls, and an arch over
// each open gate. Breaks the fence where the data has an opening.
export function buildFences(ed, t, detail) {
  const group = new THREE.Group()
  const openings = (ed.openings || []).filter((o) => o.status === 'open')
  const nearOpening = (x, y, kinds, pad) => openings.some((o) => kinds.includes(o.kind) && segDist([x, y], o.line[0], o.line[o.line.length - 1]) < pad)
  const runs = (line, kinds, pad) => {
    // Resample at 1 m and split where the line passes an opening.
    const out = []; let cur = []
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L))
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n
        if (nearOpening(x, y, kinds, pad)) { if (cur.length > 1) out.push(cur); cur = [] } else cur.push([x, y])
      }
    }
    if (cur.length > 1) out.push(cur)
    return out.map(simplify)
  }
  const panels = [], posts = [], rails = [], walls = []
  for (const bar of ed.barriers || []) {
    if (bar.kind === 'perimeter') {
      for (const run of runs(bar.line, ['gate', 'rail-crossing', 'gap'], 1.2)) {
        for (let i = 1; i < run.length; i++) {
          panels.push(wallSeg(run[i - 1], run[i], 0.05, 2.2, 0.04))
          rails.push(wallSeg(run[i - 1], run[i], 2.15, 2.3, 0.08))
        }
        if (detail) {
          let acc = 0
          for (let i = 1; i < run.length; i++) {
            const [ax, ay] = run[i - 1], [bx, by] = run[i], L = Math.hypot(bx - ax, by - ay)
            for (let s = (3 - acc); s < L; s += 3) { const x = ax + (bx - ax) * s / L, y = ay + (by - ay) * s / L; posts.push([x, y]) }
            acc = (acc + L) % 3
          }
        }
      }
    } else if (bar.kind === 'enclosure') {
      for (const run of runs(bar.line, ['enclosure-gap', 'gate'], 1.5)) for (let i = 1; i < run.length; i++) walls.push(wallSeg(run[i - 1], run[i], 0, 3, 0.35))
    }
  }
  const mesh = (gs, mat) => { const g = merge(gs); if (g) group.add(new THREE.Mesh(g, mat)) }
  mesh(panels, new THREE.MeshLambertMaterial({ color: t.fence.panel, transparent: true, opacity: t.fence.opacity, depthWrite: false, side: THREE.DoubleSide }))
  mesh(rails, new THREE.MeshLambertMaterial({ color: t.fence.post }))
  mesh(walls.map((g) => paintBlock(g, t.fence.wallTop, t.fence.wall)), new THREE.MeshLambertMaterial({ vertexColors: true }))
  if (posts.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), new THREE.MeshLambertMaterial({ color: t.fence.post }), posts.length)
    const m4 = new THREE.Matrix4()
    posts.forEach(([x, y], i) => im.setMatrixAt(i, m4.makeTranslation(x, 1.2, -y)))
    group.add(im)
  }
  // Gates: an arch over each open gate, with a lit lintel.
  const arches = [], lintels = []
  for (const o of openings.filter((o) => o.kind === 'gate')) {
    const a = o.line[0], b = o.line[o.line.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (L < 1) continue
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], e = 0.6
    for (const p of [a, b]) arches.push(extrude([[p[0] - e, p[1] - e], [p[0] + e, p[1] - e], [p[0] + e, p[1] + e], [p[0] - e, p[1] + e]], 5.2))
    const a2 = [a[0] - d[0] * e, a[1] - d[1] * e], b2 = [b[0] + d[0] * e, b[1] + d[1] * e]
    arches.push(wallSeg(a2, b2, 4.4, 5.6, 0.9))
    lintels.push(wallSeg(a2, b2, 4.6, 5.4, 1.0))
  }
  mesh(arches, new THREE.MeshLambertMaterial({ color: t.fence.gate }))
  mesh(lintels, new THREE.MeshBasicMaterial({ color: t.accent }))
  return group
}
function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
  const k = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0
  return Math.hypot(ax + k * dx - px, ay + k * dy - py)
}
// Drop resampled points that sit on a straight line, so long fence runs stay cheap.
function simplify(pts) {
  if (pts.length < 3) return pts
  const out = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i + 1]
    if (segDist(pts[i], a, b) > 0.15) out.push(pts[i])
  }
  out.push(pts[pts.length - 1])
  return out
}

// ------------------------------------------------------------------ trees and planets
// NIBIRU's model has two tree kinds: 'tree' (broadleaf, round crown) and 'tree2' (conifer).
export function buildTrees(ed, t) {
  const group = new THREE.Group()
  const kinds = [['tree', new THREE.IcosahedronGeometry(2.2, 1), 3.6, 1.0], ['tree2', new THREE.ConeGeometry(1.9, 5.2, 7), 4.0, 1.0]]
  const trunkG = new THREE.CylinderGeometry(0.2, 0.28, 2.4, 5)
  const trunkM = new THREE.MeshLambertMaterial({ color: t.trunk })
  const all = ed.props.filter((p) => p.kind === 'tree' || p.kind === 'tree2')
  const ti = new THREE.InstancedMesh(trunkG, trunkM, all.length)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), col = new THREE.Color()
  let n = 0
  for (const [kind, geo, y] of kinds) {
    const list = all.filter((p) => p.kind === kind)
    if (!list.length) continue
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), list.length)
    list.forEach((p, i) => {
      const k = 0.8 + ((i * 7919 + p.x * 13) % 40) / 100
      q.setFromEuler(new THREE.Euler(0, i * 1.7, 0))
      m4.compose(new THREE.Vector3(p.x, y * k, -p.y), q, s.set(k, k * (kind === 'tree' ? 1.05 : 1), k)); im.setMatrixAt(i, m4)
      im.setColorAt(i, col.set(t.tree).lerp(new THREE.Color(t.treeDark), ((i * 37) % 10) / 10))
      m4.compose(new THREE.Vector3(p.x, 1.2, -p.y), q, s.set(1, 1, 1)); ti.setMatrixAt(n++, m4)
    })
    im.castShadow = true
    group.add(im)
  }
  ti.count = n
  group.add(ti)
  return group
}
// The Museum of Planets in its own colours (from NIBIRU's model), and the geodesic domes.
// NIBIRU's planet sculptures (art installations on the promenade): one stone tone each, on a low plinth,
// so they read as sculptures, not as coloured balls on sticks.
export function buildPlanets(ed, t) {
  const group = new THREE.Group()
  const stone = new THREE.MeshLambertMaterial({ color: t.planet })
  const base = new THREE.MeshLambertMaterial({ color: t.building.wall })
  const domeMat = new THREE.MeshLambertMaterial({ map: domeTexture() })
  for (const p of ed.props.filter((p) => p.kind === 'sphere' || p.kind === 'dome')) {
    if (p.kind === 'dome') {
      const r = (p.h || 6) * 0.9
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat)
      m.position.set(p.x, 0.1, -p.y); m.castShadow = true; group.add(m)
    } else {
      const r = Math.max(0.8, (p.h || 3) * 0.45)
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), stone)
      m.position.set(p.x, r + 0.35, -p.y); m.castShadow = true; group.add(m)
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.85, 0.4, 24), base)
      plinth.position.set(p.x, 0.2, -p.y); group.add(plinth)
    }
  }
  return group
}

// Crisp roof outlines for the detailed preset (a thin lighter line on every edge of a block).
export function edgeLines(geos, color) {
  const parts = geos.map((g) => new THREE.EdgesGeometry(g, 30))
  const pos = []
  for (const e of parts) pos.push(...e.attributes.position.array)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.55 }))
}
export { paint, paintBlock }

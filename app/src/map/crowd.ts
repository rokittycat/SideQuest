// The simulated crowd: game places from the engine's live numbers, everything else from
// the map's demo profile. Labelled "Simulated crowd" wherever it is shown.
import type { Edition, Place } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { ENTITY_BY_ID } from '@vendor/lib/entities'
import { entityIdOf } from '../live/entityIds'
import { GAME_ZONES } from '../app/edition'

const CAP = 4
const STAGE_REACH = 50 // metres of audience depth for a stage that is not a game place
const STAGE_DEMO = 1.1 // its peak density (people per m2): busy, never packed
// Same radii and peaks as map/web/core/heat.js demoHeat, used at half amplitude.
const PROFILE: Record<string, [number, number]> = {
  bar: [12, 1.6], food: [9, 1.1], coffee: [7, 0.8], ride: [12, 1.2], gate: [16, 2.0], topup: [6, 0.9], toilet: [8, 1.2],
}

/** Where people stand for a place: the crowd point of a stage, else its entrance, else the pin. */
export function destinationOf(p: Pick<Place, 'x' | 'y' | 'crowdX' | 'crowdY' | 'entry'>): [number, number] {
  if (p.crowdX != null && p.crowdY != null) return [p.crowdX, p.crowdY]
  if (p.entry) return [p.entry[0], p.entry[1]]
  return [p.x, p.y]
}

// --- Shapes -------------------------------------------------------------------------------------------
// Every place gets a fixed footprint, built once per edition and field geometry, then only scaled each tick:
//  - stages: a fan in front of the stage, densest just behind the front barrier, thinning to the back and the sides,
//    clipped to the walkable floor (so it follows the lawn, not a disc);
//  - bars, food, toilets, top-up, rides, gates: a queue lump that starts at the entrance and runs outward;
//  - ambient: a low uneven background plus a few loose groups, drifting slowly with the clock.
// Each footprint is normalised so the 3 x 3 cells around the place's destination peak at 1: the Free / Busy /
// Packed reading at a destination stays what it was with the round blobs.
interface Kernel { idx: Int32Array; w: Float32Array; ux: Float32Array; uy: Float32Array }
type Pt = [number, number]
const FACE: Record<string, Pt> = { N: [0, 1], S: [0, -1], E: [1, 0], W: [-1, 0], NE: [0.71, 0.71], NW: [-0.71, 0.71], SE: [0.71, -0.71], SW: [-0.71, -0.71] }
const smooth = (t: number) => { const c = t < 0 ? 0 : t > 1 ? 1 : t; return c * c * (3 - 2 * c) }

// Value noise on a 64 x 64 lattice (deterministic), smooth, sampled with a slow drift. No per-frame randomness.
const LAT = 64
const lattice = (() => { const a = new Float32Array(LAT * LAT); let s = 123456789; for (let i = 0; i < a.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; a[i] = s / 4294967296 } return a })()
function noise(x: number, y: number): number { // 0..1
  const xf = Math.floor(x), yf = Math.floor(y), fx = x - xf, fy = y - yf
  const x0 = ((xf % LAT) + LAT) % LAT, y0 = ((yf % LAT) + LAT) % LAT, x1 = (x0 + 1) % LAT, y1 = (y0 + 1) % LAT
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const a = lattice[y0 * LAT + x0], b = lattice[y0 * LAT + x1], c = lattice[y1 * LAT + x0], d = lattice[y1 * LAT + x1]
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

function normalise(f: Field, cells: Map<number, number>, dest: Pt): Kernel {
  const c = Math.floor((dest[0] - f.x0) / f.cell), r = Math.floor((dest[1] - f.y0) / f.cell)
  let peak = 0
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc
    if (rr >= 0 && cc >= 0 && rr < f.h && cc < f.w) peak = Math.max(peak, cells.get(rr * f.w + cc) ?? 0)
  }
  const k = peak > 1e-6 ? 1 / peak : 0
  const idx = new Int32Array(cells.size), w = new Float32Array(cells.size), ux = new Float32Array(cells.size), uy = new Float32Array(cells.size)
  let n = 0
  for (const [i, v] of cells) {
    const val = Math.min(1.25, v * k)
    if (val < 0.02) continue
    idx[n] = i; w[n] = val; ux[n] = f.x0 + ((i % f.w) + 0.5) * f.cell; uy[n] = f.y0 + (Math.floor(i / f.w) + 0.5) * f.cell; n++
  }
  return { idx: idx.slice(0, n), w: w.slice(0, n), ux: ux.slice(0, n), uy: uy.slice(0, n) }
}

/** A fan in front of a stage: u runs from the front barrier toward the back, v across. `reach` is the depth in metres. */
function inPoly(p: Pt, poly: Pt[]): boolean {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < xi + ((p[1] - yi) * (xj - xi)) / (yj - yi)) c = !c
  }
  return c
}

/** A mapped audience area (Beach, Please! Main Stage lawn): fills it, densest at the front, softly thinning to the back. */
function audienceKernel(f: Field, stage: Pt, crowd: Pt, poly: Pt[]): Kernel {
  let ax = crowd[0] - stage[0], ay = crowd[1] - stage[1]
  const len = Math.hypot(ax, ay) || 1
  ax /= len; ay /= len
  let u0 = Infinity, u1 = -Infinity
  for (const [x, y] of poly) { const u = (x - stage[0]) * ax + (y - stage[1]) * ay; u0 = Math.min(u0, u); u1 = Math.max(u1, u) }
  const span = Math.max(20, u1 - u0)
  const cells = new Map<number, number>()
  for (let i = 0; i < f.mask.length; i++) {
    if (!f.mask[i]) continue
    const x = f.x0 + ((i % f.w) + 0.5) * f.cell, y = f.y0 + (Math.floor(i / f.w) + 0.5) * f.cell
    if (!inPoly([x, y], poly)) continue
    const u = (x - stage[0]) * ax + (y - stage[1]) * ay - u0
    cells.set(i, 0.25 + 0.75 * Math.exp(-Math.pow(u / (span * 0.7), 1.5)))
  }
  return normalise(f, cells, crowd)
}

function stageKernel(f: Field, stage: Pt, crowd: Pt, face: string | undefined, reach: number, poly?: Pt[] | null): Kernel {
  if (poly) return audienceKernel(f, stage, crowd, poly)
  let ax = crowd[0] - stage[0], ay = crowd[1] - stage[1]
  const len = Math.hypot(ax, ay)
  if (len < 3) { const d = FACE[face ?? ''] ?? [0, 1]; ax = d[0]; ay = d[1] } else { ax /= len; ay /= len }
  const front: Pt = [crowd[0] - ax * reach * 0.3, crowd[1] - ay * reach * 0.3] // the barrier sits in front of the crowd point
  const cells = new Map<number, number>()
  const R = reach * 1.6 + 20
  const c0 = Math.max(0, Math.floor((crowd[0] - R - f.x0) / f.cell)), c1 = Math.min(f.w - 1, Math.ceil((crowd[0] + R - f.x0) / f.cell))
  const r0 = Math.max(0, Math.floor((crowd[1] - R - f.y0) / f.cell)), r1 = Math.min(f.h - 1, Math.ceil((crowd[1] + R - f.y0) / f.cell))
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const i = r * f.w + c
    if (!f.mask[i]) continue
    const dx = f.x0 + (c + 0.5) * f.cell - front[0], dy = f.y0 + (r + 0.5) * f.cell - front[1]
    const u = dx * ax + dy * ay, v = -dx * ay + dy * ax
    if (u < -f.cell) continue // nobody behind the barrier
    const uu = Math.max(0, u)
    const half = reach * 0.34 + uu * 0.45 // the fan opens toward the back
    const depth = Math.exp(-Math.pow(uu / (reach * 1.0), 1.35))
    const side = Math.exp(-Math.pow(Math.abs(v) / half, 2.3))
    cells.set(i, depth * side * smooth((u + f.cell) / (f.cell * 2.5)))
  }
  return normalise(f, cells, crowd)
}

/** A queue lump that leaves the entrance along the approach (away from the stand), with a bulb at the door. */
function queueKernel(f: Field, pin: Pt, entry: Pt, rad: number): Kernel {
  let ax = entry[0] - pin[0], ay = entry[1] - pin[1]
  const len = Math.hypot(ax, ay)
  const aniso = len > 1.5
  if (aniso) { ax /= len; ay /= len } else { ax = 0; ay = 0 }
  const L = rad * 1.2, W = Math.max(4.5, rad * 0.45)
  const cells = new Map<number, number>()
  const R = L + 2 * W + 6
  const c0 = Math.max(0, Math.floor((entry[0] - R - f.x0) / f.cell)), c1 = Math.min(f.w - 1, Math.ceil((entry[0] + R - f.x0) / f.cell))
  const r0 = Math.max(0, Math.floor((entry[1] - R - f.y0) / f.cell)), r1 = Math.min(f.h - 1, Math.ceil((entry[1] + R - f.y0) / f.cell))
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const i = r * f.w + c
    if (!f.mask[i]) continue
    const dx = f.x0 + (c + 0.5) * f.cell - entry[0], dy = f.y0 + (r + 0.5) * f.cell - entry[1]
    let val: number
    if (aniso) {
      const u = dx * ax + dy * ay, v = -dx * ay + dy * ax
      const along = u >= -W * 0.3 ? Math.exp(-Math.pow(Math.max(0, u) / L, 1.4)) : Math.exp(-Math.pow((-u - W * 0.3) / (W * 0.45), 2))
      const wid = W * (1 + 0.55 * Math.max(0, u) / L) // the lump spreads a little as it leaves the door
      val = along * Math.exp(-Math.pow(v / wid, 2))
    } else val = Math.exp(-(dx * dx + dy * dy) / (2 * (rad / 1.6) * (rad / 1.6)))
    cells.set(i, val)
  }
  return normalise(f, cells, entry)
}

/** Loose groups and an uneven low background on the walkable floor. Fixed layout; drifts with the clock. */
function ambientKernel(f: Field): Kernel {
  const cells = new Map<number, number>()
  const walk: number[] = []
  for (let i = 0; i < f.mask.length; i++) if (f.mask[i]) walk.push(i)
  let s = 987654321
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 }
  const groups = Math.min(70, Math.floor(walk.length / 500))
  for (let g = 0; g < groups; g++) {
    const i = walk[Math.floor(rnd() * walk.length)], cc = i % f.w, rr = Math.floor(i / f.w)
    const sigma = 1.2 + rnd() * 1.4 // cells
    const amp = 0.35 + rnd() * 0.5
    const reach = Math.ceil(sigma * 2.3)
    for (let dr = -reach; dr <= reach; dr++) for (let dc = -reach; dc <= reach; dc++) {
      const r2 = rr + dr, c2 = cc + dc
      if (r2 < 0 || c2 < 0 || r2 >= f.h || c2 >= f.w || !f.mask[r2 * f.w + c2]) continue
      cells.set(r2 * f.w + c2, (cells.get(r2 * f.w + c2) ?? 0) + amp * Math.exp(-(dr * dr + dc * dc) / (2 * sigma * sigma)))
    }
  }
  const idx = new Int32Array(walk.length), w = new Float32Array(walk.length), ux = new Float32Array(walk.length), uy = new Float32Array(walk.length)
  walk.forEach((i, n) => { idx[n] = i; w[n] = cells.get(i) ?? 0; ux[n] = f.x0 + ((i % f.w) + 0.5) * f.cell; uy[n] = f.y0 + (Math.floor(i / f.w) + 0.5) * f.cell })
  return { idx, w, ux, uy }
}

/** The mapped audience polygon around a stage's crowd point, if the data has one (Beach, Please! Main Stage). */
function audienceOf(ed: Edition, crowd: Pt): Pt[] | null {
  const z = (ed.zones ?? []).find((q: any) => q.kind === 'audience' && Array.isArray(q.poly) && inPoly(crowd, q.poly))
  return z ? (z.poly as Pt[]) : null
}

const CACHE = new WeakMap<Edition, Map<string, { places: (Kernel | null)[]; ambient: Kernel }>>()
function kernelsFor(ed: Edition, f: Field) {
  let m = CACHE.get(ed)
  if (!m) { m = new Map(); CACHE.set(ed, m) }
  const key = `${f.w}x${f.h}@${f.x0},${f.y0}/${f.cell}`
  let k = m.get(key)
  if (k) return k
  const places = ed.places.map((p): Kernel | null => {
    const dest = destinationOf(p)
    if (GAME_ZONES.has(p.id)) {
      const cap = ENTITY_BY_ID[entityIdOf(p.id)]?.capacity ?? 200
      const sigma = Math.min(30, Math.max(6, Math.sqrt(cap / 6)))
      if (p.cat === 'stage') return stageKernel(f, [p.x, p.y], dest, p.face, 2.2 * sigma)
      const prof = PROFILE[p.cat]
      return queueKernel(f, [p.x, p.y], p.entry ? [p.entry[0], p.entry[1]] : dest, prof ? prof[0] : 2.2 * sigma)
    }
    if (p.cat === 'stage') return stageKernel(f, [p.x, p.y], dest, p.face, STAGE_REACH, audienceOf(ed, dest))
    const prof = PROFILE[p.cat]
    if (!prof) return null
    return queueKernel(f, [p.x, p.y], dest, prof[0])
  })
  k = { places, ambient: ambientKernel(f) }
  m.set(key, k)
  return k
}

/** Smooth slow-moving texture around a cell: 1 +- amp, blended to exactly 1 near `near` so readings at a destination hold. */
const textured = (x: number, y: number, t: number, amp: number) => 1 + amp * (noise(x / 23 + t * 0.011, y / 23 - t * 0.008) - 0.5) * 2

function paint(f: Field, k: Kernel, scale: number, t: number, amp: number, dest: Pt | null) {
  const v = f.values
  for (let n = 0; n < k.idx.length; n++) {
    let m = textured(k.ux[n], k.uy[n], t, amp)
    if (dest) { const d = Math.hypot(k.ux[n] - dest[0], k.uy[n] - dest[1]); m = 1 + (m - 1) * smooth((d - 5) / 9) }
    v[k.idx[n]] += scale * k.w[n] * m
  }
}

export function crowdField(ed: Edition, field: Field, entities: Record<string, EntityState> | null, clock: number): Field {
  field.values.fill(0)
  const { places, ambient } = kernelsFor(ed, field)
  // Ambient people: low, uneven, drifting. Scaled so the quiet floor stays well under "busy" (1.0).
  const v = field.values
  for (let n = 0; n < ambient.idx.length; n++) {
    const tex = noise(ambient.ux[n] / 41 + clock * 0.004, ambient.uy[n] / 41 - clock * 0.003)
    v[ambient.idx[n]] += 0.04 + 0.28 * tex * tex + 0.5 * ambient.w[n] * (0.6 + 0.4 * noise(ambient.ux[n] / 17 - clock * 0.006, ambient.uy[n] / 17))
  }
  ed.places.forEach((p, n) => {
    const k = places[n]
    if (!k) return
    const z = entities?.[p.id]
    if (GAME_ZONES.has(p.id)) {
      if (!z) return
      paint(field, k, 3.2 * z.fill, clock, 0.22, destinationOf(p))
      return
    }
    if (p.cat === 'stage') { // not a game place: a slow, labelled demo swell so the stage never sits empty
      paint(field, k, STAGE_DEMO * (0.45 + 0.55 * (Math.sin(clock / 40 + n * 2.3) * 0.5 + 0.5)), clock, 0.22, destinationOf(p))
      return
    }
    const prof = PROFILE[p.cat]
    if (!prof) return
    const phase = Math.sin(clock / 3 + n * 1.7) * 0.5 + 0.5
    paint(field, k, 0.5 * prof[1] * (0.35 + 0.65 * phase), clock, 0.25, destinationOf(p))
  })
  for (let i = 0; i < v.length; i++) if (v[i] > CAP) v[i] = CAP
  return field
}

/** The densest of the 3 x 3 field cells around a point (0 off the field). */
export function densityAt(f: Field, x: number, y: number): number {
  const c = Math.floor((x - f.x0) / f.cell), r = Math.floor((y - f.y0) / f.cell)
  let max = 0
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const rr = r + dr, cc = c + dc
    if (rr < 0 || cc < 0 || rr >= f.h || cc >= f.w) continue
    max = Math.max(max, f.values[rr * f.w + cc])
  }
  return max
}

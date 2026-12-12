// Crowd density field (people per m²) on a coarse grid, and its colour ramp.
// demoHeat is a labelled DEMO: deterministic blobs from the place list, not real data.
import { WALK } from './walkgrid.js'

export function createField(walk, cell = 4) {
  const k = Math.max(1, Math.round(cell / walk.cell))
  const w = Math.ceil(walk.w / k), h = Math.ceil(walk.h / k)
  const mask = new Uint8Array(w * h)
  for (let r = 0; r < walk.h; r++) for (let c = 0; c < walk.w; c++)
    if (walk.cells[r * walk.w + c] === WALK) mask[Math.floor(r / k) * w + Math.floor(c / k)] = 1
  // The walk grid is remembered so the renderer can mask heat to walkable ground at its full resolution,
  // also for fields cropped from this one (they keep its cell grid).
  walks.unshift(new WeakRef(walk)); walks.length = Math.min(walks.length, 4)
  return { w, h, cell: walk.cell * k, x0: walk.x0, y0: walk.y0, mask, values: new Float32Array(w * h) }
}
const walks = []
// The walk grid a field lies on: same cell lattice, field cell a whole number of walk cells, inside it.
function walkOf(field) {
  for (const ref of walks) {
    const g = ref.deref()
    if (!g) continue
    const k = field.cell / g.cell, ox = (field.x0 - g.x0) / g.cell, oy = (field.y0 - g.y0) / g.cell
    const whole = (v) => Math.abs(v - Math.round(v)) < 1e-6
    if (whole(k) && k >= 1 && whole(ox) && whole(oy) && ox >= 0 && oy >= 0 && ox + field.w * k <= g.w + k && oy + field.h * k <= g.h + k) return g
  }
  return null
}

const PROFILE = { stage: [38, 2.6], bar: [12, 1.6], food: [9, 1.1], coffee: [7, 0.8], ride: [12, 1.2], gate: [16, 2.0], topup: [6, 0.9], toilet: [8, 1.2] }

export function demoHeat(ed, field, t = 0) {
  const v = field.values.fill(0)
  ed.places.forEach((p, n) => {
    const prof = PROFILE[p.cat]
    if (!prof) return
    const [rad, peak] = prof
    const phase = Math.sin(t / 9 + n * 1.7) * 0.5 + 0.5
    const amp = peak * (0.35 + 0.65 * phase)
    const cx = p.crowdX ?? p.x, cy = p.crowdY ?? p.y
    const c0 = Math.max(0, Math.floor((cx - 2 * rad - field.x0) / field.cell)), c1 = Math.min(field.w - 1, Math.ceil((cx + 2 * rad - field.x0) / field.cell))
    const r0 = Math.max(0, Math.floor((cy - 2 * rad - field.y0) / field.cell)), r1 = Math.min(field.h - 1, Math.ceil((cy + 2 * rad - field.y0) / field.cell))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * field.w + c
      if (!field.mask[i]) continue
      const dx = field.x0 + (c + 0.5) * field.cell - cx, dy = field.y0 + (r + 0.5) * field.cell - cy
      v[i] += amp * Math.exp(-(dx * dx + dy * dy) / (2 * (rad / 1.6) ** 2))
    }
  })
  for (let i = 0; i < v.length; i++) if (v[i] > 4) v[i] = 4
  return field
}

// Density ramp (people per m²). Clear ground stays clear, a light wash where people gather, amber when
// busy (>= 1, the app's "Busy"), red where packed (>= 2, "Packed"), deepening up to 4 so a packed core
// keeps a gradient instead of a flat plateau. The wash and amber stay at or under 0.36 opacity so the
// map reads through. The packed reds are pure (almost no green or blue) and rise to 0.82: a translucent
// red over a pale lavender or sand floor otherwise mixes to a dull mauve. One ramp for 2D, 3D and the
// legends: [density, [r, g, b, alpha 0-255]].
export const RAMP = [[0.15, [253, 230, 138, 0]], [0.5, [253, 224, 120, 56]], [1.0, [245, 158, 11, 92]], [2.0, [222, 32, 28, 150]], [3.0, [200, 14, 16, 188]], [4.0, [168, 8, 14, 210]]]
// On dark ground the same hues need more light to read (a translucent deep red over navy turns to
// mud): brighter amber and red, same stops.
export const RAMP_DARK = [[0.15, [253, 230, 138, 0]], [0.5, [253, 230, 138, 52]], [1.0, [251, 176, 36, 92]], [2.0, [248, 72, 60, 124]], [3.0, [236, 44, 48, 144]], [4.0, [214, 28, 40, 160]]]
// The legend's three steps, matching the app's Free / Busy / Packed words.
export const HEAT_STEPS = [['Free', '#fde68a'], ['Busy', '#f59e0b'], ['Packed', '#dc2626']]

export function rampColor(d, ramp = RAMP) {
  if (d <= ramp[0][0]) return ramp[0][1]
  for (let i = 1; i < ramp.length; i++) {
    if (d <= ramp[i][0]) {
      const [a, ca] = ramp[i - 1], [b, cb] = ramp[i], t = (d - a) / (b - a)
      return ca.map((x, k) => x + (cb[k] - x) * t)
    }
  }
  return ramp[ramp.length - 1][1]
}

// 0..4 p/m² in 512 steps: packed colour (ABGR, alpha 0) and alpha, looked up per pixel.
const LUT_N = 512, LUT_MAX = 4
function lut(ramp) {
  const rgb = new Uint32Array(LUT_N), a = new Uint8Array(LUT_N)
  for (let i = 0; i < LUT_N; i++) {
    const c = rampColor((i / (LUT_N - 1)) * LUT_MAX, ramp)
    rgb[i] = (Math.round(c[2]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[0])
    a[i] = Math.round(c[3])
  }
  return { rgb, a }
}
const LUTS = { light: lut(RAMP), dark: lut(RAMP_DARK) }

// How much heat a fine pixel may show: 1 on walkable ground, 0 under buildings, stands and off-site,
// faded to 0 over the outer FADE metres of the field so a cropped field never ends in a hard edge.
// Built once per field at the walk grid's resolution, over the bounding box of walkable ground only.
const FADE = 40
const cache = new WeakMap()
// Cached per mask array, which every field of one shape shares (the app refills a copy each second).
function fineOf(field) {
  let f = cache.get(field.mask)
  if (f && f.w0 === field.w && f.h0 === field.h) return f
  const walk = walkOf(field)
  const k = walk ? Math.max(1, Math.round(field.cell / walk.cell)) : 1
  const px = field.cell / k                          // metres per fine pixel
  const W = field.w * k, H = field.h * k
  // A fine pixel is usually exactly one walk cell (4 m field over a 2 m grid, same origin): index it directly.
  const same = walk && Math.abs(px - walk.cell) < 1e-9
  const ox = same ? Math.round((field.x0 - walk.x0) / walk.cell) : 0, oy = same ? Math.round((field.y0 - walk.y0) / walk.cell) : 0
  const ok = same ? (fc, fr) => fc + ox < walk.w && fr + oy < walk.h && walk.cells[(fr + oy) * walk.w + fc + ox] === WALK : (fc, fr) => {   // fr from the south
    if (walk) {
      const x = field.x0 + (fc + 0.5) * px, y = field.y0 + (fr + 0.5) * px
      const c = Math.floor((x - walk.x0) / walk.cell), r = Math.floor((y - walk.y0) / walk.cell)
      return c >= 0 && r >= 0 && c < walk.w && r < walk.h && walk.cells[r * walk.w + c] === WALK
    }
    return field.mask[Math.floor(fr / k) * field.w + Math.floor(fc / k)] === 1
  }
  let c0 = W, c1 = -1, r0 = H, r1 = -1
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (ok(c, r)) { if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r }
  if (c1 < 0) { c0 = c1 = r0 = r1 = 0 }
  const w = c1 - c0 + 1, h = r1 - r0 + 1, wt = new Uint8Array(w * h)
  const fw = field.w * field.cell, fh = field.h * field.cell
  for (let rr = 0; rr < h; rr++) {                   // rr counted from the north (canvas rows)
    const fr = r1 - rr, y = (fr + 0.5) * px
    for (let cc = 0; cc < w; cc++) {
      const fc = c0 + cc
      if (!ok(fc, fr)) continue
      const x = (fc + 0.5) * px, e = Math.min(x, y, fw - x, fh - y) / FADE
      const s = e >= 1 ? 1 : e * e * (3 - 2 * e)
      wt[rr * w + cc] = Math.round(255 * s)
    }
  }
  // Feather the mask by one pixel ([1 2 1] each way) so edges against stands are soft, not stair-stepped.
  const tw = new Uint16Array(w * h)
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; tw[i] = (c > 0 ? wt[i - 1] : 0) + 2 * wt[i] + (c < w - 1 ? wt[i + 1] : 0) }
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const i = r * w + c; wt[i] = ((r > 0 ? tw[i - w] : 0) + 2 * tw[i] + (r < h - 1 ? tw[i + w] : 0)) >> 4 }
  // Which coarse cells have any walkable pixel: the painter skips the rest outright.
  const anyW = new Uint8Array(field.w * field.h)
  for (let rr = 0; rr < h; rr++) for (let cc = 0; cc < w; cc++) if (wt[rr * w + cc]) anyW[Math.floor((r1 - rr) / k) * field.w + Math.floor((c0 + cc) / k)] = 1
  // Values are smoothed on the coarse grid with a mask-normalized blur, so a busy cell next to a wall
  // keeps its true level instead of being diluted by the blocked cells around it.
  const m = new Float32Array(field.w * field.h)
  for (let i = 0; i < m.length; i++) m[i] = field.mask[i]
  f = { k, px, c0, r1, w, h, wt, norm: invert(blur(field, m, new Float32Array(m.length), new Float32Array(m.length))), a: new Float32Array(m.length), b: new Float32Array(m.length), hot: new Uint8Array(m.length), lit: new Uint8Array(m.length), anyW }
  f.x0 = field.x0 + c0 * px; f.yTop = field.y0 + (r1 + 1) * px
  f.w0 = field.w; f.h0 = field.h
  cache.set(field.mask, f)
  return f
}

const invert = (a) => { for (let i = 0; i < a.length; i++) a[i] = a[i] > 0.05 ? 1 / a[i] : 0; return a }

// Separable [1 4 6 4 1] blur of src into out (tmp is scratch) over the window [x0..x1] x [y0..y1]
// (default: the whole grid). Cells outside the window count as 0. src may be out. Returns out.
function blur(field, src, tmp, out, x0 = 0, y0 = 0, x1 = field.w - 1, y1 = field.h - 1) {
  const w = field.w
  for (let r = y0; r <= y1; r++) {
    const o = r * w
    for (let c = x0; c <= x1; c++) {
      const a = c > x0 + 1 ? src[o + c - 2] : 0, b = c > x0 ? src[o + c - 1] : 0, d = c < x1 ? src[o + c + 1] : 0, e = c < x1 - 1 ? src[o + c + 2] : 0
      tmp[o + c] = (a + e + 4 * (b + d) + 6 * src[o + c]) / 16
    }
  }
  for (let r = y0; r <= y1; r++) for (let c = x0; c <= x1; c++) {
    const i = r * w + c
    const a = r > y0 + 1 ? tmp[i - 2 * w] : 0, b = r > y0 ? tmp[i - w] : 0, d = r < y1 ? tmp[i + w] : 0, e = r < y1 - 1 ? tmp[i + 2 * w] : 0
    out[i] = (a + e + 4 * (b + d) + 6 * tmp[i]) / 16
  }
  return out
}

// Smooths the field into f.b (people per m², blur(v * mask) / blur(mask), so a busy cell next to a
// wall keeps its level) and marks f.hot where it is above the first colour stop. Only the part of the
// field where people are does any work: the bounding box of cells above 0.05 p/m² (far below the
// first colour stop) plus 3 cells, as the blur reaches 2. Returns that window [x0, x1, y0, y1];
// outside it the smoothed field is 0 (f.b there may hold stale values: read it only inside).
function smooth(field, f) {
  const { norm, hot } = f
  const fw = field.w, fh = field.h, vals = field.values, mask = field.mask
  let ax0 = fw, ax1 = -1, ay0 = fh, ay1 = -1
  for (let r = 0; r < fh; r++) {
    const o = r * fw
    for (let c = 0; c < fw; c++) if (vals[o + c] > 0.05 && mask[o + c]) { if (c < ax0) ax0 = c; if (c > ax1) ax1 = c; if (r < ay0) ay0 = r; ay1 = r }
  }
  if (ax1 >= 0) { ax0 = Math.max(0, ax0 - 3); ax1 = Math.min(fw - 1, ax1 + 3); ay0 = Math.max(0, ay0 - 3); ay1 = Math.min(fh - 1, ay1 + 3) }
  const sm = f.b, T = RAMP[0][0]
  for (let r = ay0; r <= ay1; r++) for (let c = ax0, i = r * fw + ax0; c <= ax1; c++, i++) sm[i] = mask[i] ? vals[i] : 0
  if (ax1 >= 0) blur(field, sm, f.a, sm, ax0, ay0, ax1, ay1)
  for (let r = ay0; r <= ay1; r++) for (let c = ax0, i = r * fw + ax0; c <= ax1; c++, i++) { const v = sm[i] * norm[i]; sm[i] = v; hot[i] = v > T ? 1 : 0 }
  return [ax0, ax1, ay0, ay1]
}

// Paints the field into a canvas over the walkable part of the site: values smoothed on the coarse grid,
// upscaled bilinearly to the walk grid's resolution, masked to walkable ground and faded at the border.
// The canvas is north-up (row 0 = north); canvas.heat = { x0, yTop, px } places it in local metres
// (left edge, top edge, metres per pixel). dark: use RAMP_DARK (for dark map themes). Repainting the same field reuses all buffers.
export function fieldToCanvas(field, canvas = document.createElement('canvas'), dark = false) {
  const { rgb: LUT_RGB, a: LUT_A } = dark ? LUTS.dark : LUTS.light
  if (canvas._dark !== dark) { canvas._dark = dark; canvas._field = null }   // repaint everything
  const f = fineOf(field), { k, w, h, wt, c0, r1, hot, anyW } = f
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas._img = null }
  const ctx = canvas.getContext('2d')
  let full = false
  if (!canvas._img || canvas._field !== field.mask) {
    canvas._img = ctx.createImageData(w, h); canvas._px32 = new Uint32Array(canvas._img.data.buffer)
    canvas._was = new Uint8Array(field.w * field.h); canvas._field = field.mask; canvas._box = null; full = true
  }
  const img = canvas._img, px32 = canvas._px32, was = canvas._was
  const fw = field.w, fh = field.h
  const [ax0, ax1, ay0, ay1] = smooth(field, f), sm = f.b
  // Dilate hot by one cell (rows, then columns) into lit: a block is painted if any cell its pixels
  // interpolate from is above the first colour stop.
  const lit3 = f.lit, rowOr = f.a
  for (let r = ay0; r <= ay1; r++) for (let c = ax0, i = r * fw + ax0; c <= ax1; c++, i++) rowOr[i] = hot[i] | (c > ax0 ? hot[i - 1] : 0) | (c < ax1 ? hot[i + 1] : 0)
  for (let r = ay0; r <= ay1; r++) for (let c = ax0, i = r * fw + ax0; c <= ax1; c++, i++) lit3[i] = rowOr[i] || (r > ay0 && rowOr[i - fw]) || (r < ay1 && rowOr[i + fw]) ? 1 : 0
  const inA = (x, y) => x >= ax0 && x <= ax1 && y >= ay0 && y <= ay1
  let bx0 = ax0, bx1 = ax1, by0 = ay0, by1 = ay1
  const prev = canvas._box
  if (prev && prev[1] >= 0) { bx0 = Math.min(bx0, prev[0]); bx1 = Math.max(bx1, prev[1]); by0 = Math.min(by0, prev[2]); by1 = Math.max(by1, prev[3]) }
  let lx0 = fw, lx1 = -1, ly0 = fh, ly1 = -1
  const scale = (LUT_N - 1) / LUT_MAX, inv = 1 / k
  // Work coarse block by coarse block: a block whose 3 x 3 neighbourhood is below the first colour
  // stop stays clear, and is only rewritten if it was lit last time. Most of the site is quiet.
  const cx0 = Math.max(Math.floor(c0 / k), bx0), cx1 = Math.min(Math.floor((c0 + w - 1) / k), bx1)
  const cy0 = Math.max(Math.floor((r1 - h + 1) / k), by0), cy1 = Math.min(Math.floor(r1 / k), by1)
  let dx0 = w, dx1 = -1, dy0 = h, dy1 = -1
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
    const ci = cy * fw + cx
    const lit = anyW[ci] && inA(cx, cy) ? lit3[ci] : 0
    if (!lit && !was[ci]) continue
    was[ci] = lit
    if (lit) { if (cx < lx0) lx0 = cx; if (cx > lx1) lx1 = cx; if (cy < ly0) ly0 = cy; if (cy > ly1) ly1 = cy }
    const pc0 = Math.max(0, cx * k - c0), pc1 = Math.min(w - 1, cx * k + k - 1 - c0)
    const pr0 = Math.max(0, r1 - (cy * k + k - 1)), pr1 = Math.min(h - 1, r1 - cy * k)
    if (pc0 < dx0) dx0 = pc0; if (pc1 > dx1) dx1 = pc1; if (pr0 < dy0) dy0 = pr0; if (pr1 > dy1) dy1 = pr1
    for (let rr = pr0; rr <= pr1; rr++) {
      const row = rr * w
      if (!lit) { px32.fill(0, row + pc0, row + pc1 + 1); continue }
      const gy = (r1 - rr + 0.5) * inv - 0.5
      let y0 = Math.floor(gy); const ty = gy - y0
      let y1 = y0 + 1; if (y0 < 0) y0 = 0; if (y1 > fh - 1) y1 = fh - 1
      const o0 = y0 * fw, o1 = y1 * fw
      for (let cc = pc0; cc <= pc1; cc++) {
        const q = wt[row + cc]
        if (!q) { px32[row + cc] = 0; continue }
        const gx = (c0 + cc + 0.5) * inv - 0.5
        let x0 = Math.floor(gx); const tx = gx - x0
        let x1 = x0 + 1; if (x0 < 0) x0 = 0; if (x1 > fw - 1) x1 = fw - 1
        const top = sm[o0 + x0] + (sm[o0 + x1] - sm[o0 + x0]) * tx, bot = sm[o1 + x0] + (sm[o1 + x1] - sm[o1 + x0]) * tx
        let li = ((top + (bot - top) * ty) * scale) | 0
        if (li < 0) li = 0; else if (li >= LUT_N) li = LUT_N - 1
        const a = (LUT_A[li] * q) >> 8
        px32[row + cc] = a ? (LUT_RGB[li] | (a << 24)) >>> 0 : 0
      }
    }
  }
  // Upload only the rectangle that changed.
  if (full) ctx.putImageData(img, 0, 0)
  else if (dx1 >= 0) ctx.putImageData(img, 0, 0, dx0, dy0, dx1 - dx0 + 1, dy1 - dy0 + 1)
  canvas._box = [lx0, lx1, ly0, ly1]
  canvas.heat = { x0: f.x0, yTop: f.yTop, px: f.px, w, h }
  return canvas
}

// For renderers that colour the heat on the GPU (render3d): the same smoothing, mask and ramp as
// fieldToCanvas, as raw data. heatValues writes the smoothed field (row 0 = south) into out, one byte
// per cell, 0..255 for 0..4 p/m². heatMask gives the static walk mask (row 0 = north, 0..255) and where
// it sits; heatLut the ramp as 512 RGBA texels over 0..4 p/m².
export function heatValues(field, out = new Uint8Array(field.w * field.h)) {
  const f = fineOf(field), [ax0, ax1, ay0, ay1] = smooth(field, f), sm = f.b, fw = field.w
  out.fill(0)
  const q = 255 / LUT_MAX
  for (let r = ay0; r <= ay1; r++) for (let c = ax0, i = r * fw + ax0; c <= ax1; c++, i++) { const v = sm[i] * q; out[i] = v >= 255 ? 255 : v }
  return out
}
export function heatMask(field) {
  const f = fineOf(field)
  return { w: f.w, h: f.h, wt: f.wt, x0: f.x0, yTop: f.yTop, px: f.px }
}
export function heatLut(dark = false) {
  const { rgb, a } = dark ? LUTS.dark : LUTS.light, out = new Uint8Array(LUT_N * 4)
  for (let i = 0; i < LUT_N; i++) { out[i * 4] = rgb[i] & 255; out[i * 4 + 1] = (rgb[i] >> 8) & 255; out[i * 4 + 2] = (rgb[i] >> 16) & 255; out[i * 4 + 3] = a[i] }
  return out
}

// Overall heat opacity for the zoom: full at the site overview, easing to 60% close in, where the
// ground and labels matter more than the wash. mpp = metres per screen pixel.
export function heatOpacity(mpp) {
  const t = Math.min(1, Math.max(0, (Math.log(mpp) - Math.log(0.15)) / (Math.log(1.2) - Math.log(0.15))))
  return 0.6 + 0.4 * t
}

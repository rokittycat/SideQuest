// Crowd density field (people per m²) on a coarse grid, and its colour ramp.
// demoHeat is a labelled DEMO: deterministic blobs from the place list, not real data.
import { WALK } from './walkgrid.js'

export function createField(walk, cell = 4) {
  const k = Math.max(1, Math.round(cell / walk.cell))
  const w = Math.ceil(walk.w / k), h = Math.ceil(walk.h / k)
  const mask = new Uint8Array(w * h)
  for (let r = 0; r < walk.h; r++) for (let c = 0; c < walk.w; c++)
    if (walk.cells[r * walk.w + c] === WALK) mask[Math.floor(r / k) * w + Math.floor(c / k)] = 1
  return { w, h, cell: walk.cell * k, x0: walk.x0, y0: walk.y0, mask, values: new Float32Array(w * h) }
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

// Density ramp, no greens or pinks so it never collides with either brand.
export const RAMP = [[0, [56, 189, 248, 0]], [0.25, [56, 189, 248, 150]], [1.0, [250, 204, 21, 190]], [2.0, [249, 115, 22, 210]], [3.2, [220, 38, 38, 230]]]

export function rampColor(d) {
  if (d <= RAMP[0][0]) return RAMP[0][1]
  for (let i = 1; i < RAMP.length; i++) {
    if (d <= RAMP[i][0]) {
      const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], t = (d - a) / (b - a)
      return ca.map((x, k) => x + (cb[k] - x) * t)
    }
  }
  return RAMP[RAMP.length - 1][1]
}

// Paints the field into a canvas, one pixel per cell, row 0 = southmost (callers flip for screen).
export function fieldToCanvas(field, canvas = document.createElement('canvas')) {
  canvas.width = field.w; canvas.height = field.h
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(field.w, field.h)
  for (let r = 0; r < field.h; r++) for (let c = 0; c < field.w; c++) {
    const col = rampColor(field.values[r * field.w + c]), o = ((field.h - 1 - r) * field.w + c) * 4
    img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = col[3]
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

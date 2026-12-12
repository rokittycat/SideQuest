import { describe, expect, it } from 'vitest'
import { WALK, type WalkGrid } from '@map/core/walkgrid.js'
import { createField } from '@map/core/heat.js'
import { loadEditionFromDisk } from './testData'
import { walkGridOf } from './grid'
import { freshField, heatTemplate } from './heatField'

describe('heatTemplate', () => {
  const g: WalkGrid = { w: 100, h: 80, cell: 2, x0: -100, y0: -60, cells: new Uint8Array(8000).fill(WALK) }
  it('crops to the box, on the full field cells, keeping their mask', () => {
    const full = createField(g, 4), t = heatTemplate(g, [-20, -10, 30, 20])
    expect(t.cell).toBe(4)
    // origin on the full field's 4 m lattice, covering the box
    expect((t.x0 - full.x0) % 4).toBe(0)
    expect((t.y0 - full.y0) % 4).toBe(0)
    expect(t.x0).toBeLessThanOrEqual(-20)
    expect(t.y0).toBeLessThanOrEqual(-10)
    expect(t.x0 + t.w * 4).toBeGreaterThanOrEqual(30)
    expect(t.y0 + t.h * 4).toBeGreaterThanOrEqual(20)
    expect(t.w * t.h).toBeLessThan(full.w * full.h / 3)
    expect(t.mask.every((m) => m === 1)).toBe(true)
  })
  it('NIBIRU: the site plus 60 m is at least 4x smaller than the whole walk grid', () => {
    const ed = loadEditionFromDisk('nibiru'), walk = walkGridOf(ed)
    const full = createField(walk, 4), t = heatTemplate(walk, siteOf(ed))
    expect(full.w * full.h / (t.w * t.h)).toBeGreaterThan(4)
  })
  it('a fresh field shares the mask and has its own zeroed values', () => {
    const t = heatTemplate(g, [-20, -10, 30, 20]), a = freshField(t), b = freshField(t)
    expect(a.mask).toBe(t.mask)
    expect(a.values).not.toBe(b.values)
    expect(a.values.length).toBe(t.w * t.h)
  })
})

function siteOf(ed: ReturnType<typeof loadEditionFromDisk>): [number, number, number, number] {
  const ring = (ed as unknown as { site: { perimeter: [number, number][] } }).site.perimeter
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
  return [Math.min(...xs) - 60, Math.min(...ys) - 60, Math.max(...xs) + 60, Math.max(...ys) + 60]
}


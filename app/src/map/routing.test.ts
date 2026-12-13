import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WALK, idx, type WalkGrid } from '@map/core/walkgrid.js'
import type { Field } from '@map/core/heat.js'
import { loadEditionFromDisk } from './testData'
import { destinationOf } from './crowd'
import { createRouter, walkMinutes } from './routing'
import { blockedBy, footprintsAt, footprintsOf } from './footprints'

const ed = loadEditionFromDisk('nibiru')
const router = createRouter(ed)
const entityWalk = JSON.parse(readFileSync(resolve(process.cwd(), '../algorithms/data/entity-walk.json'), 'utf8'))
const place = (id: string) => ed.placeById.get(id)!

describe('routeTo on NIBIRU', () => {
  const from = destinationOf(place('center-stage'))
  const aryo = place('aryo-gaming')
  const r = router.routeTo(from, destinationOf(aryo))!

  it('center-stage to aryo-gaming is within 25% of the entity-walk table', () => {
    const ref = entityWalk.editions.nibiru.metres['center-stage']['aryo-gaming']
    expect(r).not.toBeNull()
    expect(r.metres).toBeGreaterThan(ref * 0.75)
    expect(r.metres).toBeLessThan(ref * 1.25)
    expect(r.minutes).toBeCloseTo(r.metres / 60, 5)
  })

  it('ends within 2.5 m of the entrance', () => {
    const end = r.path[r.path.length - 1]
    const [ex, ey] = aryo.entry!
    expect(Math.hypot(end[0] - ex, end[1] - ey)).toBeLessThanOrEqual(2.5)
  })

  it('every point is on a walkable cell', () => {
    for (const [x, y] of r.path) expect(router.grid.cells[idx(router.grid, x, y)]).toBe(WALK)
  })

  it('routeTo returns null from the sea', () => {
    expect(router.routeTo([600, 0], destinationOf(aryo))).toBeNull()
  })
})

describe('routeTo around a crowd', () => {
  // 120 m x 80 m of open ground; a dense band in the middle of the straight line.
  const g: WalkGrid = { w: 60, h: 40, cell: 2, x0: 0, y0: 0, cells: new Uint8Array(60 * 40).fill(WALK) }
  const f: Field = { w: 30, h: 20, cell: 4, x0: 0, y0: 0, mask: new Uint8Array(600).fill(1), values: new Float32Array(600) }
  for (let r = 8; r <= 11; r++) for (let c = 9; c <= 20; c++) f.values[r * 30 + c] = 4
  const at = (x: number, y: number) => f.values[Math.floor(y / 4) * 30 + Math.floor(x / 4)]
  const meanDensity = (path: [number, number][]) => {
    let sum = 0, n = 0
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1], [bx, by] = path[i]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)))
      for (let s = 0; s < steps; s++) { sum += at(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps); n++ }
    }
    return sum / n
  }
  const open = createRouter(ed, g)

  it('the crowded route has a lower mean density than the straight one', () => {
    const a: [number, number] = [20, 40], b: [number, number] = [100, 40]
    const plain = open.routeTo(a, b)!
    const crowded = open.routeTo(a, b, f)!
    expect(meanDensity(crowded.path)).toBeLessThan(meanDensity(plain.path))
  })
})

// Sample every segment every 0.25 m: each sample must be on a walkable cell, and inside an enclosure
// only if the route starts or ends in that enclosure.
function offGround(g: WalkGrid, path: [number, number][]): string | null {
  const encOf = (p: [number, number]) => g.enclosure?.[idx(g, p[0], p[1])] ?? 0
  const ok = new Set([0, encOf(path[0]), encOf(path[path.length - 1])])
  for (let k = 1; k < path.length; k++) {
    const [ax, ay] = path[k - 1], [bx, by] = path[k]
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25))
    for (let s = 0; s <= n; s++) {
      const x = ax + ((bx - ax) * s) / n, y = ay + ((by - ay) * s) / n, i = idx(g, x, y)
      if (i < 0 || g.cells[i] !== WALK) return `blocked at ${x.toFixed(1)},${y.toFixed(1)}`
      if (!ok.has(g.enclosure?.[i] ?? 0)) return `through an enclosure at ${x.toFixed(1)},${y.toFixed(1)}`
    }
  }
  return null
}

describe('route geometry, both editions', () => {
  for (const name of ['nibiru', 'beach-please'] as const) {
    const e = loadEditionFromDisk(name), rt = createRouter(e)
    const step = Math.max(1, Math.floor(e.places.length / 14)) // about 14 places, 180 routes, whatever the edition's size
    const ps = e.places.filter((_, k) => k % step === 0)
    const routes = ps.flatMap((a) => ps.filter((b) => b !== a).map((b) => rt.routeTo(destinationOf(a), destinationOf(b))!)).filter(Boolean)

    it(`${name}: every drawn segment stays on walkable ground and out of other enclosures`, () => {
      expect(routes.length).toBeGreaterThan(100)
      for (const r of routes) expect(offGround(rt.grid, r.path)).toBeNull()
    })

    it(`${name}: no leg crosses a closed stand, stage, bar or fence (exact footprints, gates allowed)`, () => {
      const fp = footprintsOf(e)
      expect(fp.polys.length).toBeGreaterThan(150)
      const hits: string[] = []
      for (const r of routes) {
        const a = r.path[0], b = r.path[r.path.length - 1]
        const own = new Set([...footprintsAt(fp, a), ...footprintsAt(fp, b)])
        for (let k = 1; k < r.path.length; k++) { const h = blockedBy(fp, r.path[k - 1], r.path[k], own); if (h) hits.push(h) }
      }
      expect(hits).toEqual([])
    })

    it(`${name}: no grid staircase (at most 6 bends per 100 m)`, () => {
      const bends = routes.reduce((s, r) => s + r.path.length - 2, 0), metres = routes.reduce((s, r) => s + r.metres, 0)
      expect((100 * bends) / metres).toBeLessThanOrEqual(6)
    })
  }
})

describe('routeTo on open ground', () => {
  const g: WalkGrid = { w: 60, h: 40, cell: 2, x0: 0, y0: 0, cells: new Uint8Array(60 * 40).fill(WALK) }
  const open = createRouter(ed, g)

  it('is one straight line, from the exact start to the exact end', () => {
    const r = open.routeTo([3.3, 3.1], [101.2, 41.7])!
    expect(r.path).toEqual([[3.3, 3.1], [101.2, 41.7]])
    expect(r.metres).toBeCloseTo(Math.hypot(97.9, 38.6), 5)
  })

  it('bends once around a wall, and never through it', () => {
    const w: WalkGrid = { ...g, cells: g.cells.slice() }
    for (let r = 0; r < 30; r++) w.cells[r * 60 + 30] = 2 // a wall at x = 60..62 m from y = 0 to 60 m
    const r = createRouter(ed, w).routeTo([20, 20], [100, 20])!
    expect(offGround(w, r.path)).toBeNull()
    expect(r.path.length).toBeLessThanOrEqual(4)
  })

  it('does not cut back into a crowd the A* walked around', () => {
    const f: Field = { w: 30, h: 20, cell: 4, x0: 0, y0: 0, mask: new Uint8Array(600).fill(1), values: new Float32Array(600) }
    for (let r = 6; r <= 13; r++) for (let c = 13; c <= 16; c++) f.values[r * 30 + c] = 4 // y 24..56: going round adds < 20%
    const a: [number, number] = [20, 40], b: [number, number] = [100, 40]
    const r = open.routeTo(a, b, f)!
    const dense = r.path.some(([x, y], k) => {
      if (!k) return false
      const [px, py] = r.path[k - 1]
      for (let s = 0; s <= 40; s++) { const xx = px + ((x - px) * s) / 40, yy = py + ((y - py) * s) / 40; if (f.values[Math.floor(yy / 4) * 30 + Math.floor(xx / 4)] > 0) return true }
      return false
    })
    expect(dense).toBe(false)
  })
})

describe('walkMinutes', () => {
  it('rounds to the nearest minute, at least 1', () => {
    expect(walkMinutes(10)).toBe(1)
    expect(walkMinutes(89)).toBe(1)
    expect(walkMinutes(198)).toBe(3)
    expect(walkMinutes(210)).toBe(4)
  })
})

describe('routeTo with a crowd field that does not start at the grid origin', () => {
  it('reads the crowd from where the field really is', () => {
    const g: WalkGrid = { w: 60, h: 40, cell: 2, x0: 0, y0: 0, cells: new Uint8Array(60 * 40).fill(WALK) }
    // Field covers x 40..80, y 0..80 only; a dense band across it at x 48..72 from y 0 to 60.
    const f: Field = { w: 10, h: 20, cell: 4, x0: 40, y0: 0, mask: new Uint8Array(200).fill(1), values: new Float32Array(200) }
    for (let r = 0; r < 15; r++) for (let c = 2; c <= 7; c++) f.values[r * 10 + c] = 4
    const r = createRouter(ed, g).routeTo([20, 50], [100, 50], f)!
    const throughWall = r.path.some(([x, y], k) => k > 0 && (() => {
      const [px, py] = r.path[k - 1]
      for (let s = 0; s <= 50; s++) { const xx = px + (x - px) * s / 50, yy = py + (y - py) * s / 50; if (xx >= 48 && xx < 72 && yy < 60) return true }
      return false
    })())
    expect(throughWall).toBe(false)
  })
})

describe('paved walkways', () => {
  // 40 x 80 m of grass with a paved path along three sides (x < 4, y < 4, x >= 36 m); w x h cells of 2 m.
  const lawn = (w: number, h: number) => {
    const g: WalkGrid = { w, h, cell: 2, x0: 0, y0: 0, cells: new Uint8Array(w * h).fill(WALK) }
    const code = new Uint8Array(w * h).fill(2), cost = new Float32Array(w * h).fill(2.5)
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (c < 2 || r < 2 || c >= w - 2) { code[r * w + c] = 0; cost[r * w + c] = 1 }
    return { g, surface: { code, cost } }
  }
  const onPaved = (s: { code: Uint8Array }, g: WalkGrid, path: [number, number][]) => {
    let p = 0, t = 0
    for (let k = 1; k < path.length; k++) {
      const [ax, ay] = path[k - 1], [bx, by] = path[k], L = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.ceil(L / 0.5))
      for (let j = 0; j < m; j++) { const q = (j + 0.5) / m; t += L / m; if (s.code[idx(g, ax + (bx - ax) * q, ay + (by - ay) * q)] === 0) p += L / m }
    }
    return p / t
  }

  it('walks round on the path when that is not much longer than crossing the lawn', () => {
    const { g, surface } = lawn(60, 40) // 120 x 80 m; across the lawn 116 m, round 40 + 116 + 40
    const r = createRouter(ed, g, undefined, surface).routeTo([2, 40], [118, 40])!
    expect(onPaved(surface, g, r.path)).toBeGreaterThan(0.95)
  })

  it('cuts across the grass when the path is far longer', () => {
    const { g, surface } = lawn(20, 40) // 40 x 80 m; across 36 m, round 76 + 36 + 76 = 188 m
    const r = createRouter(ed, g, undefined, surface).routeTo([2, 76], [38, 76])!
    expect(r.metres).toBeLessThan(60)
  })
})

describe('crowd avoidance stays light', () => {
  it('never makes the walk more than 20% longer than the plain route', () => {
    const g: WalkGrid = { w: 60, h: 40, cell: 2, x0: 0, y0: 0, cells: new Uint8Array(60 * 40).fill(WALK) }
    // A dense band from y 0 to 72 at x 52..68: going round it would add ~70%.
    const f: Field = { w: 30, h: 20, cell: 4, x0: 0, y0: 0, mask: new Uint8Array(600).fill(1), values: new Float32Array(600) }
    for (let r = 0; r < 18; r++) for (let c = 13; c <= 16; c++) f.values[r * 30 + c] = 4
    const rt = createRouter(ed, g)
    const plain = rt.routeTo([20, 20], [100, 20])!, crowded = rt.routeTo([20, 20], [100, 20], f)!
    expect(crowded.metres).toBeLessThanOrEqual(plain.metres * 1.2 + 1e-6)
  })
})

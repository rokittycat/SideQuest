import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { WALK, idx, type WalkGrid } from '@map/core/walkgrid.js'
import type { Field } from '@map/core/heat.js'
import { loadEditionFromDisk } from './testData'
import { destinationOf } from './crowd'
import { createRouter } from './routing'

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

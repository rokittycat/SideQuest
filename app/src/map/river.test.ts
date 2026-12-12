import { describe, expect, it } from 'vitest'
import { routeFrame, showRiver } from './river'
import type { MapHandle } from '@map/render2d/map2d.js'

describe('showRiver', () => {
  it('draws exactly the route the dot walks (no extra smoothing that could cut corners)', () => {
    let drawn: unknown = 'unset'
    const map = { setRoute: (p: unknown) => { drawn = p } } as unknown as MapHandle
    const path: [number, number][] = [[0, 0], [10, 0], [10, 10], [20, 10]]
    showRiver(map, { path, metres: 30, minutes: 0.5 })
    expect(drawn).toEqual(path)
    showRiver(map, null)
    expect(drawn).toBeNull()
  })
})

describe('routeFrame', () => {
  // A 390 x 844 phone: legend ends at 100 px, the half sheet starts at 422 px.
  const view = { width: 390, height: 844, top: 100, bottom: 422, side: 28 }
  // Where a world point lands on screen once the map fits this box with no padding (map2d fit + project).
  const screen = (box: number[], x: number, y: number) => {
    const mpp = Math.max((box[2] - box[0]) / view.width, (box[3] - box[1]) / view.height)
    const cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2
    return [(x - cx) / mpp + view.width / 2, (cy - y) / mpp + view.height / 2]
  }
  const cases: [string, [number, number, number, number]][] = [
    ['a tall route', [100, 100, 140, 500]],
    ['a wide route', [0, 0, 600, 40]],
    ['a short route', [10, 10, 14, 12]],
  ]
  for (const [what, b] of cases) it(`${what} lands inside the visible band`, () => {
    const box = routeFrame(b, view)
    for (const [x, y] of [[b[0], b[1]], [b[2], b[3]], [b[0], b[3]], [b[2], b[1]]]) {
      const [sx, sy] = screen(box, x, y)
      expect(sx).toBeGreaterThanOrEqual(view.side - 0.01)
      expect(sx).toBeLessThanOrEqual(view.width - view.side + 0.01)
      expect(sy).toBeGreaterThanOrEqual(view.top - 0.01)
      expect(sy).toBeLessThanOrEqual(view.bottom + 0.01)
    }
  })
  it('does not zoom in past street level on a short route', () => {
    const box = routeFrame([10, 10, 14, 12], view)
    expect((box[2] - box[0]) / view.width).toBeGreaterThanOrEqual(0.2)
  })
})

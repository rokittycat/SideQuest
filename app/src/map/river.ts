// The river: the route drawn as a smooth, flowing line toward the destination.
import type { MapHandle } from '@map/render2d/map2d.js'
import type { Route } from './routing'
import './river.css'

/** Chaikin corner cutting; both end points stay exactly where they are. */
export function smoothPath(path: [number, number][], iterations = 2): [number, number][] {
  if (path.length < 3) return path.slice()
  let p = path
  for (let n = 0; n < iterations; n++) {
    const out: [number, number][] = [p[0]]
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, ay] = p[i], [bx, by] = p[i + 1]
      out.push([0.75 * ax + 0.25 * bx, 0.75 * ay + 0.25 * by], [0.25 * ax + 0.75 * bx, 0.25 * ay + 0.75 * by])
    }
    out.push(p[p.length - 1])
    p = out
  }
  return p
}

export function showRiver(map: MapHandle, route: Route | null) {
  map.setRoute(route ? smoothPath(route.path) : null)
}

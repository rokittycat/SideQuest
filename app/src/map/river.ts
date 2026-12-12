// The river: the route drawn as a line toward the destination.
import type { MapHandle } from '@map/render2d/map2d.js'
import type { Route } from './routing'
import './river.css'

/**
 * Draws the route exactly as routed (and as the dot walks it). The router already straightens the grid
 * path; corners are rounded by the stroke (river.css), never by moving points, which used to cut corners
 * across buildings and fences.
 */
export function showRiver(map: MapHandle, route: Route | null) {
  map.setRoute(route ? route.path : null)
}

/** The part of the screen the route must fit in, in CSS pixels. */
export interface RouteView { width: number; height: number; top: number; bottom: number; side: number }
const MIN_MPP = 0.2 // metres per pixel: closer than this, a short route looks like a zoomed-in blob

/**
 * The box to hand to map.fit(box, 0) so the route's bounds land between `top` and `bottom` (under the
 * legend, above the place sheet) with `side` pixels either side.
 */
export function routeFrame(b: [number, number, number, number], v: RouteView): [number, number, number, number] {
  const mpp = Math.min(4, Math.max(MIN_MPP, (b[2] - b[0]) / (v.width - 2 * v.side), (b[3] - b[1]) / (v.bottom - v.top)))
  // Centre of the view, so the route's centre lands halfway between top and bottom.
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2 + ((v.top + v.bottom) / 2 - v.height / 2) * mpp
  const hw = (v.width / 2) * mpp, hh = (v.height / 2) * mpp
  return [cx - hw, cy - hh, cx + hw, cy + hh]
}

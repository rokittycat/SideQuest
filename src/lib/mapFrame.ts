// Turns and frames the site map for tall screens. No imports, so node can test it directly.

export interface Point {
  x: number
  y: number
}

export interface Padding {
  top: number
  right: number
  bottom: number
  left: number
}

/** Degrees for /tap: the venue's long axis runs down the phone, main stage on top. */
export const TAP_ROTATION = -100

/** Same direction as SVG `rotate(deg)`: clockwise on screen, around the origin. */
export function rotatePoint({ x, y }: Point, deg: number): Point {
  const t = (deg * Math.PI) / 180
  return { x: x * Math.cos(t) - y * Math.sin(t), y: x * Math.sin(t) + y * Math.cos(t) }
}

/** The smallest viewBox that holds all points, plus room for dots and labels. */
export function frameAround(points: Point[], pad: Padding) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs) - pad.left
  const y = Math.min(...ys) - pad.top
  return { x, y, width: Math.max(...xs) + pad.right - x, height: Math.max(...ys) + pad.bottom - y }
}

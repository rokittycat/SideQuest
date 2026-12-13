// The simulated position ("your dot"). A small store so only the dot re-renders while walking.
import { useSyncExternalStore } from 'react'
import type { Route } from './routing'

const KEY = 'sq:pos'
export type XY = [number, number]
interface PosState { pos: XY | null; walking: boolean; arrived: boolean; route: Route | null; done: number }

let state: PosState = { pos: load(), walking: false, arrived: false, route: null, done: 0 }
const listeners = new Set<() => void>()
let frame = 0
let savedAt = 0
const SAVE_MS = 1000 // while walking, keep the position in storage about once a second, not every frame

function load(): XY | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? (v as XY) : null
  } catch { return null }
}
function set(next: Partial<PosState>) {
  state = { ...state, ...next }
  if (next.pos && (!state.walking || Date.now() - savedAt >= SAVE_MS)) {
    savedAt = Date.now()
    try { localStorage.setItem(KEY, JSON.stringify(next.pos)) } catch { /* storage full or blocked: the walk goes on */ }
  }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/** Where a point lies along a path, `metres` from its start. */
export function pointAlong(path: XY[], metres: number): XY {
  let left = metres
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i]
    const seg = Math.hypot(bx - ax, by - ay)
    if (left <= seg) { const t = seg ? left / seg : 0; return [ax + (bx - ax) * t, ay + (by - ay) * t] }
    left -= seg
  }
  return path[path.length - 1]
}

/** Compass heading in degrees (0 north, 90 east) towards the path 8 m ahead of `metres`; null at the end. */
export function headingAt(path: XY[], metres: number): number | null {
  const [x, y] = pointAlong(path, metres), [ax, ay] = pointAlong(path, metres + 8)
  if (Math.hypot(ax - x, ay - y) < 0.5) return null
  return ((Math.atan2(ax - x, ay - y) * 180) / Math.PI + 360) % 360
}

export const position = {
  get: (): PosState => state,
  /** First run: start at the centre stage's crowd point. */
  init(start: XY) { if (!state.pos) set({ pos: start }) },
  setPos(pos: XY) { cancelAnimationFrame(frame); set({ pos, walking: false, arrived: false, route: null, done: 0 }) },
  /** Walk the route in real time at 6 x speed m/s, which is 1.0 m/s on the festival clock. */
  walkAlong(route: Route, speed: 1 | 10) {
    cancelAnimationFrame(frame)
    const mps = 6 * speed
    let last = performance.now(), done = 0
    set({ walking: true, arrived: false, route, done: 0, pos: route.path[0] })
    const step = (t: number) => {
      done = Math.min(route.metres, done + ((t - last) / 1000) * mps)
      last = t
      const end = done >= route.metres
      set({ pos: pointAlong(route.path, done), done, walking: !end, arrived: end })
      if (!end) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  },
  skip() {
    const r = state.route
    if (!r) return
    cancelAnimationFrame(frame)
    set({ pos: r.path[r.path.length - 1], done: r.metres, walking: false, arrived: true })
  },
  /**
   * Calls `on` when the selected value changes (not on every frame), without React. Returns the unsubscribe.
   * The dot and the walking capsule use this, so a walk re-renders nothing per frame.
   */
  watch<T>(select: (s: PosState) => T, on: (v: T) => void): () => void {
    let last = select(state)
    return subscribe(() => { const v = select(state); if (!Object.is(v, last)) { last = v; on(v) } })
  },
  /** Forget the walk (keeps the position). */
  clearWalk() { cancelAnimationFrame(frame); set({ walking: false, arrived: false, route: null, done: 0 }) },
}

/** One value from the position store; the component re-renders only when that value changes. */
export function usePositionValue<T>(select: (s: PosState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state))
}

export function usePosition() {
  const s = useSyncExternalStore(subscribe, () => state)
  return {
    pos: s.pos, walking: s.walking, arrived: s.arrived, route: s.route, done: s.done,
    setPos: position.setPos, walkAlong: position.walkAlong, skip: position.skip,
  }
}

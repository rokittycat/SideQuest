// The simulated position ("your dot"). A small store so only the dot re-renders while walking.
import { useSyncExternalStore } from 'react'
import type { Route } from './routing'

const KEY = 'sq:pos'
type XY = [number, number]
interface PosState { pos: XY | null; walking: boolean; arrived: boolean; route: Route | null; done: number }

let state: PosState = { pos: load(), walking: false, arrived: false, route: null, done: 0 }
const listeners = new Set<() => void>()
let frame = 0

function load(): XY | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) ? (v as XY) : null
  } catch { return null }
}
function set(next: Partial<PosState>) {
  state = { ...state, ...next }
  if (next.pos) localStorage.setItem(KEY, JSON.stringify(next.pos))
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
  /** Forget the walk (keeps the position). */
  clearWalk() { cancelAnimationFrame(frame); set({ walking: false, arrived: false, route: null, done: 0 }) },
}

export function usePosition() {
  const s = useSyncExternalStore(subscribe, () => state)
  return {
    pos: s.pos, walking: s.walking, arrived: s.arrived, route: s.route, done: s.done,
    setPos: position.setPos, walkAlong: position.walkAlong, skip: position.skip,
  }
}

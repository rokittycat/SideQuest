// Your (simulated) position on the map, and the walking capsule.
import { useEffect, useRef, useState } from 'react'
import { useMapHandle } from './useMapHandle'
import { headingAt, position, usePositionValue } from './usePosition'
import { walkMinutes, type Route } from './routing'
import { is3D } from './viewMode'

/**
 * Moves the dot by writing its transform directly: no React render per walking frame or per map move.
 * In 3D the renderer draws the puck itself, pointing along the walk (or along `route`, the directions
 * shown, before the walk starts).
 */
const NOTE_MS = 5000

export function MeDot({ route = null }: { route?: Route | null }) {
  const map = useMapHandle()
  const el = useRef<HTMLDivElement>(null)
  const planned = useRef(route)
  planned.current = route
  // The "Simulated position" note shows for a few seconds after the map opens, then goes: left up, it
  // covers whatever pin sits next to the dot. The dot keeps it as its accessible name.
  const [note, setNote] = useState(true)
  useEffect(() => { const t = setTimeout(() => setNote(false), NOTE_MS); return () => clearTimeout(t) }, [])

  useEffect(() => {
    if (!map) return
    if (is3D(map)) {
      const put = () => {
        const s = position.get(), p = s.pos
        if (!p) { map.setMe(null); return }
        const r = s.route ?? planned.current
        const h = s.route ? headingAt(s.route.path, s.done) : r && Math.hypot(r.path[0][0] - p[0], r.path[0][1] - p[1]) < 3 ? headingAt(r.path, 0) : null
        map.setMe(p[0], p[1], h, 5)
      }
      const stop = position.watch((s) => s.pos, put)
      put()
      return stop
    }
    let alive = true
    const place = () => {
      const p = position.get().pos, d = el.current
      if (!alive || !d) return
      const s = p && map.project(p[0], p[1])
      d.style.display = s ? '' : 'none'
      if (s) d.style.transform = `translate(${s[0]}px, ${s[1]}px)`
    }
    map.on('view', place) // the map has no off(); the flag retires this listener
    const stop = position.watch((s) => s.pos, place)
    place()
    return () => { alive = false; stop() }
  }, [map, route])

  if (map && is3D(map)) return null
  return (
    <div ref={el} className="me-dot" aria-label="Simulated position">
      <span className="me-pulse" />
      <span className="me-core" />
      {note && <span className="me-label">Simulated position</span>}
    </div>
  )
}

export function WalkCapsule() {
  // Only the minutes left: re-renders when the number changes, not every frame.
  const min = usePositionValue((s) => (s.walking && s.route ? walkMinutes(s.route.metres - s.done) : null))
  if (min == null) return null
  return (
    <div className="walk-capsule glass" role="status">
      <span>Walking · {min} min</span>
      <button className="chip" onClick={position.skip}>Skip</button>
    </div>
  )
}

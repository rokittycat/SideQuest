// Your (simulated) position on the map, and the walking capsule.
import { useEffect, useRef } from 'react'
import { useMapHandle } from './useMapHandle'
import { position, usePositionValue } from './usePosition'
import { walkMinutes } from './routing'

/** Moves the dot by writing its transform directly: no React render per walking frame or per map move. */
export function MeDot() {
  const map = useMapHandle()
  const el = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!map) return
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
  }, [map])

  return (
    <div ref={el} className="me-dot" aria-label="Simulated position">
      <span className="me-pulse" />
      <span className="me-core" />
      <span className="me-label">Simulated position</span>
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

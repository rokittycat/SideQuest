// Your (simulated) position on the map, and the walking capsule.
import { useEffect, useRef } from 'react'
import { useMapHandle } from './useMapHandle'
import { position, usePosition } from './usePosition'
import { walkMinutes } from './routing'

export function MeDot() {
  const map = useMapHandle()
  const { pos } = usePosition()
  const el = useRef<HTMLDivElement>(null)
  const posRef = useRef(pos)
  posRef.current = pos

  const place = () => {
    const p = posRef.current, d = el.current
    if (!map || !d) return
    const s = p && map.project(p[0], p[1])
    d.style.display = s ? '' : 'none'
    if (s) d.style.transform = `translate(${s[0]}px, ${s[1]}px)`
  }

  useEffect(() => {
    if (!map) return
    let alive = true
    map.on('view', () => { if (alive) place() }) // the map has no off(); the flag retires this listener
    place()
    return () => { alive = false }
  }, [map]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(place, [pos]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={el} className="me-dot" aria-label="Simulated position">
      <span className="me-pulse" />
      <span className="me-core" />
      <span className="me-label">Simulated position</span>
    </div>
  )
}

export function WalkCapsule() {
  const { walking, route, done } = usePosition()
  if (!walking || !route) return null
  const min = walkMinutes(route.metres - done)
  return (
    <div className="walk-capsule glass" role="status">
      <span>Walking · {min} min</span>
      <button className="chip" onClick={position.skip}>Skip</button>
    </div>
  )
}

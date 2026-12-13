import { useEffect, useState } from 'react'
import { useMapHandle } from './useMapHandle'
import { is3D } from './viewMode'

/** 3D only: after a drag stops the heading-up follow on a route, one tap follows again. */
export function Recenter({ active }: { active: boolean }) {
  const map = useMapHandle()
  const [off, setOff] = useState(false)

  useEffect(() => {
    if (!map || !is3D(map)) return
    let alive = true
    setOff(map.follow === 'off')
    map.on('follow', (m) => { if (alive) setOff(m === 'off') }) // the map has no off(); the flag retires this listener
    return () => { alive = false }
  }, [map])

  if (!map || !is3D(map) || !active || !off) return null
  return (
    <button type="button" className="recenter glass" aria-label="Recenter" onClick={() => map.setFollow('heading')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3 19 20 12 16 5 20Z" fill="currentColor" /></svg>
      Recenter
    </button>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createMap2D, type MapHandle } from '@map/render2d/map2d.js'
import type { Place } from '@map/core/data.js'
import { siteBox, type EditionData } from '../app/edition'
import { MapContext } from './useMapHandle'
import '@map/ui/map.css'

/** Full-screen map. Children render on top and can reach the renderer with useMapHandle(). */
export function MapView({ data, onSelect, children }: { data: EditionData; onSelect: (p: Place | null) => void; children?: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapHandle | null>(null)
  const sel = useRef(onSelect)
  sel.current = onSelect

  useEffect(() => {
    const m = createMap2D(el.current!, data.ed, data.theme)
    m.on('select', (p) => sel.current(p))
    // Open on the venue, not the whole town. Run after the renderer's own first fit.
    requestAnimationFrame(() => requestAnimationFrame(() => m.fit(siteBox(data.ed), 16)))
    setMap(m)
    return () => m.destroy()
  }, [data])

  return (
    <MapContext.Provider value={map}>
      <div ref={el} className="map" aria-label="Festival map" />
      {map && children}
    </MapContext.Provider>
  )
}

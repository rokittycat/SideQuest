import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createMap2D, type MapHandle } from '@map/render2d/map2d.js'
import type { Place } from '@map/core/data.js'
import { siteBox, type EditionData } from '../app/edition'
import { MapContext } from './useMapHandle'
import { is3D, useViewMode, viewMode } from './viewMode'
import '@map/ui/map.css'

/** Full-screen map. Children render on top and can reach the renderer with useMapHandle(). */
export function MapView({ data, onSelect, children }: { data: EditionData; onSelect: (p: Place | null) => void; children?: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MapHandle | null>(null)
  const sel = useRef(onSelect)
  sel.current = onSelect

  const mode = useViewMode()

  useEffect(() => {
    let m: MapHandle | null = null, gone = false
    const mount = (h: MapHandle) => {
      if (gone) { h.destroy(); return }
      m = h
      h.on('select', (p) => sel.current(p))
      // Open on the venue, not the whole town. Run after the renderer's own first fit.
      // (3D's fit() ignores the box and shows the whole town: fly to the venue instead.)
      const box = siteBox(data.ed)
      const open = () => {
        if (gone) return
        if (!is3D(h)) { h.fit(box, 16); return }
        const [x0, y0, x1, y1] = box, w = el.current?.clientWidth || 390, ht = el.current?.clientHeight || 844
        h.flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.max((x1 - x0) / w, (y1 - y0) / ht))
      }
      requestAnimationFrame(() => requestAnimationFrame(open))
      setMap(h)
    }
    if (mode === '3d') {
      // Three.js loads only when 3D is chosen. No WebGL (or any failure): back to 2D.
      import('@map/render3d/map3d.js')
        .then(({ createMap3D }) => { if (!gone) mount(createMap3D(el.current!, data.ed, data.theme, { detail: 'full', time: 'day' })) }) // a cancelled mount builds nothing: destroy() would empty the shared container
        .catch((e) => { console.warn('3D map unavailable, using 2D', e); if (!gone) viewMode.set('2d') })
    } else mount(createMap2D(el.current!, data.ed, data.theme))
    return () => { gone = true; setMap(null); m?.destroy() }
  }, [data, mode])

  return (
    <MapContext.Provider value={map}>
      <div ref={el} className="map" aria-label="Festival map" />
      {map && children}
    </MapContext.Provider>
  )
}

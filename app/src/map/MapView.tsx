import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createMap2D, type MapHandle } from '@map/render2d/map2d.js'
import type { Place } from '@map/core/data.js'
import type { EditionData } from '../app/edition'
import { routeFrame } from './river'
import { MapContext } from './useMapHandle'
import { is3D, useViewMode, viewMode } from './viewMode'
import '@map/ui/map.css'

/** The free area for the opening view: below the legend, above the search bar and chips (px). */
const OPEN_VIEW = { top: 100, bottomGap: 190, side: 10 }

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
      // Open on the grounds a fan walks (stages, stands, paths: the renderer's focus box, without the
      // camping field and car parks), framed between the legend and the search bar. Run after the
      // renderer's own first fit. (3D's fit() ignores the box: fly there; its padding keeps the bars clear.)
      const open = () => {
        if (gone) return
        const W = el.current?.clientWidth || 390, H = el.current?.clientHeight || 844
        const box = data.ed.focus
        if (!is3D(h)) { h.fit(routeFrame(box, { width: W, height: H, ...OPEN_VIEW, bottom: H - OPEN_VIEW.bottomGap }), 0); return }
        const [x0, y0, x1, y1] = box
        h.flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.max((x1 - x0) / (W - 2 * OPEN_VIEW.side), (y1 - y0) / (H - OPEN_VIEW.top - OPEN_VIEW.bottomGap)))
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

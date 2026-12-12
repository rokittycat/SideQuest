// 2D or 3D map. 2D is the default; the choice is remembered. ?view=3d opens in 3D (rehearsal, screenshots).
import { useSyncExternalStore } from 'react'
import type { MapHandle } from '@map/render2d/map2d.js'
import type { Map3DHandle } from '@map/render3d/map3d.js'

export type ViewMode = '2d' | '3d'
const KEY = 'sq.view'
const listeners = new Set<() => void>()

function initial(): ViewMode {
  const q = new URLSearchParams(location.search).get('view')
  if (q) return q === '3d' ? '3d' : '2d'
  try { return localStorage.getItem(KEY) === '3d' ? '3d' : '2d' } catch { return '2d' }
}
let mode: ViewMode = initial()

export const viewMode = {
  get: (): ViewMode => mode,
  set(m: ViewMode) {
    if (m === mode) return
    mode = m
    try { localStorage.setItem(KEY, m) } catch { /* private mode: the choice lasts this visit */ }
    listeners.forEach((l) => l())
  },
  subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
}

export const useViewMode = () => useSyncExternalStore(viewMode.subscribe, viewMode.get)

/** The 3D renderer's extras (puck, follow camera, beacon, padding) exist only on a 3D handle. */
export const is3D = (m: MapHandle): m is Map3DHandle => m.kind === '3d'

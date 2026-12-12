import { createContext, useContext } from 'react'
import type { MapHandle } from '@map/render2d/map2d.js'

export const MapContext = createContext<MapHandle | null>(null)
/** The mounted map renderer, or null until it exists. */
export const useMapHandle = () => useContext(MapContext)

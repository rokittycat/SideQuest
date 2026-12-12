// Recomputes the simulated crowd and the place statuses from the live zone numbers,
// at most once a second, and pushes them to the map.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Edition } from '@map/core/data.js'
import { buildWalkGrid, type WalkGrid } from '@map/core/walkgrid.js'
import { createField, type Field } from '@map/core/heat.js'
import type { ZoneState } from '@vendor/lib/types'
import { crowdField } from './crowd'
import { statusesFor, type Status } from './status'

const grids = new WeakMap<Edition, WalkGrid>()
/** The 2 m walk grid, built once per edition (also used by routing). */
export function walkGridOf(ed: Edition): WalkGrid {
  let g = grids.get(ed)
  if (!g) grids.set(ed, (g = buildWalkGrid(ed, 2)))
  return g
}

export interface Crowd { field: Field | null; statuses: Record<string, Status>; version: number }

export function useCrowd(ed: Edition, zones: Record<string, ZoneState> | null, clock: number, loaded: boolean): Crowd {
  const walk = useMemo(() => walkGridOf(ed), [ed])
  const [crowd, setCrowd] = useState<Crowd>({ field: null, statuses: {}, version: 0 })
  const last = useRef(0)
  const latest = useRef({ zones, clock, loaded })
  latest.current = { zones, clock, loaded }

  useEffect(() => {
    const compute = () => {
      last.current = Date.now()
      const { zones, clock, loaded } = latest.current
      if (!loaded) return setCrowd((c) => ({ field: null, statuses: statusesFor(ed, null, null), version: c.version + 1 }))
      const field = crowdField(ed, createField(walk, 4), zones, clock)
      setCrowd((c) => ({ field, statuses: statusesFor(ed, zones, field), version: c.version + 1 }))
    }
    const wait = Math.max(0, 1000 - (Date.now() - last.current))
    const t = setTimeout(compute, wait)
    return () => clearTimeout(t)
  }, [ed, walk, zones, Math.floor(clock * 2), loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  return crowd
}

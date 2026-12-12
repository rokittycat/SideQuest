// Recomputes the simulated crowd and the place statuses from the live entity numbers (keyed by place id),
// at most once a second, and pushes them to the map.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Edition } from '@map/core/data.js'
import { walkGridOf } from './grid'
import { createField, type Field } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { crowdField } from './crowd'
import { statusesFor, type Status } from './status'

export interface Crowd { field: Field | null; statuses: Record<string, Status>; version: number; at: number }

export function useCrowd(ed: Edition, entities: Record<string, EntityState> | null, clock: number, loaded: boolean): Crowd {
  const walk = useMemo(() => walkGridOf(ed), [ed])
  const [crowd, setCrowd] = useState<Crowd>({ field: null, statuses: {}, version: 0, at: 0 })
  const last = useRef(0)
  const latest = useRef({ entities, clock, loaded })
  latest.current = { entities, clock, loaded }

  useEffect(() => {
    const compute = () => {
      last.current = Date.now()
      const { entities, clock, loaded } = latest.current
      if (!loaded) return setCrowd((c) => ({ field: null, statuses: statusesFor(ed, null, null), version: c.version + 1, at: Date.now() }))
      const field = crowdField(ed, createField(walk, 4), entities, clock)
      setCrowd((c) => ({ field, statuses: statusesFor(ed, entities, field), version: c.version + 1, at: Date.now() }))
    }
    const wait = Math.max(0, 1000 - (Date.now() - last.current))
    const t = setTimeout(compute, wait)
    return () => clearTimeout(t)
  }, [ed, walk, entities, Math.floor(clock * 2), loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  return crowd
}

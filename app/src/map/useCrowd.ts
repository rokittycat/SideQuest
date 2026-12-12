// Recomputes the simulated crowd and the place statuses from the live entity numbers (keyed by place id),
// at most once a second, and pushes them to the map.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Edition } from '@map/core/data.js'
import { walkGridOf } from './grid'
import type { Field } from '@map/core/heat.js'
import { siteBox } from '../app/edition'
import { freshField, heatTemplate } from './heatField'
import type { EntityState } from '@vendor/lib/types'
import { crowdField } from './crowd'
import { statusesFor, type Status } from './status'

export interface Crowd { field: Field | null; statuses: Record<string, Status>; version: number; at: number }

export function useCrowd(ed: Edition, entities: Record<string, EntityState> | null, clock: number, loaded: boolean): Crowd {
  // Built once: the site plus 60 m (the heat fades out over the outer 40 m, so the crop never shows).
  const template = useMemo(() => { const [x0, y0, x1, y1] = siteBox(ed); return heatTemplate(walkGridOf(ed), [x0 - 60, y0 - 60, x1 + 60, y1 + 60]) }, [ed])
  const [crowd, setCrowd] = useState<Crowd>({ field: null, statuses: {}, version: 0, at: 0 })
  const last = useRef(0)
  const latest = useRef({ entities, clock, loaded })
  latest.current = { entities, clock, loaded }

  useEffect(() => {
    const compute = () => {
      last.current = Date.now()
      const { entities, clock, loaded } = latest.current
      if (!loaded) return setCrowd((c) => ({ field: null, statuses: statusesFor(ed, null, null), version: c.version + 1, at: Date.now() }))
      const field = crowdField(ed, freshField(template), entities, clock) // the renderer fades the border (db807fd)
      setCrowd((c) => ({ field, statuses: statusesFor(ed, entities, field), version: c.version + 1, at: Date.now() }))
    }
    const wait = Math.max(0, 1000 - (Date.now() - last.current))
    const t = setTimeout(compute, wait)
    return () => clearTimeout(t)
  }, [ed, template, entities, Math.floor(clock * 2), loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  return crowd
}

import { describe, expect, it } from 'vitest'
import { buildWalkGrid } from '@map/core/walkgrid.js'
import { createField } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { loadEditionFromDisk } from './testData'
import { crowdField, densityAt, destinationOf } from './crowd'

const ed = loadEditionFromDisk('nibiru')
const walk = buildWalkGrid(ed, 2)
const live = (id: string, fill: number): EntityState => ({
  entity_id: id, occupancy: 0, queue_len: 0, wait_min: 0, forecast_wait_10: 0, flag: 'none', confidence: 1, audience_taps: 0, fill,
})
const ursus = ed.placeById.get('ursus-beer-station')!

describe('crowdField', () => {
  it('a full Ursus Beer Station is packed (>= 2.0) at its door', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 0.9) }, 1418)
    const [x, y] = destinationOf(ursus)
    expect(densityAt(f, x, y)).toBeGreaterThanOrEqual(2.0)
  })

  it('a quiet Ursus Beer Station is free (< 1.0)', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 0.2) }, 1418)
    const [x, y] = destinationOf(ursus)
    expect(densityAt(f, x, y)).toBeLessThan(1.0)
  })

  it('is deterministic', () => {
    const entities = { 'ursus-beer-station': live('ursus-beer-station', 0.7), 'center-stage': live('center-stage', 0.5) }
    const a = crowdField(ed, createField(walk, 4), entities, 1430)
    const b = crowdField(ed, createField(walk, 4), entities, 1430)
    expect(Array.from(a.values)).toEqual(Array.from(b.values))
  })

  it('is zero off the walkable area', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 1) }, 1418)
    for (let i = 0; i < f.values.length; i++) if (!f.mask[i]) expect(f.values[i]).toBe(0)
  })
})

describe('destinationOf', () => {
  it('uses crowdX/crowdY, then entry, then the pin', () => {
    expect(destinationOf({ x: 1, y: 2, crowdX: 5, crowdY: 6, entry: [3, 4] } as any)).toEqual([5, 6])
    expect(destinationOf({ x: 1, y: 2, entry: [3, 4] } as any)).toEqual([3, 4])
    expect(destinationOf({ x: 1, y: 2 } as any)).toEqual([1, 2])
  })
})

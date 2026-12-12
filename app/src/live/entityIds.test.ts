import { describe, expect, it } from 'vitest'
import { ENTITIES } from '@vendor/lib/entities'
import { byPlace, entityIdOf, placeIdOf } from './entityIds'

const ursus = ENTITIES.find((e) => e.public_id === 'ursus-beer-station')!

describe('entity ids at the backend boundary', () => {
  it('maps a backend UUID to the map place id and back', () => {
    expect(ursus.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(placeIdOf(ursus.id)).toBe('ursus-beer-station')
    expect(entityIdOf('ursus-beer-station')).toBe(ursus.id)
  })
  it('passes unknown ids through unchanged', () => {
    expect(placeIdOf('not-an-entity')).toBe('not-an-entity')
    expect(entityIdOf('toilets-3')).toBe('toilets-3')
  })
  it('re-keys live entity numbers by place id', () => {
    const s = { entity_id: ursus.id, occupancy: 1, queue_len: 2, wait_min: 9, forecast_wait_10: 9, flag: 'none' as const, confidence: 1, audience_taps: 0, fill: 0.5 }
    expect(byPlace({ [ursus.id]: s })).toEqual({ 'ursus-beer-station': s })
  })
})

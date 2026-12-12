import { describe, expect, it } from 'vitest'
import type { EntityState } from '@vendor/lib/types'
import { loadEditionFromDisk } from './testData'
import { placeStatus } from './status'

const ed = loadEditionFromDisk('nibiru')
const z = (o: Partial<EntityState>): EntityState => ({
  entity_id: 'x', occupancy: 0, queue_len: 0, wait_min: 0, forecast_wait_10: 0, flag: 'none', confidence: 1, audience_taps: 0, fill: 0, ...o,
})
const ursus = ed.placeById.get('ursus-beer-station')!
const bar = ed.places.find((p) => p.cat === 'bar' && !ed.placeById.get(p.id)!.id.startsWith('ursus') && p.id !== 'beer-garden')!

describe('placeStatus', () => {
  it('maps engine levels for game places', () => {
    expect(placeStatus(ursus, z({ fill: 0.1 }), 0)).toBe('free')
    expect(placeStatus(ursus, z({ wait_min: 8 }), 0)).toBe('busy')
    expect(placeStatus(ursus, z({ flag: 'bottleneck' }), 0)).toBe('packed')
  })

  it('maps heat for other places', () => {
    expect(placeStatus(bar, undefined, 0.5)).toBe('free')
    expect(placeStatus(bar, undefined, 1.0)).toBe('busy')
    expect(placeStatus(bar, undefined, 2.0)).toBe('packed')
  })

  it('a game place takes the worse of engine and heat', () => {
    expect(placeStatus(ursus, z({ fill: 0.1 }), 2.5)).toBe('packed')
    expect(placeStatus(ursus, z({ flag: 'bottleneck' }), 0.1)).toBe('packed')
  })

  it('unknown without data', () => {
    expect(placeStatus(bar, undefined, null)).toBe('unknown')
  })

  it('stages get a status too', () => {
    expect(placeStatus(ed.placeById.get('center-stage')!, z({ fill: 0.7 }), 0.4)).toBe('busy')
  })
})

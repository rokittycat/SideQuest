import { describe, expect, it } from 'vitest'
import { mockBackend } from './backend/mock'
import { uuid } from './lib/band'

const tap = (zone_id: string) =>
  mockBackend.tap({ event_id: uuid(), band_id: uuid(), zone_id, type: 'totem', ts: Date.now(), source: 'audience' })

describe('vendored mock backend', () => {
  it('accepts a tap at a game zone', async () => {
    const r = await tap('ursus-beer-station')
    expect(r.result).toBe('ok')
    if (r.result === 'ok') expect(r.zone.zone_id).toBe('ursus-beer-station')
  })
  it('rejects a place that is not a game zone', async () => {
    expect(await tap('kfc')).toEqual({ result: 'rejected', reason: 'unknown_zone' })
  })
})

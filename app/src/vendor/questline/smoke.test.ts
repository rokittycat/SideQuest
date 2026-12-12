import { describe, expect, it } from 'vitest'
import { mockBackend } from './backend/mock'
import { uuid } from './lib/band'
import { entityId } from './lib/entities'

const tap = (entity_id: string) =>
  mockBackend.tap({ event_id: uuid(), band_id: uuid(), entity_id, type: 'totem', ts: Date.now(), source: 'audience' })

describe('vendored mock backend', () => {
  it('accepts a tap at a game place', async () => {
    const r = await tap(entityId('ursus-beer-station'))
    expect(r.result).toBe('ok')
    if (r.result === 'ok') expect(r.entity.entity_id).toBe(entityId('ursus-beer-station'))
  })
  it('rejects a place that is not a game place', async () => {
    expect(await tap('kfc')).toEqual({ result: 'rejected', reason: 'unknown_entity' })
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import type { TapReply } from '@vendor/lib/types'
import { TAP_LOG_KEY, TAP_LOG_MAX, logTap, loadTapLog, tapEntry } from './tapLog'

beforeEach(() => localStorage.clear())

const ok: TapReply = { result: 'ok', tap_id: 't1', entity: { entity_id: 'e', wait_min: 11.4 } }

describe('tap log', () => {
  it('records place, time and the reply result, newest first, and saves it', () => {
    logTap(tapEntry('ursus-beer-station', 1000, ok))
    logTap(tapEntry('aryo-gaming', 2000, { result: 'rejected', reason: 'unknown_entity' }))
    const log = loadTapLog()
    expect(log).toEqual([
      { place: 'aryo-gaming', at: 2000, result: 'rejected', reason: 'unknown_entity' },
      { place: 'ursus-beer-station', at: 1000, result: 'ok', wait: 11 },
    ])
    expect(JSON.parse(localStorage.getItem(TAP_LOG_KEY)!)).toEqual(log)
  })

  it(`keeps only the newest ${TAP_LOG_MAX}`, () => {
    for (let i = 0; i < TAP_LOG_MAX + 5; i++) logTap(tapEntry('p', i, ok))
    const log = loadTapLog()
    expect(log).toHaveLength(TAP_LOG_MAX)
    expect(log[0].at).toBe(TAP_LOG_MAX + 4)
  })

  it('reads a broken entry as empty', () => {
    localStorage.setItem(TAP_LOG_KEY, '{nope')
    expect(loadTapLog()).toEqual([])
  })
})

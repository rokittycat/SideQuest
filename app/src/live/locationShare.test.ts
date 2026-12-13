import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { position } from '../map/usePosition'
import { readingAt, RETRY_MS, startLocationShare, SHARE_MS } from './locationShare'
import { LAT0, LON0 } from '@map/core/project.js'

describe('location share', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); position.setPos([0, 0]) })
  afterEach(() => { vi.useRealTimers() })

  it('turns map metres into latitude and longitude', () => {
    const r = readingAt([0, 111.32], 5)
    expect(r.lat).toBeCloseTo(LAT0 + 0.001, 6)
    expect(r.lon).toBeCloseTo(LON0, 6)
    expect(r.ts).toBe(5)
    expect(r.accuracy_m).toBeGreaterThan(0)
  })

  it('sends where the phone is at the start, then only when it has moved, at most once per interval', async () => {
    const share = vi.fn().mockResolvedValue({ result: 'ok' })
    const stop = startLocationShare({ band: 'b1', share })
    expect(share).toHaveBeenCalledTimes(1)
    expect(share.mock.calls[0][0]).toBe('b1')
    expect(share.mock.calls[0][1]).toMatchObject({ lat: LAT0, lon: LON0, ts: 1_000_000 })

    await vi.advanceTimersByTimeAsync(SHARE_MS * 3) // standing still: nothing new
    expect(share).toHaveBeenCalledTimes(1)

    position.setPos([10, 0]); position.setPos([20, 0]) // two moves inside one interval
    await vi.advanceTimersByTimeAsync(SHARE_MS)
    expect(share).toHaveBeenCalledTimes(2)
    expect(share.mock.calls[1][1].lon).toBeGreaterThan(LON0) // the latest point, east of the origin
    expect(share.mock.calls[1][1].lon).toBeCloseTo(readingAt([20, 0], 0).lon, 9)

    stop()
    position.setPos([30, 0])
    await vi.advanceTimersByTimeAsync(SHARE_MS * 2)
    expect(share).toHaveBeenCalledTimes(2)
  })

  it('after a rejection or a network error, tries the same place again later (e.g. once the band is linked)', async () => {
    const share = vi.fn()
      .mockResolvedValueOnce({ result: 'rejected', reason: 'no_profile' })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ result: 'ok' })
    const stop = startLocationShare({ band: 'b1', share })
    await vi.advanceTimersByTimeAsync(SHARE_MS) // backing off: no call yet
    expect(share).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(RETRY_MS) // standing still, but retried
    expect(share).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(RETRY_MS + SHARE_MS)
    expect(share).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(RETRY_MS) // accepted: nothing more until it moves
    expect(share).toHaveBeenCalledTimes(3)
    stop()
  })

  it('after a rejection, a new position goes at the next interval, not after the back-off (Move me here right after linking)', async () => {
    const share = vi.fn().mockResolvedValueOnce({ result: 'rejected', reason: 'no_profile' }).mockResolvedValue({ result: 'ok' })
    const stop = startLocationShare({ band: 'b1', share })
    await vi.advanceTimersByTimeAsync(0)
    position.setPos([40, -60]) // the band is linked now and the fan moves to the bar
    await vi.advanceTimersByTimeAsync(SHARE_MS)
    expect(share).toHaveBeenCalledTimes(2)
    expect(share.mock.calls[1][1].lon).toBeCloseTo(readingAt([40, -60], 0).lon, 9)
    stop()
  })
})

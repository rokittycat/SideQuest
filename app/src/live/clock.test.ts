import { describe, expect, it } from 'vitest'
import { festivalClock } from './clock'

const s = (clock: number, at: number, running = true, speed: 1 | 10 = 1) => ({ clock, running, speed, at })

describe('festivalClock', () => {
  it('runs at 0.1 festival minutes per real second at 1x', () => {
    const v = festivalClock([s(1418, 0)], 10_000)
    expect(v.clock).toBeCloseTo(1419, 5)
    expect(v.status).toBe('running')
  })

  it('runs ten times faster at 10x', () => {
    const v = festivalClock([s(1418, 0, true, 10)], 10_000)
    expect(v.clock).toBeCloseTo(1428, 5)
    expect(v.status).toBe('running')
  })

  it('freezes and says paused when the sim is not running', () => {
    const v = festivalClock([s(1418, 0), s(1420, 2_000, false)], 30_000)
    expect(v.clock).toBe(1420)
    expect(v.status).toBe('paused')
  })

  it('says stalled when running but the clock has not moved for 10 s', () => {
    const v = festivalClock([s(1500, 0), s(1500, 5_000), s(1500, 10_000)], 11_000)
    expect(v.clock).toBe(1500)
    expect(v.status).toBe('stalled')
  })

  it('says estimated, still extrapolating, when no sample arrived for 12 s', () => {
    const v = festivalClock([s(1418, 0)], 20_000)
    expect(v.clock).toBeCloseTo(1420, 5)
    expect(v.status).toBe('estimated')
  })

  it('handles no samples', () => {
    expect(festivalClock([], 0).status).toBe('estimated')
  })
})

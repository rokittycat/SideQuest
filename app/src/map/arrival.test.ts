import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { position } from './usePosition'
import { ARRIVE_M, isHere, watchArrival } from './arrival'

describe('arrival', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); position.setPos([0, 0]) })
  afterEach(() => { position.clearWalk(); vi.useRealTimers() })

  it('counts within 15 m as here', () => {
    expect(isHere([0, 0], [ARRIVE_M, 0])).toBe(true)
    expect(isHere([0, 0], [ARRIVE_M + 1, 0])).toBe(false)
    expect(isHere(null, [0, 0])).toBe(false)
  })

  it('fires when "Move me here" puts the dot at the place', () => {
    const on = vi.fn()
    const stop = watchArrival(() => [200, 0], on)
    position.setPos([150, 0])
    expect(on).not.toHaveBeenCalled()
    position.setPos([200, 0])
    expect(on).toHaveBeenCalledTimes(1)
    stop()
  })

  it('fires once at the end of a walk, not on the way', () => {
    const on = vi.fn()
    const stop = watchArrival(() => [120, 0], on)
    position.walkAlong({ path: [[0, 0], [120, 0]], metres: 120, minutes: 2 }, 1) // 20 s
    vi.advanceTimersByTime(18_500) // 111 m: inside 15 m but still walking
    expect(on).not.toHaveBeenCalled()
    vi.advanceTimersByTime(3_000)
    expect(on).toHaveBeenCalledTimes(1)
    stop()
  })

  it('does nothing without a destination', () => {
    const on = vi.fn()
    const stop = watchArrival(() => null, on)
    position.setPos([5, 5])
    expect(on).not.toHaveBeenCalled()
    stop()
  })
})

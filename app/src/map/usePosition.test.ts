import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { position } from './usePosition'

describe('position store while walking', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] }); position.setPos([0, 0]) })
  afterEach(() => { position.clearWalk(); vi.useRealTimers(); vi.restoreAllMocks() })

  const route = { path: [[0, 0], [120, 0]] as [number, number][], metres: 120, minutes: 2 }

  it('saves the position about once a second, not on every frame, and saves where the walk ends', () => {
    const setItem = vi.spyOn(localStorage, 'setItem')
    position.walkAlong(route, 1) // 6 m/s: 20 s for 120 m
    vi.advanceTimersByTime(10_000) // ~600 frames
    const midWrites = setItem.mock.calls.filter(([k]) => k === 'sq:pos').length
    expect(midWrites).toBeGreaterThan(0)
    expect(midWrites).toBeLessThanOrEqual(12)
    vi.advanceTimersByTime(11_000)
    expect(position.get().arrived).toBe(true)
    expect(JSON.parse(localStorage.getItem('sq:pos')!)).toEqual([120, 0])
  })

  it('tells subscribers only about the values they select', () => {
    const seen: boolean[] = []
    const stop = position.watch((s) => s.arrived, (v) => seen.push(v))
    position.walkAlong(route, 10)
    vi.advanceTimersByTime(3_000)
    stop()
    expect(seen).toEqual([true])
  })
})

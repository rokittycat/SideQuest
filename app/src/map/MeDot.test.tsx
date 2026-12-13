import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { MapHandle } from '@map/render2d/map2d.js'
import { MapContext } from './useMapHandle'
import { MeDot } from './MeDot'

const map2d = { kind: '2d', on: () => {}, project: () => [100, 100] } as unknown as MapHandle

describe('MeDot', () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })
  it('shows the "Simulated position" note for 5 s, then hides it so it never sits on a pin', () => {
    vi.useFakeTimers()
    const { container } = render(<MapContext.Provider value={map2d}><MeDot /></MapContext.Provider>)
    expect(container.querySelector('.me-label')?.textContent).toBe('Simulated position')
    act(() => { vi.advanceTimersByTime(5100) })
    expect(container.querySelector('.me-label')).toBeNull()
    expect(container.querySelector('.me-dot')?.getAttribute('aria-label')).toBe('Simulated position')
  })
})

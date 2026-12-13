import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { MapHandle } from '@map/render2d/map2d.js'
import { MapContext } from './useMapHandle'
import { Recenter } from './Recenter'

function fake3D() {
  const on: Record<string, ((v: unknown) => void)[]> = { follow: [] }
  const map = {
    kind: '3d', follow: 'heading',
    on: (k: string, f: (v: unknown) => void) => { (on[k] ??= []).push(f) },
    setFollow: vi.fn((m: string) => { map.follow = m; on.follow.forEach((f) => f(m)) }),
  }
  return { map, drag: () => act(() => { map.follow = 'off'; on.follow.forEach((f) => f('off')) }) }
}
const show = (map: unknown, active = true) =>
  render(<MapContext.Provider value={map as MapHandle}><Recenter active={active} /></MapContext.Provider>)

describe('Recenter', () => {
  afterEach(cleanup)
  it('appears after a drag stops the follow, and follows heading again when tapped', () => {
    const { map, drag } = fake3D()
    show(map)
    expect(screen.queryByRole('button', { name: /recenter/i })).toBeNull()
    drag()
    fireEvent.click(screen.getByRole('button', { name: /recenter/i }))
    expect(map.setFollow).toHaveBeenCalledWith('heading')
    expect(screen.queryByRole('button', { name: /recenter/i })).toBeNull()
  })
  it('stays hidden without a route, and in 2D', () => {
    const a = fake3D(); show(a.map, false); a.drag()
    expect(screen.queryByRole('button', { name: /recenter/i })).toBeNull()
    show({ kind: '2d', on: () => {} })
    expect(screen.queryByRole('button', { name: /recenter/i })).toBeNull()
  })
})

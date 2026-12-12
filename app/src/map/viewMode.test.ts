import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('view mode', () => {
  beforeEach(() => { vi.resetModules(); localStorage.clear(); history.replaceState(null, '', '/') })

  it('starts in 2D', async () => {
    const { viewMode } = await import('./viewMode')
    expect(viewMode.get()).toBe('2d')
  })
  it('remembers the choice', async () => {
    ;(await import('./viewMode')).viewMode.set('3d')
    vi.resetModules()
    expect((await import('./viewMode')).viewMode.get()).toBe('3d')
  })
  it('?view=3d opens in 3D, anything else in 2D', async () => {
    history.replaceState(null, '', '/?view=3d')
    expect((await import('./viewMode')).viewMode.get()).toBe('3d')
    vi.resetModules(); history.replaceState(null, '', '/?view=xyz')
    expect((await import('./viewMode')).viewMode.get()).toBe('2d')
  })
  it('tells listeners', async () => {
    const { viewMode } = await import('./viewMode'), seen: string[] = []
    viewMode.subscribe(() => seen.push(viewMode.get()))
    viewMode.set('3d'); viewMode.set('3d'); viewMode.set('2d')
    expect(seen).toEqual(['3d', '2d'])
  })
})

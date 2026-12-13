import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MotionGlobalConfig } from 'motion/react'
import { mockPartner } from '@vendor/mock/partner'
import { LATE_SAVE_FAILED, Onboarding, SLOW_SAVE_MS } from './Onboarding'
import { setOnboardingOpen } from './store'

MotionGlobalConfig.skipAnimations = true
const BAND = '3f1c2a9e-0000-4000-8000-00000000cd34'

// A save that answers only when the test says so: the night tab is hidden and slow.
function slowBackend() {
  let settle!: { ok: () => void; fail: () => void }
  const saveProfile = vi.fn((band: string, input: Parameters<typeof mockPartner.saveProfile>[1]) =>
    new Promise<Awaited<ReturnType<typeof mockPartner.saveProfile>>>((res, rej) => {
      settle = { ok: () => void mockPartner.saveProfile(band, input).then(res), fail: () => rej(new Error('The demo is not running in any tab.')) }
    }))
  return { backend: { saveProfile, getMine: mockPartner.getMine }, settle: () => settle, saveProfile }
}

async function reachSave(backend: ReturnType<typeof slowBackend>['backend']) {
  render(<Onboarding band={BAND} backend={backend} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Tap wristband' }))
  await act(() => vi.advanceTimersByTimeAsync(2500))
  fireEvent.click(screen.getByRole('radio', { name: '18+' }))
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeTruthy()
}

beforeEach(() => { localStorage.clear(); setOnboardingOpen(false); vi.useFakeTimers({ shouldAdvanceTime: true }) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('a slow save (another tab runs the night)', () => {
  it('moves on after 3 s, and a late success shows nothing', async () => {
    const s = slowBackend()
    await reachSave(s.backend)
    await act(() => vi.advanceTimersByTimeAsync(SLOW_SAVE_MS - 500))
    expect(screen.queryByText("You're in")).toBeNull() // still within 3 s
    await act(() => vi.advanceTimersByTimeAsync(600))
    expect(screen.getByText("You're in")).toBeTruthy()
    await act(async () => { s.settle().ok(); await vi.advanceTimersByTimeAsync(50) })
    expect(screen.queryByText(LATE_SAVE_FAILED)).toBeNull()
    expect((await mockPartner.getMine(BAND)).profile?.age_band).toBe('18+')
  })

  it('a late failure shows a toast with Try again, which saves again', async () => {
    const s = slowBackend()
    await reachSave(s.backend)
    await act(() => vi.advanceTimersByTimeAsync(SLOW_SAVE_MS + 100))
    expect(screen.getByText("You're in")).toBeTruthy()
    await act(async () => { s.settle().fail(); await vi.advanceTimersByTimeAsync(50) })
    expect(screen.getByRole('alert').textContent).toContain(LATE_SAVE_FAILED)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(s.saveProfile).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(LATE_SAVE_FAILED)).toBeNull()
    await act(async () => { s.settle().ok(); await vi.advanceTimersByTimeAsync(50) })
    expect(screen.queryByText(LATE_SAVE_FAILED)).toBeNull()
  })
})

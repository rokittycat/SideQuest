import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MotionGlobalConfig } from 'motion/react'
import { mockPartner } from '@vendor/mock/partner'
import { eligible } from '@vendor/lib/partnerRules'
import { Onboarding } from './Onboarding'
import { DONE_KEY, bandCode, finish, linkProfile, outcome, setOnboardingOpen, shouldAutoOpen } from './store'

MotionGlobalConfig.skipAnimations = true // happy-dom's Web Animations trip motion

const BAND = '3f1c2a9e-0000-4000-8000-00000000ab12'
const anyActivation = { interests: [], language: 'any' as const }

beforeEach(() => {
  localStorage.clear()
  setOnboardingOpen(false)
})
afterEach(() => cleanup())

describe('linkProfile', () => {
  it('saves the profile through the vendored saveProfile and marks the first run done', async () => {
    const p = await linkProfile(mockPartner, BAND, { age_band: '18+', interests: ['edm', 'rides'], language: 'en', partner_offers: true })
    expect(p).toMatchObject({ band_id: BAND, age_band: '18+', interests: ['edm', 'rides'], language: 'en' })
    expect((await mockPartner.getMine(BAND)).profile).toEqual(p)
    expect(outcome()).toBe('linked')
  })

  it('makes a cold visitor eligible for partner quests once they link with partner offers on', async () => {
    expect(eligible((await mockPartner.getMine(BAND)).profile ?? undefined, anyActivation)).toBe(false)
    const p = await linkProfile(mockPartner, BAND, { age_band: '18+', interests: ['edm'], language: 'en', partner_offers: true })
    expect(eligible(p, anyActivation)).toBe(true)
    expect(eligible(p, { interests: ['edm'], language: 'en' })).toBe(true)
  })

  it('stays not eligible with partner offers off, or under 18', async () => {
    const off = await linkProfile(mockPartner, BAND, { age_band: '18+', interests: [], language: 'en', partner_offers: false })
    expect(eligible(off, anyActivation)).toBe(false)
    const minor = await linkProfile(mockPartner, BAND, { age_band: '16-17', interests: [], language: 'en', partner_offers: true })
    expect(minor.switches.partner_offers).toBe(false)
    expect(eligible(minor, anyActivation)).toBe(false)
  })
})

describe('first-run state', () => {
  it('opens by itself only until the fan links or skips', () => {
    expect(shouldAutoOpen('')).toBe(true)
    finish('skipped')
    expect(shouldAutoOpen('')).toBe(false)
    expect(shouldAutoOpen('?onboarding=1')).toBe(true)
  })

  it('stays shut for deep links', () => {
    expect(shouldAutoOpen('?select=center-stage')).toBe(false)
    expect(shouldAutoOpen('?onboarding=0')).toBe(false)
  })

  it('skipping after linking keeps it linked', () => {
    finish('linked')
    finish('skipped')
    expect(localStorage.getItem(DONE_KEY)).toBe('linked')
  })

  it('prints a short band code', () => {
    expect(bandCode(BAND)).toBe('NB-AB12')
  })
})

describe('<Onboarding>', () => {
  it('links in three taps and starts the first mission', async () => {
    const start = vi.fn()
    render(<Onboarding band={BAND} backend={mockPartner} onStartMission={start} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tap wristband' }))
    await screen.findByText('Make it yours', {}, { timeout: 3000 })
    expect(screen.getByRole('button', { name: 'Try your first mission' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('radio', { name: '18+' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Partner perks' }))
    fireEvent.click(screen.getByRole('button', { name: 'Try your first mission' }))
    await screen.findByText("You're in")
    await waitFor(() => expect(start).toHaveBeenCalledOnce(), { timeout: 3000 })
    const p = (await mockPartner.getMine(BAND)).profile
    expect(p?.switches.partner_offers).toBe(true)
    expect(eligible(p ?? undefined, anyActivation)).toBe(true)
    expect(outcome()).toBe('linked')
  }, 15_000) // real link and done-step pauses; a loaded full run can pass 5 s

  it('skips with Not now and does not open again on the next visit', async () => {
    const first = render(<Onboarding band={BAND} backend={mockPartner} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(outcome()).toBe('skipped')
    expect((await mockPartner.getMine(BAND)).profile).toBeNull()
    first.unmount()
    render(<Onboarding band={BAND} backend={mockPartner} />)
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens again on request with the saved choices filled in', async () => {
    await linkProfile(mockPartner, BAND, { age_band: '18+', interests: ['rock'], language: 'en', partner_offers: true })
    render(<Onboarding band={BAND} backend={mockPartner} />)
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => setOnboardingOpen(true))
    await screen.findByText('Make it yours')
    await waitFor(() => expect(screen.getByRole('radio', { name: '18+' }).getAttribute('aria-checked')).toBe('true'))
    expect(screen.getByRole('button', { name: 'Rock' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('switch', { name: 'Partner perks' })).toHaveProperty('checked', true)
  })

  it('stays calm when no mission turns up', async () => {
    render(<Onboarding band={BAND} backend={mockPartner} onStartMission={async () => 'no_mission'} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tap wristband' }))
    await screen.findByText('Make it yours', {}, { timeout: 3000 })
    fireEvent.click(screen.getByRole('radio', { name: '18+' }))
    fireEvent.click(screen.getByRole('button', { name: 'Try your first mission' }))
    await screen.findByText(/No mission right now/, {}, { timeout: 3000 })
    expect(screen.getByRole('button', { name: 'Explore the map' })).toBeTruthy()
    expect(outcome()).toBe('linked')
  }, 15_000)
})

import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MotionGlobalConfig } from 'motion/react'
import { mockPartner, resetPartner } from '@vendor/mock/partner'
import { getVirtualBand } from '@vendor/lib/band'
import { BAND_KEY, FLOW_KEY, RESET_NOTE, forgetIfReset, resetNote } from './bandCheck'
import { DONE_KEY, linkProfile, outcome, setOnboardingOpen, shouldAutoOpen } from './store'
import { Onboarding } from './Onboarding'

MotionGlobalConfig.skipAnimations = true

const choices = { age_band: '18+' as const, interests: [], language: 'en' as const, partner_offers: true, location: true }

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setOnboardingOpen(false) })
afterEach(() => cleanup())

describe('after /demo/ Reset', () => {
  it('a linked band whose profile is gone forgets the link, the band and the flow, and onboarding opens with the note', async () => {
    const band = getVirtualBand()
    await linkProfile(mockPartner, band, choices)
    localStorage.setItem(FLOW_KEY, JSON.stringify({ s: 'idle' }))
    expect(await forgetIfReset(mockPartner, band)).toBe(false) // profile still there: nothing changes

    resetPartner() // what Reset does to the profiles
    expect(await forgetIfReset(mockPartner, band)).toBe(true)
    for (const k of [BAND_KEY, DONE_KEY, FLOW_KEY]) expect(localStorage.getItem(k)).toBeNull()
    expect(outcome()).toBeNull()
    expect(shouldAutoOpen('')).toBe(true)
    expect(getVirtualBand()).not.toBe(band) // a fresh band after the reload

    render(<Onboarding band={getVirtualBand()} backend={mockPartner} />)
    expect(await screen.findByText(RESET_NOTE)).toBeTruthy()
    expect(screen.getByText('Link your wristband')).toBeTruthy()
    act(() => setOnboardingOpen(false))
    expect(resetNote()).toBeNull() // shown once
  })

  it('leaves skipped fans alone, and changes nothing when the store cannot be read', async () => {
    const band = getVirtualBand()
    localStorage.setItem(DONE_KEY, 'skipped')
    expect(await forgetIfReset(mockPartner, band)).toBe(false)
    localStorage.setItem(DONE_KEY, 'linked')
    const offline = { getMine: () => Promise.reject(new Error('offline')) }
    expect(await forgetIfReset(offline, band)).toBe(false)
    expect(localStorage.getItem(BAND_KEY)).toBe(band)
    expect(resetNote()).toBeNull()
  })
})

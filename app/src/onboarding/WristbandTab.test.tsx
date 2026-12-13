import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { MotionGlobalConfig } from 'motion/react'
import type { LiveState } from '@vendor/lib/types'
import { mockPartner } from '@vendor/mock/partner'
import { entityIdOf } from '../live/entityIds'
import { WristbandTab } from './WristbandTab'
import { linkProfile } from './store'
import { usedRewards } from './wristband'

MotionGlobalConfig.skipAnimations = true

const ME = 'band-me'
const partner = { name: 'Burger Bros', reward: 'sample' as const, disclaimer: { en: 'One per band.', ro: '' } }
const state = {
  audience: [],
  quests: [{ quest_id: 'q1', from_entity: entityIdOf('ursus-beer-station'), to_entity: entityIdOf('aryo-gaming'), title: 'Side quest', body: '', copy: {}, partner }],
  offers: [{ offer_id: 'o1', quest_id: 'q1', band_id: ME, state: 'completed', shown_at: 1, accepted_at: 2, completed_at: 3, deadline_at: 4, expires_at: 5 }],
} as unknown as LiveState

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

const tab = (over: Partial<Parameters<typeof WristbandTab>[0]> = {}) =>
  render(<WristbandTab state={state} band={ME} waiting={0} online placeName={(id) => `Place ${id}`} now={10} backend={mockPartner} {...over} />)

it('shows a won reward, marks it redeemed at the stand, and can undo', async () => {
  tab()
  fireEvent.click(screen.getByRole('button', { name: /Free sample/ }))
  expect(screen.getByText('Show this at Place aryo-gaming')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Redeemed at the stand' }))
  expect(usedRewards().has('q1')).toBe(true)
  await screen.findByText('Redeemed')
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
  expect(usedRewards().has('q1')).toBe(false)
  await waitFor(() => expect(screen.getByText('Show')).toBeTruthy())
})

it('offers linking when the wristband is not linked, and says when taps wait offline', () => {
  tab({ online: false, waiting: 2 })
  expect(screen.getByText('Not linked yet')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Link' })).toBeTruthy()
  expect(screen.getByText('2 taps waiting to sync')).toBeTruthy()
})

it('shows the saved profile and turns partner perks off from the tab', async () => {
  await linkProfile(mockPartner, ME, { age_band: '18+', interests: ['rock'], language: 'en', partner_offers: true, location: false })
  tab()
  const sw = await screen.findByRole('switch', { name: 'Partner perks' })
  expect(sw).toHaveProperty('checked', true)
  fireEvent.click(sw)
  await waitFor(async () => expect((await mockPartner.getMine(ME)).profile?.switches.partner_offers).toBe(false))
  expect(screen.getByText('Rock')).toBeTruthy()
})

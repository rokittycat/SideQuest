import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuestCard } from '@vendor/lib/types'

const mocks = vi.hoisted(() => ({
  questAccept: vi.fn(),
  questDecline: vi.fn(),
  tap: vi.fn(),
  online: true,
}))
vi.mock('../live/mode', () => ({
  backend: { questAccept: mocks.questAccept, questDecline: mocks.questDecline, tap: mocks.tap },
  useOnline: () => mocks.online,
}))

import { useQuestFlow } from './useQuestFlow'
import { entityIdOf } from '../live/entityIds'
import { saveFlow } from './questFlow'

const card: QuestCard = {
  quest_id: 'q1', title: 'Side quest', body: 'b', from_entity: entityIdOf('ursus-beer-station'), to_entity: entityIdOf('aryo-gaming'),
  window_min: 5, expires_at: Date.now() + 60_000,
}

// Unsent taps from earlier tests stay in the (fake) IndexedDB outbox and would queue ahead of new ones.
const clearOutbox = () => new Promise<void>((resolve) => {
  const req = indexedDB.open('questline-v2', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('outbox', { keyPath: 'event.event_id' })
  req.onsuccess = () => {
    const db = req.result
    if (!db.objectStoreNames.contains('outbox')) { db.close(); return resolve() }
    const tx = db.transaction('outbox', 'readwrite')
    tx.objectStore('outbox').clear()
    tx.oncomplete = () => { db.close(); resolve() }
  }
})

afterEach(() => cleanup()) // unmount: a mounted hook's outbox keeps retrying and would take the next test's taps

beforeEach(async () => {
  await clearOutbox()
  localStorage.clear()
  mocks.questAccept.mockReset(); mocks.questDecline.mockReset(); mocks.tap.mockReset(); mocks.online = true
})

describe('useQuestFlow', () => {
  it('opens a card the server sent without a tap (partner.popup, e.g. ops approved a quest)', async () => {
    const popup = vi.fn().mockResolvedValue({ offer_id: 'p1', quest: card })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { popup }))
    await waitFor(() => expect(result.current.flow).toMatchObject({ s: 'offer', offer_id: 'p1' }), { timeout: 6000 })
    expect(result.current.showCard).toBe(true)
    expect(mocks.tap).not.toHaveBeenCalled()
  })

  it('never puts a sent card over a quest in progress', async () => {
    saveFlow({ s: 'active', card, offer_id: 'o1', deadline_at: Date.now() + 300_000 })
    const popup = vi.fn().mockResolvedValue({ offer_id: 'p2', quest: card })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { popup }))
    await new Promise((r) => setTimeout(r, 4500))
    expect(result.current.flow).toMatchObject({ s: 'active', offer_id: 'o1' })
  })

  it('resumes an accept that was in flight when the app reloaded', async () => {
    saveFlow({ s: 'accepting', card: { ...card, expires_at: Date.now() + 60_000 }, offer_id: 'o1' })
    mocks.questAccept.mockResolvedValue({ result: 'accepted', offer_id: 'o1', deadline_at: Date.now() + 300_000 })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => []))
    await waitFor(() => expect(result.current.flow.s).toBe('active'))
    expect(mocks.questAccept).toHaveBeenCalledWith('o1', 'band')
  })

  it('uses the server deadline from the snapshot when a retried accept was already done', async () => {
    const deadline = Date.now() + 123_000
    saveFlow({ s: 'accepting', card: { ...card, expires_at: Date.now() + 60_000 }, offer_id: 'o1' })
    mocks.questAccept.mockResolvedValue({ result: 'already_done', state: 'accepted' })
    const offers = [{ offer_id: 'o1', quest_id: 'q1', band_id: 'band', state: 'accepted', shown_at: 0, accepted_at: 0, completed_at: null, deadline_at: deadline, expires_at: 0 }]
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => offers as any))
    await waitFor(() => expect(result.current.flow.s).toBe('active'))
    expect((result.current.flow as any).deadline_at).toBe(deadline)
  })

  it('says "Sending" (not the offline message) when a tap is held back while online', async () => {
    mocks.tap.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => []))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.toast?.text).toMatch(/Sending/)
  })

  it('says it is saved on the phone when offline', async () => {
    mocks.online = false
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => []))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.toast?.text).toMatch(/Saved on your phone/)
  })

  const partner = { name: 'Lemon Co', reward: 'sample' as const, disclaimer: { en: '', ro: '' } }
  const offerReply = (offer_id: string, p = partner) => ({ result: 'quest', tap_id: 't', offer_id, quest: { ...card, quest_id: offer_id, partner: p, expires_at: Date.now() + 60_000 } })

  it('pops up the first offer, keeps a second one within the gap quiet (Quests tab only)', async () => {
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { gapMs: 60_000 }))
    mocks.tap.mockResolvedValue(offerReply('o1'))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.flow.s).toBe('offer')
    expect(result.current.showCard).toBe(true)
    mocks.questDecline.mockResolvedValue({ result: 'declined' })
    act(() => result.current.decline())
    mocks.tap.mockResolvedValue(offerReply('o2', { ...partner, name: 'Ride X' }))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.flow.s).toBe('offer')
    expect(result.current.showCard).toBe(false)
  })

  it('does not pop up while you are getting directions', async () => {
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { busy: () => true }))
    mocks.tap.mockResolvedValue(offerReply('o1'))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.flow.s).toBe('offer')
    expect(result.current.showCard).toBe(false)
  })

  it('"Not now" declines, and that partner\'s next offer is declined for you without showing', async () => {
    mocks.questDecline.mockResolvedValue({ result: 'declined' })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { gapMs: 0 }))
    mocks.tap.mockResolvedValue(offerReply('o1'))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    act(() => result.current.notNow())
    expect(result.current.flow.s).toBe('idle')
    expect(mocks.questDecline).toHaveBeenCalledWith('o1', 'band')
    mocks.tap.mockResolvedValue(offerReply('o2'))
    await act(async () => { await result.current.tapAt('ursus-beer-station') })
    expect(result.current.flow.s).toBe('idle')
    expect(result.current.showCard).toBe(false)
    expect(mocks.questDecline).toHaveBeenCalledWith('o2', 'band')
  })

  it('a completed mission lands in Done with its reward', async () => {
    saveFlow({ s: 'active', card: { ...card, partner }, offer_id: 'o1', deadline_at: Date.now() + 300_000 })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => []))
    mocks.tap.mockResolvedValue({ result: 'quest_complete', tap_id: 't', hype_level: 1, quest_id: 'q1' })
    await act(async () => { await result.current.tapAt('aryo-gaming') })
    expect(result.current.flow).toMatchObject({ s: 'complete', reward: 'sample', partner: 'Lemon Co', place: 'aryo-gaming' })
    expect(result.current.done).toMatchObject([{ quest_id: 'q1', reward: 'sample', partner: 'Lemon Co' }])
  })
})

describe('a crowd quest sent at Approve', () => {
  it('takes the place of a partner card the fan has not answered, never of an accepted quest', async () => {
    const partnerCard = { ...card, quest_id: 'pq', campaign_id: 'c1' }
    saveFlow({ s: 'offer', card: partnerCard, offer_id: 'p1' })
    const popup = vi.fn().mockResolvedValue({ offer_id: 'crowd-1', quest: card })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { popup }))
    await waitFor(() => expect(result.current.flow).toMatchObject({ s: 'offer', offer_id: 'crowd-1' }), { timeout: 6000 })
    expect(result.current.showCard).toBe(true)
    expect(mocks.questDecline).not.toHaveBeenCalled() // the partner card just goes; no decline is recorded for the fan
  })

  it('does not replace a crowd card that is showing', async () => {
    saveFlow({ s: 'offer', card, offer_id: 'crowd-0' })
    const popup = vi.fn().mockResolvedValue({ offer_id: 'crowd-1', quest: { ...card, quest_id: 'q2' } })
    const { result } = renderHook(() => useQuestFlow('band', (id) => id, () => [], { popup }))
    await new Promise((r) => setTimeout(r, 4500))
    expect(result.current.flow).toMatchObject({ s: 'offer', offer_id: 'crowd-0' })
  })
})

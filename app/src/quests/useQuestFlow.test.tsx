import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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

beforeEach(() => {
  localStorage.clear()
  mocks.questAccept.mockReset(); mocks.tap.mockReset(); mocks.online = true
})

describe('useQuestFlow', () => {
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
})

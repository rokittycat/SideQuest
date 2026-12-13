import { describe, expect, it } from 'vitest'
import type { QuestOffer } from '@vendor/lib/types'
import { endedReason } from '@vendor/lib/targeting'
import { goneEvent, step, type Flow } from './questFlow'
import { closedText } from './copy'

// A quest the planner closes is closed_expired with its own reason (src/engine/v2/adapter.ts). The fan's open card
// must say why it ended, not "the time ran out".
describe('a card the planner closed', () => {
  const card = { quest_id: 'q1', title: 'T', body: 'B', from_entity: 'a', to_entity: 'b', window_min: 8, expires_at: 100_000 }
  const open: Flow = { s: 'offer', card, offer_id: 'o1' }
  const closed = (closed_reason: string) => {
    const quest = { status: 'closed_expired' as const, closed_reason, campaign_id: null, accepts: 0, cap: 8 }
    const offer = { offer_id: 'o1', quest_id: 'q1', state: 'expired', ended: endedReason(quest) } as QuestOffer
    const next = step(open, goneEvent(offer, quest), 50_000)
    return next.s === 'closed' ? closedText(next) : next.s
  }
  it('says the queue went back to normal', () => {
    expect(closed('queue back to normal')).toBe('This offer ended: the queue went back to normal.')
  })
  it('says a better spot opened up', () => {
    expect(closed('better destination found')).toBe('This offer ended: a better spot opened up.')
  })
  it('says the time ran out only when it did', () => {
    expect(closed('time window ended')).toBe('This offer ended: the time ran out.')
  })
})

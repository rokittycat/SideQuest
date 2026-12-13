import { beforeEach, describe, expect, it } from 'vitest'
import type { QuestCard, TapReply } from '@vendor/lib/types'
import { loadFlow, questDest, saveFlow, savedMin, step, type Flow } from './questFlow'
import { entityIdOf } from '../live/entityIds'

const card: QuestCard = {
  quest_id: 'q1', title: 'Skip the line', body: 'Walk to Aryo Gaming', from_entity: entityIdOf('ursus-beer-station'), to_entity: entityIdOf('aryo-gaming'),
  window_min: 10, expires_at: 100_000,
}
const questReply: TapReply = { result: 'quest', tap_id: 't', offer_id: 'o1', quest: card }
const offer: Flow = { s: 'offer', card, offer_id: 'o1' }
const accepting: Flow = { s: 'accepting', card, offer_id: 'o1' }
const active: Flow = { s: 'active', card, offer_id: 'o1', deadline_at: 700_000 }
const tap = (reply: TapReply, place_id = 'aryo-gaming') => ({ t: 'tapReply' as const, reply, place_id })

beforeEach(() => localStorage.clear())

describe('step', () => {
  it('a quest reply in idle gives an offer', () => {
    expect(step({ s: 'idle' }, tap(questReply, 'ursus-beer-station'), 0)).toEqual(offer)
  })

  it('accept moves an offer to accepting', () => {
    expect(step(offer, { t: 'accept' }, 0)).toEqual(accepting)
  })

  it('an accepted reply in accepting gives active with its deadline', () => {
    expect(step(accepting, { t: 'offerReply', reply: { result: 'accepted', offer_id: 'o1', deadline_at: 700_000 } }, 0)).toEqual(active)
  })

  it('a quest names its destination by entity UUID; the app uses the map place id', () => {
    expect(card.to_entity).not.toBe('aryo-gaming')
    expect(questDest(card)).toBe('aryo-gaming')
  })

  it('reward_pending_entity_full (and the older zone_full) in active gives pending', () => {
    for (const note of ['reward_pending_entity_full', 'reward_pending_zone_full']) {
      const r: TapReply = { result: 'ok', tap_id: 't', entity: { entity_id: entityIdOf('aryo-gaming'), wait_min: 9 }, note }
      expect(step(active, tap(r), 0)).toEqual({ ...active, s: 'pending', reason: 'full_now' })
    }
  })

  it('pending keeps the quest: a later tap completes it, the deadline still expires it, dismiss does not drop it', () => {
    const pending: Flow = { ...active, s: 'pending', reason: 'full_now' } as Flow
    const done: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 2, quest_id: 'q1' }
    expect(step(pending, tap(done), 300_000)).toMatchObject({ s: 'complete', reward: null })
    expect(step(pending, { t: 'tick' }, 700_001)).toEqual({ s: 'closed', reason: 'expired' })
    expect(step(pending, { t: 'tick' }, 600_000)).toBe(pending)
    expect(step(pending, { t: 'dismiss' }, 0)).toBe(pending)
  })

  it('quest_complete gives complete with the reward', () => {
    const r: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 2, quest_id: 'q1' }
    expect(step(active, tap(r), 0)).toMatchObject({ s: 'complete', reward: null })
  })

  it('a partner quest completes with the partner and its reward', () => {
    const partner = { name: 'Burger Bros', reward: 'sample' as const, disclaimer: { en: 'One per band.', ro: 'Una pe brățară.' } }
    const pc: Flow = { ...active, card: { ...card, partner } } as Flow
    const r: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 1, quest_id: 'q1' }
    expect(step(pc, tap(r), 5_000)).toEqual({ s: 'complete', reward: 'sample', partner: 'Burger Bros', place: 'aryo-gaming', title: 'Skip the line', at: 5_000 })
  })

  it('questFlow restores and accepts a late completion', () => {
    const restored = loadFlow(saveFlow(active))
    expect(restored).toEqual(active)
    const r: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 3, quest_id: 'q1' }
    expect(step(restored, tap(r), 900_000)).toMatchObject({ s: 'complete', reward: null })
  })

  it('expired: the card times out in offer and accepting, the walk times out in active', () => {
    expect(step(offer, { t: 'tick' }, 100_001)).toEqual({ s: 'closed', reason: 'expired' })
    expect(step(accepting, { t: 'tick' }, 100_001)).toEqual({ s: 'closed', reason: 'expired' })
    expect(step(offer, { t: 'tick' }, 99_000)).toEqual(offer)
    expect(step(active, { t: 'tick' }, 700_001)).toEqual({ s: 'closed', reason: 'expired' })
    expect(step(active, { t: 'tick' }, 200_000)).toEqual(active)
  })

  it('a closed offer reply gives closed with its reason', () => {
    expect(step(accepting, { t: 'offerReply', reply: { result: 'closed', reason: 'full' } }, 0)).toEqual({ s: 'closed', reason: 'full' })
  })

  it('rejected: a rejected tap leaves the state unchanged', () => {
    const r: TapReply = { result: 'rejected', reason: 'rate_limited' }
    for (const f of [{ s: 'idle' } as Flow, offer, active]) expect(step(f, tap(r), 0)).toBe(f)
  })

  it('an ok reply in idle stays idle', () => {
    const r: TapReply = { result: 'ok', tap_id: 't', entity: { entity_id: entityIdOf('ursus-beer-station'), wait_min: 14 } }
    expect(step({ s: 'idle' }, tap(r, 'ursus-beer-station'), 0)).toEqual({ s: 'idle' })
  })

  it('decline and dismiss return to idle', () => {
    expect(step(offer, { t: 'decline' }, 0)).toEqual({ s: 'idle' })
    expect(step({ s: 'closed', reason: 'full' }, { t: 'dismiss' }, 0)).toEqual({ s: 'idle' })
  })

  it('a retried accept that already went through becomes active with the server deadline', () => {
    const f = step(accepting, { t: 'offerReply', reply: { result: 'already_done', state: 'accepted' }, deadline_at: 640_000 }, 50_000)
    expect(f).toEqual({ ...active, deadline_at: 640_000 })
  })

  it('without a known server deadline it falls back to the card window', () => {
    const f = step(accepting, { t: 'offerReply', reply: { result: 'already_done', state: 'accepted' } }, 50_000)
    expect(f).toEqual({ ...active, deadline_at: 50_000 + 10 * 60_000 })
  })

  it('loadFlow falls back to idle on bad data', () => {
    localStorage.setItem('sq:flow', '{nope')
    expect(loadFlow()).toEqual({ s: 'idle' })
  })

  it('carries the estimate from accept to completion and reports the minutes saved, only when positive', () => {
    const est = { waitFrom: 21, waitTo: 3, walk: 4 }
    const acc = step(offer, { t: 'accept', est }, 0)
    expect(acc).toEqual({ ...accepting, est })
    const act = step(acc, { t: 'offerReply', reply: { result: 'accepted', offer_id: 'o1', deadline_at: 700_000 } }, 0)
    expect(act).toEqual({ ...active, est })
    const done: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 1, quest_id: 'q1' }
    expect(step(act, tap(done), 1)).toMatchObject({ s: 'complete', saved: 14 })
    const worse = { ...active, est: { waitFrom: 5, waitTo: 4, walk: 6 } } as Flow
    expect(step(worse, tap(done), 1)).not.toHaveProperty('saved')
    expect(savedMin(est)).toBe(14)
  })

  it('an offer the server closes before its timer ends says so at once, never a countdown to a dead button', () => {
    expect(step(offer, { t: 'offerGone' }, 50_000)).toEqual({ s: 'closed', reason: 'ended' })
    expect(step(active, { t: 'offerGone' }, 50_000)).toBe(active) // an accepted mission is not withdrawn
    // An accept that meets a closed offer before the card's time is up: it ended, it did not "expire".
    expect(step(accepting, { t: 'offerReply', reply: { result: 'closed', reason: 'expired' } }, 50_000)).toEqual({ s: 'closed', reason: 'ended' })
    expect(step(accepting, { t: 'offerReply', reply: { result: 'closed', reason: 'expired' } }, 100_001)).toEqual({ s: 'closed', reason: 'expired' })
  })

  it('shows the plain-words title the fan accepted on completion', () => {
    const acc = step(offer, { t: 'accept', title: 'Ride Enterprise now, skip the line later' }, 0)
    const act = step(acc, { t: 'offerReply', reply: { result: 'accepted', offer_id: 'o1', deadline_at: 700_000 } }, 0)
    const done: TapReply = { result: 'quest_complete', tap_id: 't', hype_level: 1, quest_id: 'q1' }
    expect(step(act, tap(done), 1)).toMatchObject({ s: 'complete', title: 'Ride Enterprise now, skip the line later' })
  })
})

describe('an offer that ended early', () => {
  it('says the reason Targeting gave, else the quest\'s, else a plain "has ended"', async () => {
    const { goneEvent } = await import('./questFlow')
    const { closedText } = await import('./copy')
    const o = { offer_id: 'o1', quest_id: 'q1', band_id: 'b', state: 'expired' as const, shown_at: 0, accepted_at: null, completed_at: null, deadline_at: null, expires_at: 1 }
    const say = (ev: ReturnType<typeof goneEvent>) => { const f = step(offer, ev, 0); return f.s === 'closed' ? closedText(f) : '' }
    const { ENDED } = await import('./copy')
    expect(say(goneEvent({ ...o, ended: 'cleared' }))).toBe('This offer ended: the queue went back to normal.')
    expect(say(goneEvent({ ...o, ended: 'replaced' }, { status: 'closed_expired', closed_reason: 'the night ended' }))).toBe('This offer ended: a better spot opened up.') // the code wins
    for (const code of ['filled', 'dest_full', 'ops', 'partner', 'profile', 'window', 'cleared', 'replaced'] as const) {
      expect(say(goneEvent({ ...o, ended: code }))).toBe(`This offer ended: ${ENDED[code]}.`)
      expect(ENDED[code]).not.toMatch(/[!A-Z]/)
    }
    expect(say(goneEvent(o, { status: 'closed_expired', closed_reason: 'the night ended' }))).toBe('This offer ended: the night ended.')
    expect(say(goneEvent(o, { status: 'closed_by_ops', closed_reason: null }))).toBe('The festival closed this quest.')
    expect(say(goneEvent(o, { status: 'approved', closed_reason: null }))).toBe('This offer has ended.')
    expect(say(goneEvent(o))).not.toMatch(/queue cleared/)
  })

  it('is never brought back by a reload, and a new night clears it', () => {
    const closed: Flow = { s: 'closed', reason: 'ended', why: 'the night ended' }
    saveFlow(closed)
    expect(loadFlow()).toEqual({ s: 'idle' })
    expect(step(closed, { t: 'newNight' }, 0)).toEqual({ s: 'idle' })
    expect(step(offer, { t: 'newNight' }, 0)).toEqual({ s: 'idle' })
    expect(step(active, { t: 'newNight' }, 0)).toBe(active) // a quest under way keeps going
    expect(step(closed, { t: 'dismiss' }, 0)).toEqual({ s: 'idle' })
  })
})

describe('Quest complete names the reward as the quest does', () => {
  it('carries partner.item into the completed flow', () => {
    const p = { name: 'Aryo Gaming', reward: 'sample' as const, disclaimer: { en: '', ro: '' }, item: { en: 'Free 15-minute gaming session', ro: '' } }
    const f = step({ ...active, card: { ...card, partner: p } }, tap({ result: 'quest_complete', tap_id: 't', hype_level: 1, quest_id: 'q1' }), 1)
    expect(f).toMatchObject({ s: 'complete', reward: 'sample', item: 'Free 15-minute gaming session', partner: 'Aryo Gaming' })
  })
})

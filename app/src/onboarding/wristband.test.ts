import { beforeEach, describe, expect, it } from 'vitest'
import type { LiveState, Quest, QuestOffer, TapEvent } from '@vendor/lib/types'
import { entityIdOf } from '../live/entityIds'
import { ago, markUsed, myRewards, myTaps, usedRewards } from './wristband'

const ME = 'band-me'
const URSUS = entityIdOf('ursus-beer-station')
const ARYO = entityIdOf('aryo-gaming')

const quest = (over: Partial<Quest>): Quest => ({
  quest_id: 'q1', from_entity: URSUS, to_entity: ARYO, title: 'Side quest', body: '', copy: {}, window_min: 5, cap: 50,
  accepts: 0, completed: 0, declined: 0, status: 'approved', risk_tier: 'low' as Quest['risk_tier'], expires_at: 0, created_at: 0,
  closed_at: null, closed_reason: null, ...over,
})
const offer = (over: Partial<QuestOffer>): QuestOffer => ({
  offer_id: 'o1', quest_id: 'q1', band_id: ME, state: 'completed', shown_at: 1, accepted_at: 2, completed_at: 3, deadline_at: 4, expires_at: 5, ...over,
})
const partner = { name: 'Burger Bros', reward: 'sample' as const, disclaimer: { en: 'One per band.', ro: 'Una pe brățară.' } }

beforeEach(() => localStorage.clear())

describe('myRewards', () => {
  it('lists completed partner missions of this band only, with the place to show them', () => {
    const state = {
      quests: [quest({ partner }), quest({ quest_id: 'q2' }), quest({ quest_id: 'q3', partner: { ...partner, reward: 'none' } })],
      offers: [
        offer({}), offer({ offer_id: 'o2', quest_id: 'q2' }), offer({ offer_id: 'o3', quest_id: 'q3' }),
        offer({ offer_id: 'o4', band_id: 'someone-else' }), offer({ offer_id: 'o5', state: 'accepted', completed_at: null }),
      ],
    }
    const rows = myRewards(state, ME)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: 'q1', partner: 'Burger Bros', reward: 'sample', place_id: 'aryo-gaming', disclaimer: 'One per band.' })
  })

  it('adds rewards the phone finished offline, once', () => {
    const state = { quests: [quest({ partner })], offers: [offer({})] }
    const done = [
      { quest_id: 'q1', title: 'Side quest', partner: 'Burger Bros', reward: 'sample' as const, place: 'aryo-gaming', at: 10 },
      { quest_id: 'q9', title: 'Fast lane run', partner: 'Ride Co', reward: 'fast_lane' as const, place: 'aryo-gaming', at: 20 },
      { quest_id: 'q8', title: 'Crowd quest', reward: null, at: 30 },
    ]
    expect(myRewards(state, ME, done).map((r) => r.key)).toEqual(['q9', 'q1'])
  })
})

describe('myTaps', () => {
  it('shows waiting taps first and only this band’s synced taps', () => {
    const state: Pick<LiveState, 'audience'> = {
      audience: [
        { band_id: ME, entity_id: URSUS, ts: 100 },
        { band_id: 'hashed', entity_id: ARYO, ts: 200, own: true },
        { band_id: 'someone-else', entity_id: ARYO, ts: 300 },
      ],
    }
    const pending: TapEvent[] = [{ event_id: 'e1', band_id: ME, entity_id: ARYO, type: 'totem', ts: 50, source: 'audience' }]
    const rows = myTaps(state, ME, pending)
    expect(rows.map((r) => [r.place_id, r.waiting])).toEqual([['aryo-gaming', false], ['ursus-beer-station', false], ['aryo-gaming', true]])
  })
})

describe('myTaps with the phone log', () => {
  it('uses the log instead of the short live window, and says what each tap did', () => {
    const state: Pick<LiveState, 'audience'> = { audience: [{ band_id: ME, entity_id: URSUS, ts: 999 }] }
    const log = [
      { place: 'aryo-gaming', at: 300, result: 'quest_complete' },
      { place: 'ursus-beer-station', at: 100, result: 'ok' },
    ]
    const rows = myTaps(state, ME, [], log)
    expect(rows.map((r) => [r.place_id, r.note])).toEqual([['aryo-gaming', 'Quest complete'], ['ursus-beer-station', undefined]])
  })
})

describe('redeemed marks', () => {
  it('are kept on this phone and can be undone', () => {
    markUsed('q1')
    expect(usedRewards().has('q1')).toBe(true)
    markUsed('q1', false)
    expect(usedRewards().has('q1')).toBe(false)
  })
})

it('says how long ago', () => {
  expect(ago(10_000)).toBe('Just now')
  expect(ago(5 * 60_000)).toBe('5 min ago')
  expect(ago(3 * 3_600_000)).toBe('3 h ago')
})

describe('reward name', () => {
  it('the Wristband tab and the pass use partner.item when the quest has one', async () => {
    const { rewardName } = await import('./wristband')
    const state = { quests: [quest({ partner: { ...partner, item: { en: 'Free 15-minute gaming session', ro: '' } } })], offers: [offer({})] }
    expect(rewardName(myRewards(state, ME)[0])).toBe('Free 15-minute gaming session')
    expect(rewardName(myRewards({ quests: [quest({ partner })], offers: [offer({})] }, ME)[0])).toBe('Free sample')
  })
})

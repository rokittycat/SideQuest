import { describe, expect, it } from 'vitest'
import type { QuestCard } from '@vendor/lib/types'
import { missionText, rewardAt, shortName } from './missionCopy'

const base: QuestCard = {
  quest_id: 'q', title: 'Stand challenge', body: 'Take the Enterprise challenge and skip a line later.',
  from_entity: 'a', to_entity: 'b', window_min: 10, expires_at: 0, partner: null,
}
const partner: QuestCard = { ...base, partner: { name: 'Enterprise', reward: 'fast_lane', disclaimer: { en: '', ro: '' } } }
const ursus = { name: 'Ursus Beer Station', cat: 'bar' }
const enterprise = { name: 'Enterprise', cat: 'ride' }
const bar09 = { name: 'BAR 09', cat: 'bar' }
const aryo = { name: 'Aryo Gaming / No Name Lounge', cat: 'activity' }

describe('mission wording', () => {
  it('a partner mission says the action and the reward, why now, and where the reward is valid', () => {
    const t = missionText(partner, ursus, enterprise, { waitFrom: 11, waitTo: 0.4, walk: 6 })
    expect(t.title).toBe('Ride Enterprise now, skip the line later')
    expect(t.lead).toBe("You're in the Ursus Beer Station queue: 11 min. Here's a better use of the time.")
    expect(t.why).toBe('Enterprise has no queue right now. Ride now and get a Fast Lane pass for later.')
    expect(t.reward).toBe('Fast Lane at Enterprise')
    // No beer queue against a ride: only the place you go to, and the walk.
    expect(t.numbers).toEqual([{ label: 'Queue at Enterprise', value: '0 min' }, { label: 'Walk', value: '6 min' }])
    expect(t.likeForLike).toBe(false)
  })

  it('a crowd mission to the same kind of place compares the two queues', () => {
    const t = missionText(base, ursus, bar09, { waitFrom: 9, waitTo: 1, walk: 2 })
    expect(t.title).toBe('Get your drink at BAR 09 instead')
    expect(t.numbers.map((n) => n.label)).toEqual(['Queue at Ursus Beer Station', 'Queue at BAR 09', 'Walk'])
    expect(t.likeForLike).toBe(true)
    expect(t.reward).toBeNull()
  })

  it('a crowd mission to another kind of place is a side trip, not a queue comparison', () => {
    const t = missionText(base, ursus, aryo, { waitFrom: 9, waitTo: 2, walk: 2 })
    expect(t.title).toBe('Try Aryo Gaming while Ursus Beer Station is busy')
    expect(t.why).toBe("Ursus Beer Station has a 9 min queue right now. It should be shorter when you're back.")
    expect(t.numbers).toEqual([{ label: 'Queue at Ursus Beer Station now', value: '9 min' }, { label: 'Walk to Aryo Gaming', value: '2 min' }])
    expect(t.likeForLike).toBe(false)
  })

  it('short names and reward places', () => {
    expect(shortName('Aryo Gaming / No Name Lounge')).toBe('Aryo Gaming')
    expect(rewardAt('sample', 'Lemon Co')).toBe('Free sample at Lemon Co')
    expect(missionText(base, ursus, bar09, {}).numbers[0].value).toBe('—')
  })
})

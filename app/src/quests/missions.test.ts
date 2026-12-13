import { beforeEach, describe, expect, it } from 'vitest'
import type { QuestCard } from '@vendor/lib/types'
import { entityIdOf } from '../live/entityIds'
import {
  ARRIVED_M, MIN_GAP_MS, NOT_NOW_MS, addDone, gateOffer, isArrived, loadMissions, markShown, notNow, partnerKey, saveMissions,
  type MissionPrefs,
} from './missions'

const lemonade: QuestCard = {
  quest_id: 'q1', title: 'Free lemonade', body: "It's quiet at BAR 11 right now.", from_entity: entityIdOf('ursus-beer-station'),
  to_entity: entityIdOf('aryo-gaming'), window_min: 10, expires_at: 100_000,
  partner: { name: 'Lemon Co', reward: 'sample', disclaimer: { en: '', ro: '' } },
}
const crowd: QuestCard = { ...lemonade, quest_id: 'q2', partner: null }
const fresh: MissionPrefs = { lastShownAt: 0, snoozes: {} }
const T = 10 * 60_000

beforeEach(() => localStorage.clear())

describe('when an offer may pop up', () => {
  it('the first offer shows as a card', () => {
    expect(gateOffer(lemonade, fresh, { now: T, busy: false, gapMs: MIN_GAP_MS })).toBe('show')
  })

  it('at most one card every few minutes: a second offer inside the gap waits quietly in the Quests tab', () => {
    const shown = markShown(fresh, T)
    expect(gateOffer(crowd, shown, { now: T + MIN_GAP_MS - 1, busy: false, gapMs: MIN_GAP_MS })).toBe('quiet')
    expect(gateOffer(crowd, shown, { now: T + MIN_GAP_MS, busy: false, gapMs: MIN_GAP_MS })).toBe('show')
  })

  it('never pops up while you are getting directions', () => {
    expect(gateOffer(lemonade, fresh, { now: T, busy: true, gapMs: MIN_GAP_MS })).toBe('quiet')
  })

  it('"Not now" hides that partner for a while, and only that partner', () => {
    const snoozed = notNow(fresh, lemonade, T)
    const other: QuestCard = { ...lemonade, partner: { ...lemonade.partner!, name: 'Ride X' } }
    expect(gateOffer(lemonade, snoozed, { now: T + 1000, busy: false, gapMs: MIN_GAP_MS })).toBe('snoozed')
    expect(gateOffer(other, snoozed, { now: T + 1000, busy: false, gapMs: MIN_GAP_MS })).toBe('show')
    expect(gateOffer(lemonade, snoozed, { now: T + NOT_NOW_MS, busy: false, gapMs: MIN_GAP_MS })).toBe('show')
  })

  it('crowd missions (no partner) are snoozed by destination', () => {
    expect(partnerKey(crowd)).toBe(`crowd:${crowd.to_entity}`)
    expect(partnerKey(lemonade)).toBe('Lemon Co')
  })
})

describe('arrival', () => {
  it('counts as arrived within the radius of the destination', () => {
    expect(isArrived([0, 0], [ARRIVED_M - 1, 0])).toBe(true)
    expect(isArrived([0, 0], [ARRIVED_M + 1, 0])).toBe(false)
    expect(isArrived(null, [0, 0])).toBe(false)
  })
})

describe('done list and saving', () => {
  it('keeps the newest first, once per mission', () => {
    const a = { quest_id: 'q1', title: 'A', reward: 'sample' as const, at: 1 }
    const b = { quest_id: 'q2', title: 'B', reward: null, at: 2 }
    expect(addDone(addDone(addDone([], a), b), a).map((d) => d.quest_id)).toEqual(['q2', 'q1'])
  })

  it('round-trips through storage and survives bad data', () => {
    const m = { prefs: notNow(fresh, lemonade, T), done: [{ quest_id: 'q1', title: 'A', reward: null, at: 1 }] }
    saveMissions(m)
    expect(loadMissions()).toEqual(m)
    localStorage.setItem('sq:missions', '{nope')
    expect(loadMissions()).toEqual({ prefs: fresh, done: [] })
  })
})

describe('done time', () => {
  it('shows the festival clock the quest finished at (Local), else the phone\'s time', async () => {
    const { doneTime } = await import('./missions')
    expect(doneTime({ at: Date.UTC(2026, 11, 13, 4, 1), clock: 22 * 60 + 16.4 })).toBe('22:16')
    expect(doneTime({ at: new Date(2026, 11, 13, 6, 1).getTime() })).toBe('06:01')
  })
})

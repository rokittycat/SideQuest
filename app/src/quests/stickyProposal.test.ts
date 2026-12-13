// A proposal the presenter can see must not change target or countdown while they read it (verify-1 P1-8).
import { describe, expect, it } from 'vitest'
import { createV2State, proposeV2 } from '../vendor/questline/engine/v2/adapter'
import { ENTITIES, entityId } from '../vendor/questline/lib/entities'
import { PROFILES } from '../vendor/questline/engine/v2/profiles'
import { isOpenQuest, type LiveState, type Quest } from '../vendor/questline/lib/types'

const P = PROFILES.nibiru

function night(clock: number, waits: Record<string, number>, quests: Quest[], crowded?: string): LiveState {
  const entities: LiveState['entities'] = {}
  for (const e of ENTITIES) {
    entities[e.id] = { entity_id: e.id, occupancy: 0, queue_len: 0, wait_min: 2, forecast_wait_10: 0, flag: 'none', confidence: 0, audience_taps: 0, fill: 0.3 }
  }
  if (crowded) entities[crowded].fill = 0.85 // past the planner's 80% limit, not yet full
  for (const [b, w] of Object.entries(waits)) entities[entityId(b)].wait_min = w
  return { sim: { clock, speed: 1, running: true, agents: 0 }, host: null, entities, quests, emergency: false } as unknown as LiveState
}

// the scripted night's shape: the queue climbs to a peak, holds, then drains slowly
const wave = (m: number) => (m < 4 ? 2 : m < 12 ? 2 + (m - 4) * 2.5 : m < 14 ? 22 : Math.max(2, 22 - (m - 14) * 0.6))

// a slower drain than the scripted night, so the source stays congested for the whole approval window
const slow = (m: number) => (m < 4 ? 2 : m < 12 ? 2 + (m - 4) * 2.5 : Math.max(2, 22 - (m - 12) * 0.2))

describe('a shown proposal is sticky', () => {
  it('is never swapped for a better destination before its minimum life, and a crowded target does not move it', () => {
    const st = createV2State()
    const quests: Quest[] = []
    const t0 = 1320
    const bornAt: Record<string, number> = {}
    const swaps: { id: string; age: number }[] = []
    let n = 0
    for (let m = 0; m < 60; m++) {
      const clock = t0 + m
      // any shown target is busy (85%), the live trigger for the planner to prefer another place
      const d = night(clock, Object.fromEntries(P.bars.slice(0, 3).map((b) => [b, wave(m)])), quests)
      for (const q of quests) if (isOpenQuest(q)) d.entities[q.to_entity].fill = 0.85
      const r = proposeV2(d, st)
      for (const c of r.close) {
        const q = quests.find((x) => x.quest_id === c.quest_id)!
        if (c.reason === 'better destination found') swaps.push({ id: q.quest_id, age: clock - bornAt[q.quest_id] })
        q.status = 'closed_by_ops'
      }
      for (const pr of r.proposals) {
        const id = `q${++n}`
        bornAt[id] = clock
        quests.push({ quest_id: id, campaign_id: null, status: 'proposed', accepts: 0, completed: 0, declined: 0, created_at: clock, expires_at: clock + 2, closed_at: null, closed_reason: null, ...pr } as unknown as Quest)
      }
    }
    expect(n).toBeGreaterThan(0)
    for (const s of swaps) expect(s.age).toBeGreaterThanOrEqual(6)
  })

  it('keeps an approved quest live after approval 7 minutes in: no swap, no age close, planner status on withdrawal', () => {
    const st = createV2State()
    const quests: Quest[] = []
    const t0 = 1320
    const closes: { id: string; reason: string; status?: string; clock: number }[] = []
    let shown: Quest | null = null
    const hotBars = new Set(P.bars.slice(0, 3))
    let approvedAt = -1
    for (let m = 0; m < 45; m++) {
      const clock = t0 + m
      const d = night(clock, Object.fromEntries(P.bars.map((b) => [b, hotBars.has(b) ? slow(m) : 2])), quests)
      for (const q of quests) if (isOpenQuest(q)) d.entities[q.to_entity].fill = 0.85 // the live trigger for a swap
      const r = proposeV2(d, st)
      for (const c of r.close) {
        closes.push({ id: c.quest_id, reason: c.reason, status: c.status, clock })
        quests.find((x) => x.quest_id === c.quest_id)!.status = 'closed_expired'
      }
      if (!shown && r.proposals[0]) {
        shown = { quest_id: 'qa', campaign_id: null, status: 'proposed', accepts: 0, completed: 0, declined: 0, created_at: clock, expires_at: clock + 2, closed_at: null, closed_reason: null, ...r.proposals[0] } as unknown as Quest
        quests.push(shown)
        hotBars.add(P.bars.find((b) => entityId(b) === shown!.from_entity)!) // the quest's source stays congested
        approvedAt = clock + 7 // the presenter's phone steps take about 7 festival minutes before Approve
      }
      if (shown && shown.status === 'proposed' && clock >= approvedAt) shown.status = 'approved'
    }
    expect(shown).not.toBeNull()
    const mine = closes.filter((c) => c.id === 'qa')
    // never closed as a better destination, and never by age: only when the source cleared, with a planner status
    for (const c of mine) {
      expect(c.reason).toBe('queue back to normal')
      expect(c.status).toBe('closed_expired')
    }
    // it stays live through the plans after Release: at least 10 festival minutes after approval (the countdown ops and the LED show)
    for (const c of mine) expect(c.clock).toBeGreaterThanOrEqual(approvedAt + 10)
    expect(closes.filter((c) => c.reason === 'better destination found' && c.id === 'qa')).toEqual([])
  })

  it('withdraws a pending proposal at once when its source clears', () => {
    const st = createV2State()
    // the three busiest bars queue, the last stays short
let hot = new Set(P.bars.slice(0, 3))
const all = (w: number) => Object.fromEntries(P.bars.map((b) => [b, hot.has(b) ? w : 2]))
    const quests: Quest[] = []
    let clock = 1320
    let made: Quest | null = null
    for (; clock < 1380 && !made; clock++) {
      const { proposals } = proposeV2(night(clock, all(Math.min(2 + (clock - 1322) * 2, 30)), quests), st)
      if (proposals[0]) made = { quest_id: 'q2', campaign_id: null, status: 'proposed', accepts: 0, completed: 0, declined: 0, created_at: clock, expires_at: clock + 2, closed_at: null, closed_reason: null, ...proposals[0] } as unknown as Quest
    }
    expect(made).not.toBeNull()
    quests.push(made!)
    let closed = false
    for (let m = 0; m < 25 && !closed; m++, clock++) {
      closed = proposeV2(night(clock, all(1), quests), st).close.some((c) => c.quest_id === 'q2')
    }
    expect(closed).toBe(true)
  })
})

// End to end against the vendored mock rules (Local mode), through our reducer.
import { describe, expect, it } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { getState } from '@vendor/mock/store'
import { newEventId } from '@vendor/lib/band'
import type { TapEvent } from '@vendor/lib/types'
import { step, type Flow } from './questFlow'

const band = 'band-e2e'
const tapEv = (zone_id: string): TapEvent => ({ event_id: newEventId(), band_id: band, zone_id, type: 'totem', ts: Date.now(), source: 'audience' })

describe('quest loop in Local mode', () => {
  it('busy Ursus → approve → quest → accept → tap at destination → complete or pending', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('h')
    await mockBackend.setSpeed(10)
    await mockBackend.setRunning(true)
    for (let i = 0; i < 400 && !getState().quests.some((q) => q.status === 'proposed' && q.from_zone === 'ursus-beer-station'); i++) {
      await mockBackend.hostTick('h', 0.5)
    }
    const proposed = getState().quests.find((q) => q.status === 'proposed' && q.from_zone === 'ursus-beer-station')
    expect(proposed, 'the engine proposes a quest from Ursus Beer Station').toBeTruthy()

    let flow: Flow = { s: 'idle' }
    const first = await mockBackend.tap(tapEv('ursus-beer-station'))
    flow = step(flow, { t: 'tapReply', reply: first, zone_id: 'ursus-beer-station' }, Date.now())
    expect(first.result).toBe('ok')

    await mockBackend.opsApprove(proposed!.quest_id)
    await new Promise((r) => setTimeout(r, 0))
    // Rate limit is 5 taps per 10 s, and the server may hold back an offer right after a tap: retry a few times.
    let reply = await mockBackend.tap(tapEv('ursus-beer-station'))
    for (let i = 0; i < 3 && reply.result !== 'quest'; i++) reply = await mockBackend.tap(tapEv('ursus-beer-station'))
    flow = step(flow, { t: 'tapReply', reply, zone_id: 'ursus-beer-station' }, Date.now())
    expect(flow.s, JSON.stringify(reply)).toBe('offer')
    if (flow.s !== 'offer') return

    flow = step(flow, { t: 'accept' }, Date.now())
    const acc = await mockBackend.questAccept((flow as any).offer_id, band)
    flow = step(flow, { t: 'offerReply', reply: acc }, Date.now())
    expect(flow.s).toBe('active')
    if (flow.s !== 'active') return

    const done = await mockBackend.tap(tapEv(flow.card.to_zone))
    flow = step(flow, { t: 'tapReply', reply: done, zone_id: flow.card.to_zone }, Date.now())
    expect(['complete', 'pending']).toContain(flow.s)
  })
})

// End to end against the vendored mock rules (Local mode), through our reducer.
import { describe, expect, it } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { getState } from '@vendor/mock/store'
import { mockPartner } from '@vendor/mock/partner'
import { newEventId } from '@vendor/lib/band'
import type { TapEvent } from '@vendor/lib/types'
import { questDest, step, type Flow } from './questFlow'
import { entityIdOf } from '../live/entityIds'

const band = 'band-e2e'
const tapEv = (placeId: string): TapEvent => ({ event_id: newEventId(), band_id: band, entity_id: entityIdOf(placeId), type: 'totem', ts: Date.now(), source: 'audience' })

describe('quest loop in Local mode', () => {
  it('busy Ursus → approve → quest on the phone → accept → tap at destination → complete or pending', async () => {
    await mockBackend.resetState()
    // the planner's quest carries a partner's item, so the fan must be 18+ and have partner offers on (targeting rules)
    await mockPartner.saveProfile(band, { age_band: '18+', interests: [], language: 'en', switches: { personalised_quests: true, location: true, partner_offers: true } })
    await mockBackend.takeOverHost('h')
    await mockBackend.setSpeed(10)
    await mockBackend.setRunning(true)
    for (let i = 0; i < 400 && !getState().quests.some((q) => q.status === 'proposed' && q.from_entity === entityIdOf('ursus-beer-station')); i++) {
      await (await mockBackend.feedTick('h', 0.5), mockBackend.hostTick('h'))
    }
    const proposed = getState().quests.find((q) => q.status === 'proposed' && q.from_entity === entityIdOf('ursus-beer-station'))
    expect(proposed, 'the engine proposes a quest from Ursus Beer Station').toBeTruthy()

    let flow: Flow = { s: 'idle' }
    const first = await mockBackend.tap(tapEv('ursus-beer-station'))
    flow = step(flow, { t: 'tapReply', reply: first, place_id: 'ursus-beer-station' }, Date.now())
    expect(['ok', 'quest']).toContain(first.result) // an eligible fan may already be offered a partner campaign

    await mockBackend.opsApprove(proposed!.quest_id)
    await new Promise((r) => setTimeout(r, 0))
    // Approve sends the crowd quest to the fan at once (no tap) and withdraws a partner card they have not taken;
    // the phone picks it up from partner.popup, as useQuestFlow's poll does.
    const pushed = await mockPartner.popup(band)
    if (pushed) flow = step(flow, { t: 'pushed', card: pushed.quest, offer_id: pushed.offer_id }, Date.now())
    expect(flow.s === 'offer' && flow.card.quest_id, 'the approved quest is on the phone').toBe(proposed!.quest_id)
    // Without a push, a tap at the source hands it over (rate limit is 5 taps per 10 s: a few retries at most).
    for (let i = 0; i < 4 && flow.s !== 'offer'; i++) {
      const reply = await mockBackend.tap(tapEv('ursus-beer-station'))
      flow = step(flow, { t: 'tapReply', reply, place_id: 'ursus-beer-station' }, Date.now())
    }
    expect(flow.s).toBe('offer')
    if (flow.s !== 'offer') return

    flow = step(flow, { t: 'accept' }, Date.now())
    const acc = await mockBackend.questAccept((flow as any).offer_id, band)
    flow = step(flow, { t: 'offerReply', reply: acc }, Date.now())
    expect(flow.s).toBe('active')
    if (flow.s !== 'active') return

    const done = await mockBackend.tap(tapEv(questDest(flow.card)))
    flow = step(flow, { t: 'tapReply', reply: done, place_id: questDest(flow.card) }, Date.now())
    expect(['complete', 'pending'], JSON.stringify(done)).toContain(flow.s)
  })
})

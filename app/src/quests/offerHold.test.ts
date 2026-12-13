// Local demo: an offered mission stays valid while the fan reads the card (the mock would otherwise close
// the launch as soon as the crowd at the source moves, and expire the shown offer early).
import { describe, expect, it, vi } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { mockPartner } from '@vendor/mock/partner'
import { getState } from '@vendor/mock/store'
import { newEventId } from '@vendor/lib/band'
import type { TapReply } from '@vendor/lib/types'
import { loadEditionFromDisk } from '../map/testData'
import { entityIdOf } from '../live/entityIds'

vi.mock('../live/mode', async () => ({ mode: 'local', backend: (await import('@vendor/backend/mock')).mockBackend }))
import { startDemoMission } from './demoMission'
import { offerHold } from './offerHold'

const ed = loadEditionFromDisk('nibiru')
const BAND = 'band-hold-test'
const tick = async () => { await mockBackend.feedTick('test', 0.5); await mockBackend.hostTick('test') }

async function offered(): Promise<Extract<TapReply, { result: 'quest' }>> {
  await mockBackend.resetState()
  await mockBackend.takeOverHost('test')
  await mockBackend.setRunning(true)
  await mockPartner.saveProfile(BAND, { age_band: '18+', interests: [], language: 'en', switches: { personalised_quests: true, location: true, partner_offers: true } })
  let reply: TapReply | null = null
  const tapAt = async (place: string) => {
    reply = await mockBackend.tap({ event_id: newEventId(), band_id: BAND, entity_id: entityIdOf(place), type: 'totem', ts: Date.now(), source: 'audience' })
  }
  expect(await startDemoMission({ tapAt }, ed, { sleep: tick, timeoutMs: 20_000 })).toBe('tapped')
  expect(reply).toMatchObject({ result: 'quest' })
  return reply as unknown as Extract<TapReply, { result: 'quest' }>
}

describe('offerHold (Local demo)', () => {
  it('holds the night (crowd frozen, still running) through 30 s on the card, then the quest starts', async () => {
    const r = await offered()
    const hold = offerHold()
    await hold(true)
    expect(getState().sim).toMatchObject({ running: true, held: true })
    for (let i = 0; i < 60; i++) await tick() // 30 s of host ticks while the card is open
    expect(await mockBackend.questAccept(r.offer_id, BAND)).toMatchObject({ result: 'accepted' })
    await hold(false)
    expect(getState().sim).toMatchObject({ running: true, held: false }) // the festival goes on
  }, 40_000)

  it('leaves a night the presenter stopped or held alone', async () => {
    await mockBackend.resetState()
    await mockBackend.setRunning(false)
    const hold = offerHold()
    await hold(true); await hold(false)
    expect(getState().sim.running).toBe(false)
    expect(getState().sim.held).toBeFalsy()

    await mockBackend.setRunning(true)
    await mockBackend.demo!.setHold(true) // the presenter's Hold
    await hold(true); await hold(false)
    expect(getState().sim.held).toBe(true)
  })
})

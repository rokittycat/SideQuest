// Local mode, against the vendored mock: wait at the night's own pace until a quest is live, then the fan taps there.
import { describe, expect, it, vi } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { getState } from '@vendor/mock/store'
import { loadEditionFromDisk } from '../map/testData'

vi.mock('../live/mode', async () => ({ mode: 'local', backend: (await import('@vendor/backend/mock')).mockBackend }))
import { firstQuestSource, partnerMissionSource, startDemoMission } from './demoMission'

const ed = loadEditionFromDisk('nibiru')

describe('startDemoMission', () => {
  it('waits at normal pace until a quest is live, then taps at its start, never changing the speed', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('test')
    await mockBackend.setRunning(true) // the night runs (the app's host starts it; the first quest never does)
    expect(partnerMissionSource(ed)).toBeNull()
    const tapAt = vi.fn(async () => {})
    const setSpeed = vi.spyOn(mockBackend, 'setSpeed')
    // Stand-in for the app's sim host: each wait advances the festival.
    const sleep = async () => { await (await mockBackend.feedTick('test', 0.5), mockBackend.hostTick('test')) }
    const r = await startDemoMission({ tapAt }, ed, { sleep, timeoutMs: 20_000 })
    expect(r).toBe('tapped')
    const at = (tapAt.mock.calls[0] as unknown as [string])[0]
    expect(at).toBe(firstQuestSource(ed, true)?.place)
    // the longest source queue of its kind: a queue worth leaving whenever one is live
    const waits = getState().quests.filter((q) => q.campaign_id && q.status === 'approved').map((q) => getState().entities[q.from_entity]?.wait_min ?? 0)
    expect(firstQuestSource(ed, true)?.wait).toBe(Math.max(...waits))
    expect(setSpeed).not.toHaveBeenCalled()
    expect(getState().sim.speed).toBe(1)
  }, 30_000)

  it('stops waiting when asked', async () => {
    await mockBackend.resetState()
    const ctl = new AbortController()
    const tapAt = vi.fn(async () => {})
    const r = startDemoMission({ tapAt }, ed, { signal: ctl.signal, sleep: async () => { ctl.abort() } })
    expect(await r).toBe(firstQuestSource(ed, true) ? 'tapped' : 'stopped')
  })
})

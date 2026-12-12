// Local mode, against the vendored mock: the sim surges until a partner mission is live, then the fan taps there.
import { describe, expect, it, vi } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { getState } from '@vendor/mock/store'
import { loadEditionFromDisk } from '../map/testData'

vi.mock('../live/mode', async () => ({ mode: 'local', backend: (await import('@vendor/backend/mock')).mockBackend }))
import { partnerMissionSource, startDemoMission } from './demoMission'

const ed = loadEditionFromDisk('nibiru')

describe('startDemoMission', () => {
  it('runs the festival until a partner mission is live, then taps at its start', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('test')
    expect(partnerMissionSource(ed)).toBeNull()
    const tapAt = vi.fn(async () => {})
    // Stand-in for the app's sim host: each wait advances the festival.
    const sleep = async () => { await (await mockBackend.feedTick('test', 0.5), mockBackend.hostTick('test')) }
    const r = await startDemoMission({ tapAt }, ed, { sleep, timeoutMs: 20_000 })
    expect(r).toBe('tapped')
    const at = (tapAt.mock.calls[0] as unknown as [string])[0]
    expect(at).toBe(partnerMissionSource(ed)?.place)
    expect(getState().sim.speed).toBe(1)
  }, 30_000)
})

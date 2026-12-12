import { describe, expect, it } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { entityIdOf } from './entityIds'
import { getState } from '@vendor/mock/store'

describe('Local mode sim (vendored mock as host)', () => {
  it('after Reset at 10x, the clock moves and Ursus Beer Station passes 12 min after 23:45', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('t')
    await mockBackend.setSpeed(10)
    await mockBackend.setRunning(true)
    const start = getState().sim.clock
    let maxWait = 0
    for (let i = 0; i < 400 && getState().sim.clock < 1460; i++) {
      await (await mockBackend.feedTick('t', 0.5), mockBackend.hostTick('t'))
      if (getState().sim.clock > 1425) maxWait = Math.max(maxWait, getState().entities[entityIdOf('ursus-beer-station')].wait_min)
    }
    expect(getState().sim.clock).toBeGreaterThan(start)
    expect(maxWait).toBeGreaterThan(12)
  })
})

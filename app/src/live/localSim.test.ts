import { describe, expect, it, vi } from 'vitest'
import { mockBackend } from '@vendor/backend/mock'
import { SCENARIO } from '@vendor/lib/entities'
import { RUN_MIN } from '@vendor/engine/engine'
import { entityIdOf } from './entityIds'
import { getState } from '@vendor/mock/store'

vi.mock('./mode', async () => ({ mode: 'local', backend: (await import('@vendor/backend/mock')).mockBackend }))
import { startNightIfNew } from './startNight'

// Tests step the night by hand; in the browser the demo director runs it (LocalHost joins the election).
const step = async (secs: number) => { await mockBackend.feedTick('t', secs); await mockBackend.hostTick('t') }

describe('Local mode night (vendored mock)', () => {
  it('a new night starts by itself, runs at 10x to its end, and Ursus Beer Station gets a real queue', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('t')
    await startNightIfNew()
    expect(getState().sim.running).toBe(true)
    await mockBackend.setSpeed(10)
    let maxWait = 0
    for (let i = 0; i < 2000 && getState().sim.clock < SCENARIO.start_clock + RUN_MIN; i++) {
      await step(1)
      maxWait = Math.max(maxWait, getState().entities[entityIdOf('ursus-beer-station')].wait_min)
    }
    expect(getState().sim.clock).toBe(SCENARIO.start_clock + RUN_MIN)
    expect(maxWait).toBeGreaterThan(10)
  }, 60_000) // the whole night: slow when the full suite runs in parallel

  it('leaves a night the presenter paused alone', async () => {
    await mockBackend.resetState()
    await mockBackend.takeOverHost('t')
    await startNightIfNew()
    await mockBackend.setRunning(false)
    await step(1)
    await startNightIfNew() // the clock moved: not new any more
    expect(getState().sim.running).toBe(false)
  })
})

// The festival clock as the phone should show it, from snapshots of the sim
// (pure: the hook records samples, this decides what they mean).
import { SIM_MIN_PER_SEC } from '@vendor/engine/engine'
const STALL_MS = 10_000
const STALE_MS = 12_000

export interface ClockSample {
  clock: number
  running: boolean
  speed: 1 | 10
  /** Presenter pace, a share of 1x (Local's demo night); missing in Live, which runs at 1x. */
  pace?: number
  /** Hold: the festival clock is frozen. */
  held?: boolean
  at: number // ms, when the sample was seen
}

export interface ClockView {
  clock: number
  status: 'running' | 'paused' | 'stalled' | 'estimated'
}

export function festivalClock(samples: ClockSample[], now: number): ClockView {
  if (samples.length === 0) return { clock: 0, status: 'estimated' }
  const last = samples[samples.length - 1]
  if (!last.running || last.held) return { clock: last.clock, status: 'paused' }
  const age = Math.max(0, now - last.at)
  const ahead = (age / 1000) * SIM_MIN_PER_SEC * last.speed * (last.pace ?? 1)
  if (age > STALE_MS) return { clock: last.clock + ahead, status: 'estimated' }
  // Running, but has the clock moved? Look at the run of samples with the same clock.
  let i = samples.length - 1
  while (i > 0 && samples[i - 1].running && samples[i - 1].clock === last.clock) i--
  if (last.at - samples[i].at >= STALL_MS) return { clock: last.clock, status: 'stalled' }
  return { clock: last.clock + ahead, status: 'running' }
}

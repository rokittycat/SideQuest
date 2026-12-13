import { useEffect, useRef, useState } from 'react'
import { getVirtualBand } from '@vendor/lib/band'
import type { LiveState } from '@vendor/lib/types'
import { getLiveState } from '@vendor/backend/supabase'
import { backend, mode, useOnline } from './mode'
import { festivalClock, type ClockSample, type ClockView } from './clock'

const KEEP_MS = 30_000
// Before Live's first snapshot arrives, the vendored backend holds a placeholder state.
const BOOT_STATE = mode === 'live' ? getLiveState() : null

export function useLive(): { state: LiveState; loaded: boolean; band: string; clock: ClockView } {
  const state = backend.useLiveState()
  const online = useOnline()
  const [band] = useState(getVirtualBand)
  const samples = useRef<ClockSample[]>([])
  const [now, setNow] = useState(() => Date.now())

  const loaded = state !== BOOT_STATE
  const record = (at: number) => {
    if (!loaded) return
    const { clock, running, speed, pace, held } = state.sim
    const list = samples.current
    list.push({ clock, running, speed, pace, held, at })
    while (list.length > 2 && at - list[0].at > KEEP_MS) list.shift()
  }

  // A new snapshot is a sample.
  useEffect(() => record(Date.now()), [state, state.sim.clock, state.sim.running, state.sim.speed, state.sim.pace, state.sim.held]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tick the display; while we can reach the backend, an unchanged snapshot is also a sample
  // (that is how a stalled sim host shows up). Offline, the clock is estimated.
  // It ticks just after each whole second of the clock, like useNow on /led and /ops: a crowd quest ends on a whole
  // second, so the phone's countdown changes at the same moment as theirs and shows the same number.
  useEffect(() => {
    const id = setTimeout(() => {
      const t = Date.now()
      if (online) record(t)
      setNow(t)
    }, 1000 - (Date.now() % 1000) + 5)
    return () => clearTimeout(id)
  }) // re-created each render so it sees the latest state

  return { state, loaded, band, clock: festivalClock(samples.current, now) }
}

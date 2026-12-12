// In Local mode this tab is the whole demo backend: Alexa's in-browser mock, fed and hosted here.
// It ticks once a second (her /ops ticks twice), and not at all while the tab is hidden.
import { useEffect } from 'react'
import { uuid } from '@vendor/lib/band'
import { backend, mode } from './mode'
import { localTick, startNightIfNew } from './localTick'

const TAB_ID = uuid()
const TICK_MS = 1000

export function LocalHost() {
  useEffect(() => {
    if (mode !== 'local') return
    // No takeover: an open /admin or /ops keeps its role; this tab steps in only when a role has no fresh owner.
    void startNightIfNew()
    const id = setInterval(() => { if (!document.hidden) void localTick(TAB_ID, TICK_MS / 1000) }, TICK_MS)
    return () => clearInterval(id)
  }, [])
  return null
}

// In Local mode this tab is the sim host for Alexa's in-browser mock.
import { useEffect } from 'react'
import { uuid } from '@vendor/lib/band'
import { backend, mode } from './mode'

const TAB_ID = uuid()

export function LocalHost() {
  useEffect(() => {
    if (mode !== 'local') return
    void backend.takeOverHost(TAB_ID)
    const id = setInterval(() => void backend.hostTick(TAB_ID, backend.TICK_MS / 1000), backend.TICK_MS)
    return () => clearInterval(id)
  }, [])
  return null
}

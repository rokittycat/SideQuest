// Single seam between the screens and the backend. Today it is backed by the in-browser
// mock in src/mock/; swap these exports for Supabase RPC (tap) and Realtime subscriptions.
import { useSyncExternalStore } from 'react'
import { getState, resetState, subscribe } from '../mock/store'
import type { LiveState } from './types'

export { tap, respondToOffer, approveQuest, rejectQuest, endQuest, setEmergency } from '../mock/tapRules'
export { hostTick, takeOverHost, setSpeed, setRunning, TICK_MS, HOST_STALE_MS } from '../mock/simulation'
export { resetState }

export function useLiveState(): LiveState {
  return useSyncExternalStore(subscribe, getState, getState)
}

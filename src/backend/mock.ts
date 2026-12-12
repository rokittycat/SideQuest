// In-browser backend (localStorage + BroadcastChannel). Used when Supabase is not configured.
import { useSyncExternalStore } from 'react'
import {
  HOST_STALE_MS,
  TICK_MS,
  hostTick as mockHostTick,
  setRunning as mockSetRunning,
  setSpeed as mockSetSpeed,
  takeOverHost as mockTakeOver,
} from '../mock/simulation'
import { getState, resetState as mockReset, subscribe } from '../mock/store'
import * as rules from '../mock/tapRules'
import type { Backend } from './types'

export const mockBackend: Backend = {
  mode: 'mock',
  needsPin: false,
  verifyPin: async () => true,
  useLiveState: () => useSyncExternalStore(subscribe, getState, getState),
  tap: async (event) => rules.tap(event),
  respondToOffer: async (id, accept) => rules.respondToOffer(id, accept),
  approveQuest: async (id) => rules.approveQuest(id),
  rejectQuest: async (id) => rules.rejectQuest(id),
  endQuest: async (id) => rules.endQuest(id),
  setEmergency: async (m) => rules.setEmergency(m),
  setSpeed: async (s) => mockSetSpeed(s),
  setRunning: async (r) => mockSetRunning(r),
  resetState: async () => mockReset(),
  hostTick: async (tab, secs) => mockHostTick(tab, secs),
  takeOverHost: async (tab) => mockTakeOver(tab),
  TICK_MS,
  HOST_STALE_MS,
}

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
import { getState, resetState as mockReset, setMode as mockSetMode, subscribe } from '../mock/store'
import * as rules from '../mock/tapRules'
import type { Backend } from './types'

export const mockBackend: Backend = {
  mode: 'mock',
  needsPasscode: false,
  verifyPasscode: async () => true,
  useLiveState: () => useSyncExternalStore(subscribe, getState, getState),
  tap: async (event) => rules.tap(event),
  questAccept: async (offer, band) => rules.questAccept(offer, band),
  questDecline: async (offer, band) => rules.questDecline(offer, band),
  opsApprove: async (id) => rules.opsApprove(id),
  opsCloseQuest: async (id, reason) => rules.opsCloseQuest(id, reason),
  setEmergency: async (m) => rules.setEmergency(m),
  setSpeed: async (s) => mockSetSpeed(s),
  setRunning: async (r) => mockSetRunning(r),
  resetState: async () => mockReset(),
  setMode: async (scenario, engine) => mockSetMode(scenario, engine),
  hostTick: async (tab, secs) => mockHostTick(tab, secs),
  takeOverHost: async (tab) => mockTakeOver(tab),
  TICK_MS,
  HOST_STALE_MS,
}

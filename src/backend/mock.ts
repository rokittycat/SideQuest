// In-browser backend (localStorage + BroadcastChannel). Used when Supabase is not configured.
import { useSyncExternalStore } from 'react'
import {
  HOST_STALE_MS,
  TICK_MS,
  hostTick as mockHostTick,
  feedTick as mockFeedTick,
  setRunning as mockSetRunning,
  setSpeed as mockSetSpeed,
  takeOverHost as mockTakeOver,
} from '../mock/simulation'
import { resetPartner } from '../mock/partner'
import { getState, resetState as mockReset, subscribe } from '../mock/store'
import * as rules from '../mock/tapRules'
import type { Backend } from './types'

export const mockBackend: Backend = {
  mode: 'mock',
  needsPasscode: false,
  hostsInBrowser: true,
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
  resetState: async () => {
    mockReset()
    resetPartner()
  },
  hostTick: async (tab) => mockHostTick(tab),
  feedTick: async (tab, secs) => mockFeedTick(tab, secs),
  takeOverHost: async (tab) => mockTakeOver(tab),
  TICK_MS,
  HOST_STALE_MS,
}

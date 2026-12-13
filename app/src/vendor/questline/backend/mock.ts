// In-browser backend (localStorage + BroadcastChannel). Used when Supabase is not configured.
// Every call runs on the demo director tab (src/mock/director.ts), the only tab that writes the state.
import { useSyncExternalStore } from 'react'
import { getRole, joinDirector, onRoleChange, routed } from '../mock/director'
import { freshNight, runNightWhenLeading, resetNightMemory, skipAhead, status } from '../mock/night'
import {
  HOST_STALE_MS,
  TICK_MS,
  hostTick as mockHostTick,
  feedTick as mockFeedTick,
  setHold as mockSetHold,
  setPace as mockSetPace,
  setRunning as mockSetRunning,
  setSpeed as mockSetSpeed,
  restartNight as mockRestartNight,
  markDriven as mockMarkDriven,
  takeOverHost as mockTakeOver,
} from '../mock/simulation'
import { resetPartner } from '../mock/partner'
import { getState, resetState as mockReset, subscribe } from '../mock/store'
import * as rules from '../mock/tapRules'
import type { Backend, DemoControls } from './types'

const calls = routed('game', {
  tap: async (event: Parameters<typeof rules.tap>[0]) => rules.tap(event),
  questAccept: async (offer: string, band: string) => rules.questAccept(offer, band),
  questDecline: async (offer: string, band: string) => rules.questDecline(offer, band),
  opsApprove: async (id: string) => {
    const r = rules.opsApprove(id)
    mockMarkDriven() // an approved quest is on screen: the night must not loop away from it
    return r
  },
  opsCloseQuest: async (id: string, reason?: string) => rules.opsCloseQuest(id, reason),
  setEmergency: async (m: string | null) => rules.setEmergency(m),
  setSpeed: async (s: 1 | 10) => mockSetSpeed(s),
  setRunning: async (r: boolean) => mockSetRunning(r),
  setPace: async (p: number) => mockSetPace(p),
  setHold: async (h: boolean) => mockSetHold(h),
  restartNight: async () => {
    mockRestartNight()
    resetNightMemory()
    mockMarkDriven()
  },
  resetState: async () => {
    mockReset()
    resetPartner()
    resetNightMemory()
  },
  status: async () => status(),
  skip: async (minutes?: number) => skipAhead(minutes),
  freshNight: async () => {
    freshNight()
    mockMarkDriven()
  },
})

const useRole = () => useSyncExternalStore(onRoleChange, getRole, getRole)

const demo: DemoControls = {
  join: () => {
    runNightWhenLeading()
    joinDirector()
  },
  useRole,
  setPace: calls.setPace,
  setHold: calls.setHold,
  restartNight: calls.restartNight,
  skip: calls.skip,
  reset: calls.freshNight,
  status: calls.status,
}

export const mockBackend: Backend = {
  mode: 'mock',
  needsPasscode: false,
  hostsInBrowser: true,
  verifyPasscode: async () => true,
  useLiveState: () => useSyncExternalStore(subscribe, getState, getState),
  tap: calls.tap,
  questAccept: calls.questAccept,
  questDecline: calls.questDecline,
  opsApprove: calls.opsApprove,
  opsCloseQuest: calls.opsCloseQuest,
  setEmergency: calls.setEmergency,
  setSpeed: calls.setSpeed,
  setRunning: calls.setRunning,
  resetState: calls.resetState,
  // Tests and a tab without the election step the night by hand; the director runs these itself.
  hostTick: async (tab) => mockHostTick(tab),
  feedTick: async (tab, secs) => mockFeedTick(tab, secs),
  takeOverHost: async (tab) => mockTakeOver(tab),
  demo,
  TICK_MS,
  HOST_STALE_MS,
}

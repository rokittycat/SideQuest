// Single seam between the screens and the backend: Supabase when VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY are set (and VITE_USE_MOCK is not "1"), otherwise the in-browser mock.
import { mockBackend } from '../backend/mock'
import { supabaseBackend } from '../backend/supabase'
import { supabaseConfigured } from './supabase'

const backend = supabaseConfigured ? supabaseBackend : mockBackend

export const backendMode = backend.mode
export const needsPasscode = backend.needsPasscode
export const hostsInBrowser = backend.hostsInBrowser
/** Mock only: the demo director (one tab runs the night). Undefined with Supabase. */
export const demo = backend.demo
export const {
  verifyPasscode,
  useLiveState,
  tap,
  questAccept,
  questDecline,
  opsApprove,
  opsCloseQuest,
  setEmergency,
  setSpeed,
  setRunning,
  resetState,
  hostTick,
  feedTick,
  takeOverHost,
  TICK_MS,
  HOST_STALE_MS,
} = backend

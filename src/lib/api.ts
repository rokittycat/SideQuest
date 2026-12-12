// Single seam between the screens and the backend: Supabase when VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY are set (and VITE_USE_MOCK is not "1"), otherwise the in-browser mock.
import { mockBackend } from '../backend/mock'
import { supabaseBackend } from '../backend/supabase'
import { supabaseConfigured } from './supabase'

const backend = supabaseConfigured ? supabaseBackend : mockBackend

export const backendMode = backend.mode
export const needsPin = backend.needsPin
export const {
  verifyPin,
  useLiveState,
  tap,
  respondToOffer,
  approveQuest,
  rejectQuest,
  endQuest,
  setEmergency,
  setSpeed,
  setRunning,
  resetState,
  hostTick,
  takeOverHost,
  TICK_MS,
  HOST_STALE_MS,
} = backend

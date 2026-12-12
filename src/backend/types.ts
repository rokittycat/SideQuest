import type { LiveState, QuestOffer, TapEvent, TapReply } from '../lib/types'

// Everything the screens need from a backend. Implemented by the in-browser mock
// (src/backend/mock.ts) and by Supabase (src/backend/supabase.ts).
export interface Backend {
  mode: 'mock' | 'supabase'
  /** Ops actions need the ops PIN (Supabase only). */
  needsPin: boolean
  verifyPin(pin: string): Promise<boolean>
  useLiveState(): LiveState
  tap(event: TapEvent): Promise<TapReply>
  respondToOffer(offer_id: string, accept: boolean): Promise<QuestOffer | null>
  approveQuest(id: string): Promise<void>
  rejectQuest(id: string): Promise<void>
  endQuest(id: string): Promise<void>
  setEmergency(message: string | null): Promise<void>
  setSpeed(speed: 1 | 10): Promise<void>
  setRunning(running: boolean): Promise<void>
  resetState(): Promise<void>
  /** Called by the /ops tab on every tick. Only the sim host actually advances the simulation. */
  hostTick(tab_id: string, realSeconds: number): Promise<void>
  takeOverHost(tab_id: string): Promise<void>
  TICK_MS: number
  HOST_STALE_MS: number
}

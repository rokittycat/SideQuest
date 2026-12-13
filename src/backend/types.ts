import type { LiveState, OfferReply, OpsApproveReply, TapEvent, TapReply } from '../lib/types'

// Everything the screens need from a backend. Implemented by the in-browser mock
// (src/backend/mock.ts) and by Supabase (src/backend/supabase.ts). Names follow
// docs/tap-contract.md section 5.
export interface Backend {
  mode: 'mock' | 'supabase'
  /** Ops calls need the ops passcode (Supabase only). */
  needsPasscode: boolean
  /** True when an /ops tab is the sim host; false when the server is (api/host.js). */
  hostsInBrowser: boolean
  verifyPasscode(passcode: string): Promise<boolean>
  useLiveState(): LiveState
  /** Throws on a network error; a rejected tap comes back as { result: 'rejected' }. */
  tap(event: TapEvent): Promise<TapReply>
  questAccept(offer_id: string, band_id: string): Promise<OfferReply>
  questDecline(offer_id: string, band_id: string): Promise<OfferReply>
  opsApprove(quest_id: string): Promise<OpsApproveReply>
  opsCloseQuest(quest_id: string, reason?: string): Promise<void>
  setEmergency(message: string | null): Promise<void>
  setSpeed(speed: 1 | 10): Promise<void>
  setRunning(running: boolean): Promise<void>
  resetState(): Promise<void>
  /** Called by the /ops tab on every tick. Only the sim host works out the crowd and decides quests. */
  hostTick(tab_id: string): Promise<void>
  /** Called by the /admin tab: advances the simulation and sends its taps. False if another tab is sending. */
  feedTick(tab_id: string, realSeconds: number): Promise<boolean>
  takeOverHost(tab_id: string): Promise<void>
  /** Mock only: one tab (the demo director) runs the night and every other tab sends it commands. */
  demo?: DemoControls
  TICK_MS: number
  HOST_STALE_MS: number
}

/** The in-browser demo night (src/mock/director.ts, src/mock/night.ts). */
export interface DemoControls {
  /** Joins the election once per tab. The tab that leads runs the night: feed, host, partner tick and loop. */
  join(): void
  /** React hook: 'leader' runs the night here; 'follower' sends commands to the tab that does. */
  useRole(): 'solo' | 'pending' | 'leader' | 'follower'
  /** Presenter pace: a share of 1x, above 0 and at most 1 (0.5 by default). */
  setPace(pace: number): Promise<void>
  /** Freezes the festival clock and the scripted crowd; taps, approvals and offers keep working. */
  setHold(held: boolean): Promise<void>
  /** Skips ahead: `minutes` festival minutes, or (none) to the engine's next crowd quest. */
  skip(minutes?: number): Promise<void>
  /** Wipes everything (profiles and campaigns too) and starts a clean night that runs. */
  reset(): Promise<void>
  /** Back to the start of the night, keeping profiles, consent and earned rewards. */
  restartNight(): Promise<void>
  status(): Promise<{ clock: number; start_clock: number; end_clock: number; running: boolean; held: boolean; pace: number; speed: 1 | 10; night: number; director: string; skipping: boolean }>
}

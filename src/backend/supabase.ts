// Supabase backend. Reads go through one RPC (live_snapshot); writes go through the SQL functions
// in supabase/migrations/0002_functions.sql, so every safety rule is enforced in the database.
//   /ops, /led  subscribe to Realtime and re-read the snapshot when something changes
//   /tap        polls the snapshot (phones do not open Realtime, to stay inside the connection budget)
//   /ops        also runs the simulation (the "sim host") and publishes one batched update per second
import { useSyncExternalStore } from 'react'
import { SIM_MIN_PER_SEC, advance, propose, type CarryRef } from '../engine/engine'
import { BAND_KEY } from '../lib/band'
import { getSupabase } from '../lib/supabase'
import type { HistoryPoint, LiveState, Quest, QuestOffer, TapReply } from '../lib/types'
import { initialState } from '../mock/store'
import type { Backend } from './types'

const PIN_KEY = 'questline:ops-pin'
const TICK_MS = 1000 // at most one batched zone update per second keeps Realtime well under its message limit
const HOST_STALE_MS = 5000

let state: LiveState = initialState()
let loaded = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const pin = () => sessionStorage.getItem(PIN_KEY) ?? ''

// ---------------------------------------------------------------- reading

// Server timestamps are shifted by the clock difference so countdowns are right on every device.
type Shift = (ms: number | null) => number | null
const shiftBy = (serverNow: number): Shift => {
  const offset = Date.now() - serverNow
  return (ms) => (ms === null || ms === undefined ? null : ms + offset)
}
const shiftQuest = (q: Quest, sh: Shift): Quest => ({
  ...q,
  created_at: sh(q.created_at) as number,
  approve_by: sh(q.approve_by),
  expires_at: sh(q.expires_at),
})
const shiftOffer = (o: QuestOffer, sh: Shift): QuestOffer => ({
  ...o,
  offered_at: sh(o.offered_at) as number,
  expires_at: sh(o.expires_at) as number,
})

function fromSnapshot(s: any): LiveState {
  const sh = shiftBy(s.server_now)
  return {
    sim: s.sim,
    host: s.host ? { tab_id: s.host.tab_id, heartbeat: Date.now() - s.host.age_ms } : null,
    zones: s.zones,
    quests: s.quests.map((q: Quest) => shiftQuest(q, sh)),
    offers: s.offers.map((o: QuestOffer) => shiftOffer(o, sh)),
    bands: Object.fromEntries(
      Object.entries(s.bands).map(([id, b]: [string, any]) => [id, { ...b, last_offer_at: sh(b.last_offer_at) }]),
    ),
    alerts: s.alerts.map((a: any) => ({ ...a, ts: sh(a.ts) })),
    audience: s.audience.map((a: any) => ({ ...a, ts: sh(a.ts) })),
    history: s.history,
    impact: s.impact,
    emergency: s.emergency,
    seen_events: [],
  }
}

let inflight: Promise<void> | null = null
let queued = false

function refresh(): Promise<void> {
  if (inflight) {
    queued = true
    return inflight
  }
  inflight = (async () => {
    try {
      const { data, error } = await getSupabase().rpc('live_snapshot', {
        p_band_id: localStorage.getItem(BAND_KEY),
      })
      if (!error && data) {
        state = fromSnapshot(data)
        loaded = true
        notify()
      }
    } catch {
      // offline: keep showing the last snapshot
    } finally {
      inflight = null
      if (queued) {
        queued = false
        void refresh()
      }
    }
  })()
  return inflight
}

export const getLiveState = () => state

let started = false
function start() {
  if (started) return
  started = true
  void refresh()
  const live = location.pathname.startsWith('/ops') || location.pathname.startsWith('/led')
  setInterval(() => {
    if (live || !document.hidden) void refresh()
  }, live ? 2000 : 4000)
  if (live) {
    let timer: ReturnType<typeof setTimeout> | undefined
    const soon = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refresh(), 200)
    }
    const channel = getSupabase().channel('questline-live')
    for (const table of ['zone_state', 'quests', 'alerts', 'sim_state']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe()
  }
}

function subscribe(l: () => void) {
  start()
  listeners.add(l)
  return () => listeners.delete(l)
}

// ---------------------------------------------------------------- writing

async function rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

const ops = async (fn: string, args: Record<string, unknown> = {}) => {
  await rpc(fn, { p_pin: pin(), ...args })
  await refresh()
}

function shiftReply(r: any): TapReply {
  const sh = shiftBy(r.server_now)
  if (r.kind === 'quest') return { ...r, quest: shiftQuest(r.quest, sh), offer: shiftOffer(r.offer, sh) }
  if (r.kind === 'complete') return { ...r, quest: shiftQuest(r.quest, sh) }
  return r
}

// ---------------------------------------------------------------- sim host

let hostToken: string | null = null
const carry: CarryRef = { v: 0 }
let localClock = 0
let localImpact = { people_moved: 0, queue_min_saved: 0 }
let localHistory: HistoryPoint[] = []
let ticking = false

function adoptServerState() {
  localClock = state.sim.clock
  localImpact = { ...state.impact }
  localHistory = [...state.history]
  carry.v = 0
}

async function hostTick(tab_id: string, realSeconds: number) {
  if (ticking) return
  ticking = true
  try {
    if (!loaded) await refresh()
    if (!loaded) return
    if (!hostToken) {
      hostToken = await rpc<string | null>('claim_sim_host', { p_pin: pin(), p_tab_id: tab_id, p_force: false })
      if (!hostToken) return // another tab is the live host: stay read-only
      adoptServerState()
    }
    // The database was reset: start again from its clock.
    if (state.sim.clock < localClock - 1) adoptServerState()

    const payload: Record<string, unknown> = {}
    if (state.sim.running) {
      const draft: LiveState = structuredClone(state)
      draft.sim.clock = localClock
      draft.impact = { ...localImpact }
      draft.history = [...localHistory]
      const before = new Map(draft.quests.map((q) => [q.id, { sent: q.sent, completed: q.completed }]))

      advance(draft, realSeconds * SIM_MIN_PER_SEC * state.sim.speed, carry)

      localClock = draft.sim.clock
      localImpact = { ...draft.impact }
      const lastBefore = localHistory[localHistory.length - 1]
      const lastAfter = draft.history[draft.history.length - 1]
      localHistory = draft.history
      const { proposals, alerts } = propose(draft, Date.now())

      Object.assign(payload, {
        clock: draft.sim.clock,
        impact: draft.impact,
        zones: Object.values(draft.zones).map((z) => ({
          zone_id: z.zone_id,
          wait_min: z.wait_min,
          forecast_min: z.forecast_min,
          fill: z.fill,
          flag: z.flag,
          confidence: z.confidence,
        })),
        history: lastAfter && lastAfter.clock !== lastBefore?.clock ? lastAfter : null,
        quest_progress: draft.quests
          .map((q) => ({
            id: q.id,
            sim_sent_delta: q.sent - (before.get(q.id)?.sent ?? q.sent),
            sim_completed_delta: q.completed - (before.get(q.id)?.completed ?? q.completed),
          }))
          .filter((p) => p.sim_sent_delta > 0 || p.sim_completed_delta > 0),
        proposals,
        alerts: alerts.map((text) => ({ level: 'warn', text })),
      })
    }
    const res = await rpc<{ ok: boolean }>('sim_publish', { p_token: hostToken, p_payload: payload })
    if (!res.ok) hostToken = null
    await refresh()
  } catch {
    // network blip: try again on the next tick
  } finally {
    ticking = false
  }
}

async function takeOverHost(tab_id: string) {
  hostToken = await rpc<string | null>('claim_sim_host', { p_pin: pin(), p_tab_id: tab_id, p_force: true })
  if (hostToken) adoptServerState()
  await refresh()
}

// ---------------------------------------------------------------- backend

export const supabaseBackend: Backend = {
  mode: 'supabase',
  needsPin: true,
  async verifyPin(p) {
    const ok = await rpc<boolean>('ops_verify', { p_pin: p })
    if (ok) sessionStorage.setItem(PIN_KEY, p)
    return ok
  },
  useLiveState: () => useSyncExternalStore(subscribe, () => state, () => state),
  async tap(event) {
    const r = await rpc('tap', {
      p_event_id: event.event_id,
      p_band_id: event.band_id,
      p_zone_id: event.zone_id,
      p_type: event.type,
      p_source: event.source,
    })
    void refresh()
    return shiftReply(r)
  },
  async respondToOffer(offer_id, accept) {
    const r = await rpc('respond_to_offer', { p_offer_id: offer_id, p_accept: accept })
    void refresh()
    return r ? shiftOffer(r, shiftBy(r.server_now)) : null
  },
  approveQuest: (id) => ops('approve_quest', { p_quest_id: id }),
  rejectQuest: (id) => ops('reject_quest', { p_quest_id: id }),
  endQuest: (id) => ops('end_quest', { p_quest_id: id }),
  setEmergency: (message) => ops('set_emergency', { p_message: message }),
  setSpeed: (speed) => ops('set_speed', { p_speed: speed }),
  setRunning: (running) => ops('set_running', { p_running: running }),
  resetState: () => ops('reset_scenario'),
  hostTick,
  takeOverHost,
  TICK_MS,
  HOST_STALE_MS,
}

// Supabase backend. Reads go through one RPC (public_snapshot, or ops_snapshot on /ops); writes go
// through the SQL functions in supabase/migrations/0002_functions.sql, which implement
// docs/tap-contract.md, so every safety rule is enforced in the database.
//   /ops, /led  subscribe to Realtime (entity_state, quests) and re-read the snapshot on change
//   /tap        polls the snapshot (phones do not open Realtime, to stay inside the connection budget)
//   /ops        also runs the simulation (the "sim host") and writes one batched update per second
import { useSyncExternalStore } from 'react'
import { RUN_MIN, SIM_MIN_PER_SEC, advance, type CarryRef } from '../engine/engine'
import { decide } from '../engine/pick'
import { SCENARIO } from '../lib/entities'
import { fromTaps, toTaps, type TapCounts, type Trend } from '../engine/crowd'
import { BAND_KEY } from '../lib/band'
import { getPasscode, savePasscode } from '../lib/passcode'
import { getSupabase } from '../lib/supabase'
import { withAllEntities } from '../lib/entityStates'
import type { HistoryPoint, LiveState, OfferReply, OpsApproveReply, Quest, QuestOffer, TapReply } from '../lib/types'
import { initialState } from '../mock/store'
import { supabasePartner } from './partnerSupabase'
import type { Backend } from './types'

const TICK_MS = 1000 // at most one batched entity update per second keeps Realtime well under its message limit
const HOST_STALE_MS = 5000

let state: LiveState = initialState()
let loaded = false
let serverOffset = 0 // local clock minus server clock, so countdowns are right on every device
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

const passcode = getPasscode
const onOpsRoute = () => typeof location !== 'undefined' && location.pathname.startsWith('/ops')

// ---------------------------------------------------------------- reading

type Ms = number | null
const shift = (ms: Ms | undefined): Ms => (ms === null || ms === undefined ? null : ms + serverOffset)
export const fromIso = (iso: string): number => Date.parse(iso) + serverOffset

const shiftQuest = (q: Quest): Quest => ({
  ...q,
  expires_at: shift(q.expires_at) as number,
  created_at: shift(q.created_at) as number,
  closed_at: shift(q.closed_at),
})
const shiftOffer = (o: QuestOffer): QuestOffer => ({
  ...o,
  shown_at: shift(o.shown_at) as number,
  accepted_at: shift(o.accepted_at),
  completed_at: shift(o.completed_at),
  deadline_at: shift(o.deadline_at),
  expires_at: shift(o.expires_at) as number,
})

/* The snapshot is JSON from the database; its shape is defined in 0002_functions.sql. */
function fromSnapshot(s: any): LiveState {
  serverOffset = Date.now() - s.server_now
  return {
    sim: s.sim,
    host: s.host ? { tab_id: s.host.tab_id, heartbeat: Date.now() - s.host.age_ms } : null,
    ...withAllEntities(s.entities),
    quests: s.quests.map(shiftQuest),
    offers: s.offers.map(shiftOffer),
    bands: Object.fromEntries(
      Object.entries(s.bands).map(([id, b]: [string, any]) => [id, { ...b, last_interrupt_at: shift(b.last_interrupt_at) }]),
    ),
    alerts: (s.alerts ?? []).map((a: any) => ({ ...a, ts: shift(a.ts) })),
    audience: (s.audience ?? []).map((a: any) => ({ ...a, ts: shift(a.ts) })),
    history: s.history ?? [],
    impact: s.impact ?? { people_moved: 0, queue_min_saved: 0 },
    emergency: s.emergency,
    tap_log: [],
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
      const band = localStorage.getItem(BAND_KEY)
      const ops = onOpsRoute() && passcode()
      const { data, error } = ops
        ? await getSupabase().rpc('ops_snapshot', { p_passcode: passcode(), p_band_id: band })
        : await getSupabase().rpc('public_snapshot', { p_band_id: band })
      if (!error && data) {
        const next = fromSnapshot(data)
        // Ops-only parts are missing from the public snapshot: keep the last ones.
        if (!ops) Object.assign(next, { host: state.host, alerts: state.alerts, history: state.history, impact: state.impact })
        state = next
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
  const live = onOpsRoute() || location.pathname.startsWith('/led')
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
    for (const table of ['entity_state', 'quests']) {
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
  const out = await rpc(fn, { p_passcode: passcode(), ...args })
  await refresh()
  return out
}

function convertTapReply(r: any): TapReply {
  if (r.result === 'quest') return { ...r, quest: { ...r.quest, expires_at: fromIso(r.quest.expires_at) } }
  return r
}

function convertOfferReply(r: any): OfferReply {
  if (r.result === 'accepted') return { ...r, deadline_at: fromIso(r.deadline_at) }
  return r
}

// ---------------------------------------------------------------- sim host

let isHost = false
const trend: Trend = {}
let ticking = false

// /ops: the simulation host. It works the crowd out from the taps and decides quests.
async function hostTick(tab_id: string) {
  if (ticking) return
  ticking = true
  try {
    if (!loaded) await refresh()
    if (!loaded) return
    if (!isHost) {
      isHost = await rpc<boolean>('ops_claim_host', { p_passcode: passcode(), p_tab_id: tab_id, p_force: false })
      if (!isHost) return // another tab is the live host: stay read-only
    }

    const payload: Record<string, unknown> = {}
    const taps = state.sim.running ? await rpc<TapCounts>('sim_counts', { p_passcode: passcode() }) : {}
    // no taps yet (the simulation was never started): leave the numbers as they are
    if (Object.keys(taps).length) {
      const draft: LiveState = structuredClone(state)
      fromTaps(draft, taps, trend)
      const { proposals, alerts, close } = decide(draft, Date.now())
      // closed first, so the server accepts a replacement quest
      for (const c of close) await rpc('ops_close_quest', { p_passcode: passcode(), p_quest_id: c.quest_id, p_reason: c.reason })

      Object.assign(payload, {
        entities: Object.values(draft.entities).map((z) => ({
          entity_id: z.entity_id,
          occupancy: z.occupancy,
          queue_len: z.queue_len,
          wait_min: z.wait_min,
          forecast_wait_10: z.forecast_wait_10,
          flag: z.flag,
          confidence: z.confidence,
        })),
        proposals,
        alerts: alerts.map((text) => ({ level: 'warn', text })),
      })
    }
    const res = await rpc<{ ok: boolean }>('sim_write_state', {
      p_passcode: passcode(),
      p_tab_id: tab_id,
      p_payload: payload,
    })
    if (!res.ok) isHost = false
    // Partner offers. Not awaited, so the game keeps ticking if migration 0005 is not applied yet.
    else void supabasePartner.tick(tab_id).catch(() => {})
    await refresh()
  } catch {
    // network blip: try again on the next tick
  } finally {
    ticking = false
  }
}

// ---------------------------------------------------------------- simulation (/admin)

const carry: CarryRef = { v: 0 }
let local: { epoch: number; clock: number; impact: LiveState['impact']; history: HistoryPoint[] } | null = null
let feeding = false
let fed = true

async function feedTick(tab_id: string, realSeconds: number) {
  if (feeding) return fed
  feeding = true
  try {
    await refresh()
    if (!loaded) return fed
    // first tick, or the live data was reset: start from the database
    if (!local || (state.sim.epoch ?? 0) !== local.epoch) {
      local = { epoch: state.sim.epoch ?? 0, clock: state.sim.clock, impact: { ...state.impact }, history: [...state.history] }
      carry.v = 0
    }
    const payload: Record<string, unknown> = {}
    if (state.sim.running) {
      const draft: LiveState = structuredClone(state)
      draft.sim.clock = local.clock
      draft.impact = { ...local.impact }
      draft.history = [...local.history]
      const before = new Map(draft.quests.map((q) => [q.quest_id, { accepts: q.accepts, completed: q.completed }]))
      const last = local.history[local.history.length - 1]

      const left = Math.max(0, SCENARIO.start_clock + RUN_MIN - local.clock)
      advance(draft, Math.min(left, realSeconds * SIM_MIN_PER_SEC * state.sim.speed), carry)

      local = { ...local, clock: draft.sim.clock, impact: { ...draft.impact }, history: draft.history }
      const next = draft.history[draft.history.length - 1]
      Object.assign(payload, {
        clock: draft.sim.clock,
        impact: draft.impact,
        taps: toTaps(draft),
        history: next && next.clock !== last?.clock ? next : null,
        quest_progress: draft.quests
          .map((q) => ({
            quest_id: q.quest_id,
            sim_accepts_delta: q.accepts - (before.get(q.quest_id)?.accepts ?? q.accepts),
            sim_completed_delta: q.completed - (before.get(q.quest_id)?.completed ?? q.completed),
          }))
          .filter((p) => p.sim_accepts_delta > 0 || p.sim_completed_delta > 0),
      })
    }
    const res = await rpc<{ ok: boolean }>('sim_feed', { p_passcode: passcode(), p_tab_id: tab_id, p_payload: payload })
    fed = res.ok
    if (!fed) local = null
  } catch {
    // network blip: try again on the next tick
  } finally {
    feeding = false
  }
  return fed
}

async function takeOverHost(tab_id: string) {
  isHost = await rpc<boolean>('ops_claim_host', { p_passcode: passcode(), p_tab_id: tab_id, p_force: true })
  await refresh()
}

// ---------------------------------------------------------------- backend

export const supabaseBackend: Backend = {
  mode: 'supabase',
  needsPasscode: true,
  async verifyPasscode(p) {
    const ok = await rpc<boolean>('ops_verify', { p_passcode: p })
    if (ok) savePasscode(p)
    return ok
  },
  useLiveState: () => useSyncExternalStore(subscribe, () => state, () => state),
  async tap(event) {
    const r = await rpc('tap', {
      p_event_id: event.event_id,
      p_band_id: event.band_id,
      p_entity_id: event.entity_id,
      p_type: event.type,
      p_ts: new Date(event.ts).toISOString(),
      p_source: event.source,
    })
    void refresh()
    return convertTapReply(r)
  },
  async questAccept(offer_id, band_id) {
    const r = await rpc('quest_accept', { p_offer_id: offer_id, p_band_id: band_id })
    void refresh()
    return convertOfferReply(r)
  },
  async questDecline(offer_id, band_id) {
    const r = await rpc('quest_decline', { p_offer_id: offer_id, p_band_id: band_id })
    void refresh()
    return convertOfferReply(r)
  },
  opsApprove: (id) => ops('ops_approve', { p_quest_id: id }) as Promise<OpsApproveReply>,
  async opsCloseQuest(id, reason) {
    await ops('ops_close_quest', { p_quest_id: id, p_reason: reason ?? 'ended by ops' })
  },
  async setEmergency(message) {
    await ops('ops_set_emergency', { p_message: message })
  },
  async setSpeed(speed) {
    await ops('ops_set_speed', { p_speed: speed })
  },
  async setRunning(running) {
    await ops('ops_set_running', { p_running: running })
  },
  async resetState() {
    await ops('ops_reset')
  },
  hostTick,
  feedTick,
  takeOverHost,
  TICK_MS,
  HOST_STALE_MS,
}

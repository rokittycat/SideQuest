// In-browser stand-in for Supabase tables + Realtime.
// State lives in localStorage and changes are broadcast to every open tab
// (/tap, /ops, /led) on the same machine. Use Supabase for multi-device.
import { DEFAULT_ENGINE, DEFAULT_SCENARIO, SCENARIOS } from '../engine/scenarios'
import type { EngineKey, LiveState, ScenarioKey, ZoneState } from '../lib/types'
import { SCENARIO, ZONES } from '../lib/zones'

const KEY = 'questline:state:v4'
const CHANNEL = 'questline'

export function initialState(scenario: ScenarioKey = DEFAULT_SCENARIO, engine: EngineKey = DEFAULT_ENGINE): LiveState {
  const sc = SCENARIOS[scenario]
  const zones: Record<string, ZoneState> = {}
  for (const z of ZONES) {
    const bar = z.kind === 'bar'
    const fill = z.id === SCENARIO.headliner_zone ? 0.92 : z.id === SCENARIO.quiet_zone ? 0.22 : 0.45
    zones[z.id] = {
      zone_id: z.id,
      occupancy: Math.round(fill * z.capacity),
      queue_len: bar ? Math.round(4 * (z.service_rate ?? 0)) : 0,
      wait_min: bar ? 4 : 1,
      forecast_wait_10: bar ? 5 : 1,
      flag: 'none',
      confidence: 0,
      audience_taps: 0,
      fill,
    }
  }
  return {
    sim: { clock: sc.start_clock, speed: 1, running: true, agents: sc.agents, epoch: 0, scenario, engine },
    host: null,
    zones,
    quests: [],
    offers: [],
    bands: {},
    alerts: [],
    audience: [],
    history: [],
    impact: { people_moved: 0, queue_min_saved: 0 },
    emergency: null,
    tap_log: [],
  }
}

let cache: LiveState | null = null
const listeners = new Set<() => void>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null

function load(): LiveState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw) as LiveState
  } catch {
    // corrupted state: fall through to a fresh one
  }
  return initialState()
}

function notify() {
  for (const l of listeners) l()
}

function refresh() {
  cache = load()
  notify()
}

channel?.addEventListener('message', refresh)
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) refresh()
  })
}

export function getState(): LiveState {
  if (!cache) cache = load()
  return cache
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Read-modify-write against the latest persisted state, then fan out to other tabs.
export function update<T>(fn: (draft: LiveState) => T): T {
  const draft = load()
  const result = fn(draft)
  localStorage.setItem(KEY, JSON.stringify(draft))
  cache = draft
  notify()
  channel?.postMessage('changed')
  return result
}

function restart(d: LiveState, scenario: ScenarioKey, engine: EngineKey) {
  const fresh = initialState(scenario, SCENARIOS[scenario].engines.includes(engine) ? engine : 'v2')
  fresh.host = d.host
  fresh.sim.epoch = (d.sim.epoch ?? 0) + 1
  Object.assign(d, fresh)
}

export function resetState() {
  update((d) => restart(d, d.sim.scenario ?? DEFAULT_SCENARIO, d.sim.engine ?? DEFAULT_ENGINE))
}

/** Switches the demo night and engine, and starts it from the beginning. */
export function setMode(scenario: ScenarioKey, engine: EngineKey) {
  update((d) => restart(d, scenario, engine))
}

import { uuid } from '../lib/band'

export function uid(): string {
  return uuid()
}

// In-browser stand-in for Supabase tables + Realtime.
// State lives in localStorage and changes are broadcast to every open tab
// (/tap, /ops, /led) on the same machine. Use Supabase for multi-device.
import type { LiveState, EntityState } from '../lib/types'
import { withAllEntities } from '../lib/entityStates'
import { SCENARIO, ENTITIES } from '../lib/entities'
import { isWriter } from './director'

const KEY = 'questline:state:v6'
export const STATE_KEY = KEY
const CHANNEL = 'questline'

export const START_CLOCK = SCENARIO.start_clock

export function initialState(): LiveState {
  const entities: Record<string, EntityState> = {}
  for (const z of ENTITIES) {
    const bar = z.kind === 'bar'
    const fill = z.id === SCENARIO.headliner_entity ? 0.92 : z.id === SCENARIO.quiet_entity ? 0.22 : (z.idle_fill ?? 0.45)
    entities[z.id] = {
      entity_id: z.id,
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
    sim: { clock: START_CLOCK, speed: 1, running: false, agents: 0, pace: 0.5, night: 1 },
    host: null,
    entities,
    quests: [],
    offers: [],
    bands: {},
    alerts: [],
    audience: [],
    history: [],
    impact: { people_moved: 0, queue_min_saved: 0 },
    emergency: null,
    tap_log: [],
    feed: null,
  }
}

let cache: LiveState | null = null
const listeners = new Set<() => void>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null

function load(): LiveState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = JSON.parse(raw) as LiveState
      return { ...saved, entities: withAllEntities(saved.entities).entities }
    }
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
// Only the demo director writes (./director.ts); a write from any other tab would be lost.
export function update<T>(fn: (draft: LiveState) => T): T {
  if (!isWriter()) console.warn('questline: a follower tab wrote the shared state; route it through the demo director')
  const draft = load()
  const result = fn(draft)
  localStorage.setItem(KEY, JSON.stringify(draft))
  cache = draft
  notify()
  channel?.postMessage('changed')
  return result
}

export function resetState() {
  update((d) => {
    const fresh = initialState()
    fresh.host = d.host
    Object.assign(d, fresh)
  })
}

import { uuid } from '../lib/band'

export function uid(): string {
  return uuid()
}

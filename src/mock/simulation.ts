// In-browser stand-in for the Supabase sim host (see src/backend/supabase.ts for the real one).
// The engine itself lives in src/engine/engine.ts; this file adds the quest lifecycle that
// the database enforces in Supabase mode.
import { SIM_MIN_PER_SEC, advance, propose, type CarryRef } from '../engine/engine'
import type { LiveState, Quest } from '../lib/types'
import { zoneName } from '../lib/zones'
import { uid, update } from './store'
import { APPROVAL_MS, DENSITY_CAP, closeQuest, pushAlert } from './tapRules'

export const TICK_MS = 500
export const HOST_STALE_MS = 5000

const carry: CarryRef = { v: 0 }

function step(d: LiveState, dtSimMin: number) {
  const now = Date.now()
  advance(d, dtSimMin, carry)

  // Quest lifecycle
  for (const q of d.quests) {
    if (q.status === 'proposed' && q.approve_by !== null && now > q.approve_by) {
      closeQuest(d, q, 'approval expired (2 min)')
    } else if (q.status === 'active') {
      if (d.zones[q.to_zone].fill >= DENSITY_CAP) closeQuest(d, q, `${zoneName(q.to_zone)} is full now`, 'warn')
      else if (q.sent >= q.cap) closeQuest(d, q, 'cap reached', 'warn')
      else if (q.expires_at !== null && now > q.expires_at) closeQuest(d, q, 'time window ended')
    }
  }
  for (const o of d.offers) {
    if ((o.status === 'offered' || o.status === 'accepted') && now > o.expires_at) {
      if (o.status === 'accepted') {
        const q = d.quests.find((x) => x.id === o.quest_id)
        const band = d.bands[o.band_id]
        if (q && band) band.pending_lei = Math.max(0, band.pending_lei - q.reward_lei)
      }
      o.status = 'expired'
    }
  }

  const { proposals, alerts } = propose(d, now)
  for (const text of alerts) {
    if (!d.alerts.some((a) => a.text === text && now - a.ts < 60_000)) pushAlert(d, 'warn', text)
  }
  for (const p of proposals) {
    const { alert, ...fields } = p
    const quest: Quest = {
      id: uid('q'),
      ...fields,
      status: 'proposed',
      sent: 0,
      completed: 0,
      declined: 0,
      created_at: now,
      approve_by: now + APPROVAL_MS,
      expires_at: null,
      closed_reason: null,
    }
    d.quests.push(quest)
    pushAlert(d, 'warn', alert, quest.id)
  }

  d.audience = d.audience.filter((a) => now - a.ts < 90_000)
}

export function hostTick(tab_id: string, realSeconds: number) {
  update((d) => {
    if (d.host && d.host.tab_id !== tab_id && Date.now() - d.host.heartbeat < HOST_STALE_MS) return
    d.host = { tab_id, heartbeat: Date.now() }
    if (d.sim.running) step(d, realSeconds * SIM_MIN_PER_SEC * d.sim.speed)
  })
}

export function takeOverHost(tab_id: string) {
  update((d) => {
    d.host = { tab_id, heartbeat: Date.now() }
  })
}

export function setSpeed(speed: 1 | 10) {
  update((d) => {
    d.sim.speed = speed
  })
}

export function setRunning(running: boolean) {
  update((d) => {
    d.sim.running = running
  })
}


// In-browser stand-in for the Supabase sim host (see src/backend/supabase.ts for the real one).
// The engine itself lives in src/engine/engine.ts; this file adds the quest lifecycle that
// the database enforces in Supabase mode.
import { SIM_MIN_PER_SEC, advance, type CarryRef } from '../engine/engine'
import { createV2State, proposeV2 } from '../engine/v2/adapter'
import { type LiveState, type Quest } from '../lib/types'
import { entityName } from '../lib/entities'
import { mockPartner } from './partner'
import { getState, uid, update } from './store'
import { APPROVAL_MS, DENSITY_CAP, QUEST_DURATION_MS, closeQuest, pushAlert } from './tapRules'

export const TICK_MS = 500
export const HOST_STALE_MS = 5000

const carry: CarryRef = { v: 0 }
const v2 = createV2State()

function step(d: LiveState, dtSimMin: number) {
  const now = Date.now()
  advance(d, dtSimMin, carry)

  // Quest lifecycle (the database does this in Supabase mode)
  for (const q of d.quests) {
    if (q.status === 'proposed' && now > q.expires_at) {
      closeQuest(d, q, 'closed_expired', 'approval expired (2 min)')
    } else if (q.status === 'approved' && !q.campaign_id) {
      // partner quests are launched and paused by the partner tick
      if (d.entities[q.to_entity].fill >= DENSITY_CAP) closeQuest(d, q, 'closed_full', `${entityName(q.to_entity)} is full now`, 'warn')
      else if (q.accepts >= q.cap) closeQuest(d, q, 'closed_full', 'cap reached', 'warn')
      else if (now > q.expires_at) closeQuest(d, q, 'closed_expired', 'time window ended')
    }
  }
  for (const o of d.offers) {
    if ((o.state === 'shown' && now > o.expires_at) || (o.state === 'accepted' && now > (o.deadline_at ?? 0))) {
      o.state = 'expired'
    }
  }
  const { proposals, alerts, close } = proposeV2(d, v2)
  for (const c of close) {
    const q = d.quests.find((x) => x.quest_id === c.quest_id)
    if (q) closeQuest(d, q, 'closed_by_ops', c.reason)
  }
  for (const text of alerts) {
    if (!d.alerts.some((a) => a.text === text && now - a.ts < 60_000)) pushAlert(d, 'warn', text)
  }
  for (const p of proposals) {
    const { alert, ...fields } = p
    const low = p.risk_tier === 'low' // low risk auto-approves, medium waits for one click
    const quest: Quest = {
      quest_id: uid(),
      ...fields,
      status: low ? 'approved' : 'proposed',
      accepts: 0,
      completed: 0,
      declined: 0,
      created_at: now,
      expires_at: now + (low ? QUEST_DURATION_MS : APPROVAL_MS),
      closed_at: null,
      closed_reason: null,
    }
    d.quests.push(quest)
    pushAlert(d, 'warn', alert, quest.quest_id)
  }

  d.audience = d.audience.filter((a) => now - a.ts < 90_000)
}

export function hostTick(tab_id: string, realSeconds: number) {
  update((d) => {
    if (d.host && d.host.tab_id !== tab_id && Date.now() - d.host.heartbeat < HOST_STALE_MS) return
    d.host = { tab_id, heartbeat: Date.now() }
    if (d.sim.running) step(d, realSeconds * SIM_MIN_PER_SEC * d.sim.speed)
  })
  // Offers are delivered by the sim host only, also while the simulation is paused.
  if (getState().host?.tab_id === tab_id) void mockPartner.tick(tab_id)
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


// In-browser stand-in for the Supabase sim host (see src/backend/supabase.ts for the real one).
// The engines live in src/engine (index.ts picks one per night); this file adds the quest
// lifecycle and the proposal re-checks that the database enforces in Supabase mode.
import { SIM_MIN_PER_SEC, type Proposal } from '../engine/engine'
import { createRuntime, hostStep } from '../engine/index'
import { isOpenQuest, type LiveState, type Quest } from '../lib/types'
import { ZONE_BY_ID, zoneName } from '../lib/zones'
import { uid, update } from './store'
import { APPROVAL_MS, AUTO_APPROVE_CAP, DENSITY_CAP, QUEST_DURATION_MS, REPROPOSE_SIM_MIN, closeQuest, pushAlert } from './tapRules'

export const TICK_MS = 500
export const HOST_STALE_MS = 5000

const runtime = createRuntime()

// Same re-checks as sim_write_state: allowed zones, destination below the density cap, no open or recent quest
function proposalAllowed(d: LiveState, p: Proposal) {
  return (
    !!ZONE_BY_ID[p.from_zone]?.quest_allowed &&
    !!ZONE_BY_ID[p.to_zone]?.quest_allowed &&
    (d.zones[p.to_zone]?.fill ?? 1) < DENSITY_CAP &&
    !d.quests.some(
      (q) => q.from_zone === p.from_zone &&
        (isOpenQuest(q) || (q.created_clock ?? -Infinity) > d.sim.clock - REPROPOSE_SIM_MIN),
    )
  )
}

function step(d: LiveState, dtSimMin: number) {
  const now = Date.now()
  const { proposals, alerts, close } = hostStep(runtime, d, dtSimMin, now)

  for (const c of close) {
    const q = d.quests.find((x) => x.quest_id === c.quest_id)
    if (q) closeQuest(d, q, 'closed_expired', c.reason)
  }

  // Quest lifecycle (the database does this in Supabase mode)
  for (const q of d.quests) {
    if (q.status === 'proposed' && now > q.expires_at) {
      closeQuest(d, q, 'closed_expired', 'approval expired (2 min)')
    } else if (q.status === 'approved') {
      if (d.zones[q.to_zone].fill >= DENSITY_CAP) closeQuest(d, q, 'closed_full', `${zoneName(q.to_zone)} is full now`, 'warn')
      else if (q.accepts >= q.cap) closeQuest(d, q, 'closed_full', 'cap reached', 'warn')
      else if (now > q.expires_at) closeQuest(d, q, 'closed_expired', 'time window ended')
    }
  }
  for (const o of d.offers) {
    if ((o.state === 'shown' && now > o.expires_at) || (o.state === 'accepted' && now > (o.deadline_at ?? 0))) {
      o.state = 'expired'
    }
  }
  for (const id of Object.keys(d.bands)) {
    const b = d.bands[id]
    b.pending_lei = d.offers
      .filter((o) => o.band_id === id && o.state === 'accepted')
      .reduce((n, o) => n + (d.quests.find((q) => q.quest_id === o.quest_id)?.reward_lei ?? 0), 0)
  }

  for (const text of alerts) {
    if (!d.alerts.some((a) => a.text === text && now - a.ts < 60_000)) pushAlert(d, 'warn', text)
  }
  for (const p of proposals) {
    if (!proposalAllowed(d, p)) continue
    const { alert, kind, ...fields } = p
    // low risk auto-approves only below AUTO_APPROVE_CAP people; medium waits for one click
    const risk_tier = p.risk_tier === 'low' && p.cap >= AUTO_APPROVE_CAP ? 'medium' : p.risk_tier
    const low = risk_tier === 'low'
    const quest: Quest = {
      quest_id: uid(),
      ...fields,
      risk_tier,
      kind: kind ?? null,
      status: low ? 'approved' : 'proposed',
      accepts: 0,
      completed: 0,
      declined: 0,
      created_at: now,
      created_clock: d.sim.clock,
      live_from_clock: low ? d.sim.clock : null,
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


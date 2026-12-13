// In-browser stand-in for the simulation feed and the sim host (see src/backend/supabase.ts).
// The engine itself lives in src/engine/engine.ts; this file adds the quest lifecycle that
// the database enforces in Supabase mode.
import { AGENTS_PER_SIM_MIN, RUN_MIN, SIM_MIN_PER_SEC, advance, type CarryRef } from '../engine/engine'
import { decide } from '../engine/pick'
import { SCENARIO } from '../lib/entities'
import { distill, type Credited } from '../engine/distill'
import { FAN_PEOPLE, FAN_WINDOW_MIN, fromTaps, toTaps, type FanCounts, type Trend } from '../engine/crowd'
import { isOpenQuest, type LiveState, type Quest } from '../lib/types'
import mocks from '../data/mocks.json'
import { displayName } from '../lib/entities'
import { localPartner, readPartner } from './partner'
import { promised } from './targeting'
import { START_CLOCK, getState, initialState, uid, update } from './store'
import { APPROVAL_MS, DENSITY_CAP, QUEST_DURATION_MS, closeQuest, pushAlert } from './tapRules'

export const TICK_MS = 500
export const HOST_STALE_MS = 5000

const carry: CarryRef = { v: 0 }
/** Fractions of a simulated fan carried over, per crowd quest from a bar other than the hot bar. */
const otherCarry: Record<string, number> = {}
const trend: Trend = {}
/** Arrivals per crowd quest already counted in queue minutes saved (src/engine/distill.ts). */
const credited: Credited = {}

// each band counts once, at its latest tap inside the window (fan_counts in the database)
function fanCounts(d: LiveState, now: number): FanCounts {
  const windowMs = (FAN_WINDOW_MIN / (SIM_MIN_PER_SEC * d.sim.speed)) * 1000
  const counts: Record<string, number> = {}
  for (const b of Object.values(d.bands)) {
    if (b.last_tap && now - b.last_tap.at < windowMs) counts[b.last_tap.entity_id] = (counts[b.last_tap.entity_id] ?? 0) + 1
  }
  return { source: 'sim', people_per_fan: FAN_PEOPLE, counts }
}

// /ops: crowd numbers from the latest taps, then the quest lifecycle and new quests
function step(d: LiveState) {
  const now = Date.now()
  if (d.feed && Object.keys(d.feed.taps).length) {
    fromTaps(d, d.feed.taps, trend, fanCounts(d, now))
    // people moved: arrivals on crowd quests (fans with the app and the simulated crowd), as the impact card counts them
    const point = distill(
      d,
      d.quests
        .filter((q) => !q.campaign_id && q.completed > 0)
        .map((q) => ({ quest_id: q.quest_id, from_entity: q.from_entity, to_entity: q.to_entity, completed: q.completed })),
      credited,
    )
    // the dashed "without quests" line: the engine's baseline when the feed sends one
    if (point && d.feed.baseline != null) point.forecast_no_quest = d.feed.baseline
  }

  // Quest lifecycle (the database does this in Supabase mode)
  for (const q of d.quests) {
    if (q.status === 'proposed' && now > q.expires_at) {
      closeQuest(d, q, 'closed_expired', 'approval expired (2 min)')
    } else if (q.status === 'approved' && !q.campaign_id) {
      // partner quests are launched and paused by the partner tick
      if (d.entities[q.to_entity].fill >= DENSITY_CAP) closeQuest(d, q, 'closed_full', `${displayName(q.to_entity)} is full now`, 'warn')
      else if (q.accepts >= q.cap) closeQuest(d, q, 'closed_full', 'cap reached', 'warn')
      else if (now > q.expires_at) closeQuest(d, q, 'closed_expired', 'time window ended')
    }
  }
  for (const o of d.offers) {
    if ((o.state === 'shown' && now > o.expires_at) || (o.state === 'accepted' && now > (o.deadline_at ?? 0))) {
      o.state = 'expired'
    }
  }
  const { proposals, alerts, close } = decide(d, now)
  for (const c of close) {
    const q = d.quests.find((x) => x.quest_id === c.quest_id)
    // a planner closure is not an ops action (the Supabase host path still records closed_by_ops: no migration tonight)
    if (q) closeQuest(d, q, c.status ?? 'closed_by_ops', c.reason)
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

export function hostTick(tab_id: string) {
  update((d) => {
    if (d.host && d.host.tab_id !== tab_id && Date.now() - d.host.heartbeat < HOST_STALE_MS) return
    d.host = { tab_id, heartbeat: Date.now() }
    if (d.sim.running) step(d)
  })
  // Offers are delivered by the sim host only, also while the simulation is paused.
  if (getState().host?.tab_id === tab_id) void localPartner.tick(tab_id)
}

// /admin: move the simulated night on and send its taps
export function feedTick(tab_id: string, realSeconds: number): boolean {
  return update((d) => {
    if (d.feed && d.feed.tab_id !== tab_id && Date.now() - d.feed.at < HOST_STALE_MS) return false
    if (!d.sim.running) {
      d.feed = { tab_id, at: Date.now(), taps: d.feed?.taps ?? {} }
      return true
    }
    if (d.sim.held) {
      d.feed = { tab_id, at: Date.now(), taps: d.feed?.taps ?? {} }
      return true
    }
    const truth = structuredClone(d)
    const left = Math.max(0, SCENARIO.start_clock + RUN_MIN - d.sim.clock)
    const dt = Math.min(left, realSeconds * SIM_MIN_PER_SEC * d.sim.speed * (d.sim.pace ?? 1))
    advance(truth, dt, carry)
    // The engine's simulated crowd follows only quests from the hot bar. The v2 planner also proposes quests from the
    // other bars, so their simulated fans follow an approved crowd quest at the same rate (simulated accepts and
    // arrivals; the engine's queue maths are unchanged).
    for (const q of truth.quests) {
      if (q.campaign_id || q.status !== 'approved' || q.from_entity === SCENARIO.hot_bar_entity) continue
      const c = (otherCarry[q.quest_id] ?? 0) + AGENTS_PER_SIM_MIN * dt
      const whole = Math.floor(c)
      otherCarry[q.quest_id] = c - whole
      q.accepts = Math.min(q.cap, q.accepts + whole)
      q.completed = Math.min(q.accepts, q.completed + Math.floor(whole * 0.85))
    }
    d.sim.clock = truth.sim.clock
    // the simulated crowd takes only the slots no real phone holds a card for, so that card is still good
    const p = readPartner()
    const now = Date.now()
    for (const q of truth.quests) {
      const was = d.quests.find((x) => x.quest_id === q.quest_id)
      if (!was || q.campaign_id) continue
      const room = Math.max(was.accepts, q.cap - promised(d, p, was, now))
      if (q.accepts > room) {
        q.accepts = room
        q.completed = Math.min(q.completed, room)
      }
    }
    d.quests = truth.quests
    // the engine's own no-quest baseline for the hot bar, so /ops draws its dashed line from the model
    const baseline = truth.history[truth.history.length - 1]?.forecast_no_quest
    d.feed = { tab_id, at: Date.now(), taps: toTaps(truth), ...(baseline != null ? { baseline } : {}) }
    return true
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


/** Presenter pace: festival time runs at this share of the 1x pace (the demo director's night only). */
export function setPace(pace: number) {
  if (!(pace > 0 && pace <= 1)) throw new Error('Pace must be above 0 and at most 1.')
  update((d) => {
    d.sim.pace = pace
    d.sim.driven = true
  })
}

/** Hold freezes the festival clock and the scripted crowd. Taps, approvals and offers keep working. */
export function setHold(held: boolean) {
  update((d) => {
    d.sim.held = held
    d.sim.driven = true
  })
}

/** The demo director takes the host and the feed at once, so a handover never waits for a stale lease. */
export function claimNight(tab_id: string) {
  update((d) => {
    d.host = { tab_id, heartbeat: Date.now() }
    d.feed = { tab_id, at: Date.now(), taps: d.feed?.taps ?? {} }
  })
}

/** Forgets what this tab carried between ticks (the engine's rounding and the crowd trend). */
export function resetSimMemory() {
  carry.v = 0
  for (const k of Object.keys(otherCarry)) delete otherCarry[k]
  for (const k of Object.keys(trend)) delete trend[k]
  for (const k of Object.keys(credited)) delete credited[k]
}

/**
 * The night is over: start it again at 22:00 with nothing left over from the last one.
 * Kept: settings (speed, pace, running), an ops emergency, the bands, the tap log (so a late
 * replay of an old tap is still recognised), and each fan's earned rewards: completed offers of
 * real phones with the closed quests they belong to. The demo fans' offers go, so campaign stock
 * does not run out after a few loops. Profiles and campaigns live in the partner store: untouched.
 */
/** A presenter is driving this night (a pace, Hold, Skip, Restart, Reset or an approval): it will not loop by itself. */
export function markDriven() {
  update((d) => {
    d.sim.driven = true
  })
}

export function restartNight() {
  update((d) => {
    const fresh = initialState()
    const demoBands = new Set(mocks.fans.map((f) => f.band_id))
    const offers = d.offers.filter((o) => o.state === 'completed' && !demoBands.has(o.band_id))
    const keep = new Set(offers.map((o) => o.quest_id))
    const quests = d.quests.filter((q) => keep.has(q.quest_id))
    for (const q of quests) {
      if (isOpenQuest(q)) Object.assign(q, { status: 'closed_expired', closed_at: Date.now(), closed_reason: 'the night ended' })
    }
    for (const b of Object.values(d.bands)) {
      b.last_interrupt_at = null
      delete b.last_tap
    }
    d.sim.clock = START_CLOCK
    d.sim.held = false
    d.sim.driven = false
    d.sim.night = (d.sim.night ?? 1) + 1
    Object.assign(d, {
      entities: fresh.entities,
      quests,
      offers,
      alerts: [],
      audience: [],
      history: [],
      impact: fresh.impact,
      feed: d.feed ? { ...d.feed, taps: {} } : null,
      targeting: { rows: [], last: {} }, // each night's holdout comparison stands on its own
    })
    pushAlert(d, 'info', `Night ${d.sim.night} started: the simulated night runs again from ${String(Math.floor(START_CLOCK / 60)).padStart(2, '0')}:00.`)
  })
  resetSimMemory()
}

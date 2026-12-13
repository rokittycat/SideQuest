// The demo night, run only by the demo director tab (./director.ts): it moves the night on and sends
// its taps (what /admin did), works the crowd out and decides quests (what /ops did), runs the
// partner tick, makes the demo fans tap, switches the run's campaigns, and loops the night.
import { RUN_MIN, SIM_MIN_PER_SEC } from '../engine/engine'
// engine/fans.ts calls lib/api, which loads this backend: imported once the night starts, not at load
type Fans = typeof import('../engine/fans')
let fans: Fans | null = null
const resetFans = () => fans?.resetFans()
import { broadcast, command, getRole, onLead } from './director'
import { TICK_MS, claimNight, feedTick, hostTick, markDriven, resetSimMemory, restartNight, setHold, setPace, setRunning, setSpeed } from './simulation'
import { START_CLOCK, STATE_KEY, getState, resetState } from './store'
import { resetPartner } from './partner'

const END_CLOCK = START_CLOCK + RUN_MIN
/** How long 22:30 stays on screen before the night starts again (under the fan app's 10 s "stalled" limit). */
export const END_HOLD_MS = 5000

let tabId = 'director'
let last = 0
let sinceFans = 0
let lastTurn = -1
let endedAt: number | null = null
let sinceStatus = 0
/** Skip: festival minutes per tick while skipping, and when to stop. */
const SKIP_MIN_PER_TICK = 1
let skip: { until: number; decisions: number } | null = null
const crowdQuests = () => getState().quests.filter((q) => !q.campaign_id).length

export function status() {
  const { sim } = getState()
  return {
    clock: sim.clock,
    start_clock: START_CLOCK,
    end_clock: END_CLOCK,
    running: sim.running,
    over: sim.clock >= END_CLOCK - 0.001,
    driven: !!sim.driven,
    held: !!sim.held,
    pace: sim.pace ?? 1,
    speed: sim.speed,
    night: sim.night ?? 1,
    director: tabId,
    skipping: !!skip,
  }
}

/** Everything that a full reset must also forget in the director's memory. */
export function resetNightMemory() {
  resetSimMemory()
  resetFans()
  lastTurn = -1
  endedAt = null
  skip = null
}

/**
 * No saved state (a first visit, or storage cleared while the demo runs): start a clean night that
 * runs, rather than leave a stopped 22:00 behind with a stale feed. Returns whether it did.
 */
export function startIfNoState(): boolean {
  if (localStorage.getItem(STATE_KEY) !== null) return false
  freshNight()
  return true
}

/** Everything wiped (profiles and campaigns too), back to the first minute, running. */
export function freshNight() {
  resetState()
  resetPartner()
  resetNightMemory()
  if (getRole() === 'leader') claimNight(tabId)
  setRunning(true)
}

async function tick() {
  startIfNoState()
  const now = Date.now()
  const realSeconds = last ? Math.min(2, (now - last) / 1000) : TICK_MS / 1000
  last = now
  // Skip runs the night fast, one festival minute a tick, so the host still decides at every step.
  const before = getState().sim
  const skipping = !!skip && before.running && !before.held
  const step = skipping ? SKIP_MIN_PER_TICK / (SIM_MIN_PER_SEC * before.speed * (before.pace ?? 1)) : realSeconds
  // false when another tab feeds (only possible "solo", without navigator.locks): it runs the night then
  const feeding = feedTick(tabId, step)
  const s = getState()
  if (!feeding) {
    // nothing to do here but the host's share, which has its own lease
  } else if (s.sim.running && !s.sim.held && fans) {
    const { turnOf, onlyRunCampaigns, fanTaps } = fans
    // the run's campaign for this part of the night (the next one is switched on as its turn starts)
    const turn = turnOf(s.sim.clock - START_CLOCK)
    if (turn !== lastTurn) {
      lastTurn = turn
      await onlyRunCampaigns(turn)
    }
    // the demo fans tap about once a second, as /admin made them do
    sinceFans += realSeconds
    if (sinceFans >= 1) {
      sinceFans = 0
      fanTaps(getState())
    }
    // the end of the night. A presenter is driving it: stop on its last state ("Night over", held),
    // so the quest on screen stays; Restart is explicit. Nobody is: show it for a moment, then start again.
    if (s.sim.clock >= END_CLOCK - 0.001) {
      endedAt ??= now
      if (s.sim.driven) {
        skip = null
        setHold(true)
      } else if (now - endedAt >= END_HOLD_MS) {
        endedAt = null
        resetFans()
        restartNight()
        lastTurn = -1
      }
    } else endedAt = null
  } else if (!s.sim.running) {
    lastTurn = -1 // START switches the right campaign on again
  }
  hostTick(tabId)
  if (skip && (crowdQuests() > skip.decisions || getState().sim.clock >= Math.min(skip.until, END_CLOCK - 0.001))) skip = null
  sinceStatus += realSeconds
  if (sinceStatus >= 1) {
    sinceStatus = 0
    broadcast({ kind: 'status', ...status() })
  }
}

/** One tick of the night, now (tests): the director's loop runs the same function every TICK_MS. */
export async function tickNow() {
  fans ??= await import('../engine/fans')
  await tick()
}

/** Ticks from a worker where possible: a hidden director tab keeps a steady beat (page timers are throttled). */
function ticker(ms: number, fn: () => void): () => void {
  try {
    const src = `setInterval(() => postMessage(0), ${ms})`
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
    const worker = new Worker(url)
    worker.onmessage = fn
    return () => {
      worker.terminate()
      URL.revokeObjectURL(url)
    }
  } catch {
    const id = setInterval(fn, ms)
    return () => clearInterval(id)
  }
}

let running = false

function start() {
  if (running) return
  running = true
  const where = typeof location !== 'undefined' ? location.pathname : ''
  if (getRole() === 'leader') {
    tabId = `director:${where}`
    if (!startIfNoState()) claimNight(tabId)
  } else tabId = `solo:${where}:${Math.random().toString(36).slice(2, 8)}` // no locks: the old leases decide
  let busy = false
  void import('../engine/fans').then((m) => (fans = m))
  ticker(TICK_MS, () => {
    if (busy) return
    busy = true
    tick()
      .catch((e) => console.warn('demo night tick', e))
      .finally(() => (busy = false))
  })
}

// Commands any tab, or a static page on the same origin, can send (docs/demo-director.md).
command('demo.start', () => setRunning(true))
command('demo.stop', () => setRunning(false))
command('demo.setPace', (pace: number) => setPace(pace))
command('demo.setSpeed', (speed: 1 | 10) => {
  if (speed !== 1 && speed !== 10) throw new Error('Speed must be 1 or 10.')
  setSpeed(speed)
})
command('demo.hold', (held: boolean) => setHold(!!held))
command('demo.restart', () => {
  resetFans()
  restartNight()
  resetNightMemory()
  markDriven()
  setRunning(true)
})
command('demo.reset', () => {
  freshNight()
  markDriven()
})
command('demo.status', () => status())
command('demo.skip', (minutes?: number) => skipAhead(minutes))

/**
 * Skips ahead: with `minutes`, that many festival minutes; without, to the engine's next crowd quest
 * (proposed or approved), at most to the end of the night. The night runs fast meanwhile, so the
 * host sees every minute. Starts the night if it was stopped and releases Hold.
 */
export function skipAhead(minutes?: number) {
  const { sim } = getState()
  const span = minutes && minutes > 0 ? Math.min(minutes, RUN_MIN) : RUN_MIN
  if (sim.clock >= END_CLOCK - 0.001) return // the night is over: Restart, never into the next night
  skip = { until: sim.clock + span, decisions: minutes && minutes > 0 ? Infinity : crowdQuests() }
  markDriven()
  if (sim.held) setHold(false)
  if (!sim.running) setRunning(true)
}

/** Called once per tab by screens on the mock: joins the election and runs the night if this tab leads. */
export function runNightWhenLeading() {
  onLead(start)
}

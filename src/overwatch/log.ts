// Overwatch, step 4: what ops decided, and what happened after. Kept in this browser
// (localStorage). A quest that ops approved through Overwatch is measured against the
// expectation stated at approval: people who arrived at the destination versus the
// expected number, and the queue's wait versus the forecast made then. That is the closed loop.
import { RUN_MIN } from '../engine/engine'
import { SCENARIO, formatClock } from '../lib/entities'
import type { LiveState } from '../lib/types'
import type { Action, Expect } from './actions'
import { AHEAD, questRefs } from './snapshot'

const KEY = 'overwatch:log:v1'
const MAX = 40

export type Decision = 'approved' | 'dismissed' | 'flagged for the safety officer' | 'assigned to staff' | 'refused'

export interface LogEntry {
  id: string
  key: string
  title: string
  kind: Action['kind']
  suggested: string // festival clock when Overwatch first showed it
  decided: string
  decided_min: number
  decision: Decision
  by: 'Ops'
  note?: string
  quest_id?: string
  expect?: Expect
  /** Frozen once the quest is over. */
  result?: string
  /** The demo night loops: which run of the night this was decided in (sim.night, from 1). */
  night?: number
}

const nightOf = (x: { night?: number }) => x.night ?? 1

export function readLog(): LogEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

function writeLog(entries: LogEntry[]) {
  localStorage.setItem(KEY, JSON.stringify(entries.slice(0, MAX)))
}

export function addEntry(entry: Omit<LogEntry, 'id' | 'by'> & { by?: LogEntry['by'] }): LogEntry[] {
  const now = readLog()
  // another /ops tab may have logged the same quest decision already
  if (entry.quest_id && entry.decision !== 'dismissed' && now.some((x) => x.quest_id === entry.quest_id && x.decision === entry.decision)) return now
  const next = [{ by: 'Ops' as const, ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }, ...now]
  writeLog(next)
  return next
}

export function clearLog() {
  localStorage.removeItem(KEY)
}

export interface Measured {
  final: boolean
  text: string
}

/** The measured result of an approved quest: now, or final once it closed or the run ended. */
export function measure(entry: LogEntry, state: LiveState): Measured | null {
  if (!entry.quest_id || !entry.expect) return null
  const q = state.quests.find((x) => x.quest_id === entry.quest_id)
  // the engine can close a quest and drop it from the night's data before anything is measured
  if (!q) return { final: false, text: 'The engine closed this quest and dropped it from the night’s data, so there is nothing to measure.' }
  const e = entry.expect
  const runOver = state.sim.clock >= SCENARIO.start_clock + RUN_MIN - 0.01
  // still 'proposed' just after Approve: another tab runs the night and the new status is on its way
  if (q.status === 'proposed') return null
  const final = q.status !== 'approved' || runOver
  const wait = Math.round(state.entities[q.from_entity]?.wait_min ?? 0)
  // the forecast at approval was for 10 festival minutes later: compare with it only from then on, or at the end
  const due = state.sim.clock >= entry.decided_min + 10 - 0.01 || final
  const by = formatClock(entry.decided_min + 10)
  const text =
    `Simulated night: ${q.completed} of ${e.people} expected arrived at ${e.to} (${q.accepts} accepted). ` +
    `${e.from} wait ${wait} min at ${formatClock(state.sim.clock)} (${e.wait_now_min} min at approval). ` +
    `${AHEAD.atApproval} ${e.forecast_min} min by ${by}` +
    // the trend is a rough baseline, not a counterfactual: only credit the quest when people actually moved
    (!due ? '.' : q.completed === 0 ? '. Nobody arrived, so the quest did not cause any change.' : e.forecast_min - wait > 0 ? `: ${e.forecast_min - wait} min below it.` : '.')
  return { final, text }
}

export interface Settled {
  entries: LogEntry[]
  /** Something to persist: results froze, an old run dropped out, or a reset cleared the log. */
  changed: boolean
}

/**
 * Pure: freezes results of quests that are over. When the night loops, the last night's entries stay (with
 * their frozen results) and older ones go. After a reset (time or the night count went back) the log empties.
 */
export function settled(entries: LogEntry[], state: LiveState): Settled {
  const night = state.sim.night ?? 1
  if (entries.some((x) => nightOf(x) > night || (nightOf(x) === night && x.decided_min > state.sim.clock + 0.01))) {
    return { entries: [], changed: true }
  }
  let changed = false
  const kept = entries.filter((x) => nightOf(x) >= night - 1)
  if (kept.length !== entries.length) changed = true
  const next = kept.map((x) => {
    if (x.result || !x.quest_id || nightOf(x) !== night) return x
    const m = measure(x, state)
    if (!m?.final) return x
    changed = true
    return { ...x, result: m.text }
  })
  return changed ? { entries: next, changed } : { entries, changed }
}

/** Writes what settled() decided. */
export function persist(s: Settled) {
  if (!s.changed) return
  if (s.entries.length) writeLog(s.entries)
  else clearLog()
}

/** settled() and persist() together; null when nothing changed. */
export function settle(entries: LogEntry[], state: LiveState): LogEntry[] | null {
  const s = settled(entries, state)
  persist(s)
  return s.changed ? s.entries : null
}

/** The log as facts for the model: no ids. Targeting's counts per quest are in the snapshot (targeting.quests). */
export function logFacts(entries: LogEntry[], state: LiveState) {
  const night = state.sim.night ?? 1
  const refs = questRefs(state)
  return entries.slice(0, 12).map((x) => ({
    quest: x.quest_id && nightOf(x) === night ? refs.get(x.quest_id) : undefined,
    run: nightOf(x) === night ? 'this run of the night' : 'the previous run of the night',
    action: x.title,
    suggested: x.suggested,
    decided: x.decided,
    decision: x.decision,
    expected: x.expect ? { people: x.expect.people, wait_cut_min: x.expect.wait_cut_min, forecast_min: x.expect.forecast_min } : undefined,
    result: x.result ?? (nightOf(x) === night ? measure(x, state)?.text : undefined),
  }))
}

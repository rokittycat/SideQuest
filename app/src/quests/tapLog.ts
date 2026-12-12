// Every wristband tap the phone got an answer for: where, when, and what came back. Newest first.
import type { TapReply } from '@vendor/lib/types'

export const TAP_LOG_KEY = 'sq:taps'
export const TAP_LOG_MAX = 50

export interface TapLogEntry {
  place: string // map place ID
  at: number // ms, when the tap was made
  result: TapReply['result']
  wait?: number // 'ok': the wait there, minutes
  reason?: string // 'rejected': why
}

export function tapEntry(place: string, at: number, reply: TapReply): TapLogEntry {
  const e: TapLogEntry = { place, at, result: reply.result }
  if (reply.result === 'ok') e.wait = Math.round(reply.entity.wait_min)
  if (reply.result === 'rejected') e.reason = reply.reason
  return e
}

export function loadTapLog(): TapLogEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(TAP_LOG_KEY) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

/** Adds a tap and saves the log (the newest TAP_LOG_MAX). Returns the new log. */
export function logTap(entry: TapLogEntry): TapLogEntry[] {
  const log = [entry, ...loadTapLog()].slice(0, TAP_LOG_MAX)
  try { localStorage.setItem(TAP_LOG_KEY, JSON.stringify(log)) } catch { /* storage full: the tap itself still counts */ }
  return log
}

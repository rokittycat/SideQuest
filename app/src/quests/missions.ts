// Missions: the rules that keep partner offers welcome rather than annoying.
// The server decides what is offered (on a wristband tap at a busy place); this decides how loudly.
import type { QuestCard } from '@vendor/lib/types'
import type { Reward } from '@vendor/lib/partnerRules'
import { formatClock } from '@vendor/lib/entities'

/** At most one pop-up card this often. Quieter offers wait in the Quests tab. */
export const MIN_GAP_MS = 3 * 60_000
/** Local demo: the festival clock runs fast, so the gap is shorter. */
export const DEMO_GAP_MS = 30_000
/** "Not now" hides that partner's offers this long. */
export const NOT_NOW_MS = 20 * 60_000
/** Within this distance of the destination you have arrived, and the mission checks in by itself. */
export const ARRIVED_M = 25

export interface MissionPrefs { lastShownAt: number; snoozes: Record<string, number> }
export interface DoneMission { quest_id: string; title: string; partner?: string; reward: Reward | null; item?: string; clock?: number; place?: string; saved?: number; at: number }
export interface Missions { prefs: MissionPrefs; done: DoneMission[] }

/** Who an offer comes from: the partner, or for a crowd mission, where it sends you. */
export const partnerKey = (card: QuestCard): string => card.partner?.name ?? card.campaign_id ?? `crowd:${card.to_entity}`

/**
 * show: pop up the card. quiet: list it in the Quests tab only. snoozed: you said "Not now" to this partner.
 * busy: you're already on your way somewhere (directions open), so nothing pops up.
 */
export function gateOffer(card: QuestCard, prefs: MissionPrefs, ctx: { now: number; busy: boolean; gapMs: number }): 'show' | 'quiet' | 'snoozed' {
  if ((prefs.snoozes[partnerKey(card)] ?? 0) > ctx.now) return 'snoozed'
  if (ctx.busy || ctx.now - prefs.lastShownAt < ctx.gapMs) return 'quiet'
  return 'show'
}

export const markShown = (prefs: MissionPrefs, now: number): MissionPrefs => ({ ...prefs, lastShownAt: now })

export function notNow(prefs: MissionPrefs, card: QuestCard, now: number): MissionPrefs {
  const snoozes = Object.fromEntries(Object.entries(prefs.snoozes).filter(([, until]) => until > now)) // forget old ones
  return { ...prefs, snoozes: { ...snoozes, [partnerKey(card)]: now + NOT_NOW_MS } }
}

export function isArrived(pos: [number, number] | null | undefined, dest: [number, number], m = ARRIVED_M): boolean {
  return !!pos && Math.hypot(pos[0] - dest[0], pos[1] - dest[1]) <= m
}

/** Newest first. A repeated completion of the same mission (a replayed reply) changes nothing. */
export function addDone(list: DoneMission[], item: DoneMission, max = 20): DoneMission[] {
  return list.some((d) => d.quest_id === item.quest_id) ? list : [item, ...list].slice(0, max)
}

const KEY = 'sq:missions'
const EMPTY: Missions = { prefs: { lastShownAt: 0, snoozes: {} }, done: [] }

export function loadMissions(): Missions {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return m && m.prefs && Array.isArray(m.done) ? m : EMPTY
  } catch {
    return EMPTY
  }
}

export const saveMissions = (m: Missions) => localStorage.setItem(KEY, JSON.stringify(m))

/** When a finished quest is shown as done: the festival clock it finished at (Local), else this phone's time. */
export function doneTime(d: Pick<DoneMission, 'at' | 'clock'>): string {
  return d.clock != null ? formatClock(d.clock) : new Date(d.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

// What the Wristband tab shows, read from the vendored live state and the quest code's own list.
// No copies of our own, except the "redeemed" marks, which exist only on this phone (the backend
// has no redeemed state; the stand staff confirms it in person).
import type { LiveState, TapEvent } from '@vendor/lib/types'
import { partnerItem } from '../quests/missionCopy'
import { REWARD_LABEL as REWARD_NAME } from '@vendor/lib/partnerLabels'
import type { Reward } from '@vendor/lib/partnerRules'
import { LANG } from '../quests/copy'
import { placeIdOf } from '../live/entityIds'

export interface TapRow {
  key: string
  place_id: string
  at: number
  waiting: boolean // still in the offline outbox
  note?: string // what the tap did, when the phone's log knows
}

/** The quest code's tap log (app/src/quests/tapLog.ts), as far as we need it. */
export interface LoggedTap {
  place: string
  at: number
  result: string
}

const NOTE: Record<string, string> = { quest: 'Quest offered', quest_complete: 'Quest complete', rejected: "Didn't go through" }

/**
 * This band's taps, newest first: the ones waiting to sync, then the answered ones. The phone's
 * tap log keeps them all; without it, the live state has only the last few minutes.
 */
export function myTaps(state: Pick<LiveState, 'audience'>, band: string, pending: TapEvent[] = [], log?: LoggedTap[], max = 12): TapRow[] {
  const waiting = pending
    .filter((e) => e.band_id === band)
    .map((e) => ({ key: e.event_id, place_id: placeIdOf(e.entity_id), at: e.ts, waiting: true }))
  const answered: TapRow[] = log
    ? log.map((t, i) => ({ key: `log-${t.at}-${i}`, place_id: t.place, at: t.at, waiting: false, note: NOTE[t.result] }))
    : state.audience
    .filter((a) => a.own === true || a.band_id === band) // Live hashes band ids and marks yours with `own`
    .map((a, i) => ({ key: `${a.entity_id}-${a.ts}-${i}`, place_id: placeIdOf(a.entity_id), at: a.ts, waiting: false }))
  return [...waiting, ...answered].sort((a, b) => b.at - a.at).slice(0, max)
}

export type Item = Exclude<Reward, 'none'>
export interface RewardRow {
  key: string // the quest: one reward per mission
  partner: string
  reward: Item
  /** The reward as the quest names it (partner.item); the screens fall back to the kind's label. */
  item?: string
  place_id?: string // where it was won, and where to show it
  title: string
  at: number
  disclaimer?: string
  demo?: boolean
}

/** The quest code's list of finished missions (app/src/quests/missions.ts), as far as we need it. */
export interface DoneLike {
  quest_id: string
  title: string
  partner?: string
  reward: Reward | null
  item?: string
  place?: string
  at: number
}

/**
 * Partner rewards this band has won, newest first. The server's completed offers come first;
 * missions the phone finished that the server does not list yet (offline) are added from `done`.
 */
export function myRewards(state: Pick<LiveState, 'offers' | 'quests'>, band: string, done: DoneLike[] = []): RewardRow[] {
  const rows = new Map<string, RewardRow>()
  for (const o of state.offers) {
    if (o.band_id !== band || o.state !== 'completed') continue
    const q = state.quests.find((x) => x.quest_id === o.quest_id)
    const p = q?.partner
    if (!q || !p || p.reward === 'none') continue
    rows.set(q.quest_id, {
      key: q.quest_id, partner: p.name, reward: p.reward, ...(p.item ? { item: partnerItem(p)! } : {}), place_id: placeIdOf(q.to_entity),
      title: q.copy?.[LANG]?.title || q.copy?.en?.title || q.title, at: o.completed_at ?? o.shown_at,
      disclaimer: p.disclaimer[LANG] || p.disclaimer.en, demo: p.demo,
    })
  }
  for (const d of done) {
    if (!d.reward || d.reward === 'none' || rows.has(d.quest_id)) continue
    rows.set(d.quest_id, { key: d.quest_id, partner: d.partner ?? 'Partner', reward: d.reward, ...(d.item ? { item: d.item } : {}), place_id: d.place, title: d.title, at: d.at })
  }
  return [...rows.values()].sort((a, b) => b.at - a.at)
}

const USED_KEY = 'sq:rewards-used'
export function usedRewards(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(USED_KEY) ?? '[]') as string[]) } catch { return new Set() }
}
/** The stand staff confirmed it. Kept on this phone only; `used = false` is the undo. */
export function markUsed(key: string, used = true) {
  const s = usedRewards()
  if (used) s.add(key)
  else s.delete(key)
  localStorage.setItem(USED_KEY, JSON.stringify([...s]))
}

export function ago(ms: number): string {
  const min = Math.round(ms / 60_000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.floor(h / 24)} d ago`
}

/** What the reward is called on every screen: the quest's own item name, else the kind's label. */
export const rewardName = (r: Pick<RewardRow, 'reward' | 'item'>) => r.item ?? REWARD_NAME[r.reward]

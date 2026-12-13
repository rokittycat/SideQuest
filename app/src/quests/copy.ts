// Fan-facing words for missions. "Walk", never "run". Rewards are real items from partners, never points or money.
import type { EndedReason } from '@vendor/lib/types'
import type { QuestCard, RejectReason } from '@vendor/lib/types'
import { REWARD_LABEL } from '@vendor/lib/partnerLabels'
import type { Reward } from '@vendor/lib/partnerRules'

export const LANG: 'ro' | 'en' = navigator.language?.toLowerCase().startsWith('ro') ? 'ro' : 'en'

export function cardText(card: QuestCard): { title: string; body: string } {
  const c = card.copy?.[LANG] ?? card.copy?.en
  return { title: c?.title || card.title, body: c?.body || card.body }
}

/** What the fan gets: only partner quests carry an item. */
export function rewardOf(card: QuestCard): string | null {
  const p = card.partner
  return p && p.reward !== 'none' ? `${REWARD_LABEL[p.reward]} · ${p.name}` : null
}
export const rewardLabel = (r: Reward) => REWARD_LABEL[r]
export const CROWD_THANKS = 'Thanks for walking. The queue you left just got shorter.'

export const REJECTED: Record<RejectReason, string> = {
  rate_limited: 'Too many taps. Wait a few seconds.',
  clock_skew: "Your phone's clock is off.", // since the late-tap fix this means a really wrong clock
  too_old: 'This tap waited more than 12 hours offline, so it no longer counts.',
  unknown_entity: "There's no reader here.",
  bad_request: "That tap didn't go through. Try again.",
}

export const pendingText = (place: string, left: string) => `${place} is full right now. Tap your wristband again when there's room, within ${left}, to finish the quest.`
export const CLOSED = {
  full: 'This quest is full. Thanks for trying.',
  expired: 'This quest has expired.',
  ops: 'The festival closed this quest.',
  ended: 'This offer has ended.',
} as const

/** The note for a closed quest: the real reason when Targeting gave one ("the night ended" → "This offer ended: the night ended."). */
export function closedText(c: { reason: keyof typeof CLOSED; why?: string }): string {
  const why = c.why?.trim().replace(/[.!]+$/, '')
  return why ? `This offer ended: ${why[0].toLowerCase()}${why.slice(1)}.` : CLOSED[c.reason]
}
/** Why Targeting ended an offer early (QuestOffer.ended, src/lib/types.ts EndedReason); the words are the app's. */
/** Why an offer ended early: Targeting's QuestOffer.ended (vendored lib/types.ts). */
export type EndedCode = EndedReason
export const ENDED: Record<EndedCode, string> = {
  cleared: 'the queue went back to normal',
  replaced: 'a better spot opened up',
  dest_full: 'the place is full',
  filled: 'all spots were taken',
  ops: 'ended by the organisers',
  partner: 'the partner ended it',
  profile: 'your settings changed',
  window: 'the time ran out',
}
/** How long the closed note stays before it clears by itself. */
export const CLOSED_SHOW_MS = 8000
export const SAVED_OFFLINE = "Saved on your phone. It syncs when you're back online."
export const SENDING = 'Sending your tap…'

// rounds up, like formatCountdown on /led and /ops, so the phone and the screens match to the second
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

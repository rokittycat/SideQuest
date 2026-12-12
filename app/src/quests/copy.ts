// Fan-facing words for the quest loop. "Walk", never "run"; rewards are credit.
import type { QuestCard, RejectReason } from '@vendor/lib/types'

export const LANG: 'ro' | 'en' = navigator.language?.toLowerCase().startsWith('ro') ? 'ro' : 'en'

export function cardText(card: QuestCard): { title: string; body: string } {
  const c = card.copy?.[LANG] ?? card.copy?.en
  return { title: c?.title || card.title, body: c?.body || card.body }
}

export const credit = (lei: number) => `+${lei} lei credit`

export const REJECTED: Record<RejectReason, string> = {
  rate_limited: 'Too many taps. Wait a few seconds.',
  clock_skew: "Your phone's clock is off.",
  unknown_zone: "There's no reader here.",
  bad_request: "That tap didn't go through. Try again.",
}

export const pendingText = (place: string, left: string) => `${place} is full right now. Tap your wristband again when there's room, within ${left}, to get your credit.`
export const CLOSED = {
  full: 'This quest is full. Thanks for trying.',
  expired: 'This quest has expired.',
  ops: 'The festival closed this quest.',
} as const
export const SAVED_OFFLINE = "Saved on your phone. It syncs when you're back online."
export const SENDING = 'Sending your tap…'

export function countdown(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

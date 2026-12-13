// What the LED wall shows. Crowd quests always come first; partner activations share the space left,
// one card per promoted activation (10 minute slot), rotating every 10 seconds. Type-only imports, so Node can test it.
// The wall is public and under-18s see it: a quest that promotes alcohol never goes on it (src/lib/sponsors.ts).
import { isAlcoholQuest } from './sponsors'
import type { Quest } from './types'

const ROTATE_MS = 10_000

export function ledQuests(quests: Quest[], now: number): Quest[] {
  const approved = quests.filter((q) => q.status === 'approved' && !isAlcoholQuest(q))
  const crowd = approved.filter((q) => !q.campaign_id).slice(0, 1)
  const promoted = approved.filter((q) => q.campaign_id && (q.partner?.promo_until ?? Infinity) > now)
  const partner = promoted.filter((q, i, all) => all.findIndex((x) => x.campaign_id === q.campaign_id) === i)
  const room = Math.min(1, partner.length)
  const start = Math.floor(now / ROTATE_MS)
  return [...crowd, ...Array.from({ length: room }, (_, i) => partner[(start + i) % partner.length])]
}

/** How many more people the quest takes (crowd quests have a cap; a partner quest's stock is not on it). */
export function spotsLeft(q: Pick<Quest, 'cap' | 'accepts' | 'campaign_id'>): number | null {
  return q.campaign_id ? null : Math.max(0, q.cap - q.accepts)
}

const GENERIC_REWARD: Record<string, string> = { fast_lane: 'Fast Lane entry', sample: 'Free sample', merch: 'Merch', ride_pass: 'Ride pass' }

/** The reward as the approved quest names it ("Free play-zone token"), the same on every screen; null without one. */
export function questReward(q: Quest): string | null {
  const p = q.partner
  if (!p || p.reward === 'none') return null
  const item = p.item?.en.replace(/^(a|an|the)\s+/i, '')
  return item ? item[0].toUpperCase() + item.slice(1) : (GENERIC_REWARD[p.reward] ?? null)
}

/** The walk the approved quest states; screens never recompute it. `fallback` for quests made before walk_min existed. */
export const questWalk = (q: Quest, fallback: number) => Math.max(1, Math.round(q.walk_min ?? fallback))

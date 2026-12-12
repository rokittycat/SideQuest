// What the LED wall shows. Crowd quests always come first; partner activations share the space left,
// one card per promoted activation (10 minute slot), rotating every 10 seconds. Type-only imports, so Node can test it.
import type { Quest } from './types'

const ROTATE_MS = 10_000

export function ledQuests(quests: Quest[], now: number): Quest[] {
  const approved = quests.filter((q) => q.status === 'approved')
  const crowd = approved.filter((q) => !q.campaign_id).slice(0, 1)
  const promoted = approved.filter((q) => q.campaign_id && (q.partner?.promo_until ?? Infinity) > now)
  const partner = promoted.filter((q, i, all) => all.findIndex((x) => x.campaign_id === q.campaign_id) === i)
  const room = Math.min(1, partner.length)
  const start = Math.floor(now / ROTATE_MS)
  return [...crowd, ...Array.from({ length: room }, (_, i) => partner[(start + i) % partner.length])]
}

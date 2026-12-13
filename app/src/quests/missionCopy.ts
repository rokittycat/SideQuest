// What a mission card says, in plain words: what to do, what you get, and only numbers that compare
// like with like (a bar with a bar). A beer queue is never weighed against a ride. Each name is said
// once: the title has the place, the pill has the reward, the numbers say "there".
import type { QuestCard, QuestPartner } from '@vendor/lib/types'
import type { Reward } from '@vendor/lib/partnerRules'
import type { Est } from './questFlow'

/** A place as the card needs it: its name and its map category (bar, food, ride, toilet...). */
export interface Spot { name: string; cat?: string }

export interface MissionText {
  /** Why this card is here: "You're in the Ursus Beer Station queue: 11 min." (null when the wait is unknown). */
  lead: string | null
  title: string
  /** One more line only when it adds something; '' otherwise. */
  why: string
  /** "Free sample": what you get (the title already says where); null for a crowd mission. */
  reward: string | null
  numbers: { label: string; value: string }[]
  /** Both ends are the same kind of place, so "minutes saved" is an honest number. */
  likeForLike: boolean
}

/** "Aryo Gaming / No Name Lounge" → "Aryo Gaming". */
export const shortName = (name: string) => name.split(' / ')[0].trim()

const ITEM: Record<Exclude<Reward, 'none'>, string> = { fast_lane: 'Fast Lane', sample: 'Free sample', merch: 'Free merch', ride_pass: 'Ride pass' }
export const rewardAt = (r: Reward, place: string) => (r === 'none' ? '' : `${ITEM[r]} at ${place}`)
export const rewardItem = (r: Reward) => (r === 'none' ? '' : ITEM[r])
/**
 * The reward as the quest names it (partner.item, e.g. "Free 15-minute gaming session"), the same words the
 * ops card, LED and Overwatch show (questReward in src/lib/ledQuests.ts); the kind's label when it has none.
 */
export function partnerItem(p: Pick<QuestPartner, 'reward' | 'item'> | null | undefined): string | null {
  if (!p || p.reward === 'none') return null
  const item = p.item?.en?.trim().replace(/^(a|an|the)\s+/i, '')
  return item ? item[0].toUpperCase() + item.slice(1) : ITEM[p.reward]
}

const ACTION: Record<string, (to: string) => string> = {
  ride: (t) => `Ride ${t}`, bar: (t) => `Get a drink at ${t}`, coffee: (t) => `Get a coffee at ${t}`, food: (t) => `Eat at ${t}`,
  activity: (t) => `Try ${t}`, shop: (t) => `Visit ${t}`, toilet: (t) => `Use the toilets at ${t}`,
}
const action = (cat: string | undefined, to: string) => (ACTION[cat ?? ''] ?? ((t: string) => `Go to ${t}`))(to)
const INSTEAD: Record<string, (to: string) => string> = {
  bar: (t) => `Get your drink at ${t} instead`, coffee: (t) => `Get your coffee at ${t} instead`,
  food: (t) => `Eat at ${t} instead`, toilet: (t) => `Use the toilets at ${t} instead`,
}
/** Said only where the item alone isn't clear. */
const GAIN_NOTE: Partial<Record<Exclude<Reward, 'none'>, string>> = { fast_lane: 'A pass to skip the queue here later.' }

/** The shortest queue the card mentions as the reason to move (and the first quest prefers). */
export const LEAD_MIN = 5

const min = (m: number | undefined) => (m == null ? '—' : `${Math.max(0, Math.round(m))} min`)

export function missionText(card: QuestCard, from: Spot, to: Spot, est: Partial<Est>): MissionText {
  const f = shortName(from.name), t = shortName(to.name)
  const walk = { label: 'Walk', value: min(est.walk) }
  // Only a queue worth leaving is a reason; "You're in a 1 min queue" is not. Below it the card sells the perk.
  const lead = est.waitFrom == null || est.waitFrom < LEAD_MIN ? null : `You're in the ${f} queue: ${Math.round(est.waitFrom)} min.`
  const p = card.partner
  if (p) {
    return {
      lead,
      title: action(to.cat, t),
      why: p.reward !== 'none' ? GAIN_NOTE[p.reward] ?? '' : '',
      reward: partnerItem(p),
      numbers: [{ label: 'Queue there', value: min(est.waitTo) }, walk],
      likeForLike: false,
    }
  }
  if (from.cat && from.cat === to.cat) {
    return {
      lead,
      title: (INSTEAD[to.cat] ?? ((x: string) => `Go to ${x} instead`))(t),
      why: 'Same kind of place, shorter queue.',
      reward: null,
      numbers: [{ label: `Queue at ${f}`, value: min(est.waitFrom) }, { label: `Queue at ${t}`, value: min(est.waitTo) }, walk],
      likeForLike: true,
    }
  }
  return {
    lead, // "You're in the X queue: 9 min."
    title: `${action(to.cat, t)} while ${f} is busy`,
    why: est.waitFrom == null ? `${f} is busy right now. Its queue should be shorter when you're back.` : "The queue should be shorter when you're back.",
    reward: null,
    numbers: [{ label: `Queue at ${f}`, value: min(est.waitFrom) }, walk],
    likeForLike: false,
  }
}

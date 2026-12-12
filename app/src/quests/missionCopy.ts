// What a mission card says, in plain words: what to do, what you get and where, and only numbers
// that compare like with like (a bar with a bar). A beer queue is never weighed against a ride.
import type { QuestCard } from '@vendor/lib/types'
import type { Reward } from '@vendor/lib/partnerRules'
import type { Est } from './questFlow'

/** A place as the card needs it: its name and its map category (bar, food, ride, toilet...). */
export interface Spot { name: string; cat?: string }

export interface MissionText {
  /** Why this card is here: "You're in the Ursus Beer Station queue: 11 min." (null when the wait is unknown). */
  lead: string | null
  title: string
  why: string
  /** "Fast Lane at Enterprise": the item and where it's valid; null for a crowd mission. */
  reward: string | null
  numbers: { label: string; value: string }[]
  /** Both ends are the same kind of place, so "minutes saved" is an honest number. */
  likeForLike: boolean
}

/** "Aryo Gaming / No Name Lounge" → "Aryo Gaming". */
export const shortName = (name: string) => name.split(' / ')[0].trim()

const ITEM: Record<Exclude<Reward, 'none'>, string> = { fast_lane: 'Fast Lane', sample: 'Free sample', merch: 'Free merch', ride_pass: 'Ride pass' }
export const rewardAt = (r: Reward, place: string) => (r === 'none' ? '' : `${ITEM[r]} at ${place}`)

const ACTION: Record<string, (to: string) => string> = {
  ride: (t) => `Ride ${t}`, bar: (t) => `Get a drink at ${t}`, coffee: (t) => `Get a coffee at ${t}`, food: (t) => `Eat at ${t}`,
  activity: (t) => `Try ${t}`, shop: (t) => `Visit ${t}`, toilet: (t) => `Use the toilets at ${t}`,
}
const action = (cat: string | undefined, to: string) => (ACTION[cat ?? ''] ?? ((t: string) => `Go to ${t}`))(to)
const GO: Record<string, string> = { ride: 'Ride', food: 'Eat', bar: 'Drop by', coffee: 'Drop by', activity: 'Try it' }
const INSTEAD: Record<string, (to: string) => string> = {
  bar: (t) => `Get your drink at ${t} instead`, coffee: (t) => `Get your coffee at ${t} instead`,
  food: (t) => `Eat at ${t} instead`, toilet: (t) => `Use the toilets at ${t} instead`,
}
const PARTNER_GAIN: Record<Exclude<Reward, 'none'>, [string, string]> = {
  // [title clause, why sentence ending]
  fast_lane: ['skip the line later', 'get a Fast Lane pass for later'],
  sample: ['get a free sample', 'get a free sample'],
  merch: ['get free merch', 'get free merch'],
  ride_pass: ['get a free ride pass', 'get a free ride pass'],
}

const min = (m: number | undefined) => (m == null ? '—' : `${Math.max(0, Math.round(m))} min`)

export function missionText(card: QuestCard, from: Spot, to: Spot, est: Partial<Est>): MissionText {
  const f = shortName(from.name), t = shortName(to.name)
  const walk = { label: 'Walk', value: min(est.walk) }
  const lead = est.waitFrom == null ? null : `You're in the ${f} queue: ${Math.round(est.waitFrom)} min. Here's a better use of the time.`
  const p = card.partner
  if (p) {
    const gain = p.reward !== 'none' ? PARTNER_GAIN[p.reward] : null
    const queue = est.waitTo == null ? '' : Math.round(est.waitTo) < 1 ? `${t} has no queue right now. ` : `${t} has a ${Math.round(est.waitTo)} min queue right now. `
    return {
      lead,
      title: gain ? `${action(to.cat, t)} now, ${gain[0]}` : `${action(to.cat, t)} now`,
      why: (queue + (gain ? `${GO[to.cat ?? ''] ?? 'Go'} now and ${gain[1]}.` : '')).trim(),
      reward: p.reward !== 'none' ? rewardAt(p.reward, t) : null,
      numbers: [{ label: `Queue at ${t}`, value: min(est.waitTo) }, walk],
      likeForLike: false,
    }
  }
  if (from.cat && from.cat === to.cat) {
    return {
      lead: est.waitFrom == null ? null : `You're in the ${f} queue: ${Math.round(est.waitFrom)} min. Here's a quicker one.`,
      title: (INSTEAD[to.cat] ?? ((x: string) => `Go to ${x} instead`))(t),
      why: `Same kind of place, shorter queue.`,
      reward: null,
      numbers: [{ label: `Queue at ${f}`, value: min(est.waitFrom) }, { label: `Queue at ${t}`, value: min(est.waitTo) }, walk],
      likeForLike: true,
    }
  }
  return {
    lead: null, // the line below already says it
    title: `${action(to.cat, t)} while ${f} is busy`,
    why: `${est.waitFrom == null ? `${f} is busy right now.` : `${f} has a ${Math.round(est.waitFrom)} min queue right now.`} It should be shorter when you're back.`,
    reward: null,
    numbers: [{ label: `Queue at ${f} now`, value: min(est.waitFrom) }, { label: `Walk to ${t}`, value: min(est.walk) }],
    likeForLike: false,
  }
}

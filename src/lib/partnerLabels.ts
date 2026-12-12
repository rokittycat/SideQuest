// Screen wording for partnerRules values.
import type { BlockReason, Interest, Language, Objective, Reward, SwitchName } from './partnerRules'

export const INTEREST_LABEL: Record<Interest, string> = {
  'hip-hop': 'Hip-hop', trap: 'Trap', edm: 'EDM', rock: 'Rock', 'k-pop': 'K-pop',
  gaming: 'Gaming', sports: 'Sports', art: 'Urban art', rides: 'Rides', comedy: 'Comedy',
}
export const LANGUAGE_LABEL: Record<Language | 'any', string> = { any: 'Any', ro: 'Română', en: 'English', other: 'Other' }
export const OBJECTIVE_LABEL: Record<Objective, string> = {
  footfall: 'Footfall', completions: 'Quest completions', sampling: 'Sampling', signups: 'Sign-ups',
}
export const REWARD_LABEL: Record<Reward, string> = {
  none: 'No reward', fast_lane: 'Fast Lane entry', sample: 'Free sample', merch_discount: 'Merch discount', ride_pass: 'Ride pass',
}
export const SWITCH_LABEL: Record<SwitchName, string> = {
  personalised_quests: 'Personalised quests', location: 'Location while the app is open', partner_offers: 'Partner offers',
}
export const BLOCK_TEXT: Record<BlockReason, string> = {
  emergency: 'An emergency message is active.',
  alcohol: 'The text mentions alcohol.',
  density: 'The activation is too full (80% or more).',
  audience: 'Fewer than 50 opted-in people match.',
}
export const shownCount = (n: number | null) => (n === null ? 'under 50' : String(n))

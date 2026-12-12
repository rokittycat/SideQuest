// Screen wording for partnerRules values.
import type { CampaignType, Interest, Language, Reward, SwitchName } from './partnerRules'

export const INTEREST_LABEL: Record<Interest, string> = {
  'hip-hop': 'Hip-hop', trap: 'Trap', edm: 'EDM', rock: 'Rock', 'k-pop': 'K-pop',
  gaming: 'Gaming', sports: 'Sports', art: 'Urban art', rides: 'Rides', comedy: 'Comedy',
}
export const LANGUAGE_LABEL: Record<Language | 'any', string> = { any: 'Any', ro: 'Română', en: 'English', other: 'Other' }
export const REWARD_LABEL: Record<Reward, string> = {
  none: 'No reward', fast_lane: 'Fast Lane entry', sample: 'Free sample', merch: 'Merch', ride_pass: 'Ride pass',
}
export const TYPE_LABEL: Record<CampaignType, string> = { sample: 'Free sample', merch: 'Merch giveaway', challenge: 'Challenge' }
export const SWITCH_LABEL: Record<SwitchName, string> = {
  personalised_quests: 'Personalised quests', location: 'Location while the app is open', partner_offers: 'Partner offers',
}
export const DEMO_LABEL = 'Demo data, not a real offer'
export const questStatus = (c: { status: string; launched: boolean }) =>
  c.status === 'pending' ? 'Waiting for ops' : c.status === 'rejected' ? 'Rejected by ops' : c.status === 'closed' ? 'Ended'
    : c.status === 'paused' ? 'Switched off' : c.launched ? 'Launched' : 'Ready, waiting for the right conditions'
export const shownCount = (n: number | null) => (n === null ? 'under 50' : String(n))

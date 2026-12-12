// Rules for profiles and partner campaigns (docs/campaign-flow.md). Shared by the screens and the mock;
// supabase/migrations/0005_partner.sql mirrors them. No runtime imports, so Node tests can load it.

export type AgeBand = '14-15' | '16-17' | '18+'
export type Language = 'ro' | 'en' | 'other'
export type SwitchName = 'personalised_quests' | 'location' | 'partner_offers'
export type Interest = 'hip-hop' | 'trap' | 'edm' | 'rock' | 'k-pop' | 'gaming' | 'sports' | 'art' | 'rides' | 'comedy'
export type Objective = 'footfall' | 'completions' | 'sampling' | 'signups'
export type Reward = 'none' | 'fast_lane' | 'sample' | 'merch_discount' | 'ride_pass'

export interface Profile {
  band_id: string
  age_band: AgeBand
  interests: Interest[]
  language: Language
  switches: Record<SwitchName, boolean>
}

export interface ConsentEntry {
  switch: SwitchName
  value: boolean
  at: number
  policy_version: string
  age_band: AgeBand
}

export interface CampaignBrief {
  partner_name: string
  activation_zone: string
  objective: Objective
  interests: Interest[]
  language: Language | 'any'
  duration_min: number
  reward: Reward
  copy: { en: { title: string; body: string }; ro: { title: string; body: string } }
  alert_cap: number
}

export type BlockReason = 'emergency' | 'alcohol' | 'density' | 'audience'
export type CampaignStatus = 'blocked' | 'pending' | 'live' | 'closed' | 'rejected'

export interface Counts {
  sent: number
  interested: number
  dismissed: number
  visited: number
}
export type Impact = Record<keyof Counts, number | null>

export interface Campaign extends CampaignBrief {
  campaign_id: string
  partner_id: string
  status: CampaignStatus
  block_reason: BlockReason | null
  created_at: number
  approved_at: number | null
  ends_at: number | null
  sim: Counts // simulated recipients and their responses
}

export interface Offer {
  offer_id: string
  campaign_id: string
  band_id: string
  state: 'shown' | 'interested' | 'dismissed' | 'expired' | 'withdrawn'
  shown_at: number
  expires_at: number
  visited_at: number | null
}

export interface Estimate {
  near: number | null
  range: [number | null, number | null]
  to_send: number | null
  capacity: 'green' | 'amber' | 'red'
}

export const INTERESTS: Interest[] = ['hip-hop', 'trap', 'edm', 'rock', 'k-pop', 'gaming', 'sports', 'art', 'rides', 'comedy']
export const OBJECTIVES: Objective[] = ['footfall', 'completions', 'sampling', 'signups']
export const REWARDS: Reward[] = ['none', 'fast_lane', 'sample', 'merch_discount', 'ride_pass']
export const POLICY_VERSION = '2026-12-12'
export const K = 50
export const NEAR_M = 150
export const NEAR_MS = 900_000
export const OFFER_MS = 300_000
export const HOUR_MS = 3_600_000
export const ESTIMATE_GAP_MS = 10_000

const AGE_BANDS: AgeBand[] = ['14-15', '16-17', '18+']
const LANGUAGES: Language[] = ['ro', 'en', 'other']

export function allowedSwitches(age: AgeBand): SwitchName[] {
  if (age === '18+') return ['personalised_quests', 'location', 'partner_offers']
  return age === '16-17' ? ['personalised_quests', 'location'] : []
}

const badInterests = (list: unknown[]) => list.length > 5 || list.some((i) => !INTERESTS.includes(i as Interest))

export function validateProfile(p: { age_band: unknown; interests: unknown[]; language: unknown }): string[] {
  const errors: string[] = []
  if (!AGE_BANDS.includes(p.age_band as AgeBand)) errors.push('Choose an age band.')
  if (badInterests(p.interests)) errors.push('Choose up to 5 interests.')
  if (!LANGUAGES.includes(p.language as Language)) errors.push('Choose a language.')
  return errors
}

const within = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max

export function validateBrief(b: CampaignBrief): string[] {
  const errors: string[] = []
  if (!b.partner_name.trim() || b.partner_name.length > 60) errors.push('Partner name is required (60 characters).')
  if (!OBJECTIVES.includes(b.objective)) errors.push('Choose an objective.')
  if (!REWARDS.includes(b.reward)) errors.push('Choose a reward.')
  if (badInterests(b.interests)) errors.push('Choose up to 5 interests.')
  if (b.language !== 'any' && !LANGUAGES.includes(b.language)) errors.push('Choose a language.')
  if (!within(b.duration_min, 5, 30)) errors.push('Duration must be 5 to 30 minutes.')
  if (!within(b.alert_cap, 50, 1000)) errors.push('Alert cap must be 50 to 1000.')
  for (const [lang, c] of Object.entries(b.copy)) {
    if (!c.title.trim() || c.title.length > 40) errors.push(`${lang.toUpperCase()} title is required (40 characters).`)
    if (!c.body.trim() || c.body.length > 140) errors.push(`${lang.toUpperCase()} message is required (140 characters).`)
  }
  return errors
}

const ALCOHOL =
  /\b(beer|bere|beri|wine|vin|vodka|whisky|whiskey|gin|rum|cocktail|cocktails|alcohol|alcool|prosecco|champagne|sampanie|tuica|palinca|ursus)\b/

export function hasAlcohol(b: CampaignBrief): boolean {
  const text = [b.partner_name, b.copy.en.title, b.copy.en.body, b.copy.ro.title, b.copy.ro.body].join(' ')
  return ALCOHOL.test(text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())
}

// Stand-in for opted-in adults in the simulated crowd, which has no individual agents.
export function syntheticAudience(occupancies: number[], interests: Interest[], language: Language | 'any'): number {
  const byInterest = interests.length === 0 ? 1 : 1 - 0.75 ** new Set(interests).size
  const byLanguage = { any: 1, ro: 0.7, en: 0.25, other: 0.05 }[language]
  return occupancies.reduce((n, people) => n + Math.floor(people * 0.3 * byInterest * byLanguage), 0)
}

function noise(seed: string): number {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  return (Math.abs(h) % 9) - 4
}

export function showCount(n: number, seed: string): number | null {
  return n < K ? null : Math.max(K, Math.round((n + noise(seed)) / 10) * 10)
}

export function capacityColour(fill: number): Estimate['capacity'] {
  return fill >= 0.8 ? 'red' : fill >= 0.6 ? 'amber' : 'green'
}

export function blockReason(x: { audience: number; fill: number; brief: CampaignBrief; emergency: boolean }): BlockReason | null {
  if (x.emergency) return 'emergency'
  if (hasAlcohol(x.brief)) return 'alcohol'
  if (x.fill >= 0.8) return 'density'
  return x.audience < K ? 'audience' : null
}

export function makeEstimate(x: { audience: number; fill: number; alert_cap: number; seed: string }): Estimate {
  const near = showCount(x.audience, x.seed)
  return {
    near,
    range: [showCount(Math.floor(x.audience * 0.8), x.seed), showCount(Math.floor(x.audience * 1.3), x.seed)],
    to_send: near === null ? null : Math.min(x.alert_cap, near),
    capacity: capacityColour(x.fill),
  }
}

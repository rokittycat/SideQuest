// Rules for profiles and partner quests (docs/superpowers/specs/2026-12-12-partner-quests-design.md).
// Shared by the screens and the mock; supabase/migrations/0008_partner_quests.sql mirrors them.
// No runtime imports, so Node tests can load it.
import type { Lift, LiftGroup } from './targeting'

export type AgeBand = '14-15' | '16-17' | '18+'
export type Language = 'ro' | 'en' | 'other'
export type SwitchName = 'personalised_quests' | 'location' | 'partner_offers'
export type Interest = 'hip-hop' | 'trap' | 'edm' | 'rock' | 'k-pop' | 'gaming' | 'sports' | 'art' | 'rides' | 'comedy'
export type Reward = 'none' | 'fast_lane' | 'sample' | 'merch' | 'ride_pass'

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

export interface QuestText {
  title: string
  body: string
  disclaimer: string // the partner's own words; may be empty
}

export type CampaignType = 'sample' | 'merch' | 'challenge'

export interface CampaignBrief {
  type: CampaignType
  partner_name: string
  stand_id: string
  interests: Interest[]
  language: Language | 'any'
  reward: Reward
  cap: number
  copy: { en: QuestText; ro: QuestText }
}

export type CampaignStatus = 'pending' | 'live' | 'paused' | 'closed' | 'rejected'

export interface Campaign extends CampaignBrief {
  campaign_id: string
  partner_id: string
  status: CampaignStatus // live = approved: it launches and pauses by itself
  created_at: number
  approved_at: number | null
  demo?: boolean // invented for the demo, not a real offer
}

export interface Counts {
  offered: number
  accepted: number
  declined: number
  completed: number
}
export type Results = Record<keyof Counts, number | null>

export interface Estimate {
  near: number | null
  range: [number | null, number | null]
  to_send: number | null
  capacity: 'green' | 'amber' | 'red'
}

export const INTERESTS: Interest[] = ['hip-hop', 'trap', 'edm', 'rock', 'k-pop', 'gaming', 'sports', 'art', 'rides', 'comedy']
export const REWARDS: Reward[] = ['none', 'fast_lane', 'sample', 'merch', 'ride_pass']
export const CAMPAIGN_TYPES: CampaignType[] = ['sample', 'merch', 'challenge']
export const POLICY_VERSION = '2026-12-12'
export const K = 50
export const NEAR_M = 150
export const NEAR_MS = 900_000
export const WALK_MAX = 5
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
const tooLong = (s: string, max: number) => [...s.trim()].length > max

// No filter on brands or wording: the partner's terms with the event cover content, and ops approves.
export function validateBrief(b: CampaignBrief): string[] {
  const errors: string[] = []
  if (!b.partner_name.trim() || tooLong(b.partner_name, 60)) errors.push('Choose a partner.')
  if (!b.stand_id) errors.push('Choose a stand.')
  if (!CAMPAIGN_TYPES.includes(b.type)) errors.push('Choose a campaign type.')
  if (!REWARDS.includes(b.reward)) errors.push('Choose a reward.')
  if (badInterests(b.interests)) errors.push('Choose up to 5 interests.')
  if (b.language !== 'any' && !LANGUAGES.includes(b.language)) errors.push('Choose a language.')
  if (!within(b.cap, 50, 1000)) errors.push('The cap must be 50 to 1000.')
  for (const lang of ['en', 'ro'] as const) {
    const c = b.copy[lang]
    const name = lang.toUpperCase()
    if (!c.title.trim() || tooLong(c.title, 40)) errors.push(`${name} title is required (40 characters).`)
    if (!c.body.trim() || tooLong(c.body, 140)) errors.push(`${name} message is required (140 characters).`)
    if (tooLong(c.disclaimer, 200)) errors.push(`${name} disclaimer can be 200 characters at most.`)
  }
  return errors
}

// The profile rules for a partner item: adults who opted in and fit the activation's audience. A fan who chose
// no interests is into anything. Nearness, the holdout, cooldown and ranking are in targeting.ts.
export function eligible(p: Profile | undefined, t: Pick<CampaignBrief, 'interests' | 'language'>): boolean {
  return (
    !!p && p.age_band === '18+' && p.switches.partner_offers &&
    (t.interests.length === 0 || p.interests.length === 0 || t.interests.some((i) => p.interests.includes(i))) &&
    (t.language === 'any' || t.language === p.language)
  )
}

// The red level of the status scale. Once launched, a quest holds a little longer so it does not flicker.
export function isCrowded(s: { fill: number; wait_min: number; flag: string }, live: boolean): boolean {
  return s.fill >= (live ? 0.7 : 0.8) || s.wait_min >= (live ? 10.5 : 12) || s.flag === 'bottleneck'
}

export function canLaunch(x: {
  crowded: boolean
  walkMin: number
  standFill: number
  nearFills: number[] // game places around the stand, without the crowded one
  emergency: boolean
  live: boolean
}): boolean {
  return (
    !x.emergency && x.crowded && x.walkMin <= WALK_MAX && x.standFill < (x.live ? 0.7 : 0.6) && x.nearFills.every((f) => f < 0.8)
  )
}

export function nearEntities<Z extends { x: number; y: number }>(at: { x: number; y: number }, entities: Z[], m = NEAR_M): Z[] {
  return entities.filter((z) => Math.hypot(z.x - at.x, z.y - at.y) <= m)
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

/**
 * The lift as a partner may see it (k-anonymity, as every partner count): nothing until both groups have K fans,
 * then group sizes rounded with noise (showCount), arrivals at the true rate of those sizes, and whole points.
 * Ops see the exact counts.
 */
export function partnerLift(l: Lift, seed: string): Lift | null {
  const o = showCount(l.offered.fans, seed + 'o')
  const h = showCount(l.holdout.fans, seed + 'h')
  if (o === null || h === null || l.offered.fans < K || l.holdout.fans < K) return null
  const at = (g: LiftGroup, n: number) => ({ fans: n, arrived: Math.round((g.arrived / g.fans) * n) })
  return { offered: at(l.offered, o), holdout: at(l.holdout, h), lift_pts: l.lift_pts === null ? null : Math.round(l.lift_pts) }
}

export function capacityColour(fill: number): Estimate['capacity'] {
  return fill >= 0.8 ? 'red' : fill >= 0.6 ? 'amber' : 'green'
}

export function makeEstimate(x: { audience: number; fill: number; cap: number; seed: string }): Estimate {
  const near = showCount(x.audience, x.seed)
  return {
    near,
    range: [showCount(Math.floor(x.audience * 0.8), x.seed), showCount(Math.floor(x.audience * 1.3), x.seed)],
    to_send: near === null ? null : Math.min(x.cap, near),
    capacity: capacityColour(x.fill),
  }
}

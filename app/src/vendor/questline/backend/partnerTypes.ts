// What the /profile, /partner, /ops and /tap screens need for partner quests. Implemented by the
// in-browser mock (src/mock/partner.ts) and by Supabase (src/backend/partnerSupabase.ts).
import type { Campaign, CampaignBrief, ConsentEntry, Estimate, Profile, Results } from '../lib/partnerRules'
import type { Lift } from '../lib/targeting'
import type { QuestCard, QuestStatus } from '../lib/types'

export type CampaignView = Campaign & {
  launched: boolean
  /** Pushed to a screen right now: inside its 10 minute slot. */
  promoted: boolean
  results: Results
  /** Earlier evenings, hour by hour. */
  trend: { label: string; offered: number; completed: number }[]
  /** Tonight: arrivals at the stand among offered fans against the random holdout (docs/targeting.md). */
  /** Absent (null from SQL) until both groups have K fans; then sizes rounded with noise (partnerLift). */
  lift?: Lift
}
export type OpsCampaignView = CampaignView & { estimate: Estimate }
export interface Mine {
  profile: Profile | null
  log: ConsentEntry[]
}
export type ProfileInput = Pick<Profile, 'age_band' | 'interests' | 'language' | 'switches'>
export type EstimateInput = Pick<CampaignBrief, 'stand_id' | 'interests' | 'language' | 'cap'>
export type SubmitReply = { result: 'pending'; campaign_id: string } | { result: 'rejected'; errors: string[] }
/** The app pop-up for a launched partner quest. */
export interface Popup {
  offer_id: string
  quest: QuestCard
}
export interface Pattern {
  entity_id: string
  fill: number
  wait_min: number
  history: { clock: number; fill: number; wait_min: number }[]
  /** Fill hour by hour on the last earlier evening. */
  past: number[]
}

export interface Position {
  lat: number
  lon: number
  accuracy_m: number
  /** When the phone read it, ms. */
  ts: number
}
export type LocationReply = { result: 'ok' } | { result: 'rejected'; reason: 'bad_request' | 'no_profile' | 'no_consent' | 'clock_skew' }

/** How one quest was targeted: counts and reasons only, never who. */
export interface QuestTargeting {
  quest_id: string
  from_entity: string
  to_entity: string
  campaign_id: string | null
  partner_name: string | null
  status: QuestStatus
  offered: number
  holdout: number
  /** From the latest decision: fans near the source who passed the rules, and those ranked below the slots. */
  eligible: number
  ranked_out: number
  /** Why the others near the source could not get it (targeting.ts Exclusion codes), counted. */
  excluded: Record<string, number>
  /** Reason codes among the offered, counted (reasonText() words them). */
  reasons: Record<string, number>
  lift: Lift
}
export interface TargetingSummary {
  quests: QuestTargeting[]
  /** Every quest tonight together. */
  lift: Lift
  /** Consented phones per place (last 2 minutes, nearest place within 40 m). */
  phones: Record<string, number>
}

export interface PartnerBackend {
  /** The app's position for this wristband. Kept only while the profile's location switch is on. */
  shareLocation(band_id: string, at: Position): Promise<LocationReply>
  /** Ops: positions phones shared in the last 2 minutes, newest first. No band ids. */
  opsLocations(): Promise<Position[]>
  /** Consented phones per place: shared in the last 2 minutes, counted at the nearest place within 40 m. */
  phoneCounts(): Promise<Record<string, number>>
  /** Ops and partners: how each quest was targeted, and the lift against the holdout. Counts only. */
  opsTargeting(): Promise<TargetingSummary>
  getMine(band_id: string): Promise<Mine>
  /** Throws on invalid input. Switches the age band does not allow are forced off. */
  saveProfile(band_id: string, input: ProfileInput): Promise<Profile>
  deleteProfile(band_id: string): Promise<void>
  popup(band_id: string): Promise<Popup | null>
  estimate(partner_id: string, input: EstimateInput): Promise<Estimate | 'too_soon'>
  submit(partner_id: string, brief: CampaignBrief): Promise<SubmitReply>
  partnerCampaigns(stand_id: string): Promise<CampaignView[]>
  patterns(stand_id: string, campaign_id: string): Promise<Pattern[]>
  /** The brand's own switch, e.g. when the merch runs out. False if the campaign is not theirs or not approved. */
  setEnabled(stand_id: string, campaign_id: string, enabled: boolean): Promise<boolean>
  opsCampaigns(): Promise<OpsCampaignView[]>
  opsDecide(campaign_id: string, action: 'approve' | 'reject' | 'end'): Promise<{ result: 'ok' | 'refused' }>
  /** Launches and pauses partner quests. Only the sim host calls it. */
  tick(tab_id: string): Promise<void>
}

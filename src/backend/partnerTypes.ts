// What the /profile, /partner, /ops and /tap screens need for partner campaigns. Implemented by the
// in-browser mock (src/mock/partner.ts) and by Supabase (src/backend/partnerSupabase.ts).
import type { BlockReason, Campaign, CampaignBrief, ConsentEntry, Estimate, Impact, Offer, Profile } from '../lib/partnerRules'

// Partners never get the exact simulated counts; ops does.
export type CampaignView = Omit<Campaign, 'sim'> & { impact: Impact }
export type OpsCampaignView = CampaignView & Pick<Campaign, 'sim'> & { estimate: Estimate }
export interface Mine {
  profile: Profile | null
  log: ConsentEntry[]
  offer: (Offer & Pick<Campaign, 'partner_name' | 'activation_zone' | 'reward' | 'copy'>) | null
}
export type ProfileInput = Pick<Profile, 'age_band' | 'interests' | 'language' | 'switches'>
export type EstimateInput = Pick<CampaignBrief, 'activation_zone' | 'interests' | 'language' | 'alert_cap'>
export type SubmitReply =
  | { result: 'pending' | 'blocked'; campaign_id: string; reason: BlockReason | null }
  | { result: 'rejected'; errors: string[] }
export type DecideReply = { result: 'ok' | 'blocked' | 'refused'; reason?: BlockReason | null }

export interface PartnerBackend {
  getMine(band_id: string): Promise<Mine>
  /** Throws on invalid input. Switches the age band does not allow are forced off. */
  saveProfile(band_id: string, input: ProfileInput): Promise<Profile>
  deleteProfile(band_id: string): Promise<void>
  answerOffer(offer_id: string, band_id: string, interested: boolean): Promise<boolean>
  estimate(partner_id: string, input: EstimateInput): Promise<Estimate | 'too_soon'>
  submit(partner_id: string, brief: CampaignBrief): Promise<SubmitReply>
  partnerCampaigns(partner_id: string): Promise<CampaignView[]>
  opsCampaigns(): Promise<OpsCampaignView[]>
  opsDecide(campaign_id: string, action: 'approve' | 'reject' | 'end'): Promise<DecideReply>
  /** Delivery and expiry. Only the sim host calls it. */
  tick(tab_id: string): Promise<void>
}

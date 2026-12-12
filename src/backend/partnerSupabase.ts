// Partner features on Supabase: one call per function in supabase/migrations/0005_partner.sql.
import { PASSCODE_KEY, getSupabase } from '../lib/supabase'
import type { PartnerBackend } from './partnerTypes'

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

const passcode = () => ({ p_passcode: sessionStorage.getItem(PASSCODE_KEY) ?? '' })

export const supabasePartner: PartnerBackend = {
  getMine: (p_band_id) => rpc('profile_get', { p_band_id }),
  saveProfile: (p_band_id, p_input) => rpc('profile_save', { p_band_id, p_input }),
  async deleteProfile(p_band_id) {
    await rpc('profile_delete', { p_band_id })
  },
  answerOffer: (p_offer_id, p_band_id, p_interested) => rpc('partner_offer_answer', { p_offer_id, p_band_id, p_interested }),
  async estimate(p_partner_id, p_input) {
    const r = await rpc<Awaited<ReturnType<PartnerBackend['estimate']>>>('partner_estimate', { p_partner_id, p_input })
    return r
  },
  submit: (p_partner_id, p_brief) => rpc('partner_submit', { p_partner_id, p_brief }),
  partnerCampaigns: (p_partner_id) => rpc('partner_campaigns', { p_partner_id }),
  opsCampaigns: () => rpc('ops_campaigns', passcode()),
  opsDecide: (p_campaign_id, p_action) => rpc('ops_campaign_decide', { ...passcode(), p_campaign_id, p_action }),
  async tick(p_tab_id) {
    await rpc('partner_tick', { ...passcode(), p_tab_id })
  },
}

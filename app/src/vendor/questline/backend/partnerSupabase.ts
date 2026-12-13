// Partner features on Supabase: one call per function in supabase/migrations/0005 to 0008.
import { callApi } from '../lib/callApi'
import { getPasscode } from '../lib/passcode'
import { getSupabase } from '../lib/supabase'
import type { PartnerBackend, Popup } from './partnerTypes'
import { fromIso } from './supabase'

const rpc = <T>(fn: string, args: Record<string, unknown>) => callApi<T>(getSupabase(), fn, args)

const passcode = () => ({ p_passcode: getPasscode() })

export const supabasePartner: PartnerBackend = {
  getMine: (p_band_id) => rpc('profile_get', { p_band_id }),
  saveProfile: (p_band_id, p_input) => rpc('profile_save', { p_band_id, p_input }),
  shareLocation: (p_band_id, at) =>
    rpc('location_share', { p_band_id, p_lat: at.lat, p_lon: at.lon, p_accuracy_m: at.accuracy_m, p_ts: new Date(at.ts).toISOString() }),
  async deleteProfile(p_band_id) {
    await rpc('profile_delete', { p_band_id })
  },
  async popup(p_band_id) {
    const r = await rpc<any>('partner_pop', { p_band_id })
    return r ? ({ offer_id: r.offer_id, quest: { ...r.quest, expires_at: fromIso(r.quest.expires_at) } } as Popup) : null
  },
  estimate: (p_partner_id, p_input) => rpc('partner_estimate', { p_partner_id, p_input }),
  submit: (p_partner_id, p_brief) => rpc('partner_submit', { p_partner_id, p_brief }),
  partnerCampaigns: (p_stand_id) => rpc('partner_campaigns', { p_stand_id }),
  patterns: (p_stand_id, p_campaign_id) => rpc('partner_patterns', { p_stand_id, p_campaign_id }),
  setEnabled: (p_stand_id, p_campaign_id, p_enabled) => rpc('partner_set_enabled', { p_stand_id, p_campaign_id, p_enabled }),
  opsCampaigns: () => rpc('ops_campaigns', passcode()),
  opsLocations: () => rpc('ops_locations', passcode()),
  phoneCounts: () => rpc('ops_phone_counts', passcode()),
  opsTargeting: () => rpc('ops_targeting', passcode()),
  opsDecide: (p_campaign_id, p_action) => rpc('ops_campaign_decide', { ...passcode(), p_campaign_id, p_action }),
  async tick(p_tab_id) {
    await rpc('partner_tick', { ...passcode(), p_tab_id })
  },
}

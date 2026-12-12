// Where profiles are saved: the same side as the rest of the app (Live: Supabase, Local: the in-browser mock).
import { supabasePartner } from '@vendor/backend/partnerSupabase'
import { mockPartner } from '@vendor/mock/partner'
import type { PartnerBackend } from '@vendor/backend/partnerTypes'
import { mode } from '../live/mode'

export const profiles: PartnerBackend = mode === 'live' ? supabasePartner : mockPartner

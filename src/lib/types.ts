// Shared contract between the screens and the backend (Supabase tap() + engine).
// Mirrors the tap event schema frozen at hour 0 in the product plan.

export type TapType = 'pos' | 'gate' | 'totem' | 'redeem'
export type TapSource = 'sim' | 'audience' | 'nfc'

export interface TapEvent {
  event_id: string
  band_id: string
  zone_id: string
  type: TapType
  ts: number
  source: TapSource
}

export type ZoneKind = 'stage' | 'bar' | 'activation' | 'gate' | 'toilet' | 'topup' | 'totem'

export interface Zone {
  id: string
  name: string
  kind: ZoneKind
  short: string
  capacity: number
  lat: number
  lng: number
  entity_public_id: string
  // Metres east / south of the site centre (same projection as scripts/build-map.py)
  x: number
  y: number
  label: 'above' | 'below' | 'left' | 'right'
}

export type ZoneFlag = 'bottleneck' | 'quiet' | 'exit_surge'

export interface ZoneState {
  zone_id: string
  wait_min: number
  forecast_min: number
  fill: number
  flag: ZoneFlag | null
  confidence: number
  audience_taps: number
}

export type QuestStatus = 'proposed' | 'active' | 'closed'
export type RiskTier = 'low' | 'medium' | 'high'

export interface Quest {
  id: string
  from_zone: string
  to_zone: string
  reward_lei: number
  reward_kind: 'drink_credit' | 'fast_lane'
  title_en: string
  body_en: string
  body_ro: string
  status: QuestStatus
  risk: RiskTier
  window_min: number
  cap: number
  sent: number
  completed: number
  declined: number
  created_at: number
  approve_by: number | null
  expires_at: number | null
  closed_reason: string | null
}

export type OfferStatus = 'offered' | 'accepted' | 'declined' | 'completed' | 'expired'

export interface QuestOffer {
  id: string
  quest_id: string
  band_id: string
  status: OfferStatus
  offered_at: number
  expires_at: number
}

export interface Band {
  band_id: string
  hype: number
  credit_lei: number
  pending_lei: number
  last_offer_at: number | null
}

export type AlertLevel = 'info' | 'warn' | 'critical'

export interface Alert {
  id: string
  ts: number
  sim_clock: number
  level: AlertLevel
  text: string
  quest_id?: string
}

export interface AudienceTap {
  band_id: string
  zone_id: string
  ts: number
  own?: boolean
}

export interface HistoryPoint {
  clock: number
  actual: number
  forecast_no_quest: number
}

export interface LiveState {
  sim: {
    clock: number // simulated minutes since 00:00 of the festival day (may exceed 1440)
    speed: 1 | 10
    running: boolean
    agents: number
  }
  host: { tab_id: string; heartbeat: number } | null
  zones: Record<string, ZoneState>
  quests: Quest[]
  offers: QuestOffer[]
  bands: Record<string, Band>
  alerts: Alert[]
  audience: AudienceTap[]
  history: HistoryPoint[]
  impact: { people_moved: number; queue_min_saved: number }
  emergency: string | null
  seen_events: string[]
}

export type TapReply =
  | { kind: 'ok'; zone_id: string; wait_min: number; message: string }
  | { kind: 'quest'; quest: Quest; offer: QuestOffer }
  | { kind: 'complete'; quest: Quest; reward_lei: number; hype: number; message: string }
  | { kind: 'duplicate'; event_id: string }
  | { kind: 'emergency'; message: string }

// Shared contract between the screens and the backend. Names follow
// docs/tap-contract.md (sections 4 to 6); times are epoch milliseconds in the app
// (the database sends ISO strings on the wire for tap(), the Supabase adapter converts).

export type TapType = 'pos' | 'gate' | 'totem' | 'redeem'
export type TapSource = 'audience' | 'sim' | 'nfc'

export interface TapEvent {
  event_id: string // uuid, generated once per tap and reused on every resend
  band_id: string // uuid
  entity_id: string
  type: TapType
  ts: number // when the tap was made (the sender's clock)
  source: TapSource
  /** The sender's clock when this attempt was sent. Lets a tap kept offline arrive late (0024_late_taps). */
  sent_at?: number
}

export type EntityKind = 'bar' | 'stage' | 'gate' | 'activation' | 'rest' | 'stand'

export interface Wave {
  base: number
  amp: number
  period_min: number // simulated minutes
  phase: number // radians
}

export interface Entity {
  id: string // the entity's UUID
  public_id: string // readable slug, such as nuba-2
  name: string
  short: string
  kind: EntityKind
  capacity: number
  service_rate: number | null // people served per minute (bars, gates)
  quest_allowed: boolean
  idle_fill?: number | null // share of capacity present when nothing is on there
  wave?: Wave | null // brands: a simulated crowd that rises and falls
  polygon: string // SVG path of the building footprint
  lat: number
  lng: number
  // Metres east / south of the site centre (same projection as scripts/build-map.py)
  x: number
  y: number
  label: 'above' | 'below' | 'left' | 'right'
}

export type EntityFlag = 'none' | 'bottleneck' | 'quiet'

export interface EntityState {
  entity_id: string
  occupancy: number // people in the entity
  queue_len: number // people waiting
  wait_min: number
  forecast_wait_10: number
  flag: EntityFlag
  confidence: number
  /** v2 planner: why a flagged bar has no quest yet, in plain words (null when it is not holding) */
  hold?: string | null
  audience_taps: number
  fill: number // density = occupancy / capacity
}

export type QuestStatus = 'proposed' | 'approved' | 'closed_full' | 'closed_expired' | 'closed_by_ops'
export type RiskTier = 'low' | 'medium' | 'high'

export const isOpenQuest = (q: Pick<Quest, 'status'>) => q.status === 'proposed' || q.status === 'approved'

export interface QuestCopy {
  title: string
  body: string
}

// Set on a partner's activation; crowd quests have neither.
export interface QuestPartner {
  demo?: boolean
  name: string
  reward: 'none' | 'fast_lane' | 'sample' | 'merch' | 'ride_pass'
  disclaimer: { en: string; ro: string } // the partner's own words
  promo_until?: number // end of the 10 minute promotion slot
  alcohol?: boolean // the item is alcohol: 18+ only, never on the LED (src/lib/sponsors.ts)
  item?: { en: string; ro: string } // the reward as the quest names it ("a free play-zone token"); every screen shows this
}

export interface Quest {
  campaign_id?: string | null
  partner?: QuestPartner | null
  quest_id: string
  from_entity: string
  to_entity: string
  title: string
  body: string
  copy: { en?: QuestCopy; ro?: QuestCopy }
  window_min: number
  walk_min?: number // the walk the quest's copy states; every screen shows this, none recomputes it
  reward_lei?: number // v2 planner: what the partner's item on this crowd quest is worth (the partner's cost; fans never see it)
  cap: number
  accepts: number // includes simulated agents
  completed: number
  declined: number
  status: QuestStatus
  risk_tier: RiskTier
  expires_at: number // proposed: approval deadline; approved: end of the quest
  created_at: number
  closed_at: number | null
  closed_reason: string | null
}

// The quest as shown on a card (tap reply, variant B)
export interface QuestCard {
  campaign_id?: string | null
  partner?: QuestPartner | null
  quest_id: string
  title: string
  body: string
  copy?: Quest['copy']
  from_entity: string
  to_entity: string
  window_min: number
  expires_at: number
}

export type OfferState = 'shown' | 'accepted' | 'declined' | 'completed' | 'expired'

export interface QuestOffer {
  offer_id: string
  quest_id: string
  band_id: string
  state: OfferState
  shown_at: number
  accepted_at: number | null
  completed_at: number | null
  deadline_at: number | null // accepted_at + window_min
  expires_at: number // how long the card can be answered
  reasons?: string[] // why this fan was picked (src/lib/targeting.ts), e.g. near_tap, likes:hip-hop, walk:2
  ended?: EndedReason // why a card ended before its own timer (endedReason in src/lib/targeting.ts)
}

/**
 * Why a card ended early, for the fan app's words: filled (others took every place), dest_full (the destination
 * filled up), ops (ended by ops), partner (the partner paused or ran out), profile (the fan's profile no longer
 * fits), window (the quest's time ran out), cleared (the queue went back to normal), replaced (the engine found a
 * better destination).
 */
export type EndedReason = 'filled' | 'dest_full' | 'ops' | 'partner' | 'profile' | 'window' | 'cleared' | 'replaced'

/** One targeting decision, logged when it is made (src/lib/targeting.ts). Never shown with the band id. */
export interface TargetingRow {
  quest_id: string
  band_id: string
  at: number
  group: 'offered' | 'holdout'
  /** Holdout only: they would have ranked inside the slots, so they compare fairly with the offered. */
  would_offer?: boolean
  reasons: string[]
  score: number
  /** When the band tapped the quest's destination after the decision, inside the quest's window. */
  arrived_at: number | null
}

export interface TargetingLog {
  rows: TargetingRow[]
  /** The latest decision per quest: how many were eligible, ranked below the slots, or excluded and why. */
  last: Record<string, { at: number; eligible: number; ranked_out: number; excluded: Record<string, number> }>
}

export interface Band {
  band_id: string
  hype_level: number // 0 to 5, cosmetic
  last_interrupt_at: number | null
  last_tap?: { entity_id: string; at: number } // mock only: who is near a partner activation
}

export type AlertLevel = 'info' | 'warn' | 'critical'

export interface Alert {
  id: string
  ts: number
  sim_clock: number
  level: AlertLevel
  text: string
  quest_id?: string | null
}

export interface AudienceTap {
  band_id: string // hashed in Supabase mode
  entity_id: string
  ts: number
  own?: boolean
}

export interface HistoryPoint {
  clock: number
  actual: number
  forecast_no_quest: number
}

// What the mock keeps per tap so a resend returns the stored reply (spec 6, step 3)
export interface TapLogEntry {
  event_id: string
  band_id: string
  at: number
  /** capture time on the server clock, for taps sent with sent_at (the rate limit counts by it) */
  cap?: number
  reply: TapReply
}

export interface LiveState {
  /** Mock only: the latest taps from /admin (Supabase keeps them in sim_taps). */
  feed?: { tab_id: string; at: number; taps: Record<string, number>; baseline?: number } | null
  sim: {
    clock: number // simulated minutes since 00:00 of the festival day
    speed: 1 | 10
    running: boolean
    agents: number
    epoch?: number // bumped on every reset (Supabase), so the sim host restarts from the database
    pace?: number // mock only: presenter pace, a share of 1x (0.5 = half speed)
    held?: boolean // mock only: Hold, the festival clock is frozen
    driven?: boolean // a presenter drives this night: at its end it stops (Night over), no loop
    night?: number // mock only: which loop of the demo night this is, from 1
  }
  host: { tab_id: string; heartbeat: number } | null
  entities: Record<string, EntityState>
  quests: Quest[]
  offers: QuestOffer[]
  bands: Record<string, Band>
  alerts: Alert[]
  audience: AudienceTap[]
  history: HistoryPoint[]
  impact: { people_moved: number; queue_min_saved: number }
  emergency: string | null
  outdated?: boolean // the database knows fewer places than the app: it needs the latest migrations
  tap_log: TapLogEntry[] // mock only
  targeting?: TargetingLog // mock only: who was offered or held out (Supabase: target_decisions)
}

export type RejectReason = 'unknown_entity' | 'bad_request' | 'clock_skew' | 'too_old' | 'rate_limited'

// tap() reply (spec 5.2). Always returned, never thrown, for a valid request.
export type TapReply =
  | { result: 'ok'; tap_id: string; entity: { entity_id: string; wait_min: number }; note?: string; duplicate?: boolean }
  | { result: 'quest'; tap_id: string; offer_id: string; quest: QuestCard; duplicate?: boolean }
  | { result: 'quest_complete'; tap_id: string; hype_level: number; quest_id: string; duplicate?: boolean }
  | { result: 'rejected'; reason: RejectReason; duplicate?: boolean }

// quest_accept / quest_decline reply (spec 5.3)
export type OfferReply =
  | { result: 'accepted'; offer_id: string; deadline_at: number }
  | { result: 'declined'; offer_id: string }
  | { result: 'closed'; reason: 'full' | 'expired' | 'ops' }
  | { result: 'already_done'; state: OfferState }
  | { result: 'rejected'; reason: 'bad_request' }

export type OpsApproveReply =
  | { result: 'approved'; quest_id: string }
  | { result: 'refused'; reason: 'not_proposed' | 'expired' | 'density' }

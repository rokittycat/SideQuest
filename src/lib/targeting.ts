// Who gets an offer (docs/targeting.md). The engine, or a campaign's stock, decides how many (slots);
// this decides which fans, from those near the quest's source queue. supabase/migrations/0025_targeting.sql
// holds the same rules. No runtime imports, so Node tests can load it.
import type { Interest, Language, Profile } from './partnerRules'
import type { EndedReason } from './types'

/** Tapped the source's reader this recently: still in or by the queue. */
export const NEAR_TAP_MS = 5 * 60_000
/** Tapped this recently: just joined the queue, so the whole wait is still ahead. */
export const JUST_JOINED_MS = 2 * 60_000
/** A consented phone this close to the source counts as near it ... */
export const NEAR_PHONE_M = 40
/** ... when its position is this fresh. */
export const PHONE_FRESH_MS = 2 * 60_000
/** No second offer to the same band within this time (same as the tap rules). */
export const COOLDOWN_MS = 3 * 60_000
/** Share of eligible fans held out of each partner campaign quest at random, to measure lift. */
export const HOLDOUT_SHARE = 0.1
/** Walking pace for distances from a phone position, metres per minute (with crowds). */
export const WALK_M_PER_MIN = 70

export interface Point {
  x: number
  y: number
}

/** What a quest asks of its audience. */
export interface Target {
  quest_id: string
  /** A partner item (a campaign, or a reward funded by a partner): 18+ and opted in to partner offers. */
  partner: boolean
  /** A partner campaign: the only kind with a holdout. A crowd quest ops approved is never held out: it moves
   * people for queue and safety reasons, and the engine's no-quest forecast is its baseline. */
  campaign?: boolean
  /** The destination or the item is alcohol: never to under-18s, never on the LED. */
  alcohol: boolean
  /** The audience the partner chose; empty is everyone. */
  interests: Interest[]
  language: Language | 'any'
  /** Forecast wait at the source queue, minutes. */
  source_wait_min: number
  /** Walk from the source to the destination, minutes. */
  walk_min: number
  dest: Point
}

export interface Candidate {
  band_id: string
  profile: Profile | null
  /** Since the band's last tap at the source reader, ms; null if none in NEAR_TAP_MS. */
  tap_ms: number | null
  /** The band's fresh consented phone position; null if none. */
  phone: Point | null
  /** Metres from the phone to the source; null without a phone. */
  phone_m: number | null
  offers_tonight: number
  /** Since the band's last offer, ms; null if none. */
  last_offer_ms: number | null
  /** Already offered or held out for this quest, or another quest to the same destination tonight. */
  decided: boolean
  /**
   * A real fan's phone in a demo full of simulated fans: ranked ahead of every simulated fan, so the presenter sees
   * the offer. At a festival every fan is real and nobody has this.
   */
  first?: boolean
  /** A real fan's first quest since linking the band (never a simulated fan): never held out, and left out of the lift. */
  welcome?: boolean
}

export type Exclusion =
  | 'not_near' | 'decided' | 'cooldown' | 'no_profile' | 'not_opted_in' | 'under_18' | 'alcohol_under_18' | 'language' | 'audience'

export const EXCLUSIONS: Exclusion[] = [
  'not_near', 'decided', 'cooldown', 'no_profile', 'not_opted_in', 'under_18', 'alcohol_under_18', 'language', 'audience',
]

export interface Pick {
  band_id: string
  score: number
  /** Reason codes, such as near_tap, likes:hip-hop, just_joined, walk:2, first_tonight. */
  reasons: string[]
}

export interface Decision {
  offered: Pick[]
  /** Held out at random. would_offer: they would have ranked inside the slots, so they compare fairly. */
  holdout: (Pick & { would_offer: boolean })[]
  /** Eligible, not held out, but ranked below the slots. */
  ranked_out: number
  excluded: Partial<Record<Exclusion, number>>
}

const isNear = (c: Candidate) => c.tap_ms !== null || (c.phone_m !== null && c.phone_m <= NEAR_PHONE_M)

/** The hard rules, in order. Null when the fan may get this quest. */
export function exclusion(t: Target, c: Candidate): Exclusion | null {
  if (!isNear(c)) return 'not_near'
  if (c.decided) return 'decided'
  if (c.last_offer_ms !== null && c.last_offer_ms < COOLDOWN_MS) return 'cooldown'
  const p = c.profile
  // a crowd quest needs no profile when the fan tapped the reader; a phone is only shared with a profile
  if (t.alcohol && p?.age_band !== '18+') return p ? 'alcohol_under_18' : 'no_profile'
  if (t.partner) {
    if (!p) return 'no_profile'
    if (p.age_band !== '18+') return 'under_18'
    if (!p.switches.partner_offers) return 'not_opted_in'
  }
  if (p && t.language !== 'any' && p.language !== t.language) return 'language'
  // the partner's audience; a fan who chose no interests is into anything
  if (p && t.interests.length && p.interests.length && !t.interests.some((i) => p.interests.includes(i))) return 'audience'
  return null
}

/** Interests may be used for a partner item (partner offers on) or a crowd quest (personalised quests on). */
const mayUseInterests = (t: Target, p: Profile | null) => !!p && (t.partner ? p.switches.partner_offers : p.switches.personalised_quests)

/** The soft score: interest fit, most to gain, a short walk, fewest offers tonight. Every point has a reason. */
export function score(t: Target, c: Candidate): Pick {
  const reasons: string[] = [c.tap_ms !== null ? 'near_tap' : 'near_phone']
  let s = 0
  const liked = mayUseInterests(t, c.profile) ? t.interests.filter((i) => c.profile!.interests.includes(i)) : []
  if (liked.length) {
    s += 2 * Math.min(2, liked.length)
    reasons.push(`likes:${liked[0]}`)
  }
  if (c.tap_ms !== null && c.tap_ms <= JUST_JOINED_MS && t.source_wait_min >= 5) {
    s += Math.min(3, t.source_wait_min / 5)
    reasons.push('just_joined')
  }
  const walk = c.phone ? Math.hypot(c.phone.x - t.dest.x, c.phone.y - t.dest.y) / WALK_M_PER_MIN : t.walk_min
  s += Math.max(0, 6 - walk) / 2
  reasons.push(`walk:${Math.max(1, Math.round(walk))}`)
  s -= c.offers_tonight
  if (c.offers_tonight === 0) reasons.push('first_tonight')
  return { band_id: c.band_id, score: Math.round(s * 100) / 100, reasons }
}

/** A number in [0, 1) that is the same for the same text: random per quest and band, and reproducible. */
export function unit(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return ((h >>> 0) % 1_000_000) / 1_000_000
}

export const inHoldout = (seed: string, quest_id: string, band_id: string, share = HOLDOUT_SHARE) =>
  unit(`${seed}:${quest_id}:${band_id}`) < share

/** Picks which fans get the quest: hard rules, then a random holdout, then the best `slots` by score. */
export function decide(t: Target, candidates: Candidate[], slots: number, seed: string, share = HOLDOUT_SHARE): Decision {
  const excluded: Decision['excluded'] = {}
  const eligible: Pick[] = []
  const welcome = new Set<string>()
  const first = new Set(candidates.filter((c) => c.first).map((c) => c.band_id))
  for (const c of candidates) {
    const why = exclusion(t, c)
    if (why) excluded[why] = (excluded[why] ?? 0) + 1
    else {
      const pick = score(t, c)
      if (c.welcome) {
        welcome.add(c.band_id)
        pick.reasons.push('welcome')
      }
      eligible.push(pick)
    }
  }
  // real phones in a demo first, then best first; ties are broken at random, but the same way every time
  const lead = (p: Pick) => (first.has(p.band_id) ? 1 : 0)
  const ranked = eligible.sort((a, b) => lead(b) - lead(a) || b.score - a.score || unit(seed + a.band_id) - unit(seed + b.band_id))
  const held = t.campaign ? ranked.filter((p) => !welcome.has(p.band_id) && inHoldout(seed, t.quest_id, p.band_id, share)) : []
  const rest = ranked.filter((p) => !held.includes(p))
  const n = Math.max(0, Math.floor(slots))
  const offered = rest.slice(0, n)
  const bar = offered.length < n ? -Infinity : (offered.at(-1)?.score ?? Infinity)
  return {
    offered,
    holdout: held.map((p) => ({ ...p, would_offer: p.score >= bar })),
    ranked_out: rest.length - offered.length,
    excluded,
  }
}

const INTEREST_WORD: Record<string, string> = { 'hip-hop': 'hip-hop', trap: 'trap', edm: 'EDM', rock: 'rock', 'k-pop': 'K-pop' }

/** "near Ursus Beer Station · likes hip-hop · 2 min walk": what ops and partners may see (never who). */
export function reasonText(reasons: string[], place: string): string {
  return reasons
    .map((r) => {
      const [code, arg] = r.split(':')
      if (code === 'near_tap') return `at the ${place} reader`
      if (code === 'near_phone') return `phone near ${place}`
      if (code === 'likes') return `likes ${INTEREST_WORD[arg] ?? arg}`
      if (code === 'just_joined') return 'just joined the queue'
      if (code === 'walk') return `${arg} min walk`
      if (code === 'first_tonight') return 'first offer tonight'
      if (code === 'welcome') return 'first quest since linking'
      return r
    })
    .join(' · ')
}

/** Counts reason codes over many offers (walk:n is grouped as walk), for /ops and partners. */
export function reasonCounts(lists: string[][]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const list of lists) for (const r of list) {
    const k = r.startsWith('walk:') ? 'walk' : r
    out[k] = (out[k] ?? 0) + 1
  }
  return out
}

export interface LiftGroup {
  fans: number
  arrived: number
}
/** Arrivals at the destination among offered fans against the comparable holdout (would have been offered). */
export interface Lift {
  offered: LiftGroup
  holdout: LiftGroup
  /** Percentage points; null until both groups have fans. */
  lift_pts: number | null
}

export function lift(all: { group: 'offered' | 'holdout'; would_offer?: boolean; arrived_at?: number | null; reasons?: string[] }[]): Lift {
  const rows = all.filter((r) => !r.reasons?.includes('welcome')) // a welcome quest could not be held out: not comparable
  const g = (rs: typeof rows): LiftGroup => ({ fans: rs.length, arrived: rs.filter((r) => r.arrived_at != null).length })
  const offered = g(rows.filter((r) => r.group === 'offered'))
  const holdout = g(rows.filter((r) => r.group === 'holdout' && r.would_offer !== false))
  const rate = (x: LiftGroup) => x.arrived / x.fans
  return {
    offered, holdout,
    lift_pts: offered.fans && holdout.fans ? Math.round((rate(offered) - rate(holdout)) * 1000) / 10 : null,
  }
}

/** Consented phones per place: the nearest place within NEAR_PHONE_M, positions from the last 2 minutes. */
export function phoneCounts(phones: (Point & { age_ms: number })[], places: (Point & { id: string })[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of phones) {
    if (p.age_ms > PHONE_FRESH_MS) continue
    let best: string | null = null
    let bestM = NEAR_PHONE_M
    for (const z of places) {
      const m = Math.hypot(z.x - p.x, z.y - p.y)
      if (m <= bestM) [best, bestM] = [z.id, m]
    }
    if (best) out[best] = (out[best] ?? 0) + 1
  }
  return out
}

/** Why a card ended early, from its quest (SQL target_ended mirrors it). An open quest: the accept was refused. */
export function endedReason(q: { status: string; closed_reason: string | null; campaign_id?: string | null; accepts: number; cap: number }): EndedReason {
  const why = q.closed_reason ?? ''
  // the planner's own closes (src/engine/v2/adapter.ts) are closed_expired, older ones closed_by_ops: the reason says why
  if (q.status === 'closed_expired' || q.status === 'closed_by_ops') {
    if (why === 'queue back to normal') return 'cleared'
    if (why === 'better destination found') return 'replaced'
  }
  if (q.status === 'closed_expired') return q.campaign_id && why === 'paused' ? 'partner' : 'window'
  if (q.status === 'closed_full') return why === 'cap reached' ? 'filled' : 'dest_full'
  if (q.status === 'closed_by_ops') {
    if (why === 'planned window done') return 'window'
    return q.campaign_id && !/ops/.test(why) ? 'partner' : 'ops'
  }
  return !q.campaign_id && q.accepts >= q.cap ? 'filled' : 'profile'
}

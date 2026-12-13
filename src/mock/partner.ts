// In-browser stand-in for the partner tables and functions (supabase/migrations/0008_partner_quests.sql).
import type { OpsCampaignView, PartnerBackend, Popup, Position, QuestTargeting } from '../backend/partnerTypes'
import { SKEW_MS } from './tapRules'
import mocks from '../data/mocks.json'
import { uuid } from '../lib/band'
import {
  ESTIMATE_GAP_MS, NEAR_MS, POLICY_VERSION, allowedSwitches, canLaunch, eligible, isCrowded, makeEstimate, nearEntities,
  partnerLift, showCount, syntheticAudience, validateBrief, validateProfile,
  type Campaign, type CampaignBrief, type ConsentEntry, type Profile, type SwitchName,
} from '../lib/partnerRules'
import { PARTNERS, STAND_BY_ID } from '../lib/partners'
import type { LiveState, Quest } from '../lib/types'
import { ENTITIES, ENTITY_BY_ID, walkMinutes } from '../lib/entities'
import { alcoholAt, competes } from '../lib/sponsors'
import { HOLDOUT_SHARE, endedReason, lift, reasonCounts, unit } from '../lib/targeting'
import { getState, update as updateGame } from './store'
import { routed } from './director'
import { noteArrival, offerAtTap, phoneCounts, targetRound } from './targeting'

const KEY = 'questline:partner:v4'
const LAUNCH_MS = 24 * 3_600_000
const PROMO_MS = 10 * 60_000
const crowdFirst = (game: LiveState, o: { quest_id: string }) => (game.quests.find((q) => q.quest_id === o.quest_id)?.campaign_id ? 1 : 0)
const promoting = (q: Quest) => q.status === 'approved' && (q.partner?.promo_until ?? 0) > Date.now()
const HISTORY_MIN = 30
const LOCATION_FRESH_MS = 2 * 60_000 // ops_locations shows the last 2 minutes

export interface PartnerState {
  profiles: Record<string, Profile>
  log: Record<string, ConsentEntry[]>
  locations: Record<string, Position> // latest only, per band
  campaigns: Campaign[]
  estimated: Record<string, number> // partner_id -> last estimate
  history: { entity_id: string; clock: number; fill: number; wait_min: number }[]
  secret: string // seeds the noise, so a partner cannot work it out; also seeds the holdout draw
  holdout: number // share of eligible fans held out of each quest (targeting.ts HOLDOUT_SHARE)
}

const empty = (): PartnerState => ({ profiles: {}, log: {}, locations: {}, campaigns: [], estimated: {}, history: [], secret: uuid(), holdout: HOLDOUT_SHARE })

const night = (h: number) => (h < 6 ? h + 24 : h) // hours after midnight belong to the same evening
const PAST = new Map(mocks.campaigns.map((c) => [c.campaign_id, mocks.history.filter((h) => h.campaign_id === c.campaign_id)]))
const LAST_DAY = mocks.crowds.reduce((a, c) => (c.day > a ? c.day : a), '')

// What a reset goes back to: the demo fans, with every demo campaign on.
function demoState(): PartnerState {
  const d = empty()
  for (const f of mocks.fans) {
    d.profiles[f.band_id] = {
      band_id: f.band_id, age_band: f.age_band as Profile['age_band'], interests: f.interests as Profile['interests'],
      language: f.language as Profile['language'],
      switches: { personalised_quests: false, location: false, partner_offers: f.partner_offers },
    }
  }
  d.campaigns = (mocks.campaigns as unknown as Campaign[]).map((c) => ({
    ...c, partner_id: c.stand_id, status: 'live', created_at: 0, approved_at: 1, demo: true,
  }))
  return d
}

function load(): PartnerState {
  const d = demoState()
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const k of Object.keys(d) as (keyof PartnerState)[]) {
      if (raw?.[k] != null && typeof raw[k] === typeof d[k] && Array.isArray(raw[k]) === Array.isArray(d[k])) Object.assign(d, { [k]: raw[k] })
    }
  } catch {
    // corrupted: start fresh
  }
  return d
}

function update<T>(fn: (d: PartnerState) => T): T {
  const d = load()
  const result = fn(d)
  localStorage.setItem(KEY, JSON.stringify(d))
  return result
}

export const resetPartner = () => localStorage.removeItem(KEY)

// game places around a stand; other brands do not count
const GAME_ENTITIES = ENTITIES.filter((z) => z.kind !== 'stand')
const near = (stand_id: string) => (STAND_BY_ID[stand_id] ? nearEntities(STAND_BY_ID[stand_id], GAME_ENTITIES) : [])

function lastEntity(game: LiveState, band_id: string) {
  const last = game.bands[band_id]?.last_tap
  return last && Date.now() - last.at <= NEAR_MS ? last.entity_id : null
}

const fillOf = (game: LiveState, entity: string) => game.entities[entity]?.fill ?? 0
const maxFill = (game: LiveState, stand_id: string) => Math.max(0, ...near(stand_id).map((z) => fillOf(game, z.id)))

function audience(d: PartnerState, game: LiveState, t: Pick<CampaignBrief, 'stand_id' | 'interests' | 'language'>) {
  const ids = near(t.stand_id).map((z) => z.id)
  const real = Object.values(d.profiles).filter((p) => eligible(p, t) && ids.includes(lastEntity(game, p.band_id) ?? '')).length
  return real + syntheticAudience(ids.map((id) => game.entities[id]?.occupancy ?? 0), t.interests, t.language)
}

const arrivals = (game: LiveState, campaign_id: string) =>
  game.quests.filter((q) => q.campaign_id === campaign_id).reduce((n, q) => n + q.completed, 0)

export const card = (q: Quest, expires_at: number): Popup['quest'] => ({
  quest_id: q.quest_id, title: q.title, body: q.body, copy: q.copy, from_entity: q.from_entity, to_entity: q.to_entity,
  window_min: q.window_min, expires_at, campaign_id: q.campaign_id, partner: q.partner,
})

/** Whether the fan may still hold this partner quest (profile checked again on accept and on every pop-up). */
export function mayTake(band_id: string, campaign_id: string): boolean {
  const d = load()
  const c = d.campaigns.find((x) => x.campaign_id === campaign_id)
  return c?.status === 'live' && eligible(d.profiles[band_id], c)
}

/** Completion only needs the profile to still fit: an accepted offer outlives its campaign. */
export function stillFits(band_id: string, campaign_id: string): boolean {
  const d = load()
  const c = d.campaigns.find((x) => x.campaign_id === campaign_id)
  return !!c && eligible(d.profiles[band_id], c)
}

/** Accepting reserves nothing: the campaign must still be on and in stock when the fan arrives. */
export function inStock(game: LiveState, campaign_id: string): boolean {
  const c = load().campaigns.find((x) => x.campaign_id === campaign_id)
  return c?.status === 'live' && c.cap > arrivals(game, campaign_id)
}

/** The partner state as stored, for the targeting rules (read-only). */
export const readPartner = (): PartnerState => load()

function closeLaunch(game: LiveState, q: Quest, status: 'closed_expired' | 'closed_by_ops', reason: string) {
  q.status = status
  q.closed_reason = reason
  q.closed_at = Date.now()
  for (const o of game.offers) if (o.quest_id === q.quest_id && o.state === 'shown') Object.assign(o, { state: 'expired', ended: endedReason(q) })
}

function launchOrPause(d: PartnerState, game: LiveState) {
  const now = Date.now()
  for (const c of d.campaigns) {
    if (c.status !== 'live') continue
    const stand = STAND_BY_ID[c.stand_id]
    if (!stand) continue
    if (arrivals(game, c.campaign_id) >= c.cap) {
      c.status = 'closed'
      for (const q of game.quests) if (q.campaign_id === c.campaign_id && q.status === 'approved') closeLaunch(game, q, 'closed_by_ops', 'cap reached')
      continue
    }
    const wasOn = game.quests.some((q) => q.campaign_id === c.campaign_id && q.status === 'approved')
    // never from a sponsor's place to its competitor in the same category (src/lib/sponsors.ts)
    for (const source of ENTITIES.filter((z) => z.quest_allowed && z.id !== c.stand_id && !competes(z.id, c.stand_id))) {
      const walk = walkMinutes(source.id, c.stand_id)
      const q = game.quests.find((x) => x.campaign_id === c.campaign_id && x.from_entity === source.id && x.status === 'approved')
      const ok = canLaunch({
        crowded: isCrowded(game.entities[source.id], !!q), walkMin: walk, standFill: fillOf(game, c.stand_id), live: !!q,
        nearFills: near(c.stand_id).filter((z) => z.id !== source.id).map((z) => fillOf(game, z.id)),
        emergency: !!game.emergency,
      })
      // relaunching reopens the same record, so the list does not grow however often the crowd moves
      const paused = ok && !q
        ? game.quests.find((x) => x.campaign_id === c.campaign_id && x.from_entity === source.id && x.status !== 'approved')
        : undefined
      if (paused) {
        Object.assign(paused, { status: 'approved', closed_at: null, closed_reason: null, expires_at: now + LAUNCH_MS })
      } else if (ok && !q) {
        game.quests.push({
          quest_id: uuid(), from_entity: source.id, to_entity: c.stand_id, campaign_id: c.campaign_id,
          partner: {
            name: c.partner_name, demo: c.demo, reward: c.reward, disclaimer: { en: c.copy.en.disclaimer, ro: c.copy.ro.disclaimer },
            alcohol: alcoholAt(c.stand_id),
          },
          title: c.copy.en.title, body: c.copy.en.body, copy: c.copy,
          window_min: Math.ceil(walk * 1.5) + 2, cap: 1_000_000, accepts: 0, completed: 0, declined: 0,
          status: 'approved', risk_tier: 'low', expires_at: now + LAUNCH_MS, created_at: now, closed_at: null, closed_reason: null,
        })
      } else if (!ok && q) closeLaunch(game, q, 'closed_expired', 'paused')
    }
    // a promotion is one 10 minute slot: it starts when a campaign with nothing on screen is switched on
    const mine = game.quests.filter((q) => q.campaign_id === c.campaign_id)
    if (mine.some((q) => q.status === 'approved')) {
      const last = Math.max(0, ...mine.map((q) => q.partner?.promo_until ?? 0))
      const promo_until = last > now || (last && wasOn) ? last : now + PROMO_MS
      for (const q of mine) q.partner = { ...q.partner!, promo_until }
    }
  }
  const clock = game.sim.clock
  if (!d.history.some((h) => h.clock > clock - 1 && h.clock <= clock)) {
    // one sample per festival minute; samples from before a reset are dropped
    d.history = d.history.filter((h) => h.clock <= clock && h.clock > clock - 120)
    for (const z of Object.values(game.entities)) d.history.push({ entity_id: z.entity_id, clock, fill: z.fill, wait_min: z.wait_min })
  }
}

// A number from 0 to 9, evenly spread, that is always the same for the same text (FNV, as the holdout uses:
// the old h*31+c mod 10 was uneven, so "6 in 10 accept" and "1 in 10 walks anyway" were not those rates).
const roll = (s: string) => Math.min(9, Math.floor(unit(s) * 10))

// Simulated fans: those standing at a launched quest's source are ranked like everyone else (targeting.ts),
// at most five offers a tick. Six in ten accept, and seven in ten of those walk to the stand (10 real seconds per
// walking minute). One in ten held-out fans walks there anyway, so the lift on screen is against a baseline.
// All of it is simulated and labelled so.
const DEMO_FANS = new Map(mocks.fans.map((f) => [f.band_id, f]))
const rolled = new Set<string>() // held-out simulated fans already given their one chance to walk over
function demoFans(d: PartnerState, game: LiveState) {
  if (game.emergency || game.feed) return // with /admin in use, its fans tap for real
  const now = Date.now()
  const atSource = (q: Quest) => (q.campaign_id ? mocks.fans.filter((f) => f.entity_id === q.from_entity) : [])
    .map((f) => ({ band_id: f.band_id, tap_ms: roll('tap' + f.band_id) * 30_000 })) // tapped there 0 to 4.5 minutes ago
  for (const offer of targetRound(game, d, now, atSource, 5)) {
    if (!DEMO_FANS.has(offer.band_id)) continue // a real fan answers on their own phone
    const q = game.quests.find((x) => x.quest_id === offer.quest_id)!
    if (roll(offer.band_id + q.campaign_id) < 6) {
      offer.state = 'accepted'
      offer.accepted_at = now
      offer.deadline_at = now + q.window_min * 60_000
      q.accepts++
    } else {
      offer.state = 'declined'
      q.declined++
    }
  }
  for (const o of game.offers) {
    if (o.state !== 'accepted' || !DEMO_FANS.has(o.band_id)) continue
    const q = game.quests.find((x) => x.quest_id === o.quest_id)!
    if (!q.campaign_id || now - (o.accepted_at ?? 0) < walkMinutes(q.from_entity, q.to_entity) * 10_000) continue
    if (roll('arrive' + o.band_id + q.campaign_id) >= 7) continue // never gets there
    const c = d.campaigns.find((x) => x.campaign_id === q.campaign_id)
    if (c?.status === 'live' && c.cap > arrivals(game, c.campaign_id)) {
      o.state = 'completed'
      o.completed_at = now
      q.completed++
      noteArrival(game, o.band_id, q.to_entity, now)
    } else o.state = 'expired'
  }
}

// One in ten held-out simulated fans walks to the place anyway, whoever made the night (this tick or /admin's feed),
// so the lift is measured against a base rate and not against zero. Simulated, and labelled so.
function heldOutWalk(game: LiveState) {
  const now = Date.now()
  for (const r of game.targeting?.rows ?? []) {
    if (r.group !== 'holdout' || r.arrived_at !== null || !DEMO_FANS.has(r.band_id) || rolled.has(r.quest_id + r.band_id)) continue
    const q = game.quests.find((x) => x.quest_id === r.quest_id)
    if (!q || now - r.at < walkMinutes(q.from_entity, q.to_entity) * 10_000) continue
    rolled.add(r.quest_id + r.band_id)
    if (roll('organic' + r.band_id + q.quest_id) === 0) noteArrival(game, r.band_id, q.to_entity, now)
  }
}

function view(d: PartnerState, game: LiveState, c: Campaign) {
  const quests = game.quests.filter((q) => q.campaign_id === c.campaign_id)
  const offers = game.offers.filter((o) => quests.some((q) => q.quest_id === o.quest_id))
  const past = c.demo ? (PAST.get(c.campaign_id) ?? []) : []
  const before = (k: 'offered' | 'accepted' | 'declined' | 'completed') => past.reduce((n, h) => n + h[k], 0)
  const show = (n: number, k: 'offered' | 'accepted' | 'declined' | 'completed') => showCount(before(k) + n, d.secret + c.campaign_id + k)
  return {
    ...c,
    launched: quests.some((q) => q.status === 'approved'),
    // a partner sees it k-anonymised (ops see exact counts in opsTargeting)
    lift: partnerLift(lift((game.targeting?.rows ?? []).filter((r) => quests.some((q) => q.quest_id === r.quest_id))), d.secret + c.campaign_id) ?? undefined,
    promoted: quests.some(promoting),
    trend: [...past]
      .sort((a, b) => a.day.localeCompare(b.day) || night(a.hour) - night(b.hour))
      .map((h) => ({ label: `${h.day.slice(5)} ${String(h.hour).padStart(2, '0')}`, offered: h.offered, completed: h.completed })),
    results: {
      offered: show(offers.length, 'offered'),
      accepted: show(offers.filter((o) => o.accepted_at).length, 'accepted'),
      declined: show(offers.filter((o) => o.state === 'declined').length, 'declined'),
      completed: show(offers.filter((o) => o.completed_at).length, 'completed'),
    },
  }
}

const estimateFor = (d: PartnerState, game: LiveState, t: Parameters<typeof audience>[2], cap: number, seed: string) =>
  makeEstimate({ audience: audience(d, game, t), fill: maxFill(game, t.stand_id), cap, seed: d.secret + seed })

/** The partner calls, run in this tab. Screens use `mockPartner`, which runs them on the demo director. */
export const localPartner: PartnerBackend = {
  async getMine(band_id) {
    const d = load()
    return { profile: d.profiles[band_id] ?? null, log: d.log[band_id] ?? [] }
  },
  async saveProfile(band_id, input) {
    const errors = validateProfile(input)
    if (errors.length) throw new Error(errors.join(' '))
    return update((d) => {
      const allowed = allowedSwitches(input.age_band)
      const before = d.profiles[band_id]?.switches
      const switches = {} as Profile['switches']
      for (const s of ['personalised_quests', 'location', 'partner_offers'] as SwitchName[]) {
        switches[s] = allowed.includes(s) && input.switches[s]
        if (switches[s] !== (before?.[s] ?? false)) {
          d.log[band_id] = [...(d.log[band_id] ?? []), {
            switch: s, value: switches[s], at: Date.now(), policy_version: POLICY_VERSION, age_band: input.age_band,
          }]
        }
      }
      if (!switches.location) delete d.locations?.[band_id]
      const { age_band, interests, language } = input
      return (d.profiles[band_id] = { band_id, age_band, interests, language, switches })
    })
  },
  async shareLocation(band_id, at) {
    const { lat, lon, accuracy_m, ts } = at
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && accuracy_m >= 0 && Number.isFinite(ts))) {
      return { result: 'rejected', reason: 'bad_request' }
    }
    return update((d) => {
      const profile = d.profiles[band_id]
      if (!profile) return { result: 'rejected', reason: 'no_profile' } as const
      if (!profile.switches.location) return { result: 'rejected', reason: 'no_consent' } as const
      if (Math.abs(Date.now() - ts) > SKEW_MS) return { result: 'rejected', reason: 'clock_skew' } as const
      const all = (d.locations ??= {})
      if (!all[band_id] || ts >= all[band_id].ts) all[band_id] = { lat, lon, accuracy_m, ts }
      return { result: 'ok' } as const
    })
  },
  async opsLocations() {
    const since = Date.now() - LOCATION_FRESH_MS
    return Object.values(load().locations)
      .filter((l) => l.ts > since)
      .sort((a, b) => b.ts - a.ts)
      .map(({ lat, lon, accuracy_m, ts }) => ({ lat, lon, accuracy_m, ts }))
  },
  async phoneCounts() {
    return phoneCounts(load(), Date.now())
  },
  async opsTargeting() {
    const d = load()
    const game = getState()
    const rows = game.targeting?.rows ?? []
    const quests = game.quests
      .filter((q) => game.targeting?.last[q.quest_id])
      .map((q): QuestTargeting => {
        const mine = rows.filter((r) => r.quest_id === q.quest_id)
        const last = game.targeting!.last[q.quest_id]
        return {
          quest_id: q.quest_id, from_entity: q.from_entity, to_entity: q.to_entity, campaign_id: q.campaign_id ?? null,
          partner_name: q.partner?.name ?? null, status: q.status,
          offered: mine.filter((r) => r.group === 'offered').length, holdout: mine.filter((r) => r.group === 'holdout').length,
          eligible: last.eligible, ranked_out: last.ranked_out, excluded: last.excluded,
          reasons: reasonCounts(mine.filter((r) => r.group === 'offered').map((r) => r.reasons)),
          lift: lift(mine),
        }
      })
    return { quests, lift: lift(rows), phones: phoneCounts(d, Date.now()) }
  },
  async deleteProfile(band_id) {
    update((d) => {
      delete d.profiles[band_id]
      delete d.log[band_id]
      delete d.locations?.[band_id]
    })
  },
  async popup(band_id) {
    const d = load()
    const state = getState()
    if (state.emergency) return null
    // the open offer first, while the profile still fits
    // a crowd quest's card before a partner's, then the newest
    const open = [...state.offers].reverse().sort((a, b) => crowdFirst(state, a) - crowdFirst(state, b))
    for (const o of open) {
      if (o.band_id !== band_id || o.state !== 'shown' || o.expires_at <= Date.now()) continue
      const q = state.quests.find((x) => x.quest_id === o.quest_id)
      if (q?.status === 'approved' && (!q.campaign_id || mayTake(band_id, q.campaign_id))) {
        return { offer_id: o.offer_id, quest: card(q, o.expires_at) }
      }
    }
    if (!d.profiles[band_id]) return null
    // near an open quest's source: its reader tapped in the last 5 minutes, or a consented phone within 40 m
    return updateGame((game) => {
      const sources = new Set(game.quests.filter((q) => q.status === 'approved' && (!q.campaign_id || promoting(q))).map((q) => q.from_entity))
      for (const from of sources) {
        if (!ENTITY_BY_ID[from]?.quest_allowed) continue
        const offered = offerAtTap(game, d, band_id, from, Date.now())
        if (offered) return offered
      }
      return null
    })
  },
  async estimate(partner_id, input) {
    return update((d) => {
      if (Date.now() - (d.estimated[partner_id] ?? 0) < ESTIMATE_GAP_MS) return 'too_soon' as const
      d.estimated[partner_id] = Date.now()
      const seed = input.stand_id + [...new Set(input.interests)].sort().join() + input.language
      return estimateFor(d, getState(), input, input.cap, seed)
    })
  },
  async submit(partner_id, brief) {
    const errors = validateBrief(brief)
    if (!PARTNERS.some((x) => x.name === brief.partner_name && x.stands.some((s) => s.id === brief.stand_id))) {
      errors.push('Choose a partner and a stand.')
    }
    if (ENTITY_BY_ID[brief.stand_id]?.quest_allowed === false) errors.push('No quest can send people to that place (no-quest entity).')
    if (errors.length) return { result: 'rejected', errors }
    return update((d) => {
      const c: Campaign = {
        ...brief, interests: [...new Set(brief.interests)].sort(), campaign_id: uuid(), partner_id,
        status: 'pending', created_at: Date.now(), approved_at: null,
      }
      d.campaigns.push(c)
      return { result: 'pending', campaign_id: c.campaign_id } as const
    })
  },
  async partnerCampaigns(stand_id) {
    const d = load()
    const game = getState()
    return d.campaigns.filter((c) => c.stand_id === stand_id).map((c) => view(d, game, c)).reverse()
  },
  async setEnabled(stand_id, campaign_id, enabled) {
    return update((d) => {
      const c = d.campaigns.find((x) => x.campaign_id === campaign_id && x.stand_id === stand_id)
      if (!c || (c.status !== 'live' && c.status !== 'paused')) return false
      c.status = enabled ? 'live' : 'paused'
      if (!enabled) {
        updateGame((game) => {
          for (const q of game.quests) if (q.campaign_id === campaign_id && q.status === 'approved') closeLaunch(game, q, 'closed_by_ops', 'switched off by the partner')
        })
      }
      return true
    })
  },
  async patterns(stand_id, campaign_id) {
    const d = load()
    const game = getState()
    const c = d.campaigns.find((x) => x.campaign_id === campaign_id && x.stand_id === stand_id)
    if (!c) return []
    return near(c.stand_id).map((z) => ({
      entity_id: z.id, fill: fillOf(game, z.id), wait_min: game.entities[z.id]?.wait_min ?? 0,
      past: mocks.crowds.filter((h) => h.entity_id === z.id && h.day === LAST_DAY).sort((a, b) => night(a.hour) - night(b.hour)).map((h) => h.fill),
      history: d.history
        .filter((h) => h.entity_id === z.id && h.clock >= game.sim.clock - HISTORY_MIN)
        .map(({ clock, fill, wait_min }) => ({ clock, fill, wait_min })),
    }))
  },
  async opsCampaigns() {
    const d = load()
    const game = getState()
    return d.campaigns
      .map((c): OpsCampaignView => ({ ...view(d, game, c), estimate: estimateFor(d, game, c, c.cap, c.campaign_id) }))
      .reverse()
  },
  async opsDecide(campaign_id, action) {
    return update((d) => {
      const c = d.campaigns.find((x) => x.campaign_id === campaign_id)
      if (!c || !(action === 'end' ? ['live', 'paused'] : ['pending']).includes(c.status)) return { result: 'refused' } as const
      if (action === 'approve') {
        c.status = 'live'
        c.approved_at = Date.now()
      } else {
        c.status = action === 'end' ? 'closed' : 'rejected'
        updateGame((game) => {
          for (const q of game.quests) if (q.campaign_id === campaign_id && q.status === 'approved') closeLaunch(game, q, 'closed_by_ops', 'ended by ops')
        })
      }
      return { result: 'ok' } as const
    })
  },
  async tick() {
    update((d) =>
      updateGame((game) => {
        launchOrPause(d, game)
        if (game.feed) targetRound(game, d, Date.now()) // /admin's fans tap for real; this reaches phones near a source
        else demoFans(d, game)
        heldOutWalk(game)
      }),
    )
  },
}

export const mockPartner: PartnerBackend = routed('partner', localPartner)

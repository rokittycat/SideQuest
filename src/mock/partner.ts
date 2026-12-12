// In-browser stand-in for the partner tables and functions (supabase/migrations/0005_partner.sql).
import type { OpsCampaignView, PartnerBackend } from '../backend/partnerTypes'
import { uuid } from '../lib/band'
import {
  ESTIMATE_GAP_MS, HOUR_MS, NEAR_M, NEAR_MS, OFFER_MS, POLICY_VERSION, allowedSwitches, blockReason,
  makeEstimate, showCount, syntheticAudience, validateBrief, validateProfile,
  type Campaign, type ConsentEntry, type Counts, type Impact, type Offer, type Profile, type SwitchName,
} from '../lib/partnerRules'
import type { LiveState } from '../lib/types'
import { ZONES, ZONE_BY_ID } from '../lib/zones'
import { getState } from './store'

const KEY = 'questline:partner:v1'
const SIM_PER_TICK = 10

interface PartnerState {
  profiles: Record<string, Profile>
  log: Record<string, ConsentEntry[]>
  campaigns: Campaign[]
  offers: Offer[]
  estimated: Record<string, number> // partner_id -> last estimate
  secret: string // seeds the noise, so a partner cannot work it out
}

const empty = (): PartnerState => ({ profiles: {}, log: {}, campaigns: [], offers: [], estimated: {}, secret: uuid() })

function load(): PartnerState {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return empty()
  }
}

function update<T>(fn: (d: PartnerState) => T): T {
  const d = load()
  const result = fn(d)
  localStorage.setItem(KEY, JSON.stringify(d))
  return result
}

export const resetPartner = () => localStorage.removeItem(KEY)

type Target = Pick<Campaign, 'activation_zone' | 'interests' | 'language'>

const nearZones = (activation: string) => {
  const a = ZONE_BY_ID[activation]
  return a ? ZONES.filter((z) => Math.hypot(z.x - a.x, z.y - a.y) <= NEAR_M).map((z) => z.id) : []
}

const eligible = (p: Profile | undefined, t: Target) =>
  !!p && p.age_band === '18+' && p.switches.partner_offers &&
  (t.interests.length === 0 || t.interests.some((i) => p.interests.includes(i))) &&
  (t.language === 'any' || t.language === p.language)

function isNear(game: LiveState, band_id: string, activation: string) {
  const last = game.bands[band_id]?.last_tap
  return !!last && Date.now() - last.at <= NEAR_MS && nearZones(activation).includes(last.zone_id)
}

const simulated = (game: LiveState, t: Target) =>
  syntheticAudience(nearZones(t.activation_zone).map((id) => game.zones[id]?.occupancy ?? 0), t.interests, t.language)

const audience = (d: PartnerState, game: LiveState, t: Target) =>
  Object.values(d.profiles).filter((p) => eligible(p, t) && isNear(game, p.band_id, t.activation_zone)).length +
  simulated(game, t)

const fillOf = (game: LiveState, zone: string) => game.zones[zone]?.fill ?? 0

// Whether a shown offer may still be on the phone. Checked on every read, not only on the tick.
function stillAllowed(d: PartnerState, game: LiveState, o: Offer) {
  const c = d.campaigns.find((x) => x.campaign_id === o.campaign_id)
  return (
    !!c && c.status === 'live' && (c.ends_at ?? 0) > Date.now() && o.expires_at > Date.now() &&
    !game.emergency && fillOf(game, c.activation_zone) < 0.8 &&
    eligible(d.profiles[o.band_id], c) && isNear(game, o.band_id, c.activation_zone)
  )
}

function impact(d: PartnerState, c: Campaign): Impact {
  const mine = d.offers.filter((o) => o.campaign_id === c.campaign_id)
  const counts: Counts = {
    sent: c.sim.sent + mine.length,
    interested: c.sim.interested + mine.filter((o) => o.state === 'interested').length,
    dismissed: c.sim.dismissed + mine.filter((o) => o.state === 'dismissed').length,
    visited: c.sim.visited + mine.filter((o) => o.visited_at !== null).length,
  }
  const show = (k: keyof Counts) => showCount(counts[k], d.secret + c.campaign_id + k)
  return { sent: show('sent'), interested: show('interested'), dismissed: show('dismissed'), visited: show('visited') }
}

function tickDraft(d: PartnerState) {
  const game = getState()
  const now = Date.now()
  for (const c of d.campaigns) if (c.status === 'live' && (c.ends_at ?? 0) <= now) c.status = 'closed'
  for (const o of d.offers) {
    if (o.state === 'shown' && !stillAllowed(d, game, o)) o.state = o.expires_at <= now ? 'expired' : 'withdrawn'
    const c = d.campaigns.find((x) => x.campaign_id === o.campaign_id)
    const last = game.bands[o.band_id]?.last_tap
    if (o.visited_at === null && c && last?.zone_id === c.activation_zone && last.at > o.shown_at) o.visited_at = last.at
  }
  if (game.emergency) return
  for (const c of d.campaigns) {
    if (c.status !== 'live' || fillOf(game, c.activation_zone) >= 0.8) continue
    const total = () => c.sim.sent + d.offers.filter((o) => o.campaign_id === c.campaign_id).length
    for (const p of Object.values(d.profiles)) {
      if (total() >= c.alert_cap) break
      if (!eligible(p, c) || !isNear(game, p.band_id, c.activation_zone)) continue
      if (d.offers.some((o) => o.band_id === p.band_id && (o.campaign_id === c.campaign_id || now - o.shown_at < HOUR_MS))) continue
      d.offers.push({
        offer_id: uuid(), campaign_id: c.campaign_id, band_id: p.band_id, state: 'shown',
        shown_at: now, expires_at: now + OFFER_MS, visited_at: null,
      })
    }
    const add = Math.max(0, Math.min(SIM_PER_TICK, simulated(game, c) - c.sim.sent, c.alert_cap - total()))
    c.sim.sent += add
    c.sim.interested = Math.floor(c.sim.sent * 0.3)
    c.sim.dismissed = Math.floor(c.sim.sent * 0.2)
    c.sim.visited = Math.floor(c.sim.sent * 0.1)
  }
}

export const mockPartner: PartnerBackend = {
  async getMine(band_id) {
    const d = load()
    const game = getState()
    const o = d.offers.find((x) => x.band_id === band_id && x.state === 'shown' && stillAllowed(d, game, x))
    const c = o && d.campaigns.find((x) => x.campaign_id === o.campaign_id)
    return {
      profile: d.profiles[band_id] ?? null,
      log: d.log[band_id] ?? [],
      offer: o && c
        ? { ...o, partner_name: c.partner_name, activation_zone: c.activation_zone, reward: c.reward, copy: c.copy }
        : null,
    }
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
      const { age_band, interests, language } = input
      return (d.profiles[band_id] = { band_id, age_band, interests, language, switches })
    })
  },
  async deleteProfile(band_id) {
    update((d) => {
      delete d.profiles[band_id]
      delete d.log[band_id]
      d.offers = d.offers.filter((o) => o.band_id !== band_id)
    })
  },
  async answerOffer(offer_id, band_id, interested) {
    return update((d) => {
      const o = d.offers.find((x) => x.offer_id === offer_id && x.band_id === band_id)
      if (!o || o.state !== 'shown' || !stillAllowed(d, getState(), o)) return false
      o.state = interested ? 'interested' : 'dismissed'
      return true
    })
  },
  async estimate(partner_id, input) {
    return update((d) => {
      if (Date.now() - (d.estimated[partner_id] ?? 0) < ESTIMATE_GAP_MS) return 'too_soon' as const
      d.estimated[partner_id] = Date.now()
      const game = getState()
      return makeEstimate({
        audience: audience(d, game, input), fill: fillOf(game, input.activation_zone),
        alert_cap: input.alert_cap,
        seed: d.secret + input.activation_zone + [...new Set(input.interests)].sort().join() + input.language,
      })
    })
  },
  async submit(partner_id, brief) {
    const errors = validateBrief(brief)
    if (ZONE_BY_ID[brief.activation_zone]?.kind !== 'activation') errors.push('Choose an activation.')
    if (errors.length) return { result: 'rejected', errors }
    return update((d) => {
      const game = getState()
      const reason = blockReason({
        audience: audience(d, game, brief), fill: fillOf(game, brief.activation_zone), brief, emergency: !!game.emergency,
      })
      const c: Campaign = {
        ...brief, campaign_id: uuid(), partner_id, status: reason ? 'blocked' : 'pending', block_reason: reason,
        created_at: Date.now(), approved_at: null, ends_at: null, sim: { sent: 0, interested: 0, dismissed: 0, visited: 0 },
      }
      d.campaigns.push(c)
      return { result: reason ? 'blocked' : 'pending', campaign_id: c.campaign_id, reason } as const
    })
  },
  async partnerCampaigns(partner_id) {
    const d = load()
    return d.campaigns
      .filter((c) => c.partner_id === partner_id)
      .map(({ sim, ...c }) => ({ ...c, impact: impact(d, { ...c, sim }) }))
      .reverse()
  },
  async opsCampaigns() {
    const d = load()
    const game = getState()
    return d.campaigns
      .map((c): OpsCampaignView => ({
        ...c,
        impact: impact(d, c),
        estimate: makeEstimate({
          audience: audience(d, game, c), fill: fillOf(game, c.activation_zone), alert_cap: c.alert_cap, seed: d.secret + c.campaign_id,
        }),
      }))
      .reverse()
  },
  async opsDecide(campaign_id, action) {
    return update((d) => {
      const c = d.campaigns.find((x) => x.campaign_id === campaign_id)
      if (!c || c.status !== (action === 'end' ? 'live' : 'pending')) return { result: 'refused' } as const
      if (action !== 'approve') {
        c.status = action === 'end' ? 'closed' : 'rejected'
        for (const o of d.offers) if (o.campaign_id === campaign_id && o.state === 'shown') o.state = 'withdrawn'
        return { result: 'ok' } as const
      }
      const game = getState()
      const reason = blockReason({
        audience: audience(d, game, c), fill: fillOf(game, c.activation_zone), brief: c, emergency: !!game.emergency,
      })
      if (reason) {
        c.status = 'blocked'
        c.block_reason = reason
        return { result: 'blocked', reason } as const
      }
      c.status = 'live'
      c.approved_at = Date.now()
      c.ends_at = c.approved_at + c.duration_min * 60_000
      return { result: 'ok' } as const
    })
  },
  async tick() {
    update(tickDraft)
  },
}

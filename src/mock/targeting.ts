// Mock of per-person targeting (docs/targeting.md; rules in src/lib/targeting.ts, SQL in 0025_targeting.sql).
// Who is near a quest's source: a tap at its reader in the last 5 minutes, or a consented phone within 40 m.
// Each decision is logged (offered or held out) so arrivals can be compared against the holdout.
import type { Popup } from '../backend/partnerTypes'
import { ENTITIES, ENTITY_BY_ID, walkMinutes } from '../lib/entities'
import { eligible, type Campaign } from '../lib/partnerRules'
import { toMapPoint } from '../lib/phones'
import { competes, isAlcoholQuest } from '../lib/sponsors'
import {
  NEAR_PHONE_M, NEAR_TAP_MS, PHONE_FRESH_MS, decide, phoneCounts as countPhones, type Candidate, type Decision, type Pick, type Target,
} from '../lib/targeting'
import type { LiveState, Quest, QuestOffer, TargetingLog, TargetingRow } from '../lib/types'
import mocks from '../data/mocks.json'
import { card, type PartnerState } from './partner'
import { uid } from './store'
import { DENSITY_CAP, closeQuest } from './tapRules'

const MAX_ROWS = 3000
const SIMULATED = new Set(mocks.fans.map((f) => f.band_id)) // the demo fans: never a welcome quest
/** After the quest's window, an arrival no longer counts for the decision. */
const ARRIVAL_GRACE_MS = 5 * 60_000

/** A linked phone in the demo (a profile, not one of the simulated fans): offered before simulated fans. */
export const isReal = (p: PartnerState, band_id: string) => !!p.profiles[band_id] && !SIMULATED.has(band_id)

/**
 * Cards a real phone holds for this crowd quest and hasn't answered yet. The engine's simulated crowd fills a crowd
 * quest's cap on its own; these slots are kept out of that fill, so the real fan's card is still good when they accept.
 */
export function promised(game: LiveState, p: PartnerState, q: Quest, now: number): number {
  return game.offers.filter((o) => o.quest_id === q.quest_id && o.state === 'shown' && o.expires_at > now && isReal(p, o.band_id)).length
}

export const targetingLog = (game: LiveState): TargetingLog => (game.targeting ??= { rows: [], last: {} })

export function targetFor(game: LiveState, q: Quest, campaign?: Campaign): Target {
  const src = game.entities[q.from_entity]
  const dest = ENTITY_BY_ID[q.to_entity]
  return {
    quest_id: q.quest_id,
    partner: !!q.campaign_id || (!!q.partner && q.partner.reward !== 'none'),
    campaign: !!q.campaign_id,
    alcohol: isAlcoholQuest(q),
    interests: campaign?.interests ?? [],
    language: campaign?.language ?? 'any',
    source_wait_min: Math.max(src?.wait_min ?? 0, src?.forecast_wait_10 ?? 0),
    walk_min: walkMinutes(q.from_entity, q.to_entity),
    dest: { x: dest?.x ?? 0, y: dest?.y ?? 0 },
  }
}

const arrivals = (game: LiveState, campaign_id: string) =>
  game.quests.filter((q) => q.campaign_id === campaign_id).reduce((n, q) => n + q.completed, 0)

/** How many more fans this quest may be offered to: the engine's cap less its accepts, or the campaign's stock left. */
export function slotsFor(game: LiveState, q: Quest, campaign: Campaign | undefined, now: number): number {
  if (q.campaign_id) {
    if (!campaign) return 0
    // accepting reserves nothing (the stock is checked on arrival), but no more cards wait unanswered than stock is left
    const mine = new Set(game.quests.filter((x) => x.campaign_id === q.campaign_id).map((x) => x.quest_id))
    const waiting = game.offers.filter((o) => mine.has(o.quest_id) && o.state === 'shown' && o.expires_at > now).length
    return Math.max(0, campaign.cap - arrivals(game, campaign.campaign_id) - waiting)
  }
  return Math.max(0, q.cap - q.accepts) // the engine's size; the cap counts accepts (docs/tap-contract.md)
}

/** A fan the mock places at a source without a real tap (the simulated demo fans). */
export interface ExtraFan {
  band_id: string
  tap_ms: number
}

/** Everyone near the quest's source, with what the rules need to know about them. */
export function candidates(game: LiveState, p: PartnerState, q: Quest, now: number, extra: ExtraFan[] = []): Candidate[] {
  const tapMs = new Map<string, number>()
  for (const t of game.audience) {
    if (t.entity_id === q.from_entity && now - t.ts <= NEAR_TAP_MS) tapMs.set(t.band_id, Math.min(tapMs.get(t.band_id) ?? Infinity, now - t.ts))
  }
  for (const f of extra) tapMs.set(f.band_id, Math.min(tapMs.get(f.band_id) ?? Infinity, f.tap_ms))
  const src = ENTITY_BY_ID[q.from_entity]
  const phones = new Map<string, { x: number; y: number; m: number }>()
  for (const [band_id, at] of Object.entries(p.locations ?? {})) {
    if (now - at.ts > PHONE_FRESH_MS || !p.profiles[band_id]?.switches.location || !src) continue
    const pt = toMapPoint(at.lat, at.lon)
    const m = Math.hypot(pt.x - src.x, pt.y - src.y)
    if (m <= NEAR_PHONE_M) phones.set(band_id, { ...pt, m })
  }
  const log = targetingLog(game)
  // one decision per destination per night: offered or held out for a place, a fan is not offered it again
  // (so one arrival never counts for two quests, and the holdout holds for the place)
  const sameDest = new Set(game.quests.filter((x) => x.to_entity === q.to_entity).map((x) => x.quest_id))
  const decided = new Set(log.rows.filter((r) => sameDest.has(r.quest_id)).map((r) => r.band_id))
  for (const o of game.offers) if (sameDest.has(o.quest_id)) decided.add(o.band_id)
  const everDecided = new Set([...log.rows.map((r) => r.band_id), ...game.offers.map((o) => o.band_id)])
  const offers = new Map<string, number>()
  for (const o of game.offers) offers.set(o.band_id, (offers.get(o.band_id) ?? 0) + 1)
  return [...new Set([...tapMs.keys(), ...phones.keys()])].map((band_id): Candidate => {
    const phone = phones.get(band_id)
    let last = game.bands[band_id]?.last_interrupt_at ?? null
    // a crowd quest isn't held back by a partner card the fan didn't take (the card that started the cooldown)
    if (last !== null && !q.campaign_id && game.offers.some((o) => o.band_id === band_id && o.shown_at === last && !o.accepted_at &&
      !!game.quests.find((x) => x.quest_id === o.quest_id)?.campaign_id)) last = null
    return {
      band_id,
      profile: p.profiles[band_id] ?? null,
      tap_ms: tapMs.get(band_id) ?? null,
      phone: phone ? { x: phone.x, y: phone.y } : null,
      phone_m: phone?.m ?? null,
      offers_tonight: offers.get(band_id) ?? 0,
      last_offer_ms: last === null ? null : now - last,
      decided: decided.has(band_id),
      first: isReal(p, band_id),
      welcome: !SIMULATED.has(band_id) && !everDecided.has(band_id),
    }
  })
}

function log(game: LiveState, q: Quest, d: Decision, now: number, only?: string) {
  const t = targetingLog(game)
  const rows: TargetingRow[] = []
  for (const x of d.offered) if (!only || x.band_id === only) rows.push(row(q, x, 'offered', now))
  for (const x of d.holdout) if (!only || x.band_id === only) rows.push({ ...row(q, x, 'holdout', now), would_offer: x.would_offer })
  t.rows = [...t.rows, ...rows].slice(-MAX_ROWS)
  summarize(game, q, d, now)
}

/** The per-quest summary for /ops: how many were eligible, ranked below the slots, or excluded and why. */
function summarize(game: LiveState, q: Quest, d: Decision, now: number) {
  const eligible = d.offered.length + d.holdout.length + d.ranked_out
  targetingLog(game).last[q.quest_id] = { at: now, eligible, ranked_out: d.ranked_out, excluded: d.excluded as Record<string, number> }
}

const row = (q: Quest, x: Pick, group: TargetingRow['group'], now: number): TargetingRow => ({
  quest_id: q.quest_id, band_id: x.band_id, at: now, group, reasons: x.reasons, score: x.score, arrived_at: null,
})

export function makeOffer(game: LiveState, q: Quest, band_id: string, reasons: string[], now: number): QuestOffer {
  // a crowd quest replaces a partner card the fan hasn't taken: that card is withdrawn (ended: replaced)
  if (!q.campaign_id) {
    for (const o of game.offers) {
      if (o.band_id === band_id && o.state === 'shown' && game.quests.find((x) => x.quest_id === o.quest_id)?.campaign_id) {
        Object.assign(o, { state: 'expired', ended: 'replaced' })
      }
    }
  }
  // one countdown per quest: a crowd quest's card lasts as long as the quest (what /led and /ops count down);
  // a partner card lasts its own window
  const expires_at = q.campaign_id ? Math.min(now + q.window_min * 60_000, q.expires_at) : q.expires_at
  const offer: QuestOffer = {
    offer_id: uid(), quest_id: q.quest_id, band_id, state: 'shown', shown_at: now,
    accepted_at: null, completed_at: null, deadline_at: null, expires_at, reasons,
  }
  game.offers.push(offer)
  game.bands[band_id] ??= { band_id, hype_level: 0, last_interrupt_at: null }
  game.bands[band_id].last_interrupt_at = now
  return offer
}

/**
 * The quests a fan at this source may be offered: the crowd quests ops approved first (they move the queue this reader
 * is at), then partner activations (fewest arrivals first).
 */
function questsFrom(game: LiveState, p: PartnerState, entity_id: string, now: number): { q: Quest; c?: Campaign }[] {
  const live = (q: Quest) => q.status === 'approved' && q.expires_at > now && q.from_entity === entity_id && !competes(q.from_entity, q.to_entity)
  const partner = game.quests
    .filter((q) => q.campaign_id && live(q))
    .map((q) => ({ q, c: p.campaigns.find((c) => c.campaign_id === q.campaign_id && c.status === 'live') }))
    .filter((x) => !!x.c)
    .sort((a, b) => arrivals(game, a.q.campaign_id!) - arrivals(game, b.q.campaign_id!))
  const crowd = game.quests.filter((q) => !q.campaign_id && live(q)).sort((a, b) => a.created_at - b.created_at).map((q) => ({ q }))
  return [...crowd, ...partner]
}

/** A crowd quest that can no longer send anyone is closed, as the tap rules always did. */
function crowdStillOpen(game: LiveState, q: Quest): boolean {
  if (q.campaign_id) return true
  if (!ENTITY_BY_ID[q.to_entity]?.quest_allowed || (game.entities[q.to_entity]?.fill ?? 0) >= DENSITY_CAP) {
    closeQuest(game, q, 'closed_full', `${ENTITY_BY_ID[q.to_entity]?.name ?? 'The destination'} is full now`, 'warn')
    return false
  }
  if (q.accepts >= q.cap) {
    closeQuest(game, q, 'closed_full', 'cap reached', 'warn')
    return false
  }
  return true
}

/**
 * Tap rules, step 7: the fan just tapped this reader. An offer already picked for them here is delivered;
 * otherwise each quest from here ranks everyone near it, and the fan gets it only inside the slots and not held out.
 */
export function offerAtTap(game: LiveState, p: PartnerState, band_id: string, entity_id: string, now: number): Popup | null {
  // the profile must still fit a partner item: a fan who opted out since is not shown it
  const fits = (q: Quest) => {
    const c = q.campaign_id ? p.campaigns.find((x) => x.campaign_id === q.campaign_id && x.status === 'live') : undefined
    return !q.campaign_id || (!!c && eligible(p.profiles[band_id], c))
  }
  // picked by the host's round and not yet handed over by a tap (a card already handed over is not shown again)
  const handed = (offer_id: string) => game.tap_log.some((t) => t.band_id === band_id && t.reply.result === 'quest' && t.reply.offer_id === offer_id)
  const waitingFor = (crowd: boolean) => game.offers.find((o) => o.band_id === band_id && o.state === 'shown' && o.expires_at > now && !handed(o.offer_id) &&
    game.quests.some((q) => q.quest_id === o.quest_id && q.status === 'approved' && q.from_entity === entity_id && !q.campaign_id === crowd && fits(q)))
  const hand = (o: QuestOffer): Popup => ({ offer_id: o.offer_id, quest: card(game.quests.find((q) => q.quest_id === o.quest_id)!, o.expires_at) })
  // an approved crowd quest from this reader comes first, before any partner card waiting here
  const crowdWaiting = waitingFor(true)
  if (crowdWaiting) return hand(crowdWaiting)
  const quests = questsFrom(game, p, entity_id, now)
  const partnerWaiting = waitingFor(false)
  for (const { q, c } of partnerWaiting ? quests.filter((x) => !x.q.campaign_id) : quests) {
    if (!crowdStillOpen(game, q)) continue
    const d = decide(targetFor(game, q, c), candidates(game, p, q, now), slotsFor(game, q, c, now), p.secret, p.holdout)
    const mine = d.offered.find((x) => x.band_id === band_id)
    if (mine || d.holdout.some((x) => x.band_id === band_id)) log(game, q, d, now, band_id)
    else summarize(game, q, d, now)
    if (mine) {
      const offer = makeOffer(game, q, band_id, mine.reasons, now)
      return { offer_id: offer.offer_id, quest: card(q, offer.expires_at) }
    }
  }
  return partnerWaiting ? hand(partnerWaiting) : null
}

/**
 * The host's round: every open quest picks its best fans near the source and offers it to them (their phone shows it,
 * and the source reader hands it over on their next tap). `extra` adds simulated fans standing at a source.
 * Returns the offers made, so the simulated fans can answer them.
 */
export function targetRound(game: LiveState, p: PartnerState, now: number, extra: (q: Quest) => ExtraFan[] = () => [], budget = Infinity): QuestOffer[] {
  if (game.emergency) return []
  const made: QuestOffer[] = []
  const sources = new Set(game.quests.filter((q) => q.status === 'approved').map((q) => q.from_entity))
  for (const entity_id of sources) {
    for (const { q, c } of questsFrom(game, p, entity_id, now)) {
      if (made.length >= budget) return made
      made.push(...offerQuest(game, p, q, c, now, extra(q), budget - made.length))
    }
  }
  return made
}

/** One quest's round: rank everyone near its source, offer it to the best inside the slots (less the holdout). */
function offerQuest(game: LiveState, p: PartnerState, q: Quest, c: Campaign | undefined, now: number, extra: ExtraFan[] = [], budget = Infinity): QuestOffer[] {
  if (!crowdStillOpen(game, q)) return []
  const cands = candidates(game, p, q, now, extra)
  if (!cands.length) return []
  const d = decide(targetFor(game, q, c), cands, Math.min(slotsFor(game, q, c, now), budget), p.secret, p.holdout)
  log(game, q, d, now)
  return d.offered.map((x) => makeOffer(game, q, x.band_id, x.reasons, now))
}

/**
 * Ops approved a crowd quest: its offers go out per person straight away, to everyone near the source (real phones
 * first), instead of waiting for whoever taps next. Their phones show it on the next poll.
 */
export function offerOnApproval(game: LiveState, p: PartnerState, q: Quest, now: number): QuestOffer[] {
  if (game.emergency || q.status !== 'approved' || competes(q.from_entity, q.to_entity)) return []
  return offerQuest(game, p, q, undefined, now)
}

/** Tap rules, after recording a tap: an offered or held-out fan who reaches the destination in time has arrived. */
export function noteArrival(game: LiveState, band_id: string, entity_id: string, now: number) {
  for (const r of game.targeting?.rows ?? []) {
    if (r.band_id !== band_id || r.arrived_at !== null) continue
    const q = game.quests.find((x) => x.quest_id === r.quest_id)
    // as in SQL: from a minute before the decision (a tap's capture time can be a little early) to the window plus grace
    if (q?.to_entity === entity_id && now >= r.at - 60_000 && now - r.at <= q.window_min * 60_000 + ARRIVAL_GRACE_MS) r.arrived_at = now
  }
}

/** Consented phones per place, from the last 2 minutes (a phone counts at the nearest place within 40 m). */
export function phoneCounts(p: PartnerState, now: number): Record<string, number> {
  const phones = Object.entries(p.locations ?? {})
    .filter(([band_id]) => p.profiles[band_id]?.switches.location)
    .map(([, at]) => ({ ...toMapPoint(at.lat, at.lon), age_ms: now - at.ts }))
  return countPhones(phones, ENTITIES)
}

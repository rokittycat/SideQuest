// Mock of the Supabase calls (tap, quest_accept, quest_decline, ops_*). Same rules as
// supabase/migrations/0002_functions.sql and docs/tap-contract.md sections 6 to 8.
import { isOpenQuest, type Alert, type AlertLevel, type Band, type LiveState, type OfferReply, type OpsApproveReply, type Quest, type QuestOffer, type RejectReason, type TapEvent, type TapReply } from '../lib/types'
import { ZONE_BY_ID, zoneName } from '../lib/zones'
import { capOf, isStand, mayTake, partnerOffer, stillFits } from './partner'
import { uid, update } from './store'

export const COOLDOWN_MS = 3 * 60_000
export const DENSITY_CAP = 0.8
export const APPROVAL_MS = 2 * 60_000
export const QUEST_DURATION_MS = 10 * 60_000
export const SKEW_MS = 10 * 60_000
export const RATE_LIMIT = 5 // more than 5 taps from one band ...
export const RATE_WINDOW_MS = 10_000 // ... in 10 seconds
export const LATE_TAP_MS = 2 * 60_000 // a replayed old tap never triggers a quest

const MAX_LOG = 600
const MAX_AUDIENCE = 400
const MAX_ALERTS = 60

export function pushAlert(d: LiveState, level: AlertLevel, text: string, quest_id?: string) {
  const alert: Alert = { id: uid(), ts: Date.now(), sim_clock: d.sim.clock, level, text, quest_id }
  d.alerts = [alert, ...d.alerts].slice(0, MAX_ALERTS)
}

const reject = (reason: RejectReason): TapReply => ({ result: 'rejected', reason })

// Closing a quest does not cancel offers already accepted (spec 7); it only expires unanswered cards.
export function closeQuest(
  d: LiveState,
  quest: Quest,
  status: 'closed_full' | 'closed_expired' | 'closed_by_ops',
  reason: string,
  level: AlertLevel = 'info',
) {
  if (!isOpenQuest(quest)) return
  quest.status = status
  quest.closed_reason = reason
  quest.closed_at = Date.now()
  for (const o of d.offers) {
    if (o.quest_id === quest.quest_id && o.state === 'shown') o.state = 'expired'
  }
  pushAlert(d, level, `Quest to ${zoneName(quest.to_zone)} closed: ${reason}`, quest.quest_id)
}

function ensureBand(d: LiveState, band_id: string): Band {
  if (!d.bands[band_id]) {
    d.bands[band_id] = { band_id, hype_level: 0, last_interrupt_at: null, credit_lei: 0, pending_lei: 0 }
  }
  return d.bands[band_id]
}

function recompute(d: LiveState, band_id: string) {
  const b = d.bands[band_id]
  if (!b) return
  const now = Date.now()
  const reward = (o: QuestOffer) => d.quests.find((q) => q.quest_id === o.quest_id)?.reward_lei ?? 0
  const mine = d.offers.filter((o) => o.band_id === band_id)
  b.credit_lei = mine.filter((o) => o.state === 'completed').reduce((n, o) => n + reward(o), 0)
  b.pending_lei = mine
    .filter((o) => o.state === 'accepted' && (o.deadline_at ?? 0) >= now)
    .reduce((n, o) => n + reward(o), 0)
}

function finish(d: LiveState, event: TapEvent, reply: TapReply): TapReply {
  d.tap_log = [...d.tap_log, { event_id: event.event_id, band_id: event.band_id, at: Date.now(), reply }].slice(-MAX_LOG)
  return reply
}

export function tap(event: TapEvent): TapReply {
  return update((d): TapReply => {
    const now = Date.now()
    // 1. validate (bad_request and unknown_zone are not stored)
    if (!event.event_id || !event.band_id || !event.zone_id || !event.type || !event.source || !Number.isFinite(event.ts)) {
      return reject('bad_request')
    }
    // a partner stand is a tap point for its quest only: no crowd numbers, never a quest of its own
    const zone = ZONE_BY_ID[event.zone_id] ?? (isStand(event.zone_id) ? { quest_allowed: false } : undefined)
    if (!zone) return reject('unknown_zone')

    // 3. de-duplicate: the stored reply again, never re-running the rules
    const prev = d.tap_log.find((t) => t.event_id === event.event_id)
    if (prev) return { ...prev.reply, duplicate: true }

    // 2. clock check (sim is exempt)
    if (event.source !== 'sim' && Math.abs(now - event.ts) > SKEW_MS) return finish(d, event, reject('clock_skew'))

    // 4. rate limit
    if (event.source !== 'sim') {
      const recent = d.tap_log.filter(
        (t) => t.band_id === event.band_id && t.reply.result !== 'rejected' && now - t.at < RATE_WINDOW_MS,
      ).length
      if (recent >= RATE_LIMIT) return finish(d, event, reject('rate_limited'))
    }

    // 5. record
    const tap_id = uid()
    const band = ensureBand(d, event.band_id)
    const zs = d.zones[event.zone_id]
    if (event.source !== 'sim') {
      if (zs) zs.audience_taps += 1
      band.last_tap = { zone_id: event.zone_id, at: now }
      d.audience = [...d.audience, { band_id: event.band_id, zone_id: event.zone_id, ts: now }].slice(-MAX_AUDIENCE)
    }
    const ok = (note?: string): TapReply => ({
      result: 'ok',
      tap_id,
      zone: { zone_id: event.zone_id, wait_min: Math.round(zs?.wait_min ?? 0) },
      ...(note ? { note } : {}),
    })

    // 6. completion: an accepted offer for this zone, before its deadline
    for (const o of d.offers) {
      if (o.band_id === band.band_id && o.state === 'accepted' && (o.deadline_at ?? 0) < now) o.state = 'expired'
    }
    const accepted = d.offers.find(
      (o) =>
        o.band_id === band.band_id &&
        o.state === 'accepted' &&
        d.quests.find((q) => q.quest_id === o.quest_id)?.to_zone === event.zone_id,
    )
    if (accepted) {
      const quest = d.quests.find((q) => q.quest_id === accepted.quest_id)!
      if (quest.campaign_id && !stillFits(band.band_id, quest.campaign_id)) {
        accepted.state = 'expired'
        return finish(d, event, ok())
      }
      if ((zs?.fill ?? 0) >= DENSITY_CAP) {
        recompute(d, band.band_id)
        return finish(d, event, ok('reward_pending_zone_full'))
      }
      accepted.state = 'completed'
      accepted.completed_at = now
      quest.completed += 1
      band.hype_level = Math.min(5, band.hype_level + 1)
      recompute(d, band.band_id)
      return finish(d, event, {
        result: 'quest_complete',
        tap_id,
        reward_lei: quest.reward_lei,
        hype_level: band.hype_level,
        quest_id: quest.quest_id,
      })
    }

    // 7. interrupt check
    const late = event.source !== 'sim' && Math.abs(now - event.ts) > LATE_TAP_MS
    if ((event.source === 'audience' || event.source === 'sim') && !d.emergency && zone.quest_allowed && !late) {
      // a partner quest the fan's profile fits comes first; otherwise the crowd quest
      if (event.source === 'audience') {
        const offered = partnerOffer(d, band.band_id, [event.zone_id])
        if (offered) return finish(d, event, { result: 'quest', tap_id, ...offered })
      }
      const quest = d.quests.find((q) => !q.campaign_id && q.status === 'approved' && q.from_zone === event.zone_id && q.expires_at > now)
      if (quest) {
        const dest = ZONE_BY_ID[quest.to_zone]
        const destFill = d.zones[quest.to_zone].fill
        if (!dest.quest_allowed || destFill >= DENSITY_CAP) {
          closeQuest(d, quest, 'closed_full', `${zoneName(quest.to_zone)} is full now`, 'warn')
        } else if (quest.accepts >= quest.cap) {
          closeQuest(d, quest, 'closed_full', 'cap reached', 'warn')
        } else if (
          (band.last_interrupt_at === null || now - band.last_interrupt_at >= COOLDOWN_MS) &&
          !d.offers.some((o) => o.quest_id === quest.quest_id && o.band_id === band.band_id)
        ) {
          const expires_at = Math.min(now + quest.window_min * 60_000, quest.expires_at)
          const offer: QuestOffer = {
            offer_id: uid(),
            quest_id: quest.quest_id,
            band_id: band.band_id,
            state: 'shown',
            shown_at: now,
            accepted_at: null,
            completed_at: null,
            deadline_at: null,
            expires_at,
          }
          d.offers.push(offer)
          band.last_interrupt_at = now
          return finish(d, event, {
            result: 'quest',
            tap_id,
            offer_id: offer.offer_id,
            quest: {
              quest_id: quest.quest_id,
              title: quest.title,
              body: quest.body,
              copy: quest.copy,
              from_zone: quest.from_zone,
              to_zone: quest.to_zone,
              reward_lei: quest.reward_lei,
              window_min: quest.window_min,
              expires_at,
            },
          })
        }
      }
    }

    // 8. plain tap
    return finish(d, event, ok())
  })
}

function offerContext(d: LiveState, offer_id: string, band_id: string) {
  const offer = d.offers.find((o) => o.offer_id === offer_id && o.band_id === band_id)
  const quest = offer ? d.quests.find((q) => q.quest_id === offer.quest_id) : undefined
  return { offer, quest }
}

const closedReason = (q: Quest): 'full' | 'expired' | 'ops' =>
  q.status === 'closed_full' ? 'full' : q.status === 'closed_by_ops' ? 'ops' : 'expired'

export function questAccept(offer_id: string, band_id: string): OfferReply {
  return update((d): OfferReply => {
    const { offer, quest } = offerContext(d, offer_id, band_id)
    if (!offer || !quest) return { result: 'rejected', reason: 'bad_request' }
    if (offer.state === 'accepted' || offer.state === 'declined' || offer.state === 'completed') {
      return { result: 'already_done', state: offer.state }
    }
    const now = Date.now()
    if (!isOpenQuest(quest)) {
      offer.state = 'expired'
      return { result: 'closed', reason: closedReason(quest) }
    }
    if (offer.state === 'expired' || offer.expires_at < now || quest.expires_at < now) {
      offer.state = 'expired'
      if (quest.expires_at < now) closeQuest(d, quest, 'closed_expired', 'time window ended')
      return { result: 'closed', reason: 'expired' }
    }
    // partner quests: the profile must still fit, and the cap is for the whole campaign
    if (quest.campaign_id) {
      if (!mayTake(band_id, quest.campaign_id)) {
        offer.state = 'expired'
        return { result: 'closed', reason: 'ops' }
      }
      const taken = d.quests.filter((q) => q.campaign_id === quest.campaign_id).reduce((n, q) => n + q.accepts, 0)
      if (taken >= capOf(quest.campaign_id)) {
        offer.state = 'expired'
        closeQuest(d, quest, 'closed_full', 'cap reached', 'warn')
        return { result: 'closed', reason: 'full' }
      }
    }
    if (quest.accepts >= quest.cap) {
      offer.state = 'expired'
      closeQuest(d, quest, 'closed_full', 'cap reached', 'warn')
      return { result: 'closed', reason: 'full' }
    }
    offer.state = 'accepted'
    offer.accepted_at = now
    offer.deadline_at = now + quest.window_min * 60_000
    quest.accepts += 1
    recompute(d, band_id)
    return { result: 'accepted', offer_id, reward_lei: quest.reward_lei, deadline_at: offer.deadline_at }
  })
}

export function questDecline(offer_id: string, band_id: string): OfferReply {
  return update((d): OfferReply => {
    const { offer, quest } = offerContext(d, offer_id, band_id)
    if (!offer || !quest) return { result: 'rejected', reason: 'bad_request' }
    if (offer.state !== 'shown') return { result: 'already_done', state: offer.state }
    offer.state = 'declined'
    quest.declined += 1
    return { result: 'declined', offer_id }
  })
}

export function opsApprove(quest_id: string): OpsApproveReply {
  return update((d): OpsApproveReply => {
    const q = d.quests.find((x) => x.quest_id === quest_id)
    if (!q || q.status !== 'proposed') return { result: 'refused', reason: 'not_proposed' }
    if (q.expires_at < Date.now()) {
      closeQuest(d, q, 'closed_expired', 'approval expired (2 min)')
      return { result: 'refused', reason: 'expired' }
    }
    const dest = ZONE_BY_ID[q.to_zone]
    if (q.risk_tier === 'high' || d.zones[q.to_zone].fill >= DENSITY_CAP || !dest.quest_allowed) {
      closeQuest(d, q, 'closed_by_ops', `blocked: ${zoneName(q.to_zone)} above density cap`, 'critical')
      return { result: 'refused', reason: 'density' }
    }
    q.status = 'approved'
    q.expires_at = Date.now() + QUEST_DURATION_MS
    pushAlert(d, 'info', `Ops approved quest: ${zoneName(q.from_zone)} → ${zoneName(q.to_zone)}`, q.quest_id)
    return { result: 'approved', quest_id }
  })
}

export function opsCloseQuest(quest_id: string, reason = 'ended by ops') {
  update((d) => {
    const q = d.quests.find((x) => x.quest_id === quest_id)
    if (q) closeQuest(d, q, 'closed_by_ops', reason)
  })
}

export function setEmergency(message: string | null) {
  update((d) => {
    d.emergency = message
    if (message) {
      for (const q of d.quests) if (isOpenQuest(q)) closeQuest(d, q, 'closed_by_ops', 'kill switch', 'critical')
      pushAlert(d, 'critical', `Emergency broadcast: ${message}`)
    } else {
      pushAlert(d, 'info', 'Emergency broadcast cleared')
    }
  })
}

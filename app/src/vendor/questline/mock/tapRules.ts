// Mock of the Supabase calls (tap, quest_accept, quest_decline, ops_*). Same rules as
// supabase/migrations/0002_functions.sql and docs/tap-contract.md sections 6 to 8.
import { isOpenQuest, type Alert, type AlertLevel, type Band, type LiveState, type OfferReply, type OpsApproveReply, type Quest, type RejectReason, type TapEvent, type TapReply } from '../lib/types'
import { ENTITY_BY_ID, displayName } from '../lib/entities'
import { endedReason } from '../lib/targeting'
import { inStock, mayTake, readPartner, stillFits } from './partner'
import { noteArrival, offerAtTap, offerOnApproval } from './targeting'
import { uid, update } from './store'

export const COOLDOWN_MS = 3 * 60_000
export const DENSITY_CAP = 0.8
export const APPROVAL_MS = 2 * 60_000
export const QUEST_DURATION_MS = 10 * 60_000
/** An approved crowd quest ends on a whole second, so every screen's countdown (they tick on whole seconds) shows the same number. */
export const wholeSecond = (ms: number) => Math.ceil(ms / 1000) * 1000
export const SKEW_MS = 10 * 60_000
export const RATE_LIMIT = 5 // more than 5 taps from one band ...
export const RATE_WINDOW_MS = 10_000 // ... in 10 seconds
/** a completion may be captured this long before the accept: timestamp rounding and latency only */
export const ACCEPT_SLACK_MS = 2000
export const LATE_TAP_MS = 2 * 60_000 // a replayed old tap never triggers a quest
export const MAX_LATE_MS = 12 * 3_600_000 // a tap kept offline is accepted up to 12 hours after it was made

/**
 * Step 2, the clock check (supabase/migrations/0024_late_taps.sql). With `sent_at` (the sender's clock
 * when this attempt went out) the check is on that, so a tap kept offline is accepted late; without
 * it a late tap cannot be told from a wrong clock and `ts` itself must be within 10 minutes.
 * Returns the capture time on the server clock, or the reason to reject.
 */
export function captureTime(event: TapEvent, now: number): { at: number } | { reason: RejectReason } {
  if (event.source === 'sim') return { at: event.ts }
  const sent = event.sent_at
  if (sent == null) {
    if (Math.abs(now - event.ts) > SKEW_MS) return { reason: 'clock_skew' }
  } else if (!Number.isFinite(sent) || Math.abs(now - sent) > SKEW_MS || event.ts > sent + SKEW_MS) {
    return { reason: 'clock_skew' }
  }
  const at = Math.min(now, event.ts + (sent == null ? 0 : now - sent))
  return now - at > MAX_LATE_MS ? { reason: 'too_old' } : { at }
}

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
    if (o.quest_id === quest.quest_id && o.state === 'shown') Object.assign(o, { state: 'expired', ended: endedReason(quest) })
  }
  pushAlert(d, level, `Quest to ${displayName(quest.to_entity)} closed: ${reason}`, quest.quest_id)
}

function ensureBand(d: LiveState, band_id: string): Band {
  if (!d.bands[band_id]) {
    d.bands[band_id] = { band_id, hype_level: 0, last_interrupt_at: null }
  }
  return d.bands[band_id]
}

function finish(d: LiveState, event: TapEvent, reply: TapReply, cap?: number): TapReply {
  const entry = { event_id: event.event_id, band_id: event.band_id, at: Date.now(), reply, ...(cap !== undefined ? { cap } : {}) }
  d.tap_log = [...d.tap_log, entry].slice(-MAX_LOG)
  return reply
}

export function tap(event: TapEvent): TapReply {
  return update((d): TapReply => {
    const now = Date.now()
    // 1. validate (bad_request and unknown_entity are not stored)
    if (!event.event_id || !event.band_id || !event.entity_id || !event.type || !event.source || !Number.isFinite(event.ts)) {
      return reject('bad_request')
    }
    const entity = ENTITY_BY_ID[event.entity_id]
    if (!entity) return reject('unknown_entity')

    // 3. de-duplicate: the stored reply again, never re-running the rules
    const prev = d.tap_log.find((t) => t.event_id === event.event_id)
    if (prev) return { ...prev.reply, duplicate: true }

    // 2. clock check (sim is exempt); a tap kept offline is late, not wrong
    const capture = captureTime(event, now)
    if ('reason' in capture) return finish(d, event, reject(capture.reason))
    const at = capture.at
    // a late tap is logged and can complete a quest accepted in time, but never starts one or counts as presence
    const late = event.source !== 'sim' && now - at > LATE_TAP_MS

    // 4. rate limit. A tap sent with sent_at is counted by when it was made, so an outbox replaying
    // taps queued offline (all arriving at once) loses none; without sent_at, by when it arrived.
    const cap = event.sent_at != null ? at : undefined
    if (event.source !== 'sim') {
      const recent = d.tap_log.filter(
        (t) =>
          t.band_id === event.band_id &&
          t.reply.result !== 'rejected' &&
          (cap !== undefined ? Math.abs((t.cap ?? t.at) - cap) < RATE_WINDOW_MS : now - t.at < RATE_WINDOW_MS),
      ).length
      if (recent >= RATE_LIMIT) return finish(d, event, reject('rate_limited'))
    }
    const done = (reply: TapReply) => finish(d, event, reply, cap)

    // 5. record
    const tap_id = uid()
    const band = ensureBand(d, event.band_id)
    const zs = d.entities[event.entity_id]
    if (event.source !== 'sim' && !late) {
      zs.audience_taps += 1
      band.last_tap = { entity_id: event.entity_id, at: now }
      d.audience = [...d.audience, { band_id: event.band_id, entity_id: event.entity_id, ts: now }].slice(-MAX_AUDIENCE)
    }
    noteArrival(d, event.band_id, event.entity_id, at) // for the holdout: offered or not, did they come?
    const ok = (note?: string): TapReply => ({
      result: 'ok',
      tap_id,
      entity: { entity_id: event.entity_id, wait_min: Math.round(zs.wait_min) },
      ...(note ? { note } : {}),
    })

    // 6. completion: an accepted offer for this entity, tapped (captured) before its deadline. A tap
    // made in time but synced later still counts, also when the host has expired the offer since.
    for (const o of d.offers) {
      if (o.band_id === band.band_id && o.state === 'accepted' && (o.deadline_at ?? 0) < now) o.state = 'expired'
    }
    const accepted = d.offers.find(
      (o) =>
        o.band_id === band.band_id &&
        (o.state === 'accepted' || o.state === 'expired') &&
        o.accepted_at !== null &&
        at >= o.accepted_at - ACCEPT_SLACK_MS &&
        at <= (o.deadline_at ?? 0) &&
        d.quests.find((q) => q.quest_id === o.quest_id)?.to_entity === event.entity_id,
    )
    if (accepted) {
      const quest = d.quests.find((q) => q.quest_id === accepted.quest_id)!
      if (quest.campaign_id && !stillFits(band.band_id, quest.campaign_id)) {
        accepted.state = 'expired'
        return done(ok())
      }
      if (quest.campaign_id && !inStock(d, quest.campaign_id)) {
        accepted.state = 'expired'
        return done(ok('ran_out'))
      }
      // the density rule is for sending people: a fan at a brand stand is already there
      if (!quest.campaign_id && zs.fill >= DENSITY_CAP) {
        return done(ok('reward_pending_entity_full'))
      }
      accepted.state = 'completed'
      accepted.completed_at = now
      quest.completed += 1
      band.hype_level = Math.min(5, band.hype_level + 1)
      return done({
        result: 'quest_complete',
        tap_id,
        hype_level: band.hype_level,
        quest_id: quest.quest_id,
      })
    }

    // 7. interrupt check: who gets which offer is decided per person (src/mock/targeting.ts, docs/targeting.md)
    if ((event.source === 'audience' || event.source === 'sim') && !d.emergency && entity.quest_allowed && !late) {
      const offered = offerAtTap(d, readPartner(), band.band_id, event.entity_id, now)
      if (offered) return done({ result: 'quest', tap_id, ...offered })
    }

    // 8. plain tap
    return done(ok())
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
        offer.ended = 'profile'
        return { result: 'closed', reason: 'ops' }
      }
    }
    if (quest.accepts >= quest.cap) {
      offer.state = 'expired'
      offer.ended = 'filled'
      closeQuest(d, quest, 'closed_full', 'cap reached', 'warn')
      return { result: 'closed', reason: 'full' }
    }
    offer.state = 'accepted'
    offer.accepted_at = now
    offer.deadline_at = now + quest.window_min * 60_000
    quest.accepts += 1
    return { result: 'accepted', offer_id, deadline_at: offer.deadline_at }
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
    const dest = ENTITY_BY_ID[q.to_entity]
    if (q.risk_tier === 'high' || d.entities[q.to_entity].fill >= DENSITY_CAP || !dest.quest_allowed) {
      closeQuest(d, q, 'closed_by_ops', `blocked: ${displayName(q.to_entity)} above density cap`, 'critical')
      return { result: 'refused', reason: 'density' }
    }
    q.status = 'approved'
    q.expires_at = wholeSecond(Date.now() + QUEST_DURATION_MS)
    pushAlert(d, 'info', `Ops approved quest: ${displayName(q.from_entity)} → ${displayName(q.to_entity)}`, q.quest_id)
    offerOnApproval(d, readPartner(), q, Date.now()) // offered per person now, real phones first (docs/targeting.md)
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

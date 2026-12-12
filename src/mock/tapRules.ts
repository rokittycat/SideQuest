// Mock of the Supabase tap() RPC and ops actions. Same rules the SQL function enforces:
// de-duplicate by event_id, density block, per-band cooldown, per-quest cap.
import type { Alert, AlertLevel, Band, LiveState, Quest, TapEvent, TapReply } from '../lib/types'
import { zoneName } from '../lib/zones'
import { uid, update } from './store'

export const COOLDOWN_MS = 3 * 60_000
export const DENSITY_CAP = 0.8
export const APPROVAL_MS = 2 * 60_000
export const OFFER_WINDOW_MS = 5 * 60_000
export const QUEST_DURATION_MS = 10 * 60_000

const MAX_SEEN = 3000
const MAX_AUDIENCE = 400
const MAX_ALERTS = 60

export function pushAlert(d: LiveState, level: AlertLevel, text: string, quest_id?: string) {
  const alert: Alert = { id: uid('al'), ts: Date.now(), sim_clock: d.sim.clock, level, text, quest_id }
  d.alerts = [alert, ...d.alerts].slice(0, MAX_ALERTS)
}

function ensureBand(d: LiveState, band_id: string): Band {
  if (!d.bands[band_id]) {
    d.bands[band_id] = { band_id, hype: 1, credit_lei: 0, pending_lei: 0, last_offer_at: null }
  }
  return d.bands[band_id]
}

export function closeQuest(d: LiveState, quest: Quest, reason: string, level: AlertLevel = 'info') {
  if (quest.status === 'closed') return
  quest.status = 'closed'
  quest.closed_reason = reason
  for (const o of d.offers) {
    if (o.quest_id === quest.id && o.status === 'offered') o.status = 'expired'
  }
  pushAlert(d, level, `Quest to ${zoneName(quest.to_zone)} closed: ${reason}`, quest.id)
}

export function tap(event: TapEvent): TapReply {
  return update((d): TapReply => {
    if (d.seen_events.includes(event.event_id)) return { kind: 'duplicate', event_id: event.event_id }
    d.seen_events = [...d.seen_events, event.event_id].slice(-MAX_SEEN)

    const now = Date.now()
    const zone = d.zones[event.zone_id]
    if (zone && event.source !== 'sim') {
      zone.audience_taps += 1
      d.audience = [...d.audience, { band_id: event.band_id, zone_id: event.zone_id, ts: now }].slice(-MAX_AUDIENCE)
    }
    const band = ensureBand(d, event.band_id)

    if (d.emergency) return { kind: 'emergency', message: d.emergency }

    // Completing an accepted quest at its destination
    const accepted = d.offers.find(
      (o) =>
        o.band_id === band.band_id &&
        o.status === 'accepted' &&
        o.expires_at > now &&
        d.quests.find((q) => q.id === o.quest_id)?.to_zone === event.zone_id,
    )
    if (accepted) {
      const quest = d.quests.find((q) => q.id === accepted.quest_id)!
      accepted.status = 'completed'
      quest.completed += 1
      band.pending_lei = Math.max(0, band.pending_lei - quest.reward_lei)
      band.credit_lei += quest.reward_lei
      band.hype = Math.min(5, band.hype + 1)
      return {
        kind: 'complete',
        quest,
        reward_lei: quest.reward_lei,
        hype: band.hype,
        message: `Quest complete, +${quest.reward_lei} lei`,
      }
    }

    // Quest interrupt on a flagged zone
    const quest = d.quests.find((q) => q.status === 'active' && q.from_zone === event.zone_id)
    if (quest) {
      const dest = d.zones[quest.to_zone]
      const cooledDown = band.last_offer_at === null || now - band.last_offer_at >= COOLDOWN_MS
      const alreadyOffered = d.offers.some((o) => o.quest_id === quest.id && o.band_id === band.band_id)
      if (dest && dest.fill >= DENSITY_CAP) {
        closeQuest(d, quest, `${zoneName(quest.to_zone)} is full now`, 'warn')
      } else if (quest.sent >= quest.cap) {
        closeQuest(d, quest, 'cap reached', 'warn')
      } else if (cooledDown && !alreadyOffered) {
        const offer = {
          id: uid('of'),
          quest_id: quest.id,
          band_id: band.band_id,
          status: 'offered' as const,
          offered_at: now,
          expires_at: Math.min(now + OFFER_WINDOW_MS, quest.expires_at ?? Infinity),
        }
        d.offers.push(offer)
        band.last_offer_at = now
        return { kind: 'quest', quest: { ...quest }, offer }
      }
    }

    const wait = Math.round(zone?.wait_min ?? 0)
    return {
      kind: 'ok',
      zone_id: event.zone_id,
      wait_min: wait,
      message: `Tap OK · ${zoneName(event.zone_id)}${wait > 1 ? ` · ~${wait} min wait` : ''}`,
    }
  })
}

export function respondToOffer(offer_id: string, accept: boolean) {
  return update((d) => {
    const offer = d.offers.find((o) => o.id === offer_id)
    if (!offer || offer.status !== 'offered') return null
    const quest = d.quests.find((q) => q.id === offer.quest_id)
    if (!quest) return null
    if (!accept) {
      offer.status = 'declined'
      quest.declined += 1
      return offer
    }
    if (quest.status !== 'active') {
      offer.status = 'expired'
      return offer
    }
    offer.status = 'accepted'
    quest.sent += 1
    ensureBand(d, offer.band_id).pending_lei += quest.reward_lei
    return offer
  })
}

export function approveQuest(quest_id: string) {
  update((d) => {
    const q = d.quests.find((x) => x.id === quest_id)
    if (!q || q.status !== 'proposed') return
    const dest = d.zones[q.to_zone]
    if (dest && dest.fill >= DENSITY_CAP) {
      closeQuest(d, q, `blocked: ${zoneName(q.to_zone)} above density cap`, 'critical')
      return
    }
    q.status = 'active'
    q.approve_by = null
    q.expires_at = Date.now() + QUEST_DURATION_MS
    pushAlert(d, 'info', `Ops approved quest: ${zoneName(q.from_zone)} → ${zoneName(q.to_zone)}`, q.id)
  })
}

export function rejectQuest(quest_id: string) {
  update((d) => {
    const q = d.quests.find((x) => x.id === quest_id)
    if (q) closeQuest(d, q, 'rejected by ops')
  })
}

export function endQuest(quest_id: string) {
  update((d) => {
    const q = d.quests.find((x) => x.id === quest_id)
    if (q) closeQuest(d, q, 'ended by ops')
  })
}

export function setEmergency(message: string | null) {
  update((d) => {
    d.emergency = message
    if (message) {
      for (const q of d.quests) if (q.status !== 'closed') closeQuest(d, q, 'kill switch', 'critical')
      pushAlert(d, 'critical', `Emergency broadcast: ${message}`)
    } else {
      pushAlert(d, 'info', 'Emergency broadcast cleared')
    }
  })
}

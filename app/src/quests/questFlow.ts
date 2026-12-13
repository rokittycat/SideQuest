// The fan's side of one quest, as a pure reducer. The server decides everything that matters
// (offers, completion, rewards); this only follows its replies, and survives a reload.
import type { OfferReply, Quest, QuestCard, QuestOffer, TapReply } from '@vendor/lib/types'
import type { Reward } from '@vendor/lib/partnerRules'
import { placeIdOf } from '../live/entityIds'
import { ENDED, type EndedCode } from './copy'
import { partnerItem } from './missionCopy'

/** Where a quest sends the fan, as a map place id (the backend names it by entity UUID). */
export const questDest = (card: QuestCard): string => placeIdOf(card.to_entity)

/** What the fan was told on the offer: the wait at the busy place and at the mission place (the model's, in minutes), and the walk. */
export interface Est { waitFrom: number; waitTo: number; walk: number }

/** Minutes saved by walking instead of queueing where you were; null unless it's a real saving. */
export function savedMin(est: Est | undefined): number | null {
  if (!est) return null
  const m = Math.round(est.waitFrom - est.waitTo - est.walk)
  return m >= 1 ? m : null
}

export type Flow =
  | { s: 'idle' }
  | { s: 'offer'; card: QuestCard; offer_id: string }
  // est and title: the numbers and the plain-words title the fan accepted (shown again on Mission passed).
  | { s: 'accepting'; card: QuestCard; offer_id: string; est?: Est; title?: string }
  | { s: 'active'; card: QuestCard; offer_id: string; deadline_at: number; est?: Est; title?: string }
  // reward: a partner's item (free sample, merch, fast lane, ride pass); null for a crowd quest.
  // at: when it completed (the "Mission passed" banner plays only right after); title: the mission's.
  // item: the reward as the quest names it (partner.item), shown instead of the kind's label.
  | { s: 'complete'; reward: Reward | null; item?: string; partner?: string; place?: string; title?: string; at?: number; saved?: number }
  // The destination was full: the offer is still accepted on the server; a new tap before the deadline completes it.
  | { s: 'pending'; card: QuestCard; offer_id: string; deadline_at: number; reason: 'full_now'; est?: Est; title?: string }
  // ended: the server closed the offer before the card's own timer ran out. why: the reason Targeting gave
  // (Targeting's code on the offer, offer.ended, worded in copy.ts ENDED, else the quest's closed_reason), in plain words; never saved across a reload.
  | { s: 'closed'; reason: 'full' | 'expired' | 'ops' | 'ended'; why?: string }

export type FlowEvent =
  | { t: 'tapReply'; reply: TapReply; place_id: string }
  | { t: 'offerReply'; reply: OfferReply; deadline_at?: number } // deadline_at: the server's, when known from the snapshot
  | { t: 'accept'; est?: Est; title?: string }
  | { t: 'decline' }
  | { t: 'offerGone'; reason?: 'full' | 'ops' | 'ended'; why?: string } // the live snapshot shows the open offer expired early
  | { t: 'newNight' } // the demo night restarted: a note or an offer from the last night means nothing now
  | { t: 'pushed'; card: QuestCard; offer_id: string } // an offer the server sent without a tap (ops approved a quest)
  | { t: 'tick' }
  | { t: 'dismiss' }

const IDLE: Flow = { s: 'idle' }
const KEY = 'sq:flow:v2' // v2: cards name places by entity UUID (to_entity); a v1 card is dropped

export function step(flow: Flow, ev: FlowEvent, now: number): Flow {
  switch (ev.t) {
    case 'pushed':
      // like a tap's offer: a new card only when nothing is in progress, except that a crowd quest sent at Approve
      // takes the place of a partner card the fan has not answered (the crowd quest is what ops asked for)
      if (flow.s === 'offer' && flow.card.campaign_id && !ev.card.campaign_id && flow.offer_id !== ev.offer_id) return { s: 'offer', card: ev.card, offer_id: ev.offer_id }
      return flow.s === 'offer' || flow.s === 'accepting' || flow.s === 'active' ? flow : { s: 'offer', card: ev.card, offer_id: ev.offer_id }
    case 'tapReply': {
      const r = ev.reply
      if (r.result === 'quest_complete') {
        const card = 'card' in flow ? flow.card : null
        const p = card?.partner
        if (!card) return { s: 'complete', reward: null, at: now }
        const saved = savedMin('est' in flow ? flow.est : undefined)
        const done = { s: 'complete' as const, place: questDest(card), title: ('title' in flow && flow.title) || card.title, at: now, ...(saved ? { saved } : {}) }
        const item = p?.item ? partnerItem(p) : null // only the quest's own name; the kind's label comes later
        return p && p.reward !== 'none' ? { ...done, reward: p.reward, partner: p.name, ...(item ? { item } : {}) } : { ...done, reward: null }
      }
      if (r.result === 'quest') {
        // A new card only when nothing is in progress.
        if (flow.s === 'offer' || flow.s === 'accepting' || flow.s === 'active') return flow
        return { s: 'offer', card: r.quest, offer_id: r.offer_id }
      }
      // The database said entity_full from migration 0016 on, zone_full before it.
      if (r.result === 'ok' && (r.note === 'reward_pending_entity_full' || r.note === 'reward_pending_zone_full') && flow.s === 'active') {
        return { ...flow, s: 'pending', reason: 'full_now' }
      }
      return flow // ok elsewhere, or rejected: nothing changes
    }
    case 'offerReply': {
      const r = ev.reply
      if (flow.s !== 'offer' && flow.s !== 'accepting') return flow
      const est = flow.s === 'accepting' ? { ...(flow.est ? { est: flow.est } : {}), ...(flow.title ? { title: flow.title } : {}) } : {}
      if (r.result === 'accepted') return { s: 'active', card: flow.card, offer_id: flow.offer_id, deadline_at: r.deadline_at, ...est }
      if (r.result === 'closed') return { s: 'closed', reason: r.reason === 'expired' && now <= flow.card.expires_at ? 'ended' : r.reason }
      if (r.result === 'already_done' && r.state === 'accepted') {
        return { s: 'active', card: flow.card, offer_id: flow.offer_id, deadline_at: ev.deadline_at ?? now + flow.card.window_min * 60_000, ...est }
      }
      if (r.result === 'already_done' && r.state === 'expired') return { s: 'closed', reason: 'expired' }
      return IDLE // declined, already done otherwise, or a bad request
    }
    case 'accept':
      return flow.s === 'offer' ? { s: 'accepting', card: flow.card, offer_id: flow.offer_id, ...(ev.est ? { est: ev.est } : {}), ...(ev.title ? { title: ev.title } : {}) } : flow
    case 'offerGone':
      return flow.s === 'offer' ? { s: 'closed', reason: ev.reason ?? 'ended', ...(ev.why ? { why: ev.why } : {}) } : flow
    case 'newNight':
      return flow.s === 'closed' || flow.s === 'offer' || flow.s === 'accepting' ? IDLE : flow
    case 'decline':
      return flow.s === 'offer' || flow.s === 'accepting' ? IDLE : flow
    case 'tick':
      if ((flow.s === 'offer' || flow.s === 'accepting') && now > flow.card.expires_at) return { s: 'closed', reason: 'expired' }
      if ((flow.s === 'active' || flow.s === 'pending') && now > flow.deadline_at) return { s: 'closed', reason: 'expired' }
      return flow
    case 'dismiss':
      return flow.s === 'complete' || flow.s === 'closed' ? IDLE : flow
  }
}

/** Saves the flow and returns what was saved. */
export function saveFlow(flow: Flow): string {
  const raw = JSON.stringify(flow)
  localStorage.setItem(KEY, raw)
  return raw
}

export function loadFlow(raw: string | null = localStorage.getItem(KEY)): Flow {
  try {
    const f = raw ? JSON.parse(raw) : null
    // A closed note is seen once: after a reload it never comes back.
    return f && typeof f.s === 'string' && f.s !== 'closed' ? (f as Flow) : IDLE
  } catch {
    return IDLE
  }
}

/**
 * The server ended an open offer early: why, from Targeting's code on the offer (offer.ended, worded in copy.ts),
 * else the quest's closed_reason. `ended` is typed here until the vendored types carry it.
 */
export function goneEvent(offer: QuestOffer & { ended?: EndedCode | null }, quest?: Pick<Quest, 'status' | 'closed_reason'>): FlowEvent {
  const reason = quest?.status === 'closed_by_ops' ? 'ops' : quest?.status === 'closed_full' ? 'full' : 'ended'
  const why = ((offer.ended && ENDED[offer.ended]) || quest?.closed_reason || '').trim()
  return { t: 'offerGone', reason, ...(why ? { why } : {}) }
}

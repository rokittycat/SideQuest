// The quest loop: taps through the offline outbox, accept/decline with retries, and the flow.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutbox } from '@vendor/lib/outbox'
import { newEventId } from '@vendor/lib/band'
import type { OfferReply, QuestCard, QuestOffer, TapEvent, TapReply } from '@vendor/lib/types'
import { backend, useOnline } from '../live/mode'
import { loadFlow, saveFlow, step, type Flow, type FlowEvent } from './questFlow'
import { entityIdOf, placeIdOf } from '../live/entityIds'
import { REJECTED, SAVED_OFFLINE, SENDING } from './copy'

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'warn' }
const RETRY_MS = 2000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** offers(): this band's offers from the live snapshot (for the server's deadline). */
export function useQuestFlow(band: string, placeName: (id: string) => string, offers: () => QuestOffer[]) {
  const online = useOnline()
  const [flow, setFlow] = useState<Flow>(() => loadFlow())
  const flowRef = useRef(flow)
  const [toast, setToast] = useState<Toast | null>(null)

  const dispatch = useCallback((ev: FlowEvent) => {
    const next = step(flowRef.current, ev, Date.now())
    if (next !== flowRef.current) {
      flowRef.current = next
      saveFlow(next)
      setFlow(next)
    }
    return next
  }, [])

  const say = useCallback((text: string, tone: Toast['tone'] = 'info') => setToast({ id: Date.now(), text, tone }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])

  const onReply = useCallback((reply: TapReply, event: TapEvent) => {
    const before = flowRef.current
    const after = dispatch({ t: 'tapReply', reply, place_id: placeIdOf(event.entity_id) })
    if (reply.result === 'rejected') say(REJECTED[reply.reason], 'warn')
    else if (reply.result === 'quest_complete') say('Quest complete', 'good')
    else if (reply.result === 'ok' && !(after.s === 'pending' && before.s !== 'pending')) {
      say(`Tapped at ${placeName(placeIdOf(event.entity_id))}. Wait about ${Math.round(reply.entity.wait_min)} min.`)
    }
  }, [dispatch, say, placeName])

  const outbox = useOutbox(online, backend.tap, onReply)

  const tapAt = useCallback(async (placeId: string) => {
    const event: TapEvent = { event_id: newEventId(), band_id: band, entity_id: entityIdOf(placeId), type: 'totem', ts: Date.now(), source: 'audience' }
    const reply = await outbox.submit(event)
    if (reply) onReply(reply, event)
    else say(online ? SENDING : SAVED_OFFLINE, 'info') // online: held behind a retry, it goes in a moment
  }, [band, outbox, onReply, say, online])

  // Accept and decline retry through a weak connection until the card expires.
  const offersRef = useRef(offers)
  offersRef.current = offers
  const send = useCallback(async (kind: 'accept' | 'decline', card: QuestCard, offer_id: string) => {
    for (;;) {
      if (Date.now() > card.expires_at) { dispatch({ t: 'tick' }); return }
      try {
        const reply: OfferReply = kind === 'accept'
          ? await backend.questAccept(offer_id, band)
          : await backend.questDecline(offer_id, band)
        if (kind === 'accept') {
          const known = offersRef.current().find((o) => o.offer_id === offer_id)?.deadline_at ?? undefined
          dispatch({ t: 'offerReply', reply, deadline_at: known })
        }
        return
      } catch {
        await sleep(RETRY_MS)
      }
    }
  }, [band, dispatch])

  const answer = useCallback((kind: 'accept' | 'decline') => {
    const f = flowRef.current
    if (f.s !== 'offer') return
    dispatch({ t: kind })
    void send(kind, f.card, f.offer_id)
  }, [dispatch, send])

  // An accept that was in flight when the app was closed or reloaded: send it again (safe to repeat).
  useEffect(() => {
    const f = flowRef.current
    if (f.s === 'accepting') void send('accept', f.card, f.offer_id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setInterval(() => dispatch({ t: 'tick' }), 1000)
    return () => clearInterval(id)
  }, [dispatch])

  return {
    flow,
    toast,
    waiting: outbox.items.length,
    online,
    tapAt,
    accept: () => answer('accept'),
    decline: () => answer('decline'),
    dismiss: () => dispatch({ t: 'dismiss' }),
  }
}

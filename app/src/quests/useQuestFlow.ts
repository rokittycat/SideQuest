// The quest loop: taps through the offline outbox, accept/decline with retries, and the flow.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutbox } from '@vendor/lib/outbox'
import { newEventId } from '@vendor/lib/band'
import type { OfferReply, TapEvent, TapReply } from '@vendor/lib/types'
import { backend, useOnline } from '../live/mode'
import { loadFlow, saveFlow, step, type Flow, type FlowEvent } from './questFlow'
import { REJECTED, SAVED_OFFLINE, credit } from './copy'

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'warn' }
const RETRY_MS = 2000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function useQuestFlow(band: string, placeName: (id: string) => string) {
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
    const after = dispatch({ t: 'tapReply', reply, zone_id: event.zone_id })
    if (reply.result === 'rejected') say(REJECTED[reply.reason], 'warn')
    else if (reply.result === 'quest_complete') say(credit(reply.reward_lei), 'good')
    else if (reply.result === 'ok' && !(after.s === 'pending' && before.s !== 'pending')) {
      say(`Tapped at ${placeName(event.zone_id)}. Wait about ${Math.round(reply.zone.wait_min)} min.`)
    }
  }, [dispatch, say, placeName])

  const outbox = useOutbox(online, backend.tap, onReply)

  const tapAt = useCallback(async (zone_id: string) => {
    const event: TapEvent = { event_id: newEventId(), band_id: band, zone_id, type: 'totem', ts: Date.now(), source: 'audience' }
    const reply = await outbox.submit(event)
    if (reply) onReply(reply, event)
    else say(SAVED_OFFLINE, 'info')
  }, [band, outbox, onReply, say])

  // Accept and decline retry through a weak connection until the card expires.
  const answer = useCallback(async (kind: 'accept' | 'decline') => {
    const f = flowRef.current
    if (f.s !== 'offer') return
    const { card, offer_id } = f
    dispatch({ t: kind })
    for (;;) {
      if (Date.now() > card.expires_at) { dispatch({ t: 'tick' }); return }
      try {
        const reply: OfferReply = kind === 'accept'
          ? await backend.questAccept(offer_id, band)
          : await backend.questDecline(offer_id, band)
        if (kind === 'accept') dispatch({ t: 'offerReply', reply })
        return
      } catch {
        await sleep(RETRY_MS)
      }
    }
  }, [band, dispatch])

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

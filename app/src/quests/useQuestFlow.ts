// The quest loop: taps through the offline outbox, accept/decline with retries, and the flow.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useOutbox } from '@vendor/lib/outbox'
import { newEventId } from '@vendor/lib/band'
import type { OfferReply, Quest, QuestCard, QuestOffer, TapEvent, TapReply } from '@vendor/lib/types'
import type { Popup } from '@vendor/backend/partnerTypes'
import { backend, useOnline } from '../live/mode'
import { goneEvent, loadFlow, saveFlow, step, type Est, type Flow, type FlowEvent } from './questFlow'
import { entityIdOf, placeIdOf } from '../live/entityIds'
import { CLOSED_SHOW_MS, REJECTED, SAVED_OFFLINE, SENDING } from './copy'
import { logTap, loadTapLog, tapEntry, type TapLogEntry } from './tapLog'
import { MIN_GAP_MS, addDone, gateOffer, loadMissions, markShown, notNow as snooze, saveMissions, type Missions } from './missions'

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'warn' }
const RETRY_MS = 2000
const doneClock = (c: number | null | undefined) => (c == null ? {} : { clock: c })
export const POPUP_MS = 4000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * offers(): this band's offers from the live snapshot (for the server's deadline).
 * opts.busy(from): true while the fan is on the way somewhere other than the offer's place (no pop-ups then);
 * opts.gapMs: least time between pop-up cards.
 * opts.quests(): the snapshot's quests (for why an offer ended); opts.night: which demo night this is (a new one clears old notes).
 * opts.popup(): the server's open offer for this band without a tap (partner.popup: ops approved a quest and this fan was
 *   picked, or a partner quest near the phone), polled every POPUP_MS like Alexa's /tap.
 */
export function useQuestFlow(band: string, placeName: (id: string) => string, offers: () => QuestOffer[], opts: { busy?: (fromPlaceId: string) => boolean; gapMs?: number; quests?: () => Quest[]; night?: number; popup?: () => Promise<Popup | null>; festivalClock?: () => number | null } = {}) {
  const online = useOnline()
  const [flow, setFlow] = useState<Flow>(() => loadFlow())
  const flowRef = useRef(flow)
  const [toast, setToast] = useState<Toast | null>(null)
  const [missions, setMissionsState] = useState<Missions>(() => loadMissions())
  const missionsRef = useRef(missions)
  const setMissions = useCallback((m: Missions) => { missionsRef.current = m; saveMissions(m); setMissionsState(m) }, [])
  // The offer shown as a pop-up card; other offers wait quietly in the Quests tab.
  const [cardFor, setCardFor] = useState<string | null>(null)
  const [taps, setTaps] = useState<TapLogEntry[]>(() => loadTapLog())
  const optsRef = useRef(opts)
  optsRef.current = opts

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

  // offers already handed over (by a tap reply or a push), so a push never shows one twice
  const seen = useRef(new Set<string>())

  const onReply = useCallback((reply: TapReply, event: TapEvent) => {
    if (reply.result === 'quest') seen.current.add(reply.offer_id)
    const before = flowRef.current
    const after = dispatch({ t: 'tapReply', reply, place_id: placeIdOf(event.entity_id) })
    setTaps(logTap(tapEntry(placeIdOf(event.entity_id), event.ts, reply)))
    if (reply.result === 'rejected') say(REJECTED[reply.reason], 'warn')
    else if (reply.result === 'quest_complete') {
      if (after.s === 'complete') {
        const m = missionsRef.current
        setMissions({ ...m, done: addDone(m.done, { quest_id: reply.quest_id, title: after.title ?? 'Quest', partner: after.partner, reward: after.reward, item: after.item, place: after.place, saved: after.saved, at: Date.now(), ...doneClock(optsRef.current.festivalClock?.()) }) })
      }
    } else if (reply.result === 'ok' && !(after.s === 'pending' && before.s !== 'pending')) {
      say(`Tapped at ${placeName(placeIdOf(event.entity_id))}. Queue here: about ${Math.round(reply.entity.wait_min)} min.`)
    }
    if (after.s === 'offer' && !(before.s === 'offer' && before.offer_id === after.offer_id)) onNewOffer(after.card, after.offer_id)
  }, [dispatch, say, placeName]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const answer = useCallback((kind: 'accept' | 'decline', est?: Est, title?: string) => {
    const f = flowRef.current
    if (f.s !== 'offer') return
    dispatch(kind === 'accept' ? { t: 'accept', est, title } : { t: 'decline' })
    void send(kind, f.card, f.offer_id)
  }, [dispatch, send])

  // A new offer: a card only when it's welcome (see missions.ts), else it waits in the Quests tab.
  // An offer from a partner you said "Not now" to is declined for you.
  function onNewOffer(card: QuestCard, offer_id: string) {
    const now = Date.now(), m = missionsRef.current
    const gate = gateOffer(card, m.prefs, { now, busy: optsRef.current.busy?.(placeIdOf(card.from_entity)) ?? false, gapMs: optsRef.current.gapMs ?? MIN_GAP_MS })
    if (gate === 'snoozed') return answer('decline')
    if (gate === 'show') { setCardFor(offer_id); setMissions({ ...m, prefs: markShown(m.prefs, now) }) }
  }

  const notNow = useCallback(() => {
    const f = flowRef.current
    if (f.s !== 'offer') return
    const m = missionsRef.current
    setMissions({ ...m, prefs: snooze(m.prefs, f.card, Date.now()) })
    answer('decline')
  }, [answer, setMissions])

  // An accept that was in flight when the app was closed or reloaded: send it again (safe to repeat).
  useEffect(() => {
    const f = flowRef.current
    if (f.s === 'accepting') void send('accept', f.card, f.offer_id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = setInterval(() => {
      // An open offer the server already closed (the crowd moved on): end the card now, not at its timer.
      const f = flowRef.current
      const gone = f.s === 'offer' ? offersRef.current().find((o) => o.offer_id === f.offer_id && o.state === 'expired') : undefined
      if (gone) dispatch(goneEvent(gone, optsRef.current.quests?.().find((q) => q.quest_id === gone.quest_id)))
      dispatch({ t: 'tick' })
    }, 1000)
    return () => clearInterval(id)
  }, [dispatch])

  // An offer sent without a tap (partner.popup): shown like a tapped one, only when no quest is in progress.
  useEffect(() => {
    if (!opts.popup) return
    const id = setInterval(async () => {
      const f = flowRef.current
      const partnerCardShowing = f.s === 'offer' && !!f.card.campaign_id
      if (!online || f.s === 'accepting' || f.s === 'active' || (f.s === 'offer' && !partnerCardShowing)) return
      let p: Popup | null = null
      try { p = (await optsRef.current.popup?.()) ?? null } catch { return }
      if (!p || seen.current.has(p.offer_id)) return
      seen.current.add(p.offer_id)
      const after = dispatch({ t: 'pushed', card: p.quest, offer_id: p.offer_id })
      if (after.s !== 'offer' || after.offer_id !== p.offer_id) return
      if (f.s === 'offer') setCardFor(p.offer_id) // replaced a partner card: same slot on screen, no gap
      else onNewOffer(p.quest, p.offer_id)
    }, POPUP_MS)
    return () => clearInterval(id)
  }, [online, !!opts.popup]) // eslint-disable-line react-hooks/exhaustive-deps

  // The closed note is read once, then clears by itself.
  useEffect(() => {
    if (flow.s !== 'closed') return
    const t = setTimeout(() => dispatch({ t: 'dismiss' }), CLOSED_SHOW_MS)
    return () => clearTimeout(t)
  }, [flow, dispatch])

  // A new demo night (Reset, Restart or the loop): last night's note and offer go.
  const night = opts.night
  const lastNight = useRef(night)
  useEffect(() => {
    if (night === undefined) return
    if (lastNight.current !== undefined && lastNight.current !== night) dispatch({ t: 'newNight' })
    lastNight.current = night
  }, [night, dispatch])

  return {
    flow,
    toast,
    waiting: outbox.items.length,
    /** Taps saved on the phone and not yet sent (offline or retrying), oldest first. */
    pending: outbox.items.map((i) => i.event),
    online,
    tapAt,
    /** The current offer pops up as a card (otherwise it waits in the Quests tab). */
    showCard: (flow.s === 'offer' || flow.s === 'accepting') && cardFor === flow.offer_id,
    done: missions.done,
    /** Every answered tap on this phone, newest first (the last 50; localStorage sq:taps, see tapLog.ts). */
    taps,
    /** est: the numbers shown on the offer (only like-for-like ones, so "saved" is honest); title: the card's plain-words title. */
    accept: (est?: Est, title?: string) => answer('accept', est, title),
    decline: () => answer('decline'),
    notNow,
    dismiss: () => dispatch({ t: 'dismiss' }),
  }
}

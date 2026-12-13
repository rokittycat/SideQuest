// Everything a mission puts over the map: the offer card (only when it's welcome), the capsule,
// the automatic check-in on arrival, "Mission passed", the reward screen, and short messages.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Edition } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import type { EntityState, QuestCard as Card } from '@vendor/lib/types'
import type { Router } from '../map/routing'
import { destinationOf } from '../map/crowd'
import { position, usePositionValue } from '../map/usePosition'
import { placeIdOf } from '../live/entityIds'
import type { useQuestFlow } from './useQuestFlow'
import { questDest, type Est, type Flow } from './questFlow'
import { isArrived } from './missions'
import { offerHold, keepsHold } from './offerHold'
import { QuestCard } from './QuestCard'
import { QuestCapsule } from './QuestCapsule'
import { HoldToTap } from './HoldToTap'
import { closedText, CROWD_THANKS, countdown, pendingText } from './copy'
import { missionText, rewardItem, shortName, type Spot } from './missionCopy'
import './quests.css'

type Quest = ReturnType<typeof useQuestFlow>
const BANNER_MS = 2400

/** What the offer card and the Quests tab need to put numbers on a mission. */
export interface MissionCtx {
  ed: Edition; router: Router; field: Field | null; entities: Record<string, EntityState>; nameOf: (id: string) => string
  /** The festival time as the top bar shows it (HH:MM). */
  festivalTime: string
}

/** The model's waits now at both ends of a mission: honest numbers, or missing ones. */
export const waitsFor = (card: Card, entities: Record<string, EntityState>) =>
  ({ waitFrom: entities[placeIdOf(card.from_entity)]?.wait_min, waitTo: entities[questDest(card)]?.wait_min })

/** The walk from your dot to the mission place, in minutes. */
export function walkFor(card: Card, ctx: MissionCtx): number | undefined {
  const p = ctx.ed.placeById.get(questDest(card)), me = position.get().pos
  return p && me ? ctx.router.routeTo(me, destinationOf(p), ctx.field)?.minutes : undefined
}

export const estimate = (card: Card, ctx: MissionCtx): Partial<Est> => ({ ...waitsFor(card, ctx.entities), walk: walkFor(card, ctx) })

export const spotOf = (ctx: MissionCtx, placeId: string): Spot => ({ name: ctx.nameOf(placeId), cat: ctx.ed.placeById.get(placeId)?.cat })

/** The card's words for a mission (see missionCopy.ts). */
export const textFor = (card: Card, ctx: MissionCtx, est: Partial<Est>) =>
  missionText(card, spotOf(ctx, placeIdOf(card.from_entity)), spotOf(ctx, questDest(card)), est)

/** Only complete numbers go with an accept; a partial estimate can't say what was saved. */
export const fullEst = (e: Partial<Est>): Est | undefined =>
  e.waitFrom != null && e.waitTo != null && e.walk != null ? (e as Est) : undefined

/** onQuestsTab: the Quests tab is open; its Active card says what the walk capsule says, so the capsule steps aside. */
export function QuestLayer({ quest, ctx, onGo, now, onQuestsTab = false }: { quest: Quest; ctx: MissionCtx; onGo: (placeId: string) => void; now: number; onQuestsTab?: boolean }) {
  const { flow } = quest
  const { nameOf } = ctx
  const offering = flow.s === 'offer' || flow.s === 'accepting' ? flow : null
  const offerId = offering?.offer_id ?? null
  // Waits update live; the walk is from where you were when the offer came.
  const walkAtOffer = useMemo(() => (offering ? walkFor(offering.card, ctx) : undefined), [offerId]) // eslint-disable-line react-hooks/exhaustive-deps
  const est = offering ? { ...waitsFor(offering.card, ctx.entities), walk: walkAtOffer } : null
  // Local demo: the festival clock waits from the card until Done, so the offer can't close under the fan
  // and the presenter's script (Done releases the hold) holds.
  const hold = useMemo(() => offerHold(), [])
  const held = keepsHold(flow, !!offering && quest.showCard)
  useEffect(() => { void hold(held) }, [held]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { void hold(false) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <AnimatePresence>
        {offering && quest.showCard && est && (
          <QuestCard
            key={offering.offer_id}
            card={offering.card}
            from={spotOf(ctx, placeIdOf(offering.card.from_entity))}
            to={spotOf(ctx, questDest(offering.card))}
            est={est}
            busy={flow.s === 'accepting'}
            now={now}
            onAccept={() => { const t = textFor(offering.card, ctx, est); quest.accept(t.likeForLike ? fullEst(est) : undefined, t.title) }}
            onNotNow={quest.notNow}
          />
        )}
      </AnimatePresence>
      {(flow.s === 'active' || flow.s === 'pending') && (
        <>
          {!onQuestsTab && <QuestCapsule toName={nameOf(questDest(flow.card))} deadline={flow.deadline_at} now={now} onClick={() => onGo(questDest(flow.card))} />}
          {flow.s === 'pending' && (
            <div className="toast glass-thick warn pending-note" role="status">
              {pendingText(nameOf(questDest(flow.card)), countdown(flow.deadline_at - now))}
            </div>
          )}
          <CheckIn ed={ctx.ed} flow={flow} name={nameOf(questDest(flow.card))} online={quest.online} onTap={() => quest.tapAt(questDest(flow.card))} />
        </>
      )}
      <AnimatePresence>
        {flow.s === 'complete' && <Completion key="done" flow={flow} nameOf={nameOf} time={ctx.festivalTime} onDone={quest.dismiss} />}
      </AnimatePresence>
      {flow.s === 'closed' && (
        <div className="float-panel glass-thick result-warn" role="status">
          <p>{closedText(flow)}</p>
          <button className="btn block" onClick={quest.dismiss}>OK</button>
        </div>
      )}
      {quest.toast && <div key={quest.toast.id} className={'toast glass-thick ' + quest.toast.tone} role="status">{quest.toast.text}</div>}
    </>
  )
}

/**
 * At the destination the mission checks in by itself: the app already knows you're there, so it sends
 * the wristband tap. If the place is full (pending), you tap again yourself when there's room.
 */
function CheckIn({ ed, flow, name, online, onTap }: {
  ed: Edition; flow: Extract<Flow, { s: 'active' | 'pending' }>; name: string; online: boolean; onTap: () => void
}) {
  const p = ed.placeById.get(questDest(flow.card))
  const dest = p ? destinationOf(p) : null
  // A yes/no, so a walk does not re-render this every frame.
  const here = usePositionValue((s) => !!dest && !s.walking && isArrived(s.pos, dest))
  const sent = useRef<string | null>(null)
  useEffect(() => {
    if (here && flow.s === 'active' && sent.current !== flow.offer_id) { sent.current = flow.offer_id; onTap() }
  }, [here, flow.s, flow.offer_id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!here) return null
  if (flow.s === 'active') {
    return (
      <div className="float-panel glass-thick" role="status">
        <h3>You're at {name}</h3>
        <p>{online ? 'Checking in…' : "Checked in on your phone. It confirms when you're back online."}</p>
      </div>
    )
  }
  return (
    <div className="float-panel glass-thick">
      <h3>You're at {name}</h3>
      <p>It's full right now. Tap again when there's room.</p>
      <HoldToTap label="Tap wristband here" onTap={onTap} />
    </div>
  )
}

/** "Quest complete" right after completing, then the reward screen (straight to it after a reload). */
function Completion({ flow, nameOf, time, onDone }: { flow: Extract<Flow, { s: 'complete' }>; nameOf: (id: string) => string; time: string; onDone: () => void }) {
  const left = flow.at ? flow.at + BANNER_MS - Date.now() : 0
  const [banner, setBanner] = useState(left > 0)
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(false), Math.max(0, left))
    return () => clearTimeout(t)
  }, [banner]) // eslint-disable-line react-hooks/exhaustive-deps
  const where = flow.place ? shortName(nameOf(flow.place)) : 'the stand'
  const sub = [flow.reward ? `${flow.item ?? rewardItem(flow.reward)} at ${where}` : null, flow.saved ? `~${flow.saved} min saved` : null].filter(Boolean).join(' · ')
  return (
    <AnimatePresence mode="wait">
      {banner ? (
        <motion.div key="banner" className="mission-passed" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setBanner(false)}>
          <motion.div className="mp-band" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 30 }}>
            <motion.p className="mp-title" initial={{ opacity: 0, letterSpacing: '0.5em' }} animate={{ opacity: 1, letterSpacing: '0.16em' }} transition={{ delay: 0.12, duration: 0.7, ease: [0.2, 0.8, 0.2, 1] }}>
              Quest complete
            </motion.p>
            {sub && <motion.p className="mp-sub" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }}>{sub}</motion.p>}
          </motion.div>
        </motion.div>
      ) : (
        <motion.div key="reward" className="float-panel glass-thick reward-screen" role="status" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
          <div className="mission-eyebrow"><span className="mission-mark" aria-hidden="true" />Quest complete</div>
          {flow.reward ? (
            <>
              <p className="big-credit">{flow.item ?? rewardItem(flow.reward)}</p>
              <p>{flow.partner && flow.partner !== where ? <>From {flow.partner}. </> : null}Show this screen at <strong>{where}</strong> to collect it.</p>
              <LiveStamp time={time} />
            </>
          ) : <p>{CROWD_THANKS}</p>}
          {flow.saved && <p className="saved-line">You saved about {flow.saved} min of queueing.</p>}
          <button className="btn primary block" onClick={onDone}>Done</button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** On the reward: the festival time (the same as the top bar) and a live pulse, so staff can see it's this phone, now. */
function LiveStamp({ time }: { time: string }) {
  return <p className="live-stamp"><span className="live-dot" aria-hidden="true" />Valid now · {time}</p>
}

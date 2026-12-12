// Everything the quest loop puts over the map: the card, the capsule, the arrival tap,
// the result, and short messages.
import { useMemo } from 'react'
import { AnimatePresence } from 'motion/react'
import type { Edition } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import type { Router } from '../map/routing'
import { destinationOf } from '../map/crowd'
import { position, usePositionValue } from '../map/usePosition'
import type { useQuestFlow } from './useQuestFlow'
import { questDest } from './questFlow'
import { QuestCard } from './QuestCard'
import { QuestCapsule } from './QuestCapsule'
import { HoldToTap } from './HoldToTap'
import { CLOSED, CROWD_THANKS, countdown, pendingText, rewardLabel } from './copy'
import './quests.css'

type Quest = ReturnType<typeof useQuestFlow>
const ARRIVED_M = 25

export function QuestLayer({ quest, ed, router, field, nameOf, onGo, now }: {
  quest: Quest; ed: Edition; router: Router; field: Field | null
  nameOf: (id: string) => string; onGo: (placeId: string) => void; now: number
}) {
  const { flow } = quest
  const offerId = flow.s === 'offer' || flow.s === 'accepting' ? flow.offer_id : null
  const walkMin = useMemo(() => {
    if (flow.s !== 'offer' && flow.s !== 'accepting') return null
    const from = position.get().pos, to = ed.placeById.get(questDest(flow.card))
    return from && to ? router.routeTo(from, destinationOf(to), field)?.minutes ?? null : null
  }, [offerId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <AnimatePresence>
        {(flow.s === 'offer' || flow.s === 'accepting') && (
          <QuestCard
            key={flow.offer_id}
            card={flow.card}
            toName={nameOf(questDest(flow.card))}
            walkMin={walkMin}
            busy={flow.s === 'accepting'}
            now={now}
            onAccept={quest.accept}
            onDecline={quest.decline}
          />
        )}
      </AnimatePresence>
      {(flow.s === 'active' || flow.s === 'pending') && (
        <>
          <QuestCapsule toName={nameOf(questDest(flow.card))} deadline={flow.deadline_at} now={now} onClick={() => onGo(questDest(flow.card))} />
          {flow.s === 'pending' && (
            <div className="toast glass-thick warn pending-note" role="status">
              {pendingText(nameOf(questDest(flow.card)), countdown(flow.deadline_at - now))}
            </div>
          )}
          <ArrivalTap ed={ed} placeId={questDest(flow.card)} name={nameOf(questDest(flow.card))} onTap={() => quest.tapAt(questDest(flow.card))} />
        </>
      )}
      {flow.s === 'complete' && (
        <div className="float-panel glass-thick result-good" role="status">
          <h3>Quest complete</h3>
          {flow.reward
            ? <>
                <p className="big-credit">{rewardLabel(flow.reward)}</p>
                <p>From {flow.partner}. Show this screen at {flow.place ? nameOf(flow.place) : 'the stand'} to collect it.</p>
              </>
            : <p>{CROWD_THANKS}</p>}
          <button className="btn primary block" onClick={quest.dismiss}>Nice</button>
        </div>
      )}
      {flow.s === 'closed' && (
        <div className="float-panel glass-thick result-warn" role="status">
          <p>{CLOSED[flow.reason]}</p>
          <button className="btn block" onClick={quest.dismiss}>OK</button>
        </div>
      )}
      {quest.toast && <div key={quest.toast.id} className={'toast glass-thick ' + quest.toast.tone} role="status">{quest.toast.text}</div>}
    </>
  )
}

/** Shown once your dot is at the quest's destination. */
function ArrivalTap({ ed, placeId, name, onTap }: { ed: Edition; placeId: string; name: string; onTap: () => void }) {
  const p = ed.placeById.get(placeId)
  const dest = p ? destinationOf(p) : null
  // A yes/no, so a walk does not re-render this every frame.
  const here = usePositionValue((s) => !!(s.pos && dest && !s.walking && Math.hypot(s.pos[0] - dest[0], s.pos[1] - dest[1]) <= ARRIVED_M))
  if (!here) return null
  return (
    <div className="float-panel glass-thick">
      <h3>You're at {name}</h3>
      <p>Tap your wristband on the reader to finish the quest.</p>
      <HoldToTap label="Tap wristband here" onTap={onTap} />
    </div>
  )
}

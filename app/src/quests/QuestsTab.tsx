// The Quests tab: the mission on offer, the one you're on, and the ones you've done.
import { questDest } from './questFlow'
import type { useQuestFlow } from './useQuestFlow'
import { estimate, fullEst, type MissionCtx } from './QuestLayer'
import { CLOSED, cardText, countdown, rewardLabel, rewardOf } from './copy'

type Quest = ReturnType<typeof useQuestFlow>

export function QuestsTab({ quest, ctx, now, onShowRoute }: { quest: Quest; ctx: MissionCtx; now: number; onShowRoute: () => void }) {
  const { flow, done } = quest
  const { nameOf } = ctx
  const offering = flow.s === 'offer' || flow.s === 'accepting' ? flow : null
  const est = offering ? estimate(offering.card, ctx) : null
  const mins = (m?: number) => (m == null ? '—' : `${Math.max(1, Math.round(m))} min`)

  return (
    <div className="quests-tab">
      <h1>Missions</h1>

      {(flow.s === 'active' || flow.s === 'pending') && (
        <section className="card glass mission-row active">
          <h2>Active</h2>
          <p className="mission-title">{cardText(flow.card).title}</p>
          {rewardOf(flow.card) && <div className="quest-reward">{rewardOf(flow.card)}</div>}
          <p className="muted">
            {flow.s === 'active'
              ? <>Walk to {nameOf(questDest(flow.card))}. It checks in by itself when you get there. {countdown(flow.deadline_at - now)} left.</>
              : <>{nameOf(questDest(flow.card))} is full right now. Tap again there when there's room, within {countdown(flow.deadline_at - now)}.</>}
          </p>
          <button className="btn primary block" onClick={onShowRoute}>Show the way</button>
        </section>
      )}

      <section className="card glass">
        <h2>Available</h2>
        {offering && est ? (
          <div className="mission-row">
            <p className="mission-title">{cardText(offering.card).title}</p>
            {rewardOf(offering.card) ? <div className="quest-reward">{rewardOf(offering.card)}</div> : <div className="quest-reward quiet">Crowd mission</div>}
            <p className="muted">
              To {nameOf(questDest(offering.card))} · {mins(est.walk)} walk · queue {mins(est.waitTo)} instead of {mins(est.waitFrom)} · answer within {countdown(offering.card.expires_at - now)}
            </p>
            <div className="row">
              <button className="btn" onClick={quest.notNow} disabled={flow.s === 'accepting'}>Not now</button>
              <button className="btn primary" onClick={() => quest.accept(fullEst(est))} disabled={flow.s === 'accepting'}>
                {flow.s === 'accepting' ? 'Starting…' : 'Start mission'}
              </button>
            </div>
          </div>
        ) : (
          <p className="muted">
            Nothing right now. When a place is packed and you tap your wristband there, a partner nearby may offer you something free for walking somewhere quieter.
          </p>
        )}
        {flow.s === 'closed' && <p className="muted">{CLOSED[flow.reason]}</p>}
      </section>

      <section className="card glass">
        <h2>Done</h2>
        {done.length === 0 ? <p className="muted">Your finished missions and rewards show up here.</p> : (
          <ul className="done-list">
            {done.map((d) => (
              <li key={d.quest_id}>
                <span className="done-title">{d.title}</span>
                <span className="muted">
                  {d.reward ? `${rewardLabel(d.reward)} · ${d.partner}` : 'Crowd mission'}
                  {d.saved ? ` · ~${d.saved} min saved` : ''}
                  {' · '}{new Date(d.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="muted small">Missions move people from packed places to quiet ones. Partners pay for them with something real: a free sample, merch, a ride pass or the fast lane. "Not now" hides a partner for 20 minutes.</p>
    </div>
  )
}

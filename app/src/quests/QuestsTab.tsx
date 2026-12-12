// The Quests tab: what you're doing now, and what you've earned.
import { questDest, type Flow } from './questFlow'
import { CLOSED, cardText, countdown, rewardLabel } from './copy'

export function QuestsTab({ flow, band, toName, now, onShowRoute }: {
  flow: Flow; band?: unknown; toName: (id: string) => string; now: number; onShowRoute: () => void
}) {
  return (
    <div className="quests-tab">
      <h1>Quests</h1>
      <section className="card glass">
        <h2>Now</h2>
        {flow.s === 'idle' && <p className="muted">No quest right now. Tap your wristband at a reader. When a place is busy, you may get a quest to walk somewhere quieter, sometimes for a free item from a partner.</p>}
        {flow.s === 'offer' && <p>A quest is waiting for your answer: {cardText(flow.card).title}</p>}
        {flow.s === 'accepting' && <p>Accepting {cardText(flow.card).title}…</p>}
        {flow.s === 'active' && (
          <>
            <p><strong>{cardText(flow.card).title}</strong></p>
            <p>Walk to {toName(questDest(flow.card))} and tap your wristband there. {countdown(flow.deadline_at - now)} left.</p>
            <button className="btn primary block" onClick={onShowRoute}>Show the way</button>
          </>
        )}
        {flow.s === 'pending' && <p>Your reward for {toName(questDest(flow.card))} is saved and confirms when there's room.</p>}
        {flow.s === 'complete' && <p className="good">Done.{flow.reward ? ` ${rewardLabel(flow.reward)} from ${flow.partner}.` : ''}</p>}
        {flow.s === 'closed' && <p className="muted">{CLOSED[flow.reason]}</p>}
      </section>
      <p className="muted small">Quests move people from packed places to quiet ones. Partner quests come with something free: a sample, merch, a ride pass or the fast lane.</p>
    </div>
  )
}

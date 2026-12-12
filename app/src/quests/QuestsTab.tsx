// The Quests tab: what you're doing now, and what you've earned.
import type { Band } from '@vendor/lib/types'
import type { Flow } from './questFlow'
import { CLOSED, cardText, countdown, credit } from './copy'

export function QuestsTab({ flow, band, toName, now, onShowRoute }: {
  flow: Flow; band: Band | undefined; toName: (id: string) => string; now: number; onShowRoute: () => void
}) {
  return (
    <div className="quests-tab">
      <h1>Quests</h1>
      <section className="card glass">
        <h2>Now</h2>
        {flow.s === 'idle' && <p className="muted">No quest right now. Tap your wristband at a game zone. When a place is busy, you may get a quest to walk somewhere quieter for credit.</p>}
        {flow.s === 'offer' && <p>A quest is waiting for your answer: {cardText(flow.card).title}</p>}
        {flow.s === 'accepting' && <p>Accepting {cardText(flow.card).title}…</p>}
        {flow.s === 'active' && (
          <>
            <p><strong>{cardText(flow.card).title}</strong></p>
            <p>Walk to {toName(flow.card.to_zone)} and tap your wristband there. {countdown(flow.deadline_at - now)} left.</p>
            <button className="btn primary block" onClick={onShowRoute}>Show the way</button>
          </>
        )}
        {flow.s === 'pending' && <p>Your reward for {toName(flow.card.to_zone)} is saved and confirms when there's room.</p>}
        {flow.s === 'complete' && <p className="good">Done. {credit(flow.reward_lei)}</p>}
        {flow.s === 'closed' && <p className="muted">{CLOSED[flow.reason]}</p>}
      </section>
      <section className="card glass stats">
        <div><span className="stat">{band?.credit_lei ?? 0} lei</span><span className="muted">Credit</span></div>
        <div><span className="stat">{band?.pending_lei ?? 0} lei</span><span className="muted">Pending</span></div>
        <div><span className="stat">{band?.hype_level ?? 0}/5</span><span className="muted">Hype</span></div>
      </section>
      <p className="muted small">Demo wristband. Credit is spent with your wristband at the festival.</p>
    </div>
  )
}

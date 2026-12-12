// The quest offer: thick glass, springs in from the bottom. Two equal answers.
import { motion } from 'motion/react'
import type { QuestCard as Card } from '@vendor/lib/types'
import { LANG, cardText, countdown, rewardOf } from './copy'

export function QuestCard({ card, toName, walkMin, busy, now, onAccept, onDecline }: {
  card: Card; toName: string; walkMin: number | null; busy: boolean; now: number
  onAccept: () => void; onDecline: () => void
}) {
  const { title, body } = cardText(card)
  return (
    <motion.section
      className="quest-card glass-thick"
      role="dialog"
      aria-labelledby="quest-title"
      initial={{ y: 420, opacity: 0.6 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 420, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}
    >
      {card.partner && <div className="tag partner">Partner quest · {card.partner.name}</div>}
      {rewardOf(card) ? <div className="quest-reward">{rewardOf(card)}</div> : <div className="quest-reward quiet">Crowd quest</div>}
      <h2 id="quest-title">{title}</h2>
      <p className="quest-body">{body}</p>
      <dl className="quest-facts">
        <div><dt>Walk to</dt><dd>{toName}</dd></div>
        <div><dt>Walk</dt><dd>{walkMin == null ? '—' : `${Math.max(1, Math.round(walkMin))} min`}</dd></div>
        <div><dt>Answer within</dt><dd>{countdown(card.expires_at - now)}</dd></div>
      </dl>
      {card.partner && <p className="quest-disclaimer">{card.partner.disclaimer[LANG]}</p>}
      <div className="row">
        <button className="btn" onClick={onDecline} disabled={busy}>No thanks</button>
        <button className="btn primary" onClick={onAccept} disabled={busy}>{busy ? 'Accepting…' : 'Accept'}</button>
      </div>
    </motion.section>
  )
}

// The mission offer: a compact card over the map, never a full-screen pop-up.
// What you get, from whom, why it's worth it (the waits and the walk), and two one-tap answers.
import { motion } from 'motion/react'
import type { QuestCard as Card } from '@vendor/lib/types'
import type { Est } from './questFlow'
import { LANG, cardText, countdown, rewardLabel } from './copy'

export function QuestCard({ card, fromName, toName, est, busy, now, onAccept, onNotNow }: {
  card: Card; fromName: string; toName: string; est: Partial<Est>; busy: boolean; now: number
  onAccept: () => void; onNotNow: () => void
}) {
  const { title, body } = cardText(card)
  const reward = card.partner && card.partner.reward !== 'none' ? rewardLabel(card.partner.reward) : null // the partner is named above
  const min = (m: number | undefined) => (m == null ? '—' : `${Math.max(1, Math.round(m))} min`)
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
      <div className="mission-eyebrow">
        <span className="mission-mark" aria-hidden="true" />
        {card.partner ? <>Mission · {card.partner.name}</> : <>Crowd mission</>}
        <span className="mission-left">{countdown(card.expires_at - now)}</span>
      </div>
      <h2 id="quest-title">{title}</h2>
      {reward && <div className="quest-reward">{reward}</div>}
      {/* A partner's own words say why; the engine's crowd text quotes old numbers, so crowd missions get a plain line. */}
      <p className="quest-body">{card.partner ? body : `It's quieter at ${toName} right now.`}</p>
      <dl className="mission-numbers">
        <div><dt>Queue at {fromName}</dt><dd>{min(est.waitFrom)}</dd></div>
        <div><dt>At {toName}</dt><dd>{min(est.waitTo)}</dd></div>
        <div><dt>Walk</dt><dd>{min(est.walk)}</dd></div>
      </dl>
      {card.partner && <p className="quest-disclaimer">{card.partner.disclaimer[LANG]}</p>}
      <div className="row">
        <button className="btn" onClick={onNotNow} disabled={busy}>Not now</button>
        <button className="btn primary" onClick={onAccept} disabled={busy}>{busy ? 'Starting…' : 'Start mission'}</button>
      </div>
    </motion.section>
  )
}

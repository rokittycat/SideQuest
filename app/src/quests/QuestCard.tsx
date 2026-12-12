// The mission offer: a compact card over the map, never a full-screen pop-up.
// What you get, from whom, why it's worth it (the waits and the walk), and two one-tap answers.
import { motion } from 'motion/react'
import type { QuestCard as Card } from '@vendor/lib/types'
import type { Est } from './questFlow'
import { LANG, countdown } from './copy'
import { missionText, type Spot } from './missionCopy'

export function QuestCard({ card, from, to, est, busy, now, onAccept, onNotNow }: {
  card: Card; from: Spot; to: Spot; est: Partial<Est>; busy: boolean; now: number
  onAccept: () => void; onNotNow: () => void
}) {
  const text = missionText(card, from, to, est)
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
      {text.lead && <p className="mission-lead">{text.lead}</p>}
      <h2 id="quest-title">{text.title}</h2>
      {text.reward && <div className="quest-reward">{text.reward}</div>}
      <p className="quest-body">{text.why}</p>
      <dl className={`mission-numbers n${text.numbers.length}${card.partner ? '' : ' crowd'}`}>
        {text.numbers.map((n) => <div key={n.label}><dt>{n.label}</dt><dd>{n.value}</dd></div>)}
      </dl>
      {card.partner && <p className="quest-disclaimer">{card.partner.disclaimer[LANG]}</p>}
      <div className="row">
        <button className="btn" onClick={onNotNow} disabled={busy}>Not now</button>
        <button className="btn primary" onClick={onAccept} disabled={busy}>{busy ? 'Starting…' : 'Start mission'}</button>
      </div>
    </motion.section>
  )
}

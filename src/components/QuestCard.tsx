import type { QuestCard as QuestCardData } from '../lib/types'
import { DEMO_LABEL, REWARD_LABEL } from '../lib/partnerLabels'
import { formatCountdown, useNow } from '../lib/useNow'

interface Props {
  quest: Pick<QuestCardData, 'title' | 'body' | 'copy' | 'partner'>
  expiresAt: number
  onAccept?: () => void
  /** Puts the card away. Nothing is recorded: the offer just runs out. */
  onClose?: () => void
  /** Accept/decline need the network: the card shows "Connecting…" while the call retries. */
  busy?: boolean
  size?: 'phone' | 'led'
}

export default function QuestCard({ quest, expiresAt, onAccept, onClose, busy = false, size = 'phone' }: Props) {
  const now = useNow(250)
  const left = expiresAt - now
  const led = size === 'led'
  const ro = quest.copy?.ro?.body
  const brand = quest.partner
  const disclaimers = [brand?.disclaimer.en, brand?.disclaimer.ro].filter(Boolean)

  return (
    <div
      className={`rounded-3xl border-2 border-hot bg-panel ${
        led ? (brand ? 'p-6' : 'p-8') : 'p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={`flex items-center gap-2 font-semibold ${led ? 'text-2xl' : 'text-sm'}`}>
          <span className={`rounded-full bg-hot text-white ${led ? 'px-3 py-0.5' : 'px-2 py-0.5'}`}>{brand ? 'Partner quest' : 'Quest'}</span>
          {brand ? brand.name : quest.title}
        </span>
        {/* a launched partner quest stays up as long as conditions hold: no countdown on the wall */}
        {left < 3_600_000 && (
          <span
            className={`font-display font-bold tabular-nums ${left < 60_000 ? 'text-bad' : 'text-white'} ${led ? 'text-5xl' : 'text-xl'}`}
          >
            {formatCountdown(left)}
          </span>
        )}
      </div>
      {brand && <p className={`mt-3 break-words font-bold ${led ? 'text-3xl' : 'text-xl'}`}>{quest.title}</p>}
      <p className={`mt-3 break-words font-semibold leading-snug ${led ? (brand ? 'text-3xl' : 'text-4xl') : 'text-lg'}`}>{quest.body}</p>
      {ro && <p className={`mt-2 text-white/70 ${led ? 'text-2xl' : 'text-sm'}`}>{ro}</p>}
      <div className={`mt-4 flex items-center gap-2 ${led ? 'text-2xl' : 'text-sm'}`}>
        {brand && brand.reward !== 'none' && (
          <span className="rounded-full bg-white/10 px-3 py-1 font-semibold">{REWARD_LABEL[brand.reward]}</span>
        )}
        <span className="text-white/70">{brand ? `Tap your band at the ${brand.name} stand` : 'Tap your band at the destination'}</span>
      </div>
      {brand?.demo && <p className={`mt-2 font-semibold text-warn ${led ? 'text-2xl' : 'text-xs'}`}>{DEMO_LABEL}</p>}
      {disclaimers.map((d, i) => (
        <p key={i} className={`mt-2 whitespace-pre-line break-words text-white/60 ${led ? 'text-2xl' : 'text-xs'}`}>{d}</p>
      ))}
      {(onAccept || onClose) && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            onClick={onClose}
            disabled={busy}
            className="min-h-12 rounded-2xl border border-white/30 py-3 font-semibold text-white/80 active:scale-95 disabled:opacity-60"
          >
            Not now
          </button>
          <button
            onClick={onAccept}
            disabled={busy}
            className="min-h-12 rounded-2xl bg-hot py-3 font-bold text-night active:scale-95 disabled:opacity-60"
          >
            {busy ? 'Connecting…' : 'Accept quest'}
          </button>
        </div>
      )}
    </div>
  )
}

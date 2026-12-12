import type { QuestCard as QuestCardData } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'

interface Props {
  quest: Pick<QuestCardData, 'title' | 'body' | 'copy' | 'reward_lei'>
  expiresAt: number
  onAccept?: () => void
  onDecline?: () => void
  /** Accept/decline need the network: the card shows "Connecting…" while the call retries. */
  busy?: boolean
  size?: 'phone' | 'led'
}

export default function QuestCard({ quest, expiresAt, onAccept, onDecline, busy = false, size = 'phone' }: Props) {
  const now = useNow(250)
  const left = expiresAt - now
  const led = size === 'led'
  const ro = quest.copy?.ro?.body

  return (
    <div
      className={`rounded-3xl border-2 border-hot bg-gradient-to-br from-hot/25 via-panel to-panel shadow-[0_0_40px_rgba(255,61,139,0.35)] ${
        led ? 'p-8' : 'p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={`font-display uppercase tracking-widest text-hot ${led ? 'text-2xl' : 'text-sm'}`}>
          ★ {quest.title}
        </span>
        <span
          className={`font-mono font-bold tabular-nums ${left < 60_000 ? 'text-bad' : 'text-white'} ${led ? 'text-5xl' : 'text-xl'}`}
        >
          {formatCountdown(left)}
        </span>
      </div>
      <p className={`mt-3 font-semibold leading-snug ${led ? 'text-4xl' : 'text-lg'}`}>{quest.body}</p>
      {ro && <p className={`mt-2 text-white/70 ${led ? 'text-2xl' : 'text-sm'}`}>{ro}</p>}
      <div className={`mt-4 flex items-center gap-2 ${led ? 'text-2xl' : 'text-sm'}`}>
        {quest.reward_lei > 0 && (
          <span className="rounded-full bg-warn/20 px-3 py-1 font-bold text-warn">+{quest.reward_lei} lei activation credit</span>
        )}
        <span className="text-white/70">Tap your band at the destination</span>
      </div>
      {(onAccept || onDecline) && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            onClick={onDecline}
            disabled={busy}
            className="min-h-12 rounded-2xl border border-white/30 py-3 font-semibold text-white/80 active:scale-95 disabled:opacity-60"
          >
            No thanks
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

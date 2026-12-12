import type { Quest } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'

interface Props {
  quest: Quest
  expiresAt: number
  onAccept?: () => void
  onDecline?: () => void
  size?: 'phone' | 'led'
}

export default function QuestCard({ quest, expiresAt, onAccept, onDecline, size = 'phone' }: Props) {
  const now = useNow(250)
  const left = expiresAt - now
  const led = size === 'led'

  return (
    <div
      className={`rounded-3xl border-2 border-hot bg-gradient-to-br from-hot/25 via-panel to-panel shadow-[0_0_40px_rgba(255,61,139,0.35)] ${
        led ? 'p-8' : 'p-5'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className={`font-display uppercase tracking-widest text-hot ${led ? 'text-2xl' : 'text-xs'}`}>
          ★ {quest.title_en}
        </span>
        <span className={`font-mono font-bold tabular-nums ${left < 60_000 ? 'text-bad' : 'text-white'} ${led ? 'text-5xl' : 'text-xl'}`}>
          {formatCountdown(left)}
        </span>
      </div>
      <p className={`mt-3 font-semibold leading-snug ${led ? 'text-4xl' : 'text-lg'}`}>{quest.body_en}</p>
      <p className={`mt-2 text-white/60 ${led ? 'text-2xl' : 'text-sm'}`}>{quest.body_ro}</p>
      <div className={`mt-4 flex items-center gap-2 ${led ? 'text-2xl' : 'text-sm'}`}>
        <span className="rounded-full bg-warn/20 px-3 py-1 font-bold text-warn">+{quest.reward_lei} lei credit</span>
        <span className="text-white/50">Tap your band at the destination</span>
      </div>
      {(onAccept || onDecline) && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            onClick={onDecline}
            className="rounded-2xl border border-white/20 py-3 font-semibold text-white/80 active:scale-95"
          >
            No thanks
          </button>
          <button onClick={onAccept} className="rounded-2xl bg-hot py-3 font-bold text-white active:scale-95">
            Accept quest
          </button>
        </div>
      )}
    </div>
  )
}

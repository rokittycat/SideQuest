import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import QuestCard from '../components/QuestCard'
import { useLiveState } from '../lib/api'
import { useNow } from '../lib/useNow'
import { ZONES, formatClock, zoneName } from '../lib/zones'

const RECENTLY_CLOSED_MS = 20_000

function joinUrl(): string {
  // ?url= lets a projector on localhost advertise the deployed /tap address
  const override = new URLSearchParams(window.location.search).get('url')
  return override ?? `${window.location.origin}/tap`
}

export default function LedPage() {
  const state = useLiveState()
  const now = useNow(1000)
  const [qr, setQr] = useState<string | null>(null)
  const url = joinUrl()

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 640, color: { dark: '#0b0a1a', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null))
  }, [url])

  if (state.emergency) {
    return (
      <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-8 bg-bad p-12 text-center">
        <p className="font-display text-6xl uppercase">⚠ Attention</p>
        <p className="max-w-5xl text-5xl font-bold leading-tight">{state.emergency}</p>
      </main>
    )
  }

  const active = state.quests.filter((q) => q.status === 'active' && q.expires_at)
  const recentlyClosed = state.quests.filter(
    (q) =>
      q.status === 'closed' &&
      q.expires_at !== null &&
      q.closed_reason?.includes('full') &&
      state.alerts.some((a) => a.quest_id === q.id && now - a.ts < RECENTLY_CLOSED_MS),
  )
  const bars = ZONES.filter((z) => z.kind === 'bar' || z.kind === 'toilet' || z.kind === 'topup')
    .map((z) => ({ z, s: state.zones[z.id] }))
    .sort((a, b) => a.s.wait_min - b.s.wait_min)

  return (
    <main className="flex min-h-screen flex-col gap-8 p-10">
      <header className="flex items-end justify-between">
        <div>
          <p className="font-display text-2xl uppercase tracking-[0.3em] text-hot">Beach, Please! × NIBIRU</p>
          <h1 className="font-display text-7xl leading-none">QUESTLINE</h1>
        </div>
        <p className="font-mono text-6xl font-bold tabular-nums text-white/80">{formatClock(state.sim.clock)}</p>
      </header>

      <div className="grid flex-1 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-10">
        <section className="flex flex-col items-center justify-center rounded-[2.5rem] bg-panel p-10 text-center">
          <p className="font-display text-5xl uppercase">Join the game</p>
          <p className="mt-2 text-2xl text-white/70">Scan, get a virtual band, tap the map</p>
          {qr ? (
            <img src={qr} alt={`QR code for ${url}`} className="mt-8 w-full max-w-md rounded-3xl" />
          ) : (
            <div className="mt-8 aspect-square w-full max-w-md rounded-3xl bg-white/10" />
          )}
          <p className="mt-6 break-all font-mono text-2xl text-sea">{url.replace(/^https?:\/\//, '')}</p>
        </section>

        <section className="flex flex-col gap-6">
          {active.map((q) => (
            <QuestCard key={q.id} quest={q} expiresAt={q.expires_at!} size="led" />
          ))}
          {recentlyClosed.map((q) => (
            <div key={q.id} className="rounded-3xl border-2 border-warn bg-warn/10 p-8">
              <p className="font-display text-4xl uppercase text-warn">Quest closed</p>
              <p className="mt-2 text-3xl">{q.closed_reason}. Thanks for moving, everyone!</p>
            </div>
          ))}
          {active.length === 0 && recentlyClosed.length === 0 && (
            <div className="flex flex-1 flex-col justify-center rounded-3xl border border-edge bg-panel p-10">
              <p className="text-3xl text-white/60">Shortest queue right now</p>
              <p className="mt-2 font-display text-7xl">{zoneName(bars[0].z.id)}</p>
              <p className="mt-2 text-4xl text-ok">~{Math.round(bars[0].s.wait_min)} min</p>
            </div>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap gap-4">
        {bars.map(({ z, s }) => (
          <div key={z.id} className="flex items-baseline gap-3 rounded-2xl bg-panel px-6 py-3">
            <span className="text-2xl font-semibold">{z.name}</span>
            <span
              className={`font-mono text-3xl font-bold tabular-nums ${
                s.wait_min >= 12 ? 'text-bad' : s.wait_min >= 7 ? 'text-warn' : 'text-ok'
              }`}
            >
              {Math.round(s.wait_min)}′
            </span>
          </div>
        ))}
      </footer>
    </main>
  )
}

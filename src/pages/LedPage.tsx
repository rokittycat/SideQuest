// SideQuest LED: the page the video team routes to the bar and plaza screens between sets.
// It shows one capped quest for walk-ups (EN and RO, countdown, spots left), never alcohol, and where
// there is room right now. Lays out for a 16:9 wall, and in one column on a phone.
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import QuestCard from '../components/QuestCard'
import { useLiveState } from '../lib/api'
import { ledQuests, spotsLeft } from '../lib/ledQuests'
import { REWARD_LABEL } from '../lib/partnerLabels'
import { alcoholAt } from '../lib/sponsors'
import type { Quest } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { ENTITIES, formatClock, entityName, walkMinutes } from '../lib/entities'

const RECENTLY_CLOSED_MS = 20_000

function joinUrl(): string {
  // ?url= lets a projector on localhost advertise the deployed /tap address
  const override = new URLSearchParams(window.location.search).get('url')
  return override ?? `${window.location.origin}/tap`
}

/** English names for places whose own name is Romanian, used in the wall's English lines. */
const ENGLISH: Record<string, string> = { 'ferris-wheel': 'Ferris wheel' }
const englishName = (id: string) => ENGLISH[ENTITIES.find((e) => e.id === id)?.public_id ?? ''] ?? entityName(id)

/** A place on the public wall: an alcohol brand is named only as "the bar". */
const wallName = (id: string, ro = false) =>
  alcoholAt(id) ? (ro ? 'bar' : 'the bar') : ro ? entityName(id) : englishName(id)

/** A crowd quest as the wall shows it: the wall's own words, so a beer brand is never advertised. */
function CrowdQuest({ q, now }: { q: Quest; now: number }) {
  const to = englishName(q.to_entity)
  const toRo = entityName(q.to_entity)
  const walk = Math.max(1, Math.round(walkMinutes(q.from_entity, q.to_entity)))
  const spots = spotsLeft(q)
  const left = q.expires_at - now
  const reward = q.partner?.reward && q.partner.reward !== 'none' ? REWARD_LABEL[q.partner.reward] : null
  return (
    <div className="rounded-3xl border-2 border-hot bg-gradient-to-br from-hot/25 via-panel to-panel p-5 shadow-[0_0_40px_rgba(255,61,139,0.35)] lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-display text-lg uppercase tracking-widest text-hot lg:text-3xl">★ Quest · {to}</span>
        <span className={`font-mono text-3xl font-bold tabular-nums lg:text-5xl ${left < 60_000 ? 'text-bad' : 'text-white'}`}>
          {formatCountdown(left)}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold leading-snug lg:text-5xl">
        Skip {wallName(q.from_entity)} queue: {to} is {walk} min away.
      </p>
      <p className="mt-2 text-lg text-white/70 lg:text-3xl">
        Sari peste coada de la {wallName(q.from_entity, true)}: {toRo} e la {walk} min.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-lg lg:text-3xl">
        {spots !== null && (
          <span className="rounded-full bg-ok/20 px-4 py-1 font-bold tabular-nums text-ok">
            {spots === 0 ? 'Full' : `${spots} spots left`} · {spots === 0 ? 'Complet' : `${spots} locuri`}
          </span>
        )}
        {reward && <span className="rounded-full bg-warn/20 px-4 py-1 font-bold text-warn">{reward}</span>}
        <span className="text-white/70">Open the app and tap your band there · Atinge brățara acolo</span>
      </div>
    </div>
  )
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
      <main role="alert" className="flex min-h-screen flex-col items-center justify-center gap-8 bg-bad p-6 text-center text-night lg:p-12">
        <p className="font-display text-4xl uppercase lg:text-6xl">⚠ Attention</p>
        <p className="max-w-5xl text-3xl font-bold leading-tight lg:text-5xl">{state.emergency}</p>
      </main>
    )
  }

  const active = ledQuests(state.quests, now)
  const recentlyClosed = state.quests.filter(
    (q) => !q.campaign_id && q.status === 'closed_full' && q.closed_at !== null && now - q.closed_at < RECENTLY_CLOSED_MS && !alcoholAt(q.to_entity),
  )
  // where there is room now: the activations, emptiest first (no bar: every bar here is an alcohol brand)
  const room = ENTITIES.filter((z) => z.kind === 'activation' && z.quest_allowed !== false && !alcoholAt(z.id))
    .map((z) => ({ z, s: state.entities[z.id] }))
    .filter((x) => x.s)
    .sort((a, b) => a.s.fill - b.s.fill)

  return (
    <main className="flex min-h-screen flex-col gap-5 p-4 lg:gap-8 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-display text-sm uppercase tracking-[0.3em] text-hot lg:text-2xl">NIBIRU · Costinești</p>
          <h1 className="font-display text-4xl leading-none lg:text-7xl">SideQuest</h1>
        </div>
        <p className="font-mono text-3xl font-bold tabular-nums text-white/80 lg:text-6xl">{formatClock(state.sim.clock)}</p>
      </header>

      <div className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        <section className="order-2 flex flex-col items-center justify-center rounded-[2rem] bg-panel p-5 text-center lg:order-1 lg:rounded-[2.5rem] lg:p-10">
          <p className="font-display text-3xl uppercase lg:text-5xl">Open the festival app</p>
          <p className="mt-2 text-lg text-white/70 lg:text-2xl">Queues, quests and your rewards</p>
          {qr ? (
            <img src={qr} alt={`QR code for ${url}`} className="mt-5 w-full min-w-[240px] max-w-[18rem] rounded-3xl lg:mt-8 lg:max-w-md" />
          ) : (
            <div className="mt-5 aspect-square w-full min-w-[240px] max-w-[18rem] rounded-3xl bg-white/10 lg:mt-8 lg:max-w-md" />
          )}
          <p className="mt-4 break-all font-mono text-lg text-sea lg:mt-6 lg:text-2xl">{url.replace(/^https?:\/\//, '')}</p>
        </section>

        <section className="order-1 flex min-w-0 flex-col gap-5 lg:order-2 lg:gap-6">
          {active.map((q) =>
            q.campaign_id ? (
              <QuestCard key={q.quest_id} quest={q} expiresAt={q.expires_at} size="led" />
            ) : (
              <CrowdQuest key={q.quest_id} q={q} now={now} />
            ),
          )}
          {recentlyClosed.map((q) => (
            <div key={q.quest_id} className="rounded-3xl border-2 border-warn bg-warn/10 p-5 lg:p-8">
              <p className="font-display text-2xl uppercase text-warn lg:text-4xl">Quest full · Complet</p>
              <p className="mt-2 text-xl lg:text-3xl">Thanks to everyone who went to {englishName(q.to_entity)}.</p>
            </div>
          ))}
          {active.length === 0 && recentlyClosed.length === 0 && room[0] && (
            <div className="flex flex-1 flex-col justify-center rounded-3xl border border-edge bg-panel p-5 lg:p-10">
              <p className="text-xl text-white/60 lg:text-3xl">Most room right now · Cel mai mult loc acum</p>
              <p className="mt-2 font-display text-4xl lg:text-7xl">{entityName(room[0].z.id)}</p>
              <p className="mt-2 text-2xl text-ok lg:text-4xl">{Math.round(room[0].s.fill * 100)}% full</p>
            </div>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap gap-2 lg:gap-4">
        {room.map(({ z, s }) => (
          <div key={z.id} className="flex items-baseline gap-3 rounded-2xl bg-panel px-4 py-2 lg:px-6 lg:py-3">
            <span className="text-base font-semibold lg:text-2xl">{entityName(z.id)}</span>
            <span className={`font-mono text-lg font-bold tabular-nums lg:text-3xl ${s.fill < 0.5 ? 'text-ok' : s.fill < 0.8 ? 'text-warn' : 'text-bad'}`}>
              {Math.round(s.fill * 100)}%
            </span>
          </div>
        ))}
      </footer>
    </main>
  )
}

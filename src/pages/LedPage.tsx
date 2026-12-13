// SideQuest LED: the page the video team routes to the bar and plaza screens between sets.
// It shows one capped quest for walk-ups (EN and RO, countdown, spots left), never alcohol, and where
// there is room right now. Lays out for a 16:9 wall, and in one column on a phone.
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import QuestCard from '../components/QuestCard'
import { useLiveState } from '../lib/api'
import { ledQuests, spotsLeft, questReward, questWalk } from '../lib/ledQuests'
import { alcoholAt } from '../lib/sponsors'
import type { Quest } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { ENTITIES, displayName, formatClock, entityName, walkMinutes } from '../lib/entities'

const RECENTLY_CLOSED_MS = 20_000

function joinUrl(): string {
  // ?url= lets a projector on localhost advertise the deployed address; the QR opens the fan app
  const override = new URLSearchParams(window.location.search).get('url')
  return override ?? `${window.location.origin}/nibiru/`
}

/** English lines use the English name (Roata Panoramică is "Ferris wheel"); Romanian lines keep its own name. */
const englishName = displayName

/** A place on the public wall: an alcohol brand is named only as "the bar". */
const wallName = (id: string, ro = false) =>
  alcoholAt(id) ? (ro ? 'bar' : 'the bar') : ro ? entityName(id) : englishName(id)

/** A crowd quest as the wall shows it: the wall's own words, so a beer brand is never advertised. */
function CrowdQuest({ q, now }: { q: Quest; now: number }) {
  const to = englishName(q.to_entity)
  const toRo = entityName(q.to_entity)
  const walk = questWalk(q, walkMinutes(q.from_entity, q.to_entity))
  const spots = spotsLeft(q)
  const left = q.expires_at - now
  const reward = questReward(q)
  return (
    <div className="card border-2 border-hot p-5 lg:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-3 text-lg font-semibold lg:text-3xl">
          <span className="rounded-full bg-hot px-3 py-0.5 text-white lg:px-4 lg:py-1">Quest</span>
          {to}
        </span>
        <span className={`h text-3xl tabular-nums lg:text-5xl ${left < 60_000 ? 'text-bad' : 'text-white'}`}>
          {formatCountdown(left)}
        </span>
      </div>
      <p className="h mt-4 text-2xl leading-tight lg:text-5xl">
        Skip {wallName(q.from_entity)} queue: {to} is {walk} min away.
      </p>
      <p className="soft mt-2 text-lg lg:text-3xl">
        Sari peste coada de la {wallName(q.from_entity, true)}: {toRo} e la {walk} min.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-lg lg:text-3xl">
        {spots !== null && (
          <span className="rounded-full bg-white px-4 py-1 font-bold tabular-nums text-night">
            {spots === 0 ? 'Full' : `${spots} spots left`} · {spots === 0 ? 'Complet' : `${spots} locuri`}
          </span>
        )}
        {reward && <span className="rounded-full bg-white/10 px-4 py-1 font-semibold">{reward}</span>}
        <span className="soft">Open the app and tap your band there · Atinge brățara acolo</span>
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
      <main role="alert" className="night flex min-h-screen flex-col items-center justify-center gap-8 !bg-bad p-6 text-center !text-white lg:p-12">
        <p className="h text-4xl uppercase lg:text-6xl">Attention</p>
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
    <main className="night flex min-h-screen flex-col gap-5 p-4 lg:gap-8 lg:p-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="soft text-sm font-semibold lg:text-2xl">NIBIRU · Costinești</p>
          <h1 className="text-4xl leading-none lg:text-7xl">SideQuest</h1>
        </div>
        <p className="h text-3xl lg:text-6xl">{formatClock(state.sim.clock)}</p>
      </header>

      <div className="grid flex-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        <section className="card order-2 flex flex-col items-center justify-center p-5 text-center lg:order-1 lg:rounded-[26px] lg:p-10">
          <p className="h text-3xl lg:text-5xl">Open the festival app</p>
          <p className="soft mt-2 text-lg lg:text-2xl">Queues, quests and your rewards</p>
          {qr ? (
            <img src={qr} alt={`QR code for ${url}`} className="mt-5 w-full min-w-[240px] max-w-[18rem] rounded-3xl lg:mt-8 lg:max-w-md" />
          ) : (
            <div className="mt-5 aspect-square w-full min-w-[240px] max-w-[18rem] rounded-3xl bg-white/10 lg:mt-8 lg:max-w-md" />
          )}
          <p className="soft mt-4 break-all text-lg lg:mt-6 lg:text-2xl">{url.replace(/^https?:\/\//, '')}</p>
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
            <div key={q.quest_id} className="card p-5 lg:p-8">
              <p className="h text-2xl lg:text-4xl">Quest full · Complet</p>
              <p className="mt-2 text-xl lg:text-3xl">Thanks to everyone who went to {englishName(q.to_entity)}.</p>
            </div>
          ))}
          {active.length === 0 && recentlyClosed.length === 0 && room[0] && (
            <div className="card flex flex-1 flex-col justify-center p-5 lg:p-10">
              <p className="soft text-xl lg:text-3xl">Most room right now · Cel mai mult loc acum</p>
              <p className="h mt-2 text-4xl lg:text-7xl">{displayName(room[0].z.id)}</p>
              <p className="mt-2 text-2xl text-ok lg:text-4xl">{Math.round(room[0].s.fill * 100)}% full</p>
            </div>
          )}
        </section>
      </div>

      <footer className="flex flex-wrap gap-2 lg:gap-4">
        {room.map(({ z, s }) => (
          <div key={z.id} className="card flex items-baseline gap-3 px-4 py-2 lg:px-6 lg:py-3">
            <span className="text-base font-semibold lg:text-2xl">{displayName(z.id)}</span>
            <span className={`h text-lg lg:text-3xl ${s.fill < 0.5 ? 'text-ok' : s.fill < 0.8 ? 'text-warn' : 'text-bad'}`}>
              {Math.round(s.fill * 100)}%
            </span>
          </div>
        ))}
      </footer>
    </main>
  )
}

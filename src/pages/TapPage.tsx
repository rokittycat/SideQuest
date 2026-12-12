import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import HypeStars from '../components/HypeStars'
import QuestCard from '../components/QuestCard'
import VenueMap from '../components/VenueMap'
import { questAccept, tap, useLiveState } from '../lib/api'
import { getVirtualBand, newEventId } from '../lib/band'
import { backoffMs, useOutbox } from '../lib/outbox'
import { partner, usePolled } from '../lib/partnerApi'
import { REWARD_LABEL } from '../lib/partnerLabels'
import type { OfferReply, QuestCard as QuestCardData, TapEvent, TapReply } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { ENTITIES, entityLevel, entityName } from '../lib/entities'
import { STATUS, metricOf } from '../lib/venue'

const JOINED_KEY = 'questline:joined'

type Toast = { id: number; tone: 'ok' | 'pending' | 'reward' | 'info'; text: string }

// Side padding that also clears the notch and rounded corners.
const SAFE_X = 'pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export default function TapPage() {
  const [joined, setJoined] = useState(() => localStorage.getItem(JOINED_KEY) === '1')
  if (!joined) {
    return (
      <JoinScreen
        onJoin={() => {
          localStorage.setItem(JOINED_KEY, '1')
          setJoined(true)
        }}
      />
    )
  }
  return <TapGame />
}

function JoinScreen({ onJoin }: { onJoin: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <div>
        <p className="font-display text-sm uppercase tracking-[0.3em] text-hot">NIBIRU · Costinești</p>
        <h1 className="mt-2 font-display text-5xl leading-none">QUESTLINE</h1>
        <p className="mt-3 text-lg text-white/80">
          The festival is the map. Your wristband is the controller.
        </p>
      </div>
      <div className="rounded-2xl border border-edge bg-panel p-4 text-sm text-white/70">
        <p className="font-semibold text-white">You get a virtual band for this demo.</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>No login. Your band is an anonymous random ID.</li>
          <li>Taps are logged per entity, never with your name.</li>
          <li>Quests are optional. Rewards are demo only.</li>
        </ul>
      </div>
      <button
        onClick={onJoin}
        className="min-h-12 rounded-2xl bg-hot py-4 font-display text-xl uppercase tracking-wider text-night active:scale-95"
      >
        Join the game
      </button>
    </main>
  )
}

const REJECTED_TEXT: Record<string, string> = {
  clock_skew: 'Your phone clock looks wrong. Check the time and try again.',
  rate_limited: 'Too many taps. Wait a few seconds.',
  unknown_entity: 'That entity is not part of the game.',
  bad_request: 'Tap not accepted.',
}

function TapGame() {
  const [band_id] = useState(getVirtualBand)
  const state = useLiveState()
  const now = useNow(500)
  const [online, setOnline] = useState(true)
  const [card, setCard] = useState<{ quest: QuestCardData; offer_id: string; connecting: boolean } | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const band = state.bands[band_id]
  const accepted = state.offers.find(
    (o) => o.band_id === band_id && o.state === 'accepted' && (o.deadline_at ?? 0) > now,
  )
  const acceptedQuest = accepted ? state.quests.find((q) => q.quest_id === accepted.quest_id) : undefined

  const pushToast = useCallback((tone: Toast['tone'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, tone, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])

  const handleReply = useCallback(
    (reply: TapReply, event: TapEvent, replayed = false) => {
      const prefix = replayed ? 'Synced · ' : ''
      if (reply.duplicate) {
        pushToast('info', `${prefix}Already counted · ${entityName(event.entity_id)}`)
        return
      }
      switch (reply.result) {
        case 'quest':
          setCard({ quest: reply.quest, offer_id: reply.offer_id, connecting: false })
          break
        case 'quest_complete':
          pushToast('reward', `${prefix}Quest complete · Hype ${reply.hype_level}★`)
          break
        case 'ok':
          if (reply.note === 'ran_out') {
            pushToast('info', `${prefix}It ran out. Your tap was logged.`)
          } else if (reply.note === 'reward_pending_entity_full') {
            pushToast('pending', `${prefix}${entityName(event.entity_id)} is full right now. Your reward stays pending.`)
          } else {
            const wait = reply.entity.wait_min
            pushToast('ok', `${prefix}Tap OK · ${entityName(event.entity_id)}${wait > 1 ? ` · ~${wait} min wait` : ''}`)
          }
          break
        case 'rejected':
          pushToast('info', REJECTED_TEXT[reply.reason] ?? 'Tap not accepted.')
          break
      }
    },
    [pushToast],
  )

  const outbox = useOutbox(online, tap, handleReply)

  // The app pop-up: a launched partner quest the fan fits, without needing a new tap.
  const seen = useRef(new Set<string>())
  const cardOpen = useRef(false)
  useEffect(() => {
    cardOpen.current = !!card
    if (card) seen.current.add(card.offer_id)
  }, [card])
  usePolled(async () => {
    if (!online) return null
    const popup = await partner.popup(band_id)
    if (popup && !cardOpen.current && !seen.current.has(popup.offer_id)) setCard({ ...popup, connecting: false })
    return popup
  }, 4000)

  const [selected, setSelected] = useState<string | null>(null)
  const place = selected ? ENTITIES.find((z) => z.id === selected) : undefined

  const onEntityTap = async (entity_id: string) => {
    if (card) return
    // Spec 5.1: audience map taps are always type "totem"
    const event: TapEvent = { event_id: newEventId(), band_id, entity_id, type: 'totem', ts: Date.now(), source: 'audience' }
    const reply = await outbox.submit(event) // written to the outbox first, then sent
    if (reply) handleReply(reply, event)
    else pushToast('pending', `Saved, will sync · ${entityName(entity_id)}`)
  }

  const reportOffer = (reply: OfferReply, quest: QuestCardData) => {
    if (quest.partner) {
      if (reply.result === 'accepted') pushToast('pending', `Quest accepted. Head to ${quest.partner.name}.`)
      else if (reply.result !== 'already_done') pushToast('info', 'That quest has closed.')
      return
    }
    switch (reply.result) {
      case 'accepted':
        pushToast('pending', `Quest accepted. Head to ${entityName(quest.to_entity)}.`)
        break
      case 'closed':
        pushToast(
          'info',
          reply.reason === 'full'
            ? `${entityName(quest.to_entity)} is full now. Your tap was logged.`
            : 'Quest closed. Your tap was logged.',
        )
        break
      case 'already_done':
        break
      case 'rejected':
        pushToast('info', 'Quest no longer available.')
        break
    }
  }

  // Accepting needs the network (spec 9): the card shows "Connecting…" and retries.
  const acceptOffer = async () => {
    if (!card || card.connecting) return
    const { quest, offer_id } = card
    setCard({ ...card, connecting: true })
    for (let attempt = 1; ; attempt++) {
      try {
        const reply = await questAccept(offer_id, band_id)
        if (alive.current) setCard(null)
        reportOffer(reply, quest)
        return
      } catch {
        if (!alive.current) return
        if (Date.now() > quest.expires_at) {
          setCard(null)
          pushToast('info', 'Quest expired. Your tap was logged.')
          return
        }
        await sleep(backoffMs(attempt))
      }
    }
  }

  return (
    // The map is the canvas; everything else floats on it as glass.
    <main className="sea-light mx-auto flex h-dvh max-w-md flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {state.emergency && (
        <div role="alert" className={`bg-bad py-3 text-lg font-bold text-night ${SAFE_X}`}>
          ⚠ {state.emergency}
        </div>
      )}

      <section className="relative min-h-0 flex-1">
        <VenueMap
          state={state}
          showAudience
          ownBand={band_id}
          highlightEntities={acceptedQuest ? [acceptedQuest.to_entity] : []}
          onEntitySelect={setSelected}
          className="absolute inset-0"
        />
      <header className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2 rounded-full bg-panel px-4 py-1">
        <Link to="/profile" className="flex min-h-11 flex-col justify-center">
          <span className="font-display text-lg leading-none">QUESTLINE</span>
          <span className="whitespace-nowrap font-mono text-[11px] text-white/60">
            band {band_id.slice(0, 8)} · <span className="text-sea underline">profile</span>
          </span>
        </Link>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <span className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-ok' : 'bg-warn'}`} />
          <span className="text-white/70">Offline</span>
          <input
            type="checkbox"
            checked={!online}
            onChange={(e) => setOnline(!e.target.checked)}
            className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-white/20 transition checked:bg-warn"
          />
        </label>
        <div className="text-right">
          <HypeStars level={band?.hype_level ?? 0} className="text-xs" />
        </div>
      </header>
        <p className="pointer-events-none absolute inset-x-0 top-20 text-center text-sm font-semibold text-white/80">
          {online ? 'Pick a place to tap your wristband there.' : <span className="text-warn">Offline: taps saved on this phone.</span>}
        </p>

        {place && !card && (
          <div className="absolute inset-x-0 bottom-0 z-10 rounded-t-3xl border border-edge bg-panel p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold">{place.name}</h2>
                <p className="text-sm text-white/70">
                  {STATUS[entityLevel(state.entities[place.id])][1]} · {metricOf(place, state)}
                </p>
              </div>
              <button onClick={() => setSelected(null)} aria-label="Close" className="min-h-11 min-w-11 text-xl text-white/60">
                ×
              </button>
            </div>
            <button
              onClick={() => {
                setSelected(null)
                void onEntityTap(place.id)
              }}
              className="min-h-12 w-full rounded-2xl bg-hot font-bold text-night active:scale-95"
            >
              Tap wristband here
            </button>
          </div>
        )}

        <div className={`pointer-events-none absolute inset-x-0 bottom-2 z-10 flex flex-col gap-2 ${SAFE_X}`}>
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-2xl px-4 py-3 text-sm font-semibold shadow-lg ${
                t.tone === 'reward'
                  ? 'bg-warn text-night'
                  : t.tone === 'pending'
                    ? 'bg-panel text-warn ring-1 ring-warn'
                    : t.tone === 'ok'
                      ? 'bg-panel text-ok ring-1 ring-ok'
                      : 'bg-panel text-white ring-1 ring-edge'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      </section>

      {/* Lasting panels sit under the map, not over it, so they never hide an entity you need to tap. */}
      {acceptedQuest && accepted && (
        <div className={`border-t border-hot bg-hot/15 py-3 text-sm ${SAFE_X}`}>
          <p className="flex justify-between gap-3 font-bold">
            Head to {entityName(acceptedQuest.to_entity)} and tap there
            <span className="font-mono tabular-nums">{formatCountdown((accepted.deadline_at ?? now) - now)}</span>
          </p>
          <p className="text-white/70">
            {acceptedQuest.partner
              ? acceptedQuest.partner.reward === 'none' ? 'Tap at the stand to complete it.' : `${REWARD_LABEL[acceptedQuest.partner.reward]} unlocks at the stand.`
              : 'Tap there to complete it.'}
          </p>
        </div>
      )}

      {(outbox.items.length > 0 || !online) && (
        <section className={`max-h-28 shrink-0 overflow-y-auto border-t border-edge bg-panel py-2 text-sm ${SAFE_X}`}>
          <div className="flex items-center justify-between">
            <p className="font-semibold">Outbox</p>
            <p className="text-white/70">
              {outbox.items.length} pending · {outbox.synced} synced
            </p>
          </div>
          <ul className="mt-1 space-y-1">
            {outbox.items.map((item) => (
              <li key={item.event.event_id} className="flex justify-between font-mono text-xs text-white/70">
                <span>{entityName(item.event.entity_id)}</span>
                <span>
                  {!online
                    ? 'waiting for signal'
                    : item.next_at > now
                      ? `retry ${item.attempts} in ${((item.next_at - now) / 1000).toFixed(1)}s`
                      : 'sending…'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {card && !state.emergency && (
        <div className="fixed inset-0 z-20 flex items-end overflow-y-auto bg-night/80 p-4 backdrop-blur-sm sm:items-center">
          <div className="mx-auto max-h-full w-full max-w-md">
            <p className="mb-2 text-center text-sm text-white/70">
              {card.quest.partner ? 'A partner quest near you' : `Tap at ${entityName(card.quest.from_entity)} interrupted`}
            </p>
            <QuestCard
              quest={card.quest}
              expiresAt={card.quest.expires_at}
              busy={card.connecting}
              onAccept={() => acceptOffer()}
              onClose={() => setCard(null)}
            />
          </div>
        </div>
      )}

    </main>
  )
}

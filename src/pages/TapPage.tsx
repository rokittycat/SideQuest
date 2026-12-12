import { useCallback, useEffect, useRef, useState } from 'react'
import HypeStars from '../components/HypeStars'
import QuestCard from '../components/QuestCard'
import SiteMap from '../components/SiteMap'
import { questAccept, questDecline, tap, useLiveState } from '../lib/api'
import { getVirtualBand, newEventId } from '../lib/band'
import { backoffMs, useOutbox } from '../lib/outbox'
import type { OfferReply, QuestCard as QuestCardData, TapEvent, TapReply } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { zoneName } from '../lib/zones'

const JOINED_KEY = 'questline:joined'

type Toast = { id: number; tone: 'ok' | 'pending' | 'reward' | 'info'; text: string }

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
          <li>Taps are logged per zone, never with your name.</li>
          <li>Quests are optional. Rewards are demo credit.</li>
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
  unknown_zone: 'That zone is not part of the game.',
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
        pushToast('info', `${prefix}Already counted · ${zoneName(event.zone_id)}`)
        return
      }
      switch (reply.result) {
        case 'quest':
          setCard({ quest: reply.quest, offer_id: reply.offer_id, connecting: false })
          break
        case 'quest_complete':
          pushToast('reward', `${prefix}Quest complete${reply.reward_lei > 0 ? `, +${reply.reward_lei} lei` : ''} · Hype ${reply.hype_level}★`)
          break
        case 'ok':
          if (reply.note === 'reward_pending_zone_full') {
            pushToast('pending', `${prefix}${zoneName(event.zone_id)} is full right now. Your reward stays pending.`)
          } else {
            const wait = reply.zone.wait_min
            pushToast('ok', `${prefix}Tap OK · ${zoneName(event.zone_id)}${wait > 1 ? ` · ~${wait} min wait` : ''}`)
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

  const onZoneTap = async (zone_id: string) => {
    if (card) return
    // Spec 5.1: audience map taps are always type "totem"
    const event: TapEvent = { event_id: newEventId(), band_id, zone_id, type: 'totem', ts: Date.now(), source: 'audience' }
    const reply = await outbox.submit(event) // written to the outbox first, then sent
    if (reply) handleReply(reply, event)
    else pushToast('pending', `Saved, will sync · ${zoneName(zone_id)}`)
  }

  const reportOffer = (reply: OfferReply, quest: QuestCardData) => {
    switch (reply.result) {
      case 'accepted':
        pushToast('pending', quest.reward_lei > 0 ? `Quest accepted · +${quest.reward_lei} lei pending` : 'Quest accepted')
        break
      case 'declined':
        pushToast('info', `Original tap logged · ${zoneName(quest.from_zone)}`)
        break
      case 'closed':
        pushToast(
          'info',
          reply.reason === 'full'
            ? `${zoneName(quest.to_zone)} is full now. Your tap was logged.`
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

  // Accept and decline need the network (spec 9): the card shows "Connecting…" and retries.
  const answerOffer = async (accept: boolean) => {
    if (!card || card.connecting) return
    const { quest, offer_id } = card
    setCard({ ...card, connecting: true })
    for (let attempt = 1; ; attempt++) {
      try {
        const reply = await (accept ? questAccept : questDecline)(offer_id, band_id)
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
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-3 p-4 pb-28">
      <header className="flex items-center justify-between">
        <div>
          <p className="font-display text-lg leading-none">QUESTLINE</p>
          <p className="font-mono text-xs text-white/60">band {band_id.slice(0, 8)}</p>
        </div>
        <div className="text-right">
          <HypeStars level={band?.hype_level ?? 0} className="text-lg" />
          <p className="text-xs text-white/70">
            <span className="font-bold text-ok">{band?.credit_lei ?? 0} lei</span>
            {(band?.pending_lei ?? 0) > 0 && <span className="text-warn"> · +{band?.pending_lei} lei pending</span>}
          </p>
        </div>
      </header>

      {state.emergency && (
        <div role="alert" className="rounded-2xl bg-bad p-4 text-lg font-bold text-night">
          ⚠ {state.emergency}
        </div>
      )}

      <div className="flex items-center justify-between rounded-2xl border border-edge bg-panel px-4 py-2">
        <div className="text-sm">
          <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${online ? 'bg-ok' : 'bg-warn'}`} />
          {online ? 'Online' : 'Offline: taps saved on this phone'}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-white/70">Offline</span>
          <input
            type="checkbox"
            checked={!online}
            onChange={(e) => setOnline(!e.target.checked)}
            className="h-6 w-11 cursor-pointer appearance-none rounded-full bg-white/20 transition checked:bg-warn"
          />
        </label>
      </div>

      {acceptedQuest && accepted && (
        <div className="rounded-2xl border border-hot bg-hot/15 p-3 text-sm">
          <p className="font-bold">
            Head to {zoneName(acceptedQuest.to_zone)} and tap there
            <span className="float-right font-mono tabular-nums">
              {formatCountdown((accepted.deadline_at ?? now) - now)}
            </span>
          </p>
          <p className="text-white/70">
            {acceptedQuest.reward_lei > 0
              ? `+${acceptedQuest.reward_lei} lei unlocks when a reader confirms your tap.`
              : 'Tap your band at the destination to complete it.'}
          </p>
        </div>
      )}

      <section>
        <p className="mb-2 text-sm text-white/70">Tap a zone like you'd tap your wristband.</p>
        <SiteMap
          state={state}
          showAudience
          ownBand={band_id}
          highlightZones={acceptedQuest ? [acceptedQuest.to_zone] : []}
          onZoneTap={onZoneTap}
        />
      </section>

      {(outbox.items.length > 0 || !online) && (
        <section className="rounded-2xl border border-edge bg-panel p-3 text-sm">
          <div className="flex items-center justify-between">
            <p className="font-semibold">Outbox</p>
            <p className="text-white/70">
              {outbox.items.length} pending · {outbox.synced} synced
            </p>
          </div>
          <ul className="mt-2 space-y-1">
            {outbox.items.map((item) => (
              <li key={item.event.event_id} className="flex justify-between font-mono text-xs text-white/70">
                <span>{zoneName(item.event.zone_id)}</span>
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
        <div className="fixed inset-0 z-20 flex items-end bg-night/80 p-4 backdrop-blur-sm sm:items-center">
          <div className="mx-auto w-full max-w-md">
            <p className="mb-2 text-center text-sm text-white/70">Tap at {zoneName(card.quest.from_zone)} interrupted</p>
            <QuestCard
              quest={card.quest}
              expiresAt={card.quest.expires_at}
              busy={card.connecting}
              onAccept={() => answerOffer(true)}
              onDecline={() => answerOffer(false)}
            />
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 mx-auto flex max-w-md flex-col gap-2 px-4">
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
    </main>
  )
}

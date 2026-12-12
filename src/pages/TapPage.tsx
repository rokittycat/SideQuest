import { useCallback, useState } from 'react'
import HypeStars from '../components/HypeStars'
import QuestCard from '../components/QuestCard'
import SiteMap from '../components/SiteMap'
import { respondToOffer, tap, useLiveState } from '../lib/api'
import { getVirtualBand, newEventId } from '../lib/band'
import { useOutbox } from '../lib/outbox'
import type { Quest, QuestOffer, TapEvent, TapReply, TapType } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { ZONE_BY_ID, zoneName } from '../lib/zones'

const JOINED_KEY = 'questline:joined'

type Toast = { id: number; tone: 'ok' | 'pending' | 'reward' | 'info'; text: string }

function tapType(zone_id: string): TapType {
  const kind = ZONE_BY_ID[zone_id]?.kind
  if (kind === 'bar' || kind === 'topup') return 'pos'
  if (kind === 'gate') return 'gate'
  return 'totem'
}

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
          <li>No login. Your band is an anonymous session ID.</li>
          <li>Taps are logged per zone, never with your name.</li>
          <li>Quests are optional. Rewards are demo credit.</li>
        </ul>
      </div>
      <button onClick={onJoin} className="rounded-2xl bg-hot py-4 font-display text-xl uppercase tracking-wider active:scale-95">
        Join the game
      </button>
    </main>
  )
}

function TapGame() {
  const [band_id] = useState(getVirtualBand)
  const state = useLiveState()
  const now = useNow(500)
  const [online, setOnline] = useState(true)
  const [pendingOffer, setPendingOffer] = useState<{ quest: Quest; offer: QuestOffer } | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [lastTapZone, setLastTapZone] = useState<string | null>(null)

  const band = state.bands[band_id]
  const accepted = state.offers.find((o) => o.band_id === band_id && o.status === 'accepted' && o.expires_at > now)
  const acceptedQuest = accepted ? state.quests.find((q) => q.id === accepted.quest_id) : undefined

  const pushToast = useCallback((tone: Toast['tone'], text: string) => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t.slice(-2), { id, tone, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }, [])

  const handleReply = useCallback(
    (reply: TapReply, event: TapEvent, replayed = false) => {
      const prefix = replayed ? 'Synced · ' : ''
      switch (reply.kind) {
        case 'quest':
          setPendingOffer({ quest: reply.quest, offer: reply.offer })
          break
        case 'complete':
          pushToast('reward', `${prefix}${reply.message} · Hype ${reply.hype}★`)
          break
        case 'ok':
          pushToast('ok', `${prefix}${reply.message}`)
          break
        case 'duplicate':
          pushToast('info', `${prefix}Already counted · ${zoneName(event.zone_id)}`)
          break
        case 'emergency':
          pushToast('info', reply.message)
          break
      }
    },
    [pushToast],
  )

  const outbox = useOutbox(online, tap, (reply, event) => handleReply(reply, event, true))

  const onZoneTap = async (zone_id: string) => {
    if (pendingOffer) return
    setLastTapZone(zone_id)
    const event: TapEvent = {
      event_id: newEventId(band_id),
      band_id,
      zone_id,
      type: tapType(zone_id),
      ts: Date.now(),
      source: 'audience',
    }
    if (!online) {
      await outbox.enqueue(event)
      pushToast('pending', `Saved, will sync · ${zoneName(zone_id)}`)
      return
    }
    try {
      handleReply(await tap(event), event)
    } catch {
      // no signal: keep the tap in the outbox and let it replay (same event_id, so no double count)
      await outbox.enqueue(event)
      pushToast('pending', `No signal. Saved, will sync · ${zoneName(zone_id)}`)
    }
  }

  const answerOffer = async (accept: boolean) => {
    if (!pendingOffer) return
    const offer = pendingOffer
    setPendingOffer(null)
    try {
      const res = await respondToOffer(offer.offer.id, accept)
      if (accept && res?.status === 'expired') pushToast('info', 'Quest just closed. Your tap was logged.')
      else if (accept) pushToast('pending', `Quest accepted · +${offer.quest.reward_lei} lei pending`)
      else pushToast('info', `Original tap logged · ${zoneName(lastTapZone ?? offer.quest.from_zone)}`)
    } catch {
      pushToast('info', 'No signal. Try the quest again in a moment.')
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-3 p-4 pb-28">
      <header className="flex items-center justify-between">
        <div>
          <p className="font-display text-lg leading-none">QUESTLINE</p>
          <p className="font-mono text-xs text-white/50">band {band_id}</p>
        </div>
        <div className="text-right">
          <HypeStars level={band?.hype ?? 1} className="text-lg" />
          <p className="text-xs text-white/70">
            <span className="font-bold text-ok">{band?.credit_lei ?? 0} lei</span>
            {(band?.pending_lei ?? 0) > 0 && <span className="text-warn"> · {band?.pending_lei} pending</span>}
          </p>
        </div>
      </header>

      {state.emergency && (
        <div role="alert" className="rounded-2xl bg-bad p-4 text-lg font-bold">
          ⚠ {state.emergency}
        </div>
      )}

      <div className="flex items-center justify-between rounded-2xl border border-edge bg-panel px-4 py-2">
        <div className="text-sm">
          <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${online ? 'bg-ok' : 'bg-warn'}`} />
          {online ? 'Online' : 'Offline: taps saved on this phone'}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-white/60">Offline</span>
          <input
            type="checkbox"
            checked={!online}
            onChange={(e) => setOnline(!e.target.checked)}
            className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-white/20 transition checked:bg-warn"
          />
        </label>
      </div>

      {acceptedQuest && accepted && (
        <div className="rounded-2xl border border-hot bg-hot/15 p-3 text-sm">
          <p className="font-bold">
            Head to {zoneName(acceptedQuest.to_zone)} and tap there
            <span className="float-right font-mono">{formatCountdown(accepted.expires_at - now)}</span>
          </p>
          <p className="text-white/70">+{acceptedQuest.reward_lei} lei unlocks when a reader confirms your tap.</p>
        </div>
      )}

      <section>
        <p className="mb-2 text-sm text-white/60">Tap a zone like you'd tap your wristband.</p>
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
            <p className="text-white/60">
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

      {pendingOffer && (
        <div className="fixed inset-0 z-20 flex items-end bg-night/80 p-4 backdrop-blur-sm sm:items-center">
          <div className="mx-auto w-full max-w-md">
            <p className="mb-2 text-center text-sm text-white/70">
              Tap at {zoneName(pendingOffer.quest.from_zone)} interrupted
            </p>
            <QuestCard
              quest={pendingOffer.quest}
              expiresAt={pendingOffer.offer.expires_at}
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

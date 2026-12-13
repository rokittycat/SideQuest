import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import PartnerCampaigns from '../components/PartnerCampaigns'
import PhoneLayer from '../components/PhoneLayer'
import { usePhoneCounts } from '../components/usePhoneCounts'
import SiteMap from '../components/SiteMap'
import Timelapse from '../components/Timelapse'
import OverwatchPanel from '../overwatch/OverwatchPanel'
import {
  HOST_STALE_MS,
  TICK_MS,
  demo,
  hostTick,
  hostsInBrowser,
  needsPasscode,
  opsApprove,
  opsCloseQuest,
  setEmergency,
  takeOverHost,
  useLiveState,
  verifyPasscode,
} from '../lib/api'
import { forgetPasscode, getPasscode, tryStoredPasscode } from '../lib/passcode'
import type { Alert, HistoryPoint, LiveState, Quest } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { LEVEL_COLOR, SCENARIO, ENTITIES, formatClock, entityLevel, displayName, walkMinutes } from '../lib/entities'
import { questReward, questWalk } from '../lib/ledQuests'
import { fillText, isOverCapacity } from '../lib/capacity'
import { impactCounts, impactSources, movedLabel } from '../lib/impact'

const useDemoRole = demo ? demo.useRole : () => null

const DEFAULT_EMERGENCY = 'Please move calmly away from the Main Stage and follow steward instructions.'

export default function OpsPage() {
  const [unlocked, setUnlocked] = useState(!needsPasscode)
  // Only ask when there is no saved passcode, or it no longer works.
  const [checking, setChecking] = useState(() => needsPasscode && !!getPasscode())
  useEffect(() => {
    if (!checking) return
    tryStoredPasscode(verifyPasscode).then((ok) => {
      setUnlocked(ok)
      setChecking(false)
    })
  }, [checking])
  if (checking) return <p className="p-6 text-sm text-white/60">Checking the saved passcode…</p>
  if (!unlocked) return <PasscodeGate onUnlock={() => setUnlocked(true)} />
  return <OpsConsole />
}

export function PasscodeGate({ onUnlock }: { onUnlock: () => void }) {
  const [passcode, setPasscode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (await verifyPasscode(passcode)) onUnlock()
      else setError('Wrong passcode')
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      setError(
        msg.includes('not set')
          ? "The ops passcode is not set yet. In the Supabase SQL editor run: select set_ops_passcode('your-passcode');"
          : 'Could not reach the database',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <p className="font-display text-2xl">SideQuest Ops</p>
      <p className="text-sm text-white/60">Enter the ops passcode.</p>
      <form onSubmit={submit} className="space-y-3">
        <input
          type="password"
          autoFocus
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          placeholder="Ops passcode"
          className="w-full rounded-xl border border-edge bg-panel px-4 py-3"
        />
        {error && <p className="text-sm text-bad">{error}</p>}
        <button disabled={busy || !passcode} className="w-full rounded-lg bg-hot py-3 font-bold text-night disabled:opacity-50">
          Unlock
        </button>
      </form>
    </main>
  )
}

function OpsConsole() {
  const [tabId] = useState(() => `ops_${Math.random().toString(36).slice(2, 8)}`)
  const state = useLiveState()
  const now = useNow(500)
  const [showSim, setShowSim] = useState(true)
  const [showAudience, setShowAudience] = useState(true)
  const [showPhones, setShowPhones] = useState(true)

  const otherHostLive = !!state.host && state.host.tab_id !== tabId && now - state.host.heartbeat < HOST_STALE_MS
  const isHost = state.host?.tab_id === tabId

  // on the server the heartbeat is only seen as often as this screen re-reads
  const serverLive = !!state.host && now - state.host.heartbeat < 10_000
  // in-browser demo: one tab (the demo director) runs the night; this badge says whether it is this one
  const role = useDemoRole()
  const embedded = typeof window !== 'undefined' && window.self !== window.top // inside /demo/: tabs mean nothing there
  const badge = role
    ? embedded ? 'SIMULATED NIGHT LIVE' : role === 'leader' || role === 'solo' ? 'NIGHT RUNS HERE' : 'NIGHT RUNS IN ANOTHER TAB'
    : hostsInBrowser
      ? isHost ? 'SIM HOST' : 'READ-ONLY'
      : serverLive ? 'HOST LIVE' : state.sim.running ? 'HOST DOWN' : 'HOST IDLE'
  const badgeOk = role ? true : hostsInBrowser ? isHost : serverLive

  useEffect(() => {
    if (!hostsInBrowser || demo) return
    const id = setInterval(() => {
      if (otherHostLive) return
      hostTick(tabId)
    }, TICK_MS)
    return () => clearInterval(id)
  }, [tabId, otherHostLive])

  const proposed = state.quests.filter((q) => !q.campaign_id && q.status === 'proposed')
  const active = state.quests.filter((q) => !q.campaign_id && q.status === 'approved')
  const audienceBands = new Set(state.audience.map((a) => a.band_id)).size

  return (
    <main className="sea-dark min-h-screen p-4 lg:p-6">
      <header className="flex flex-wrap items-center gap-3 border-b border-edge pb-4">
        <div className="mr-auto">
          <p className="font-display text-xl leading-none">SideQuest Ops</p>
          <p className="text-xs text-white/50">
            Crowd-steering control room · Set ended {formatClock(SCENARIO.start_clock)} at{' '}
            {displayName(SCENARIO.headliner_entity)} · next: {SCENARIO.headliner_event.title.split(' @ ')[0]}{' '}
            {SCENARIO.headliner_event.start.slice(11, 16)}
          </p>
          <Timelapse clock={state.sim.clock} speed={state.sim.speed * (state.sim.pace ?? 1)} />
        </div>
        <div className="rounded-xl bg-panel px-4 py-2 text-center">
          <p className="font-mono text-2xl font-bold tabular-nums">{formatClock(state.sim.clock)}</p>
          <p className="text-[10px] uppercase tracking-wider text-white/50">
            {state.sim.running ? 'Simulated night' : 'Night stopped'} · {audienceBands} bands tapped in the last 90 s
          </p>
        </div>
        <Link to="/admin" className="rounded-xl border border-edge px-3 py-2 text-sm">
          Simulation: {state.sim.running ? 'on' : 'off'}
        </Link>
        {needsPasscode && (
          <button
            onClick={() => {
              forgetPasscode()
              window.location.reload()
            }}
            className="rounded-xl border border-edge px-3 py-2 text-sm"
          >
            Lock
          </button>
        )}
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${badgeOk ? 'bg-ok/20 text-ok' : 'bg-warn/20 text-warn'}`}
        >
          {badge}
        </span>
        {hostsInBrowser && !demo && otherHostLive && (
          <button onClick={() => takeOverHost(tabId)} className="text-xs text-sea underline">
            Take over
          </button>
        )}
      </header>

      {state.outdated && (
        <div role="alert" className="mt-4 rounded-xl border border-warn p-3 text-sm text-warn">
          The database is behind the app: places are missing, so their numbers show as empty. Run{' '}
          <code className="font-mono">npm run db:update</code>, then Reset.
        </div>
      )}

      {state.emergency && (
        <div role="alert" className="mt-4 rounded-xl bg-bad p-3 font-bold text-night">
          ⚠ Emergency broadcast live on every screen: {state.emergency}
        </div>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <section className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-edge bg-panel p-3">
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <p className="mr-auto font-semibold">Live heatmap</p>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showSim} onChange={(e) => setShowSim(e.target.checked)} />
                <span className="inline-block h-2 w-2 rounded-full bg-white/70" /> Simulated
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showAudience} onChange={(e) => setShowAudience(e.target.checked)} />
                <span className="inline-block h-2 w-2 rounded-full bg-hot" /> Audience
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showPhones} onChange={(e) => setShowPhones(e.target.checked)} />
                <span className="inline-block h-2 w-2 rounded-full bg-sea" /> Phones
              </label>
            </div>
            <div className="relative">
              <SiteMap state={state} showSim={showSim} showAudience={showAudience} className="w-full rounded-2xl" />
              <PhoneLayer state={state} show={showPhones} showSim={showSim} />
            </div>
          </div>
          <EntityTable state={state} />
        </section>

        {/* on a phone the decisions come first: approvals, active quests and the kill switch */}
        <aside className="order-first flex min-w-0 flex-col gap-4 xl:order-none">
          <div className="order-4 xl:order-1">
            <OverwatchPanel state={state} />
          </div>

          <section className="order-1 rounded-2xl border border-edge bg-panel p-4 xl:order-2">
            <h2 className="mb-3 font-semibold">Needs approval</h2>
            {proposed.length === 0 && <p className="text-sm text-white/50">No quests waiting.</p>}
            {proposed.map((q) => (
              <ProposedQuest key={q.quest_id} quest={q} now={now} state={state} />
            ))}
          </section>

          <section className="order-2 rounded-2xl border border-edge bg-panel p-4 xl:order-3">
            <h2 className="mb-3 font-semibold">Active crowd quests</h2>
            {active.length === 0 && <p className="text-sm text-white/50">None running.</p>}
            {active.map((q) => (
              <ActiveQuest key={q.quest_id} quest={q} now={now} state={state} />
            ))}
          </section>

          <div className="order-5 xl:order-4">
            <PartnerCampaigns />
          </div>

          <div className="order-6 xl:order-5">
            <ImpactCard state={state} />
          </div>

          <section className="order-7 rounded-2xl border border-edge bg-panel p-4 xl:order-6">
            <h2 className="mb-3 font-semibold">Alert feed</h2>
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-sm">
              {state.alerts.length === 0 && <li className="text-white/50">Quiet so far.</li>}
              {state.alerts.map((a) => (
                <AlertRow key={a.id} alert={a} />
              ))}
            </ul>
          </section>

          <div className="order-3 xl:order-7">
            <KillSwitch active={!!state.emergency} />
          </div>
        </aside>
      </div>
    </main>
  )
}

function EntityTable({ state }: { state: LiveState }) {
  const phones = usePhoneCounts()
  return (
    <div className="overflow-x-auto rounded-2xl border border-edge bg-panel">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wider text-white/50">
          <tr>
            <th className="px-3 py-2">Place</th>
            <th className="px-3 py-2">Wait</th>
            <th className="px-3 py-2">Forecast 10′</th>
            <th className="px-3 py-2">Fill</th>
            <th className="px-3 py-2">Audience taps</th>
            <th className="px-3 py-2">Phones</th>
            <th className="px-3 py-2">Flag</th>
          </tr>
        </thead>
        <tbody>
          {ENTITIES.map((z) => {
            const s = state.entities[z.id]
            return (
              <tr key={z.id} className="border-t border-edge/60">
                <td className="px-3 py-2 font-medium">
                  <span
                    className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: LEVEL_COLOR[entityLevel(s)] }}
                  />
                  {displayName(z.id)}
                </td>
                <td className="px-3 py-2 tabular-nums">{s.wait_min.toFixed(0)} min</td>
                <td className="px-3 py-2 tabular-nums">{s.forecast_wait_10.toFixed(0)} min</td>
                <td className="px-3 py-2">
                  <div className="h-2 w-24 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full"
                      style={{ width: `${Math.round(s.fill * 100)}%`, background: LEVEL_COLOR[entityLevel(s)] }}
                    />
                  </div>
                  <p className={`mt-1 text-[11px] tabular-nums ${isOverCapacity(s.occupancy, z.capacity) ? 'font-bold text-bad' : 'text-white/50'}`}>
                    {fillText(s.occupancy, z.capacity)}
                  </p>
                </td>
                <td className="px-3 py-2 tabular-nums">{s.audience_taps}</td>
                <td className="px-3 py-2 tabular-nums">{phones?.[z.id] ?? 0}</td>
                <td className="px-3 py-2">
                  {s.flag !== 'none' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        s.flag === 'bottleneck' ? 'bg-bad/20 text-bad' : 'bg-sea/20 text-sea'
                      }`}
                    >
                      {s.flag === 'bottleneck' ? `queue forecast ${Math.round(s.forecast_wait_10)} min` : `quiet · ${Math.round(s.fill * 100)}% full`}
                    </span>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** People a place can still take before the 80% density cap. */
const roomFor = (id: string, fill: number) => Math.max(0, Math.round((0.8 - fill) * (ENTITIES.find((z) => z.id === id)?.capacity ?? 0)))

function ProposedQuest({ quest, now, state }: { quest: Quest; now: number; state: LiveState }) {
  const destFill = state.entities[quest.to_entity]?.fill ?? 0
  return (
    <div className="mb-3 rounded-xl border border-warn/50 bg-warn/10 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">
          {displayName(quest.from_entity)} → {displayName(quest.to_entity)}
        </p>
        <span className="font-mono text-xs text-warn">auto-expires {formatCountdown(quest.expires_at - now)}</span>
      </div>
      <p className="mt-1 text-sm text-white/80">
        {displayName(quest.from_entity)}: queue forecast {Math.round(state.entities[quest.from_entity]?.forecast_wait_10 ?? 0)} min.{' '}
        {displayName(quest.to_entity)}: {fillText(state.entities[quest.to_entity]?.occupancy ?? 0, ENTITIES.find((z) => z.id === quest.to_entity)?.capacity ?? 0)}.
      </p>
      <p className="mt-1 text-sm text-white/80">
        {questWalk(quest, walkMinutes(quest.from_entity, quest.to_entity))} min walk · reward: {questReward(quest) ?? 'none (information only)'}
      </p>
      <p className="mt-1 text-xs text-white/50">
        Up to {quest.cap} people (room for {roomFor(quest.to_entity, destFill)} before the 80% cap) · risk {quest.risk_tier}
      </p>
      <div className="mt-3 flex gap-2">
        <button onClick={() => opsApprove(quest.quest_id)} className="flex-1 rounded-lg bg-ok py-2 font-bold text-night">
          Approve
        </button>
        <button onClick={() => opsCloseQuest(quest.quest_id, 'rejected by ops')} className="rounded-lg border border-edge px-4 py-2">
          Reject
        </button>
      </div>
    </div>
  )
}

function ActiveQuest({ quest, now, state }: { quest: Quest; now: number; state: LiveState }) {
  const destFill = state.entities[quest.to_entity]?.fill ?? 0
  return (
    <div className="mb-3 rounded-xl border border-hot/50 bg-hot/10 p-3 text-sm">
      <div className="flex justify-between">
        <p className="font-semibold">
          {displayName(quest.from_entity)} → {displayName(quest.to_entity)}
        </p>
        <span className="font-mono">{formatCountdown(quest.expires_at - now)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-hot" style={{ width: `${Math.min(100, (quest.accepts / quest.cap) * 100)}%` }} />
      </div>
      <p className="mt-1 text-xs text-white/60">
        {quest.accepts}/{quest.cap} accepted · {quest.completed} completed · destination{' '}
        {Math.round(destFill * 100)}% (cap 80%)
      </p>
      <button onClick={() => opsCloseQuest(quest.quest_id)} className="mt-2 text-xs text-white/60 underline">
        End quest
      </button>
    </div>
  )
}

function Sparkline({ points }: { points: HistoryPoint[] }) {
  if (points.length < 2) return <div className="h-24 rounded-lg bg-white/5" />
  const w = 300
  const h = 96
  const max = 25
  const t0 = points[0].clock
  const t1 = points[points.length - 1].clock
  const x = (c: number) => ((c - t0) / Math.max(1, t1 - t0)) * w
  const y = (v: number) => h - (Math.min(v, max) / max) * (h - 8) - 4
  const line = (key: 'actual' | 'forecast_no_quest') =>
    points.map((p, i) => `${i ? 'L' : 'M'}${x(p.clock).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full">
      <path d={line('forecast_no_quest')} fill="none" style={{ stroke: 'var(--color-bad)' }} strokeWidth="2" strokeDasharray="5 4" />
      <path d={line('actual')} fill="none" style={{ stroke: 'var(--color-ok)' }} strokeWidth="2.5" />
    </svg>
  )
}

function ImpactCard({ state }: { state: LiveState }) {
  // People moved by crowd quests only (src/lib/impact.ts): fans with the app (completed offers) plus the
  // simulated crowd the engine models following the quest. Partner campaigns are not counted here.
  const { live, moved, withApp, simulated } = impactCounts(state.quests, state.offers)
  const last = state.history[state.history.length - 1]
  const sources = impactSources(state.quests)
  return (
    <section className="rounded-2xl border border-sea/50 bg-panel p-4">
      <h2 className="font-semibold">
        {sources.length ? `Impact · quests from ${sources.map(displayName).join(', ')}` : `Impact · ${displayName(SCENARIO.hot_bar_entity)} queue`}
      </h2>
      {!live && <p className="mt-2 text-sm text-white/70">No crowd quest has gone out tonight yet, so nobody has been moved.</p>}
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label={movedLabel(moved)} value={moved.toLocaleString()} />
        <Stat label="With the app" value={withApp.toLocaleString()} />
        <Stat label="Queue min saved (est.)" value={Math.round(state.impact.queue_min_saved).toLocaleString()} />
      </div>
      <p className="mt-2 text-xs text-white/50">
        People moved counts arrivals on crowd quests only (partner campaigns are not counted): {withApp.toLocaleString()} tapped in with
        the app, {simulated.toLocaleString()} in the simulated crowd. Queue minutes saved is the model's estimate, fixed for each person when
        they arrive: the wait they left minus the wait where they went, less the walk (at most 20 min each).
      </p>
      <div className="mt-3">
        <div className="mb-1 flex flex-wrap justify-between gap-x-2 text-xs text-white/60">
          <span>{displayName(SCENARIO.hot_bar_entity)} wait</span>
          <span>
            <span className="text-bad">- - without quests (model) {last ? `${last.forecast_no_quest.toFixed(0)}′` : ''}</span>
            {' · '}
            <span className="text-ok">— now {last ? `${last.actual.toFixed(0)}′` : ''}</span>
          </span>
        </div>
        <Sparkline points={state.history} />
      </div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 p-2">
      <p className="font-mono text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-white/50">{label}</p>
    </div>
  )
}

function AlertRow({ alert }: { alert: Alert }) {
  const tone = alert.level === 'critical' ? 'border-bad text-bad' : alert.level === 'warn' ? 'border-warn' : 'border-edge'
  return (
    <li className={`border-l-2 pl-3 ${tone}`}>
      <span className="mr-2 font-mono text-xs text-white/50">{formatClock(alert.sim_clock)}</span>
      <span className="text-white/90">{alert.text}</span>
    </li>
  )
}

function KillSwitch({ active }: { active: boolean }) {
  const [message, setMessage] = useState(DEFAULT_EMERGENCY)
  return (
    <section className="rounded-2xl border border-bad/60 bg-bad/10 p-4">
      <h2 className="font-semibold text-bad">Kill switch</h2>
      <p className="mt-1 text-xs text-white/60">Closes every quest and overrides all LED walls and phones.</p>
      {active ? (
        <button onClick={() => setEmergency(null)} className="mt-3 w-full rounded-lg border border-bad py-2 font-bold">
          Clear emergency broadcast
        </button>
      ) : (
        <>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            className="mt-3 w-full rounded-lg border border-edge bg-night p-2 text-sm"
          />
          <button
            onClick={() => message.trim() && confirm('Broadcast emergency message to every screen?') && setEmergency(message.trim())}
            className="mt-2 w-full rounded-lg bg-bad py-2 font-bold text-night"
          >
            Broadcast emergency
          </button>
        </>
      )}
    </section>
  )
}

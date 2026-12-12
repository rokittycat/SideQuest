import { useEffect, useState } from 'react'
import SiteMap from '../components/SiteMap'
import {
  HOST_STALE_MS,
  TICK_MS,
  hostTick,
  needsPasscode,
  opsApprove,
  opsCloseQuest,
  resetState,
  setEmergency,
  setMode,
  setRunning,
  setSpeed,
  takeOverHost,
  useLiveState,
  verifyPasscode,
} from '../lib/api'
import { SCENARIOS, engineOf, scenarioOf } from '../engine/scenarios'
import type { Alert, EngineKey, HistoryPoint, LiveState, Quest, ScenarioKey } from '../lib/types'
import { formatCountdown, useNow } from '../lib/useNow'
import { LEVEL_COLOR, SCENARIO, ZONES, formatClock, zoneLevel, zoneName } from '../lib/zones'

const MODES: { scenario: ScenarioKey; engine: EngineKey; label: string }[] = [
  { scenario: 'nibiru', engine: 'v2', label: `${SCENARIOS.nibiru.name} · QUESTLINE v2` },
  { scenario: 'nibiru', engine: 'v1', label: `${SCENARIOS.nibiru.name} · current rule (scripted)` },
  { scenario: 'beach-please', engine: 'v2', label: `${SCENARIOS['beach-please'].name} · QUESTLINE v2` },
]

const KIND_LABEL: Record<NonNullable<Quest['kind']>, string> = { substitute: 'substitute bar', time_shift: 'come back later' }

const rewardText = (q: Quest) => (q.reward_lei > 0 ? `${q.reward_lei} lei` : 'info only')

const DEFAULT_EMERGENCY = 'Please move calmly away from the Main Stage and follow steward instructions.'

export default function OpsPage() {
  const [unlocked, setUnlocked] = useState(!needsPasscode)
  if (!unlocked) return <PasscodeGate onUnlock={() => setUnlocked(true)} />
  return <OpsConsole />
}

function PasscodeGate({ onUnlock }: { onUnlock: () => void }) {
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
      <p className="font-display text-2xl">QUESTLINE · Ops</p>
      <p className="text-sm text-white/60">Enter the ops passcode to run the simulation and approve quests.</p>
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

  const otherHostLive = !!state.host && state.host.tab_id !== tabId && now - state.host.heartbeat < HOST_STALE_MS
  const isHost = state.host?.tab_id === tabId

  useEffect(() => {
    const id = setInterval(() => {
      if (otherHostLive) return
      hostTick(tabId, TICK_MS / 1000)
    }, TICK_MS)
    return () => clearInterval(id)
  }, [tabId, otherHostLive])

  const scenario = scenarioOf(state)
  const engine = engineOf(state)
  const mode = `${scenario.key}:${engine}`
  const proposed = state.quests.filter((q) => q.status === 'proposed')
  const active = state.quests.filter((q) => q.status === 'approved')
  const audienceBands = new Set(state.audience.map((a) => a.band_id)).size

  return (
    <main className="min-h-screen p-4 lg:p-6">
      <header className="flex flex-wrap items-center gap-3 border-b border-edge pb-4">
        <div className="mr-auto">
          <p className="font-display text-xl leading-none">QUESTLINE · Ops</p>
          <p className="text-xs text-white/50">
            Crowd-steering control room · {scenario.name} · {scenario.headline}
          </p>
        </div>
        <select
          aria-label="Demo night and engine"
          disabled={!isHost}
          value={mode}
          onChange={(e) => {
            const next = MODES.find((m) => `${m.scenario}:${m.engine}` === e.target.value)
            if (next && confirm(`Switch to ${next.label}?\n\nThis restarts the night and deletes all taps, bands, quests and alerts.`)) {
              setMode(next.scenario, next.engine)
            }
          }}
          className="rounded-xl border border-edge bg-panel px-3 py-2 text-sm disabled:opacity-50"
        >
          {MODES.map((m) => (
            <option key={`${m.scenario}:${m.engine}`} value={`${m.scenario}:${m.engine}`}>
              {m.label}
            </option>
          ))}
        </select>
        <div className="rounded-xl bg-panel px-4 py-2 text-center">
          <p className="font-mono text-2xl font-bold tabular-nums">{formatClock(state.sim.clock)}</p>
          <p className="text-[10px] uppercase tracking-wider text-white/50">
            {state.sim.agents.toLocaleString()} agents · {audienceBands} live phones
          </p>
        </div>
        <div className="flex overflow-hidden rounded-xl border border-edge">
          {([1, 10] as const).map((s) => (
            <button
              key={s}
              disabled={!isHost}
              onClick={() => setSpeed(s)}
              className={`px-3 py-2 text-sm font-bold ${state.sim.speed === s ? 'bg-sea text-night' : 'bg-panel'} disabled:opacity-50`}
            >
              {s}×
            </button>
          ))}
          <button
            disabled={!isHost}
            onClick={() => setRunning(!state.sim.running)}
            className="bg-panel px-3 py-2 text-sm font-bold disabled:opacity-50"
          >
            {state.sim.running ? 'Pause' : 'Play'}
          </button>
        </div>
        <button
          disabled={!isHost}
          onClick={() => confirm(
              `Reset live data?\n\nThis deletes all taps, bands, quests and alerts and restarts the simulation at ${formatClock(scenario.start_clock)}.\nStands, events and zones are not touched.`,
            ) && resetState()}
          className="rounded-xl border border-edge px-3 py-2 text-sm disabled:opacity-50"
        >
          Reset
        </button>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${isHost ? 'bg-ok/20 text-ok' : 'bg-warn/20 text-warn'}`}
        >
          {isHost ? 'SIM HOST' : 'READ-ONLY'}
        </span>
        {otherHostLive && (
          <button onClick={() => takeOverHost(tabId)} className="text-xs text-sea underline">
            Take over
          </button>
        )}
      </header>

      {state.emergency && (
        <div role="alert" className="mt-4 rounded-xl bg-bad p-3 font-bold text-night">
          ⚠ Emergency broadcast live on every screen: {state.emergency}
        </div>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <section className="space-y-4">
          <div className="rounded-2xl border border-edge bg-panel p-3">
            <div className="mb-2 flex items-center gap-4 text-sm">
              <p className="mr-auto font-semibold">Live heatmap</p>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showSim} onChange={(e) => setShowSim(e.target.checked)} />
                <span className="inline-block h-2 w-2 rounded-full bg-white/70" /> Simulated
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showAudience} onChange={(e) => setShowAudience(e.target.checked)} />
                <span className="inline-block h-2 w-2 rounded-full bg-hot" /> Audience
              </label>
            </div>
            <SiteMap state={state} showSim={showSim} showAudience={showAudience} />
          </div>
          <ZoneTable state={state} />
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-edge bg-panel p-4">
            <h2 className="mb-3 font-semibold">Needs approval</h2>
            {proposed.length === 0 && <p className="text-sm text-white/50">No quests waiting.</p>}
            {proposed.map((q) => (
              <ProposedQuest key={q.quest_id} quest={q} now={now} state={state} />
            ))}
          </section>

          <section className="rounded-2xl border border-edge bg-panel p-4">
            <h2 className="mb-3 font-semibold">Active quests</h2>
            {active.length === 0 && <p className="text-sm text-white/50">None running.</p>}
            {active.map((q) => (
              <ActiveQuest key={q.quest_id} quest={q} now={now} state={state} />
            ))}
          </section>

          <ImpactCard state={state} engine={engine} />

          <section className="rounded-2xl border border-edge bg-panel p-4">
            <h2 className="mb-3 font-semibold">Alert feed</h2>
            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1 text-sm">
              {state.alerts.length === 0 && <li className="text-white/50">Quiet so far.</li>}
              {state.alerts.map((a) => (
                <AlertRow key={a.id} alert={a} />
              ))}
            </ul>
          </section>

          <KillSwitch active={!!state.emergency} />
        </aside>
      </div>
    </main>
  )
}

function ZoneTable({ state }: { state: LiveState }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-edge bg-panel">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wider text-white/50">
          <tr>
            <th className="px-3 py-2">Zone</th>
            <th className="px-3 py-2">Wait</th>
            <th className="px-3 py-2">Forecast 10′</th>
            <th className="px-3 py-2">Fill</th>
            <th className="px-3 py-2">Audience taps</th>
            <th className="px-3 py-2">Flag</th>
          </tr>
        </thead>
        <tbody>
          {ZONES.map((z) => {
            const s = state.zones[z.id]
            return (
              <tr key={z.id} className="border-t border-edge/60">
                <td className="px-3 py-2 font-medium">
                  <span
                    className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: LEVEL_COLOR[zoneLevel(s)] }}
                  />
                  {z.name}
                </td>
                <td className="px-3 py-2 tabular-nums">{s.wait_min.toFixed(0)} min</td>
                <td className="px-3 py-2 tabular-nums">{s.forecast_wait_10.toFixed(0)} min</td>
                <td className="px-3 py-2">
                  <div className="h-2 w-24 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full"
                      style={{ width: `${Math.round(s.fill * 100)}%`, background: LEVEL_COLOR[zoneLevel(s)] }}
                    />
                  </div>
                </td>
                <td className="px-3 py-2 tabular-nums">{s.audience_taps}</td>
                <td className="px-3 py-2">
                  {s.flag !== 'none' && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-bold ${
                        s.flag === 'bottleneck' ? 'bg-bad/20 text-bad' : 'bg-sea/20 text-sea'
                      }`}
                    >
                      {s.flag} {s.confidence.toFixed(2)}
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

function ProposedQuest({ quest, now, state }: { quest: Quest; now: number; state: LiveState }) {
  const destFill = state.zones[quest.to_zone]?.fill ?? 0
  return (
    <div className="mb-3 rounded-xl border border-warn/50 bg-warn/10 p-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">
          {zoneName(quest.from_zone)} → {zoneName(quest.to_zone)}
        </p>
        <span className="font-mono text-xs text-warn">auto-expires {formatCountdown(quest.expires_at - now)}</span>
      </div>
      <p className="mt-1 text-sm text-white/80">{quest.body}</p>
      <p className="mt-1 text-xs text-white/50">
        {quest.kind && `${KIND_LABEL[quest.kind]} · `}Risk: {quest.risk_tier} · cap {quest.cap} people · {rewardText(quest)} ·
        destination {Math.round(destFill * 100)}% full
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
  const destFill = state.zones[quest.to_zone]?.fill ?? 0
  return (
    <div className="mb-3 rounded-xl border border-hot/50 bg-hot/10 p-3 text-sm">
      <div className="flex justify-between">
        <p className="font-semibold">
          {zoneName(quest.from_zone)} → {zoneName(quest.to_zone)}
        </p>
        <span className="font-mono">{formatCountdown(quest.expires_at - now)}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-hot" style={{ width: `${Math.min(100, (quest.accepts / quest.cap) * 100)}%` }} />
      </div>
      <p className="mt-1 text-xs text-white/60">
        {quest.kind && `${KIND_LABEL[quest.kind]} · `}
        {quest.risk_tier === 'low' && 'auto-approved · '}
        {rewardText(quest)} · {quest.accepts}/{quest.cap} accepted · {quest.completed} completed · {quest.declined} declined ·
        destination {Math.round(destFill * 100)}% (cap 80%)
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

function ImpactCard({ state, engine }: { state: LiveState; engine: EngineKey }) {
  const completed = state.quests.reduce((n, q) => n + q.completed, 0)
  const last = state.history[state.history.length - 1]
  const v2 = engine === 'v2'
  return (
    <section className="rounded-2xl border border-sea/50 bg-panel p-4">
      <h2 className="font-semibold">{v2 ? 'Quest impact · all bars' : `Activation impact · ${zoneName(SCENARIO.quiet_zone)}`}</h2>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="People moved" value={state.impact.people_moved.toLocaleString()} />
        <Stat label="Queue min saved" value={Math.round(state.impact.queue_min_saved).toLocaleString()} />
        <Stat label="Completions" value={completed.toLocaleString()} />
      </div>
      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-white/60">
          <span>{v2 ? 'Busiest bar wait' : `${zoneName(SCENARIO.hot_bar_zone)} wait`}</span>
          <span>
            <span className="text-bad">
              - - {v2 ? 'without quests' : 'forecast without quest'} {last ? `${last.forecast_no_quest.toFixed(0)}′` : ''}
            </span>
            {' · '}
            <span className="text-ok">— actual {last ? `${last.actual.toFixed(0)}′` : ''}</span>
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

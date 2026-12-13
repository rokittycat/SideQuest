import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import RunScript from '../components/RunScript'
import Timelapse from '../components/Timelapse'
import { TICK_MS, demo, feedTick, needsPasscode, resetState, setRunning, setSpeed, useLiveState, verifyPasscode } from '../lib/api'
import { RUN_MIN } from '../engine/engine'
import { fanTaps, onlyRunCampaigns, resetFans, turnOf } from '../engine/fans'
import { SCENARIO, formatClock } from '../lib/entities'
import { getPasscode, tryStoredPasscode } from '../lib/passcode'
import { PasscodeGate } from './OpsPage'

export default function AdminPage() {
  const [unlocked, setUnlocked] = useState(!needsPasscode)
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
  return demo ? <DemoNight /> : <FeedSimulation />
}

// Supabase: this tab is the feed. It moves the night on and sends the taps while it stays open.
function FeedSimulation() {
  const [tabId] = useState(() => `adm_${Math.random().toString(36).slice(2, 8)}`)
  const state = useLiveState()
  const [sending, setSending] = useState(true)
  const { running, speed, clock } = state.sim
  const latest = useRef(state)
  useEffect(() => {
    latest.current = state
  }, [state])

  // the demo fans tap once a second while the run is on
  useEffect(() => {
    if (!running || !sending) return
    const id = setInterval(() => fanTaps(latest.current), 1000)
    return () => clearInterval(id)
  }, [running, sending])
  const done = clock >= SCENARIO.start_clock + RUN_MIN - 0.001

  useEffect(() => {
    if (done && running) void setRunning(false)
  }, [done, running])

  // switch over to the next category's campaign
  const turn = turnOf(clock - SCENARIO.start_clock)
  useEffect(() => {
    if (running) void onlyRunCampaigns(turn)
  }, [turn, running])

  // the simulation only ever runs after a press on START: opening this page stops it
  useEffect(() => {
    void setRunning(false)
  }, [])

  useEffect(() => {
    const id = setInterval(() => {
      feedTick(tabId, TICK_MS / 1000).then(setSending)
    }, TICK_MS)
    return () => clearInterval(id)
  }, [tabId])

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 p-6 text-center">
      <p className="font-display text-2xl">SideQuest · Admin</p>
      <p className="font-mono text-5xl font-bold tabular-nums">{formatClock(clock)}</p>
      <Timelapse clock={clock} speed={speed} />
      <button
        onClick={async () => {
          if (!running) await onlyRunCampaigns(turn)
          await setRunning(!running)
        }}
        disabled={done}
        className={`min-h-16 rounded-2xl text-xl font-bold text-night disabled:opacity-50 ${running ? 'bg-bad' : 'bg-ok'}`}
      >
        {running ? 'STOP SIMULATION' : 'START SIMULATION'}
      </button>
      <p role="status" className="text-sm text-white/70">
        {done ? `Run finished (${RUN_MIN} festival minutes). Press Reset to run again.` : !sending ? 'Another admin tab is sending the taps.' : running ? 'Sending taps. Keep this tab open.' : 'Stopped. No taps are sent.'}
      </p>
      <div className="flex justify-center gap-2">
        {([1, 10] as const).map((s) => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            className={`min-h-11 rounded-xl border border-edge px-4 font-bold ${speed === s ? 'bg-sea text-night' : 'bg-panel'}`}
          >
            {s}×
          </button>
        ))}
        <button
          onClick={() =>
            confirm(
              `Reset live data?\n\nThis deletes all taps, bands, quests and alerts and restarts the simulation at ${formatClock(SCENARIO.start_clock)}.\nStands, events and entities are not touched.`,
            ) && resetState().then(async () => {
              resetFans()
              await setRunning(false)
              await onlyRunCampaigns()
            })
          }
          className="min-h-11 rounded-xl border border-edge px-4"
        >
          Reset
        </button>
      </div>
      <RunScript clock={clock} speed={speed} />
      <Link to="/ops" className="text-sm text-sea underline">
        Open the control room
      </Link>
    </main>
  )
}

// In-browser demo: the demo director tab runs the night (src/mock/night.ts); this page sends it commands.
function DemoNight() {
  const state = useLiveState()
  const role = demo!.useRole()
  const { running, speed, clock } = state.sim
  const pace = state.sim.pace ?? 1
  const held = !!state.sim.held
  const night = state.sim.night ?? 1
  const ended = clock >= SCENARIO.start_clock + RUN_MIN - 0.001
  const where = state.host?.tab_id.replace(/^director:/, '') || 'another tab'
  const button = 'min-h-11 rounded-xl border border-edge px-4 font-bold'
  const on = (yes: boolean) => (yes ? 'bg-sea text-night' : 'bg-panel')
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-4 p-6 text-center">
      <p className="font-display text-2xl">SideQuest · Admin</p>
      <p className="font-mono text-5xl font-bold tabular-nums">{formatClock(clock)}</p>
      <Timelapse clock={clock} speed={speed * pace} />
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => setRunning(!running)}
          className={`min-h-16 rounded-2xl text-xl font-bold text-night ${running ? 'bg-bad' : 'bg-ok'}`}
        >
          {running ? 'STOP' : 'START'}
        </button>
        <button
          onClick={() => demo!.setHold(!held)}
          disabled={!running}
          aria-pressed={held}
          className={`min-h-16 rounded-2xl border border-edge text-xl font-bold disabled:opacity-50 ${held ? 'bg-hot text-night' : 'bg-panel'}`}
        >
          {held ? 'RESUME' : 'HOLD'}
        </button>
      </div>
      <p role="status" className="text-sm text-white/70">
        {ended && state.sim.driven
          ? 'Night over. It stays on its last minute; press Restart night to run it again.'
          : held
            ? 'Held: the festival clock is frozen. Taps, approvals and offers still work.'
            : running
              ? ended
                ? 'The night is over. It starts again at 22:00 in a few seconds.'
                : state.sim.driven
                  ? `Night ${night} is running. It stops at ${formatClock(SCENARIO.start_clock + RUN_MIN)} and waits for Restart night.`
                  : `Night ${night} is running. It starts again by itself after ${formatClock(SCENARIO.start_clock + RUN_MIN)}, unless someone drives it.`
              : 'Stopped. Press START to run the night.'}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={() => demo!.setPace(0.5)} aria-pressed={pace === 0.5} className={`${button} ${on(pace === 0.5)}`}>
          Presenter 0.5×
        </button>
        <button onClick={() => demo!.setPace(1)} aria-pressed={pace === 1} className={`${button} ${on(pace === 1)}`}>
          1×
        </button>
        <button onClick={() => setSpeed(speed === 10 ? 1 : 10)} aria-pressed={speed === 10} className={`${button} ${on(speed === 10)}`}>
          Fast-forward 10×
        </button>
        <button onClick={() => demo!.skip()} className={button} title="Runs the night fast until the engine's next crowd quest">
          Skip to next decision
        </button>
        <button onClick={() => demo!.restartNight()} className={button}>
          Restart night
        </button>
        <button
          onClick={() =>
            confirm(
              `Reset live data?\n\nThis deletes all taps, bands, profiles, quests and alerts and starts a clean night at ${formatClock(SCENARIO.start_clock)}.`,
            ) && demo!.reset()
          }
          className="min-h-11 rounded-xl border border-edge px-4"
        >
          Reset
        </button>
      </div>
      <p className="text-xs text-white/50">
        {role === 'leader'
          ? 'This tab runs the night. Keep it open; if you close it, another open SideQuest tab takes over.'
          : role === 'solo'
            ? 'This browser cannot elect one tab to run the night (it needs https or localhost), so keep only one SideQuest tab open.'
            : `The night runs in ${where}. Every open SideQuest tab sends its commands there.`}
      </p>
      <RunScript clock={clock} speed={speed * pace} />
      <Link to="/ops" className="text-sm text-sea underline">
        Open the control room
      </Link>
    </main>
  )
}

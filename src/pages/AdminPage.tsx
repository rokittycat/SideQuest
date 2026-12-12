import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import RunScript from '../components/RunScript'
import Timelapse from '../components/Timelapse'
import { TICK_MS, feedTick, needsPasscode, resetState, setRunning, setSpeed, useLiveState, verifyPasscode } from '../lib/api'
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
  return <Simulation />
}

function Simulation() {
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
      <p className="font-display text-2xl">QUESTLINE · Admin</p>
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

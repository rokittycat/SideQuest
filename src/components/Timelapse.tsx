import { SIM_MIN_PER_SEC } from '../engine/engine'
import { SCENARIO, formatClock } from '../lib/entities'

/** How fast festival time runs, and how much of it has passed since the night started. */
export default function Timelapse({ clock, speed }: { clock: number; speed: number }) {
  const seconds = Number((1 / (SIM_MIN_PER_SEC * speed)).toFixed(1))
  const passed = Math.max(0, Math.floor(clock - SCENARIO.start_clock))
  return (
    <p className="text-xs text-white/60">
      Timelapse {speed}×: 1 festival min = {seconds} s · {passed} festival min since {formatClock(SCENARIO.start_clock)}
    </p>
  )
}

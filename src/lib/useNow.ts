import { useEffect, useState } from 'react'

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    // Tick just after each whole interval of the clock (not every interval from mount), so /led, /ops and the phone
    // all change their countdowns at the same moment and show the same second.
    let id: ReturnType<typeof setTimeout>
    const next = () => intervalMs - (Date.now() % intervalMs) + 5
    const tick = () => {
      setNow(Date.now())
      id = setTimeout(tick, next())
    }
    id = setTimeout(tick, next())
    return () => clearTimeout(id)
  }, [intervalMs])
  return now
}

export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// Press and hold 600 ms to tap your wristband. A ring fills while you hold.
import { useEffect, useRef, useState } from 'react'
import { ICON } from '../design/icons'

const HOLD_MS = 600

export function HoldToTap({ label, onTap, disabled }: { label: string; onTap: () => void; disabled?: boolean }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), []) // never fire after the button is gone
  const start = () => {
    if (disabled) return
    setHolding(true)
    timer.current = setTimeout(() => {
      setHolding(false)
      navigator.vibrate?.(30)
      onTap()
    }, HOLD_MS)
  }
  const stop = () => { clearTimeout(timer.current); setHolding(false) }
  return (
    <button
      className={'hold-tap' + (holding ? ' holding' : '')}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap() } }}
      aria-label={`${label}. Press and hold.`}
    >
      <span className="hold-ring" aria-hidden="true"><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" /></svg></span>
      <span className="hold-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON.tap }} />
      <span>{label}</span>
    </button>
  )
}

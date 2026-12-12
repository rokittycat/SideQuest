import type { ReactNode } from 'react'

/** Top capsule: brand and festival clock on the left, chips on the right. */
export function TopBar({ brand, clock, clockNote, chips }: { brand: string; clock: string; clockNote?: string; chips?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="capsule glass">
        <span className="brand">{brand}</span>
        <span className="clock">{clock}</span>
        {clockNote ? <span className="clock-note">{clockNote}</span> : null}
      </div>
      <div className="chips">{chips}</div>
    </header>
  )
}

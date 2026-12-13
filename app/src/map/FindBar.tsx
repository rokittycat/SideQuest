// Search and category chips, above the tab bar: what a fan looks for first (toilets, food, a bar, first aid).
import { useMemo, useState } from 'react'
import type { Place } from '@map/core/data.js'
import { CATEGORIES, pinColor, type Theme } from '@map/editions/themes.js'
import { iconSvg } from '@map/ui/icons.js'
import { STATUS_WORD, type Status } from './status'
import { CHIPS, nearestFor, searchPlaces } from './find'
import { destinationOf } from './crowd'
import { position } from './usePosition'
import { roughWalkMin } from '../places/better'

const Dot = ({ theme, cat, icon }: { theme: Theme; cat: string; icon: string }) => (
  <span className="find-dot" style={{ background: pinColor(theme, cat) }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(icon, 13) }} />
)

/** `onPick` opens the place with its walking route; `routeMin` is the real walk, as the sheet will show it. */
export function FindBar({ places, statuses, theme, onPick, routeMin }: {
  places: Place[]; statuses: Record<string, Status>; theme: Theme; onPick: (p: Place) => void; routeMin: (p: Place) => number | null
}) {
  const [q, setQ] = useState('')
  const hits = useMemo(() => searchPlaces(places, q, 6).map((p) => ({ p, min: routeMin(p) })), [places, q]) // eslint-disable-line react-hooks/exhaustive-deps
  const chips = useMemo(() => CHIPS.filter((c) => places.some((p) => c.cats.includes(p.cat))), [places])
  const walkMin = (p: Place) => {
    const from = position.get().pos
    return from ? roughWalkMin(from, destinationOf(p)) : 0
  }
  const pick = (p: Place | null) => { if (!p) return; setQ(''); (document.activeElement as HTMLElement | null)?.blur(); onPick(p) }

  return (
    <div className="find">
      {q.trim() ? (
        <div className="find-results glass" role="listbox" aria-label="Places">
          {hits.length ? hits.map(({ p, min }) => {
            const meta = CATEGORIES[p.cat] ?? CATEGORIES.service
            const st = statuses[p.id]
            return (
              <button key={p.id} type="button" role="option" aria-selected="false" className="find-hit" onClick={() => pick(p)}>
                <Dot theme={theme} cat={p.cat} icon={meta.icon} />
                <span className="find-hit-text">
                  <b>{p.name}</b>
                  <small>{meta.label}{st && st !== 'unknown' ? ` · ${STATUS_WORD[st]}` : ''}{min != null ? ` · ${Math.max(1, Math.round(min))} min walk` : ''}</small>
                </span>
              </button>
            )
          }) : <p className="find-none">No place called “{q.trim()}”</p>}
        </div>
      ) : (
        <div className="find-chips" role="group" aria-label="Nearest">
          {chips.map((c) => (
            <button key={c.id} type="button" className="find-chip glass" onClick={() => pick(nearestFor(c, places, statuses, walkMin))}
              aria-label={`Nearest ${c.label.toLowerCase()}${c.anyStatus ? '' : ' that is not packed'}`}>
              <Dot theme={theme} cat={c.cats[0]} icon={c.icon} />{c.label}
            </button>
          ))}
        </div>
      )}
      <label className="find-search glass">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        <input type="search" value={q} placeholder="Search places" aria-label="Search places"
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && hits[0]) pick(hits[0].p) }} />
        {q && <button type="button" className="find-clear" aria-label="Clear search" onClick={() => setQ('')}>×</button>}
      </label>
    </div>
  )
}

// The place sheet: status, wait (game places only), a better option, one primary action, and a small demo row.
import { useMemo } from 'react'
import type { Edition, Place } from '@map/core/data.js'
import type { Field } from '@map/core/heat.js'
import { CATEGORIES } from '@map/editions/themes.js'
import type { EntityState } from '@vendor/lib/types'
import { STATUS_WORD, type Status } from '../map/status'
import { destinationOf } from '../map/crowd'
import type { Route, Router } from '../map/routing'
import { position } from '../map/usePosition'
import { isGameZone } from '../app/edition'
import { HoldToTap } from '../quests/HoldToTap'
import { LANG } from '../quests/copy'
import './places.css'
import { ESTIMATED_WAIT, betterOption, roughWalkMin } from './better'

export function StatusBadge({ status }: { status: Status | undefined }) {
  const s = status ?? 'unknown'
  return <span className={'legend-item status-badge st-' + s}><i aria-hidden="true" />{STATUS_WORD[s]}</span>
}

export function PlaceHeader({ place, status }: { place: Place; status: Status | undefined }) {
  return (
    <>
      <h2>{place.name}</h2>
      <div className="sub">
        {CATEGORIES[place.cat]?.label ?? place.cat}
        {status && <> · <StatusBadge status={status} /></>}
      </div>
    </>
  )
}

export function PlaceBody({ place, ed, statuses, entities, crowdAt, now, router, field, nav, questHere, onDirections, onWalk, onSelect, onTap }: {
  place: Place; ed: Edition; statuses: Record<string, Status>; entities: Record<string, EntityState>; crowdAt: number; now: number
  router: Router; field: Field | null; nav: { route: Route | null } | null
  /** This place is where your active quest goes: the check-in is automatic, so no tap button. */
  questHere?: boolean
  onDirections: (p: Place) => void; onWalk: () => void; onSelect: (p: Place) => void; onTap: (placeId: string) => void
}) {
  const game = isGameZone(place)
  const live = entities[place.id]
  const status = statuses[place.id]

  const better = useMemo(() => {
    const from = position.get().pos
    if (!from || !status) return null
    const waitOf = (id: string) => entities[id] && isGameZone({ id }) ? entities[id].wait_min : ESTIMATED_WAIT[statuses[id] ?? 'unknown']
    const pick = betterOption(place, ed.places, statuses, waitOf, (p) => roughWalkMin(from, destinationOf(p)))
    if (!pick) return null
    const route = router.routeTo(from, destinationOf(pick.place), field)
    return route ? { place: pick.place, route, wait: entities[pick.place.id] && isGameZone(pick.place) ? entities[pick.place.id].wait_min : null } : null
  }, [place.id, status, Math.floor(crowdAt / 5000)]) // eslint-disable-line react-hooks/exhaustive-deps

  const ago = Math.max(0, Math.round((now - crowdAt) / 1000))
  return (
    <div className="place-actions">
      {game && live
        ? <p className="wait-line"><strong>~{Math.round(live.wait_min)} min wait</strong><span className="muted"> · Simulated</span></p>
        : status && <p className="muted small-line">Simulated crowd · updated {ago}s ago</p>}

      {better && (
        <div className="better glass">
          <div className="better-text">
            <span className="better-label">Better option</span>
            <span className="better-what">
              {better.place.name}
              {better.wait != null ? ` · ~${Math.round(better.wait)} min wait` : ` · ${STATUS_WORD[statuses[better.place.id]]}`}
              {` · ${Math.max(1, Math.round(better.route.minutes))} min walk`}
            </span>
          </div>
          <button className="btn primary" onClick={() => { onSelect(better.place); onDirections(better.place) }}>Go</button>
        </div>
      )}

      {nav && !nav.route && <p className="note">No walking route from your position.</p>}
      {nav?.route && <p className="route-summary"><strong>{Math.max(1, Math.round(nav.route.minutes))} min walk</strong> · {Math.round(nav.route.metres)} m</p>}
      {questHere && nav?.route && <p className="note">Your quest ends here. Your wristband checks in when you arrive.</p>}
      {/* One primary action: the route first, then walking it. */}
      {nav?.route
        ? <button className="btn primary block" onClick={onWalk}>Walk me there</button>
        : <button className="btn primary block" onClick={() => onDirections(place)}>Directions</button>}

      {/* Stand-ins for what a real phone and wristband would do, kept apart from what a fan does. */}
      <div className="demo-row" role="group" aria-label="Demo controls">
        <span className="demo-label">Demo</span>
        {game && !questHere && <HoldToTap label="Tap wristband" onTap={() => onTap(place.id)} />}
        <button className="demo-btn" onClick={() => position.setPos(destinationOf(place))}>Move me here</button>
      </div>
      {place.desc && LANG === 'ro' && <p className="desc">{place.desc}</p>}
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { loadEdition, type Edition, type Place } from '@map/core/data.js'
import { createMap2D, type MapHandle } from '@map/render2d/map2d.js'
import { THEMES } from '@map/editions/themes.js'
import { buildWalkGrid } from '@map/core/walkgrid.js'
import { astar } from '@map/core/astar.js'
import '@map/ui/map.css'
import { ENTITIES, entityLevel } from '../lib/entities'
import type { LiveState } from '../lib/types'
import { STATUS, metricOf } from '../lib/venue'

interface Props {
  state: LiveState
  dark?: boolean
  showAudience?: boolean
  ownBand?: string
  highlightEntities?: string[]
  onEntitySelect?: (entity_id: string) => void
  className?: string
}

// a stable spot near a place for each band, so dots do not jump between renders
const hash = (s: string) => Math.abs([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0))

/** The festival map (shared with app/) with the game drawn on top: status, fans and quest routes. */
export default function VenueMap({ state, dark, showAudience, ownBand, highlightEntities = [], onEntitySelect, className = '' }: Props) {
  const el = useRef<HTMLDivElement>(null)
  const [ed, setEd] = useState<Edition | null>(null)
  const [map, setMap] = useState<MapHandle | null>(null)
  const [, setFrame] = useState(0)

  useEffect(() => {
    let live = true
    loadEdition('nibiru').then((e) => live && setEd(e))
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (!ed) return
    const base = THEMES.nibiru
    const m = createMap2D(el.current!, ed, dark ? { ...base, ...base.night } : base)
    m.on('view', () => setFrame((n) => n + 1))
    // open on the places in play (after the renderer's own first fit)
    const spots = ENTITIES.flatMap((z) => ed.placeById.get(z.public_id) ?? [])
    const xs = spots.map((p) => p.x)
    const ys = spots.map((p) => p.y)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => m.fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 40)),
    )
    setMap(m)
    return () => m.destroy()
  }, [ed, dark])

  // Crowd quests always; partner quests only the one the fan accepted, or the map fills with lines.
  const wanted = state.quests
    .filter((q) => q.status === 'approved' && (!q.campaign_id || highlightEntities.includes(q.to_entity)))
    .map((q) => `${q.from_entity}>${q.to_entity}`)
  const routeKey = [...new Set(wanted)].join(',')
  const grid = useMemo(() => (ed ? buildWalkGrid(ed) : null), [ed])
  const places = useMemo(
    () => new Map(ENTITIES.map((z) => [z.id, ed?.placeById.get(z.public_id)] as const).filter((x): x is [string, Place] => !!x[1])),
    [ed],
  )
  const routes = useMemo(
    () =>
      routeKey.split(',').flatMap((key) => {
        const [a, b] = key.split('>').map((id) => places.get(id))
        if (!a || !b || !grid) return []
        const from = a.entry ?? [a.x, a.y]
        const to = b.entry ?? [b.x, b.y]
        return [{ key, path: astar(grid, from, to) ?? [from, to] }]
      }),
    [routeKey, places, grid],
  )

  const at = (x: number, y: number) => map!.project(x, y)

  // a label is left out when it would sit on one already shown; bigger places and quest goals go first
  const labelled = new Set<string>()
  if (map) {
    const taken: [number, number][] = []
    const rank = (z: (typeof ENTITIES)[number]) => (highlightEntities.includes(z.id) ? 0 : z.kind === 'stage' ? 1 : z.kind === 'bar' ? 2 : 3)
    for (const z of [...ENTITIES].sort((a, b) => rank(a) - rank(b))) {
      const p = places.get(z.id)
      if (!p || (z.kind === 'stand' && rank(z) > 0)) continue
      const [x, y] = at(p.x, p.y)
      if (taken.some(([tx, ty]) => Math.abs(tx - x) < 84 && Math.abs(ty - y) < 32)) continue
      taken.push([x, y])
      labelled.add(z.id)
    }
  }

  return (
    <div className={`venue ${className}`} role="group" aria-label="NIBIRU site map">
      <div ref={el} />
      {map && (
        <>
          <svg className="venue-routes">
            {routes.map((r) => {
              const d = 'M' + r.path.map(([x, y]) => at(x, y).map((v) => v.toFixed(1)).join(' ')).join('L')
              return (
                <g key={r.key}>
                  <path className="river" d={d} />
                  <path className="flow" d={d} />
                </g>
              )
            })}
          </svg>
          {ENTITIES.map((z) => {
            const p = places.get(z.id)
            if (!p) return null
            const [x, y] = at(p.x, p.y)
            const [status, word] = STATUS[entityLevel(state.entities[z.id])]
            const goal = highlightEntities.includes(z.id)
            // brands are small unlabelled dots until a quest points at them
            const minor = z.kind === 'stand' && !goal
            const Tag = onEntitySelect ? 'button' : 'div'
            return (
              <Tag
                key={z.id}
                className={`mark ${status} ${minor ? 'minor' : ''} ${goal ? 'goal' : ''}`}
                style={{ transform: `translate(${x}px, ${y}px)` }}
                aria-label={`${z.name}, ${word}, ${metricOf(z, state)}`}
                onClick={onEntitySelect && (() => onEntitySelect(z.id))}
              >
                <i />
                {labelled.has(z.id) && (
                  <span>
                    {z.short}
                    <small>
                      {word} · {metricOf(z, state)}
                    </small>
                  </span>
                )}
              </Tag>
            )
          })}
          {showAudience &&
            state.audience.map((a, i) => {
              const p = places.get(a.entity_id)
              if (!p) return null
              const h = hash(a.band_id)
              const [x, y] = at(p.x + (h % 17) - 8, p.y + ((h >> 4) % 17) - 8)
              const own = a.own ?? a.band_id === ownBand
              return <span key={`${a.band_id}-${a.ts}-${i}`} className={`fan ${own ? 'own' : ''}`} style={{ left: x, top: y }} />
            })}
        </>
      )}
    </div>
  )
}

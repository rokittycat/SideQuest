import { layoutLabels, type Side } from './labelLayout'
import { useEffect, useState } from 'react'
import { frameAround, pickEntity, rotatePoint } from '../lib/mapFrame'
import type { LiveState, Entity } from '../lib/types'
import { LEVEL_COLOR, MAP_BOUNDS, ENTITIES, entityLevel } from '../lib/entities'
import { simDots } from '../lib/phones'

interface Props {
  state: LiveState
  showSim?: boolean
  showAudience?: boolean
  ownBand?: string
  highlightEntities?: string[]
  onEntityTap?: (entity_id: string) => void
  className?: string
  /** Turns the map (degrees, clockwise) and frames it around the entities. Labels stay upright. */
  rotate?: number
  /** Where an entity's label sits after turning, if the default collides. */
  labels?: Partial<Record<string, Entity['label']>>
}

// Room around the outermost entity centres of a turned map, in map metres, for dots and labels.
const FRAME_PAD = { top: 36, right: 40, bottom: 32, left: 40 }

interface SiteMapData {
  surfaces: { t: string; p: string }[]
  buildings: { id: string; p: string; e?: string }[]
}

// Static background (buildings + paths) generated from nibiru-data/venue-geometry.geojson.
let siteMapPromise: Promise<SiteMapData | null> | null = null
function loadSiteMap() {
  siteMapPromise ??= fetch('/site-map.json')
    .then((r) => (r.ok ? (r.json() as Promise<SiteMapData>) : null))
    .catch(() => null)
  return siteMapPromise
}

const SURFACE_FILL: Record<string, string> = {
  iarbă: 'var(--map-green)',
  nisip: 'var(--map-sand)',
  terasă: 'var(--map-terrace)',
  alee: 'var(--map-path)',
  piațetă: 'var(--map-square)',
  beton: 'var(--map-concrete)',
  sine: 'var(--map-rail)',
}

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

const R = 11
// Hit radius in map metres: at least 44px across on a 360px phone.
const HIT_R = 33

// Neighbouring hit circles overlap, so a pointer tap goes to the closest entity centre.
function entityAt(e: React.MouseEvent<SVGGElement>, fallback: string, entities: Entity[]) {
  const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM()
  // detail 0: activated by assistive technology, so there is no real pointer position
  if (!matrix || e.detail === 0) return fallback
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
  return pickEntity(p, entities)
}

function labelProps(z: Entity) {
  switch (z.label) {
    case 'above':
      return { x: z.x, y: z.y - R - 14, anchor: 'middle' as const }
    case 'left':
      return { x: z.x - R - 4, y: z.y - 1, anchor: 'end' as const }
    case 'right':
      return { x: z.x + R + 4, y: z.y - 1, anchor: 'start' as const }
    default:
      return { x: z.x, y: z.y + R + 12, anchor: 'middle' as const }
  }
}

export default function SiteMap({
  state,
  showSim = false,
  showAudience = false,
  ownBand,
  highlightEntities = [],
  onEntityTap,
  className = '',
  rotate = 0,
  labels = {},
}: Props) {
  const [site, setSite] = useState<SiteMapData | null>(null)
  useEffect(() => {
    let live = true
    loadSiteMap().then((d) => live && setSite(d))
    return () => {
      live = false
    }
  }, [])

  const { x0, y0, x1, y1 } = MAP_BOUNDS
  // Crowd quests always; partner quests only the one the fan accepted, or the map fills with arrows.
  const routes = state.quests
    .filter((q) => q.status === 'approved' && (!q.campaign_id || highlightEntities.includes(q.to_entity)))
    .filter((q, i, all) => !q.campaign_id || all.findIndex((x) => x.to_entity === q.to_entity) === i)
  // Entity positions are turned here, not with an SVG transform, so text stays upright.
  const entities: Entity[] = ENTITIES.map((z) => ({ ...z, ...rotatePoint(z, rotate), label: labels[z.id] ?? z.label }))
  const entityById = Object.fromEntries(entities.map((z) => [z.id, z]))
  const view = rotate
    ? frameAround(entities, FRAME_PAD)
    : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }

  // labels stay inside the frame and off each other (./labelLayout.ts); flagged and fuller places win
  const metricOf = (z: Entity) => {
    const s = state.entities[z.id]
    return z.kind === 'bar' ? `~${Math.round(s?.wait_min ?? 0)} min` : `${Math.round((s?.fill ?? 0) * 100)}% full`
  }
  const layout = layoutLabels(
    entities
      .filter((z) => z.kind !== 'stand' || highlightEntities.includes(z.id))
      .map((z) => ({
        id: z.id, x: z.x, y: z.y, r: R, side: (z.label ?? 'below') as Side, title: z.short, metric: metricOf(z),
        priority: (state.entities[z.id]?.flag === 'bottleneck' ? 2 : 0) + (highlightEntities.includes(z.id) ? 1 : 0) + (state.entities[z.id]?.fill ?? 0),
      })),
    view,
  )

  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      className={`sitemap select-none ${className}`}
      // role="img" would hide the entity buttons from screen readers
      role={onEntityTap ? 'group' : 'img'}
      aria-label="NIBIRU site map"
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" style={{ fill: 'var(--color-hot)' }} />
        </marker>
      </defs>
      <rect x="-2000" y="-2000" width="4000" height="4000" style={{ fill: 'var(--map-land)' }} />

      <g transform={`rotate(${rotate})`}>
        {site?.surfaces.map((s, i) => (
          <path key={i} d={s.p} style={{ fill: SURFACE_FILL[s.t] ?? 'var(--map-path)' }} fillRule="evenodd" opacity="0.9" />
        ))}
        {site?.buildings.map((b) => (
          <path key={b.id} d={b.p} style={{ fill: 'var(--map-roof)', stroke: 'var(--map-edge)' }} strokeWidth="0.6" fillRule="evenodd" />
        ))}
      </g>

      {showSim &&
        simDots(entities, state).map((d) => (
          <circle
            key={`${d.entity_id}-${d.i}`}
            cx={d.x}
            cy={d.y}
            r="1.5"
            style={{ fill: 'var(--ink)' }}
            opacity="0.6"
            pointerEvents="none"
          />
        ))}

      {routes.map((q) => {
        const a = entityById[q.from_entity]
        const b = entityById[q.to_entity]
        if (!a || !b) return null
        const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.25
        const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.25
        return (
          <path
            key={q.quest_id}
            d={`M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}`}
            fill="none"
            strokeWidth="3"
            markerEnd="url(#arrow)"
            className="quest-route"
            pointerEvents="none"
            style={{ stroke: 'var(--color-hot)' }}
          />
        )
      })}

      {entities.map((z) => {
        const s = state.entities[z.id]
        const level = entityLevel(s)
        const flagged = s?.flag === 'bottleneck'
        const highlighted = highlightEntities.includes(z.id)
        // brands are small unlabelled dots until a quest points at them, so 26 places fit on a phone
        const minor = z.kind === 'stand' && !highlighted
        const radius = minor ? 5 : R
        const metric = metricOf(z)
        return (
          <g
            key={z.id}
            onClick={onEntityTap ? (e) => onEntityTap(entityAt(e, z.id, entities)) : undefined}
            onKeyDown={
              onEntityTap
                ? (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    if (!e.repeat) onEntityTap(z.id)
                  }
                : undefined
            }
            role={onEntityTap ? 'button' : undefined}
            tabIndex={onEntityTap ? 0 : undefined}
            aria-label={onEntityTap ? `Tap ${z.name}, ${metric}` : undefined}
            className={onEntityTap ? 'entity-btn cursor-pointer' : undefined}
          >
            {onEntityTap && <circle cx={z.x} cy={z.y} r={minor ? HIT_R / 2 : HIT_R} fill="transparent" />}
            {highlighted && (
              <circle cx={z.x} cy={z.y} r={R + 7} fill="none" strokeWidth="3" className="flag-pulse" style={{ stroke: 'var(--color-hot)' }} />
            )}
            <circle
              cx={z.x}
              cy={z.y}
              r={radius}
              fillOpacity={0.3 + (s?.fill ?? 0) * 0.5}
              strokeWidth={flagged ? 3 : 1.8}
              className={`entity-dot ${flagged ? 'flag-pulse' : ''}`}
              style={{ fill: LEVEL_COLOR[level], stroke: LEVEL_COLOR[level] }}
            />
          </g>
        )
      })}

      {showAudience &&
        state.audience.map((a, i) => {
          const z = entityById[a.entity_id]
          if (!z) return null
          const h = hash(a.band_id)
          const own = a.own ?? a.band_id === ownBand
          const ang = rand(h) * Math.PI * 2
          const rad = 4 + rand(h + 7) * (R - 3)
          return (
            <circle
              key={`${a.band_id}-${a.ts}-${i}`}
              cx={z.x + Math.cos(ang) * rad}
              cy={z.y + Math.sin(ang) * rad}
              r={own ? 3.6 : 2.6}
              strokeWidth="1"
              pointerEvents="none"
              style={{ fill: 'var(--color-hot)', stroke: own ? '#fff' : 'none' }}
            />
          )
        })}
      {/* labels last, so markers, taps and dots never cover them */}
      {entities.map((z) => {
        const highlighted = highlightEntities.includes(z.id)
        const minor = z.kind === 'stand' && !highlighted
        const lp = layout[z.id] ?? { ...labelProps(z), showMetric: true }
        const metric = metricOf(z)
        return (
          <g key={`label-${z.id}`} pointerEvents="none">
            {!minor && (
              <>
                <text
                  x={lp.x}
                  y={lp.y}
                  textAnchor={lp.anchor}
                  fontSize="11"
                  fontWeight="700"
                  fill="var(--ink)"
                  strokeWidth="4"
                  paintOrder="stroke"
                  pointerEvents="none"
                  style={{ stroke: 'var(--halo)' }}
                >
                  {z.short}
                </text>
                {lp.showMetric && <text
                  x={lp.x}
                  y={lp.y + 10}
                  textAnchor={lp.anchor}
                  fontSize="9.5"
                  fill="var(--ink-soft)"
                  strokeWidth="4"
                  paintOrder="stroke"
                  pointerEvents="none"
                  style={{ stroke: 'var(--halo)' }}
                >
                  {metric}
                </text>}
              </>
            )}
          </g>
        )
      })}
    </svg>
  )
}

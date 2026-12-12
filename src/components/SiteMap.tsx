import { useEffect, useState } from 'react'
import { frameAround, pickZone, rotatePoint } from '../lib/mapFrame'
import type { LiveState, Zone } from '../lib/types'
import { LEVEL_COLOR, MAP_BOUNDS, ZONES, zoneLevel } from '../lib/zones'

interface Props {
  state: LiveState
  showSim?: boolean
  showAudience?: boolean
  ownBand?: string
  highlightZones?: string[]
  onZoneTap?: (zone_id: string) => void
  className?: string
  /** Turns the map (degrees, clockwise) and frames it around the zones. Labels stay upright. */
  rotate?: number
  /** Where a zone's label sits after turning, if the default collides. */
  labels?: Partial<Record<string, Zone['label']>>
}

// Room around the outermost zone centres of a turned map, in map metres, for dots and labels.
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
  iarbă: '#173a2a',
  nisip: '#4a4036',
  terasă: '#2c2859',
  alee: '#26224a',
  piațetă: '#26224a',
  beton: '#2a2750',
  sine: '#3a3a52',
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

// Neighbouring hit circles overlap, so a pointer tap goes to the closest zone centre.
function zoneAt(e: React.MouseEvent<SVGGElement>, fallback: string, zones: Zone[]) {
  const matrix = e.currentTarget.ownerSVGElement?.getScreenCTM()
  // detail 0: activated by assistive technology, so there is no real pointer position
  if (!matrix || e.detail === 0) return fallback
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
  return pickZone(p, zones)
}

function labelProps(z: Zone) {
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
  highlightZones = [],
  onZoneTap,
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
    .filter((q) => q.status === 'approved' && (!q.campaign_id || highlightZones.includes(q.to_zone)))
    .filter((q, i, all) => !q.campaign_id || all.findIndex((x) => x.to_zone === q.to_zone) === i)
  // Zone positions are turned here, not with an SVG transform, so text stays upright.
  const zones: Zone[] = ZONES.map((z) => ({ ...z, ...rotatePoint(z, rotate), label: labels[z.id] ?? z.label }))
  const zoneById = Object.fromEntries(zones.map((z) => [z.id, z]))
  const view = rotate
    ? frameAround(zones, FRAME_PAD)
    : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }

  return (
    <svg
      viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`}
      className={`select-none ${className}`}
      // role="img" would hide the zone buttons from screen readers
      role={onZoneTap ? 'group' : 'img'}
      aria-label="NIBIRU site map"
    >
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" style={{ fill: 'var(--color-hot)' }} />
        </marker>
      </defs>
      <rect x="-2000" y="-2000" width="4000" height="4000" style={{ fill: 'var(--color-panel)' }} />

      <g transform={`rotate(${rotate})`}>
        {site?.surfaces.map((s, i) => (
          <path key={i} d={s.p} fill={SURFACE_FILL[s.t] ?? '#26224a'} fillRule="evenodd" opacity="0.9" />
        ))}
        {site?.buildings.map((b) => (
          <path key={b.id} d={b.p} fill="#3a3570" stroke="#524c96" strokeWidth="0.6" fillRule="evenodd" />
        ))}
      </g>

      {showSim &&
        zones.flatMap((z, zi) => {
          const n = Math.round((state.zones[z.id]?.fill ?? 0) * 16)
          return Array.from({ length: n }, (_, i) => {
            const ang = rand(zi * 100 + i) * Math.PI * 2
            const rad = R + 3 + rand(zi * 100 + i + 50) * 16
            return (
              <circle
                key={`${z.id}-${i}`}
                cx={z.x + Math.cos(ang) * rad}
                cy={z.y + Math.sin(ang) * rad}
                r="1.5"
                fill="#f4f2ff"
                opacity="0.6"
                pointerEvents="none"
              />
            )
          })
        })}

      {routes.map((q) => {
        const a = zoneById[q.from_zone]
        const b = zoneById[q.to_zone]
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

      {zones.map((z) => {
        const s = state.zones[z.id]
        const level = zoneLevel(s)
        const flagged = s?.flag === 'bottleneck'
        const highlighted = highlightZones.includes(z.id)
        // brands are small unlabelled dots until a quest points at them, so 26 places fit on a phone
        const minor = z.kind === 'stand' && !highlighted
        const radius = minor ? 5 : R
        const lp = labelProps(z)
        const metric =
          z.kind === 'bar' ? `~${Math.round(s?.wait_min ?? 0)} min` : `${Math.round((s?.fill ?? 0) * 100)}% full`
        return (
          <g
            key={z.id}
            onClick={onZoneTap ? (e) => onZoneTap(zoneAt(e, z.id, zones)) : undefined}
            onKeyDown={
              onZoneTap
                ? (e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return
                    e.preventDefault()
                    if (!e.repeat) onZoneTap(z.id)
                  }
                : undefined
            }
            role={onZoneTap ? 'button' : undefined}
            tabIndex={onZoneTap ? 0 : undefined}
            aria-label={onZoneTap ? `Tap ${z.name}, ${metric}` : undefined}
            className={onZoneTap ? 'zone-btn cursor-pointer' : undefined}
          >
            {onZoneTap && <circle cx={z.x} cy={z.y} r={minor ? HIT_R / 2 : HIT_R} fill="transparent" />}
            {highlighted && (
              <circle cx={z.x} cy={z.y} r={R + 7} fill="none" strokeWidth="3" className="flag-pulse" style={{ stroke: 'var(--color-hot)' }} />
            )}
            <circle
              cx={z.x}
              cy={z.y}
              r={radius}
              fillOpacity={0.3 + (s?.fill ?? 0) * 0.5}
              strokeWidth={flagged ? 3 : 1.8}
              className={`zone-dot ${flagged ? 'flag-pulse' : ''}`}
              style={{ fill: LEVEL_COLOR[level], stroke: LEVEL_COLOR[level] }}
            />
            {!minor && (
              <>
                <text
                  x={lp.x}
                  y={lp.y}
                  textAnchor={lp.anchor}
                  fontSize="11"
                  fontWeight="700"
                  fill="#fff"
                  strokeWidth="3"
                  paintOrder="stroke"
                  pointerEvents="none"
                  style={{ stroke: 'var(--color-night)' }}
                >
                  {z.short}
                </text>
                <text
                  x={lp.x}
                  y={lp.y + 10}
                  textAnchor={lp.anchor}
                  fontSize="9.5"
                  fill="#d6d3f0"
                  strokeWidth="3"
                  paintOrder="stroke"
                  pointerEvents="none"
                  style={{ stroke: 'var(--color-night)' }}
                >
                  {metric}
                </text>
              </>
            )}
          </g>
        )
      })}

      {showAudience &&
        state.audience.map((a, i) => {
          const z = zoneById[a.zone_id]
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
    </svg>
  )
}

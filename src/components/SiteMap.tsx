import type { LiveState } from '../lib/types'
import { LEVEL_COLOR, ZONES, zoneCenter, zoneLevel } from '../lib/zones'

interface Props {
  state: LiveState
  showSim?: boolean
  showAudience?: boolean
  ownBand?: string
  highlightZones?: string[]
  onZoneTap?: (zone_id: string) => void
  className?: string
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

export default function SiteMap({
  state,
  showSim = false,
  showAudience = false,
  ownBand,
  highlightZones = [],
  onZoneTap,
  className = '',
}: Props) {
  const routes = state.quests.filter((q) => q.status === 'active')

  return (
    <svg viewBox="0 0 400 300" className={`w-full select-none ${className}`} role="img" aria-label="Festival site map">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0,0 L10,5 L0,10 z" fill="#ff3d8b" />
        </marker>
      </defs>
      <rect x="0" y="0" width="400" height="300" rx="14" fill="#1b1838" />
      <path d="M0,262 C60,250 120,274 200,262 C280,250 340,274 400,262 L400,300 L0,300 Z" fill="#2bb3c0" opacity="0.35" />
      <text x="200" y="288" textAnchor="middle" fontSize="8" fill="#2bb3c0" opacity="0.8" letterSpacing="4">
        BLACK SEA
      </text>

      {ZONES.map((z) => {
        const s = state.zones[z.id]
        const level = zoneLevel(s)
        const flagged = s?.flag === 'bottleneck'
        const highlighted = highlightZones.includes(z.id)
        return (
          <g
            key={z.id}
            onClick={onZoneTap ? () => onZoneTap(z.id) : undefined}
            className={onZoneTap ? 'cursor-pointer' : undefined}
          >
            <rect
              x={z.x}
              y={z.y}
              width={z.w}
              height={z.h}
              rx="8"
              fill={LEVEL_COLOR[level]}
              fillOpacity={0.18 + (s?.fill ?? 0) * 0.35}
              stroke={highlighted ? '#ff3d8b' : LEVEL_COLOR[level]}
              strokeWidth={highlighted ? 3 : flagged ? 2.5 : 1.2}
              className={flagged ? 'flag-pulse' : undefined}
            />
            <text x={z.x + z.w / 2} y={z.y + z.h / 2 - 2} textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">
              {z.name}
            </text>
            <text x={z.x + z.w / 2} y={z.y + z.h / 2 + 9} textAnchor="middle" fontSize="7" fill="#d6d3f0">
              {z.kind === 'bar' || z.kind === 'toilet' || z.kind === 'topup'
                ? `~${Math.round(s?.wait_min ?? 0)} min`
                : `${Math.round((s?.fill ?? 0) * 100)}% full`}
            </text>
          </g>
        )
      })}

      {showSim &&
        ZONES.flatMap((z, zi) => {
          const n = Math.round((state.zones[z.id]?.fill ?? 0) * 14)
          return Array.from({ length: n }, (_, i) => (
            <circle
              key={`${z.id}-${i}`}
              cx={z.x + 4 + rand(zi * 100 + i) * (z.w - 8)}
              cy={z.y + 4 + rand(zi * 100 + i + 50) * (z.h - 8)}
              r="1.3"
              fill="#f4f2ff"
              opacity="0.55"
              pointerEvents="none"
            />
          ))
        })}

      {showAudience &&
        state.audience.map((a, i) => {
          const z = ZONES.find((x) => x.id === a.zone_id)
          if (!z) return null
          const h = hash(a.band_id)
          const own = a.band_id === ownBand
          return (
            <circle
              key={`${a.band_id}-${a.ts}-${i}`}
              cx={z.x + 5 + rand(h) * (z.w - 10)}
              cy={z.y + 5 + rand(h + 7) * (z.h - 10)}
              r={own ? 3.2 : 2.2}
              fill="#ff3d8b"
              stroke={own ? '#fff' : 'none'}
              strokeWidth="1"
              pointerEvents="none"
            />
          )
        })}

      {routes.map((q) => {
        const a = zoneCenter(q.from_zone)
        const b = zoneCenter(q.to_zone)
        const mx = (a.cx + b.cx) / 2
        const my = Math.min(a.cy, b.cy) - 26
        return (
          <path
            key={q.id}
            d={`M${a.cx},${a.cy} Q${mx},${my} ${b.cx},${b.cy}`}
            fill="none"
            stroke="#ff3d8b"
            strokeWidth="2.5"
            markerEnd="url(#arrow)"
            className="quest-route"
            pointerEvents="none"
          />
        )
      })}
    </svg>
  )
}

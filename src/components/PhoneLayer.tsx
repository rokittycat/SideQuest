// Phone telemetry on the /ops heatmap. Drawn over SiteMap (same viewBox, unturned), so OpsPage only mounts it.
// Live: positions phones shared in the last 2 minutes (location_share, read with ops_locations), no band ids.
// Simulated: one in three of the heatmap's own simulated people, so the phones and the heat agree.
import { ENTITIES, MAP_BOUNDS } from '../lib/entities'
import { partner, usePolled } from '../lib/partnerApi'
import { simPhones, toMapPoint } from '../lib/phones'
import type { LiveState } from '../lib/types'
import { useNow } from '../lib/useNow'

const POLL_MS = 3000
const FRESH_MS = 2 * 60_000

interface Props {
  state: LiveState
  show: boolean
  /** Simulated phones only when the simulated crowd is shown too. */
  showSim: boolean
}

export default function PhoneLayer({ state, show, showSim }: Props) {
  const [shared, , failed] = usePolled(() => partner.opsLocations(), POLL_MS)
  const now = useNow(1000)
  if (!show) return null
  const live = (shared ?? []).filter((p) => now - p.ts < FRESH_MS)
  const sim = showSim ? simPhones(ENTITIES, state) : []
  const { x0, y0, x1, y1 } = MAP_BOUNDS

  return (
    <>
      <svg
        viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {sim.map((d) => (
          <circle key={`${d.entity_id}-${d.i}`} cx={d.x} cy={d.y} r="2.2" style={{ fill: 'var(--color-sea)' }} opacity="0.6" />
        ))}
        {live.map((p, i) => {
          const { x, y } = toMapPoint(p.lat, p.lon)
          // fades over the 2 minutes a reading is shown
          const fade = Math.max(0.35, 1 - (now - p.ts) / FRESH_MS)
          return (
            <g key={i} opacity={fade}>
              <circle cx={x} cy={y} r={Math.max(4, p.accuracy_m)} style={{ fill: 'var(--color-sea)' }} opacity="0.18" />
              <circle cx={x} cy={y} r="6" fill="none" strokeWidth="2" style={{ stroke: 'var(--color-sea)' }}>
                <animate attributeName="r" values="6;22" dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.9;0" dur="2s" repeatCount="indefinite" />
              </circle>
              <circle cx={x} cy={y} r="5.5" strokeWidth="2.5" style={{ fill: '#fff', stroke: 'var(--color-sea)' }} />
              {live.length <= 3 && (
                <text x={x + 9} y={y + 4} fontSize="11" fontWeight="600" style={{ fill: '#fff', paintOrder: 'stroke', stroke: 'var(--color-night)', strokeWidth: 3 }}>
                  Phone
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <p className="absolute bottom-2 left-2 rounded-lg bg-night/80 px-2.5 py-1 text-xs text-white/80">
        <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-sea align-middle" />
        Sharing location: {failed ? 'unavailable' : `${live.length} ${live.length === 1 ? 'phone' : 'phones'}`}
        {showSim && ` · ${sim.length} simulated`}
      </p>
    </>
  )
}

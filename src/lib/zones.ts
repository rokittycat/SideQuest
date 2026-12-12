import data from '../data/zones.json'
import scenarioData from '../data/scenario.json'
import walkData from '../data/zone-walk.json'
import type { Zone, ZoneState } from './types'

// Generated from nibiru-data/ by `npm run db:generate` (real NIBIRU entities, projected to metres).
export const ZONES: Zone[] = data.zones as Zone[]
export const MAP_BOUNDS = data.bounds
export const SCENARIO = scenarioData

export const ZONE_BY_ID: Record<string, Zone> = Object.fromEntries(ZONES.map((z) => [z.id, z]))

export function zoneName(id: string): string {
  return ZONE_BY_ID[id]?.name ?? id
}

export function zoneCenter(id: string): { cx: number; cy: number } {
  const z = ZONE_BY_ID[id]
  return z ? { cx: z.x, cy: z.y } : { cx: 0, cy: 0 }
}

const WALK_MIN: Record<string, Record<string, number | null>> = walkData.minutes

// Walking time on the real path network (algorithms/prototypes/walkgraph.py, 1.0 m/s), at least
// 1 minute. Falls back to straight line x 1.15 at 60 m/min for a pair the walk matrix lacks.
export function walkMinutes(from: string, to: string): number {
  const graph = WALK_MIN[from]?.[to]
  if (graph !== null && graph !== undefined) return Math.max(1, Math.round(graph))
  const a = ZONE_BY_ID[from]
  const b = ZONE_BY_ID[to]
  if (!a || !b) return 1
  return Math.max(1, Math.round((Math.hypot(a.x - b.x, a.y - b.y) * 1.15) / 60))
}

export type ZoneLevel = 'ok' | 'busy' | 'bad'

export function zoneLevel(s: ZoneState | undefined): ZoneLevel {
  if (!s) return 'ok'
  if (s.flag === 'bottleneck' || s.wait_min >= 12 || s.fill >= 0.8) return 'bad'
  if (s.wait_min >= 7 || s.fill >= 0.6) return 'busy'
  return 'ok'
}

// Colour tokens from src/index.css (design brief 4.2: one status scale, never re-typed in a component)
export const LEVEL_COLOR: Record<ZoneLevel, string> = {
  ok: 'var(--color-ok)',
  busy: 'var(--color-warn)',
  bad: 'var(--color-bad)',
}

export const LEVEL_TEXT_CLASS: Record<ZoneLevel, string> = {
  ok: 'text-ok',
  busy: 'text-warn',
  bad: 'text-bad',
}

export function formatClock(clock: number): string {
  const m = Math.floor(((clock % 1440) + 1440) % 1440)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

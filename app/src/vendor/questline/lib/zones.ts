import data from '../data/zones.json'
import scenarioData from '../data/scenario.json'
import { PARTNERS } from './partners'
import type { Zone, ZoneState } from './types'

// Generated from nibiru-data/ by `npm run db:generate` (real NIBIRU entities, projected to metres).
export const ZONES: Zone[] = data.zones as Zone[]
export const MAP_BOUNDS = data.bounds
export const SCENARIO = scenarioData

export const ZONE_BY_ID: Record<string, Zone> = Object.fromEntries(ZONES.map((z) => [z.id, z]))

// Partner stands that are not game zones: tap points for partner quests.
export const STANDS: Record<string, { name: string; x: number; y: number }> = Object.fromEntries(
  PARTNERS.flatMap((p) => p.stands.map((s) => [s.id, { name: p.name, x: s.x, y: s.y }])),
)

export function zoneName(id: string): string {
  return ZONE_BY_ID[id]?.name ?? STANDS[id]?.name ?? id
}

export function zoneCenter(id: string): { cx: number; cy: number } {
  const z = ZONE_BY_ID[id]
  return z ? { cx: z.x, cy: z.y } : { cx: 0, cy: 0 }
}

// Straight-line walking time at ~80 m/min, at least 1 minute.
export function walkMinutes(from: string, to: string): number {
  const a = ZONE_BY_ID[from] ?? STANDS[from]
  const b = ZONE_BY_ID[to] ?? STANDS[to]
  if (!a || !b) return 1
  return Math.max(1, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 80))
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

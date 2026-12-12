import type { Zone, ZoneState } from './types'

// Simplified site map of the Beach, Please! grounds. The sea is along the bottom edge.
export const ZONES: Zone[] = [
  { id: 'main', name: 'Main Stage', kind: 'stage', capacity: 2400, x: 140, y: 14, w: 120, h: 58 },
  { id: 'stage2', name: 'Stage 2', kind: 'stage', capacity: 900, x: 18, y: 30, w: 82, h: 50 },
  { id: 'stage3', name: 'Stage 3', kind: 'stage', capacity: 700, x: 300, y: 30, w: 82, h: 50 },
  { id: 'barA', name: 'Bar A', kind: 'bar', capacity: 250, x: 40, y: 112, w: 62, h: 36 },
  { id: 'barB', name: 'Bar B', kind: 'bar', capacity: 250, x: 168, y: 104, w: 64, h: 36 },
  { id: 'gaming', name: 'Gaming Zone', kind: 'activation', capacity: 600, x: 300, y: 112, w: 82, h: 46 },
  { id: 'promenade', name: 'Promenade', kind: 'totem', capacity: 800, x: 110, y: 176, w: 180, h: 30 },
  { id: 'toilets', name: 'Toilets', kind: 'toilet', capacity: 120, x: 18, y: 176, w: 70, h: 30 },
  { id: 'topup', name: 'Top-up', kind: 'topup', capacity: 80, x: 312, y: 176, w: 70, h: 30 },
  { id: 'gate', name: 'Main Gate', kind: 'gate', capacity: 400, x: 160, y: 222, w: 80, h: 28 },
]

export const ZONE_BY_ID: Record<string, Zone> = Object.fromEntries(ZONES.map((z) => [z.id, z]))

export function zoneName(id: string): string {
  return ZONE_BY_ID[id]?.name ?? id
}

export function zoneCenter(id: string): { cx: number; cy: number } {
  const z = ZONE_BY_ID[id]
  return z ? { cx: z.x + z.w / 2, cy: z.y + z.h / 2 } : { cx: 0, cy: 0 }
}

export type ZoneLevel = 'ok' | 'busy' | 'bad'

export function zoneLevel(s: ZoneState | undefined): ZoneLevel {
  if (!s) return 'ok'
  if (s.flag === 'bottleneck' || s.wait_min >= 12 || s.fill >= 0.8) return 'bad'
  if (s.wait_min >= 7 || s.fill >= 0.6) return 'busy'
  return 'ok'
}

export const LEVEL_COLOR: Record<ZoneLevel, string> = {
  ok: '#34d399',
  busy: '#fbbf24',
  bad: '#f43f5e',
}

export function formatClock(clock: number): string {
  const m = Math.floor(((clock % 1440) + 1440) % 1440)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

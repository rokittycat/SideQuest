import data from '../data/entities.json'
import scenarioData from '../data/scenario.json'
import type { Entity, EntityState } from './types'

// Generated from demo-data/ by `npm run db:generate` (real NIBIRU entities, projected to metres).
export const ENTITIES: Entity[] = data.entities as Entity[]
export const MAP_BOUNDS = data.bounds
export const SCENARIO = scenarioData

export const ENTITY_BY_ID: Record<string, Entity> = Object.fromEntries(ENTITIES.map((z) => [z.id, z]))

const ID_BY_PUBLIC_ID: Record<string, string> = Object.fromEntries(ENTITIES.map((e) => [e.public_id, e.id]))

/** The UUID behind a readable slug such as `nuba-2`. Screens and rules use UUIDs. */
export function entityId(publicId: string): string {
  const id = ID_BY_PUBLIC_ID[publicId]
  if (!id) throw new Error(`Unknown entity "${publicId}"`)
  return id
}

export function entityName(id: string): string {
  return ENTITY_BY_ID[id]?.name ?? id
}

// English names for places whose own name is Romanian. Screens in English (ops, the LED's English lines)
// use displayName(); the Romanian lines keep entityName().
const ENGLISH_NAME: Record<string, string> = { 'ferris-wheel': 'Ferris wheel' }

export function displayName(id: string): string {
  const z = ENTITY_BY_ID[id]
  return (z && ENGLISH_NAME[z.public_id]) ?? entityName(id)
}

export function entityCenter(id: string): { cx: number; cy: number } {
  const z = ENTITY_BY_ID[id]
  return z ? { cx: z.x, cy: z.y } : { cx: 0, cy: 0 }
}

// Straight-line walking time at ~80 m/min, at least 1 minute.
export function walkMinutes(from: string, to: string): number {
  const a = ENTITY_BY_ID[from]
  const b = ENTITY_BY_ID[to]
  if (!a || !b) return 1
  return Math.max(1, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / 80))
}

export type EntityLevel = 'ok' | 'busy' | 'bad'

export function entityLevel(s: EntityState | undefined): EntityLevel {
  if (!s) return 'ok'
  if (s.flag === 'bottleneck' || s.wait_min >= 12 || s.fill >= 0.8) return 'bad'
  if (s.wait_min >= 7 || s.fill >= 0.6) return 'busy'
  return 'ok'
}

// Colour tokens from src/index.css (design brief 4.2: one status scale, never re-typed in a component)
export const LEVEL_COLOR: Record<EntityLevel, string> = {
  ok: 'var(--color-ok)',
  busy: 'var(--color-warn)',
  bad: 'var(--color-bad)',
}

export const LEVEL_TEXT_CLASS: Record<EntityLevel, string> = {
  ok: 'text-ok',
  busy: 'text-warn',
  bad: 'text-bad',
}

export function formatClock(clock: number): string {
  const m = Math.floor(((clock % 1440) + 1440) % 1440)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

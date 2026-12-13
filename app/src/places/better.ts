// "A better option": somewhere of the same kind that is quicker overall, walk included, and open to every fan.
import type { Place } from '@map/core/data.js'
import type { Status } from '../map/status'
import { fanCanEnter } from '../map/access'

export const WAIT_WEIGHT = 1.1
export const MIN_GAIN = 2 // minutes
/** Ranking-only wait estimate for places without engine numbers. Never shown. */
export const ESTIMATED_WAIT: Record<Status, number> = { free: 1, busy: 5, packed: 12, unknown: 5 }

/**
 * A name a fan can find: not a placeholder like "BAR 11" or "Food 3" (a kind and a number). Never suggest those.
 */
export const hasRealName = (p: Pick<Place, 'name'>) =>
  !!p.name?.trim() && !/^(bar|food|stand|kiosk|shop|booth|toilets?|wc|place|zone)[\s#-]*\d+$/i.test(p.name.trim())

export function betterOption(
  target: Place,
  places: Place[],
  status: Record<string, Status>,
  waitOf: (id: string) => number,
  walkMin: (p: Place) => number,
): { place: Place; score: number } | null {
  if (target.cat === 'stage' || status[target.id] === 'free') return null
  const own = walkMin(target) + WAIT_WEIGHT * waitOf(target.id)
  let best: { place: Place; score: number } | null = null
  for (const p of places) {
    if (p.id === target.id || p.cat !== target.cat || p.cat === 'stage' || !fanCanEnter(p) || !hasRealName(p)) continue
    const s = status[p.id]
    if (s !== 'free' && s !== 'busy') continue
    const score = walkMin(p) + WAIT_WEIGHT * waitOf(p.id)
    if (!best || score < best.score) best = { place: p, score }
  }
  return best && best.score <= own - MIN_GAIN ? best : null
}

/** Straight-line walking estimate for ranking (real routes only for the chosen option). */
export const roughWalkMin = (from: [number, number], to: [number, number]) =>
  (Math.hypot(to[0] - from[0], to[1] - from[1]) * 1.3) / 60

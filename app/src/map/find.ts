// Finding a place: search by name or brand, and the category chips (the nearest toilet, bar, food, first aid).
import type { Place } from '@map/core/data.js'
import { CATEGORIES } from '@map/editions/themes.js'
import type { Status } from './status'
import { ESTIMATED_WAIT, WAIT_WEIGHT } from '../places/better'
import { fanCanEnter } from './access'

export { fanCanEnter }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const wordStart = (s: string, q: string) => s.split(/[\s·,()/-]+/).some((w) => w.startsWith(q))
/** The same name within this many metres is one place listed twice in the data (a poster and a stand). */
const SAME_SPOT_M = 40

/** Places whose name, brand, other names or category match the query, best first, at most `max`. */
export function searchPlaces(places: Place[], query: string, max = 8): Place[] {
  const q = norm(query.trim())
  if (!q) return []
  const hits: [number, Place][] = []
  for (const p of places) {
    if (!fanCanEnter(p)) continue
    const n = norm(p.name), b = p.brand ? norm(p.brand) : '', cat = norm(CATEGORIES[p.cat]?.label ?? '')
    // "Cup return · NIBIRU Central Stage" is a service named after the stage: its own name is the part
    // before " · ", so a search for the stage lists the stage first.
    const own = n.split(' · ')[0]
    const s = own.startsWith(q) ? 6 : wordStart(own, q) ? 5 : n.startsWith(q) ? 4 : wordStart(n, q) ? 3.5 : n.includes(q) ? 3
      : b.includes(q) ? 2.5 : (p.aka ?? []).some((a) => norm(a).includes(q)) ? 2 : cat.includes(q) ? 1 : 0
    if (s) hits.push([s, p])
  }
  hits.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name))
  const out: Place[] = []
  for (const [, p] of hits) {
    if (out.some((o) => o.name === p.name && Math.hypot(o.x - p.x, o.y - p.y) < SAME_SPOT_M)) continue
    out.push(p)
    if (out.length === max) break
  }
  return out
}

export interface Chip { id: string; label: string; cats: string[]; icon: string; /** Nearest whatever the crowd (first aid). */ anyStatus?: boolean }
/** What fans look for most. (No drinking-water points in the map data yet, so no Water chip.) */
export const CHIPS: Chip[] = [
  { id: 'toilets', label: 'Toilets', cats: ['toilet'], icon: 'toilet' },
  { id: 'food', label: 'Food', cats: ['food', 'coffee'], icon: 'food' },
  { id: 'bars', label: 'Bars', cats: ['bar'], icon: 'bar' },
  { id: 'aid', label: 'First aid', cats: ['medical'], icon: 'medical', anyStatus: true },
]

/**
 * The one to send a fan to: the quickest that is free or busy (walk + the same wait estimate as
 * "Better option"), never one they can't enter. Every one packed: the nearest. First aid: the nearest.
 */
export function nearestFor(chip: Chip, places: Place[], status: Record<string, Status>, walkMin: (p: Place) => number): Place | null {
  const all = places.filter((p) => chip.cats.includes(p.cat) && fanCanEnter(p))
  if (!all.length) return null
  const nearest = (ps: Place[], score: (p: Place) => number) => ps.reduce((a, b) => (score(b) < score(a) ? b : a))
  if (chip.anyStatus) return nearest(all, walkMin)
  const open = all.filter((p) => status[p.id] === 'free' || status[p.id] === 'busy')
  return open.length ? nearest(open, (p) => walkMin(p) + WAIT_WEIGHT * ESTIMATED_WAIT[status[p.id]]) : nearest(all, walkMin)
}

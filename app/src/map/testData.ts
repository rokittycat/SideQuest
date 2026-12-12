// Tests only: the built edition read from disk, shaped like map/web/core/data.js loadEdition().
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Edition } from '@map/core/data.js'

// Tests run from app/, so the map's built data is at ../map/data/built.
const built = (f: string) => JSON.parse(readFileSync(resolve(process.cwd(), '../map/data/built', `${f}.json`), 'utf8'))
const cache = new Map<string, Edition>()

export function loadEditionFromDisk(name: 'nibiru' | 'beach-please'): Edition {
  if (cache.has(name)) return cache.get(name)!
  const ed = built(name), context = built('context')
  const out = { ...ed, context }
  out.buildings = ed.buildings.filter((b: any) => !b.sketch)
  out.placeById = new Map(ed.places.map((p: any) => [p.id, p]))
  const vx = context.venue.map((p: number[]) => p[0]), vy = context.venue.map((p: number[]) => p[1])
  out.focus = [Math.min(...vx), Math.min(...vy), Math.max(...vx), Math.max(...vy)]
  cache.set(name, out)
  return out
}

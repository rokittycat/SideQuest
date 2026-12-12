// Loads a built edition (map/data/built/<name>.json from map/tools/build.py) plus the shared surroundings.
export const EDITIONS = ['nibiru', 'beach-please']

const cache = new Map()
async function getJson(file) {
  if (!cache.has(file)) {
    const url = new URL(`../../data/built/${file}.json`, import.meta.url)
    cache.set(file, fetch(url).then((r) => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json() }))
  }
  return cache.get(file)
}

export async function loadEdition(name) {
  if (!EDITIONS.includes(name)) throw new Error(`unknown edition ${name}`)
  const [ed, context] = await Promise.all([getJson(name), getJson('context')])
  const out = { ...ed, context }
  out.buildings = ed.buildings.filter((b) => !b.sketch)
  out.placeById = new Map(ed.places.map((p) => [p.id, p]))
  // Focus box: the venue itself, not the 1.6 km rail strip.
  const vx = context.venue.map((p) => p[0]), vy = context.venue.map((p) => p[1])
  out.focus = [Math.min(...vx), Math.min(...vy), Math.max(...vx), Math.max(...vy)]
  return out
}

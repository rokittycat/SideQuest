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
  // Focus box: where the stages, stands and paths are. Not the 1.6 km rail strip, the empty lots in the
  // south of the fence, or the camping field, which would shrink the site to a blob on a phone.
  const outside = new Set(ed.places.filter((p) => ['camping', 'parking', 'transport'].includes(p.cat)).map((p) => p.building))
  const pts = out.buildings.filter((b) => !outside.has(b.id)).flatMap((b) => b.poly)
  const vx = context.venue.map((p) => p[0]), vy = context.venue.map((p) => p[1])
  const pad = 12
  out.focus = [
    Math.max(Math.min(...vx), Math.min(...pts.map((p) => p[0])) - pad), Math.max(Math.min(...vy), Math.min(...pts.map((p) => p[1])) - pad),
    Math.min(Math.max(...vx), Math.max(...pts.map((p) => p[0])) + pad), Math.min(Math.max(...vy), Math.max(...pts.map((p) => p[1])) + pad),
  ]
  return out
}

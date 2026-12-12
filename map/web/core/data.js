// Loads a built edition file (map/data/built/<name>.json, produced by map/tools/build.py).
export const EDITIONS = ['nibiru', 'beach-please']

export async function loadEdition(name) {
  if (!EDITIONS.includes(name)) throw new Error(`unknown edition ${name}`)
  const url = new URL(`../../data/built/${name}.json`, import.meta.url)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const ed = await res.json()
  ed.placeById = new Map(ed.places.map((p) => [p.id, p]))
  return ed
}

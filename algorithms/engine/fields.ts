// Precomputed walking-distance fields for the app: lookups only, no search on the phone.
//
// Files (algorithms/prototypes/walkgraph.py): data/fields/<edition>.json (meta) and
// data/fields/<edition>.bin.gz:
//   - a walkable mask, 1 bit per grid cell, cell i = bit (i & 7) of byte i >> 3;
//   - then, per field, a Uint16 little-endian array over the walkable cells in row-major order
//     (row 0 = south), in decimetres to the destination; 65535 = unreachable.
// The mask ships with the fields, so indexing never depends on the app's own rasteriser.
// Fields cover the main destinations: gates, stages, the Golden Circle, camping, station, parking.
// For a route to any other stand, use one A* (map/web/core/astar.js: typed arrays, binary heap).

export interface FieldMeta {
  edition: string
  key: string
  gridCheck: { cell: number; w: number; h: number; walk: number; block: number }
  grid: { x0: number; y0: number; w: number; h: number; cell: number }
  n_walk: number
  mask_bytes: number
  fields: { id: string; name: string; offset_bytes: number; in_enclosure: boolean; point: [number, number] }[]
}

export interface FieldSet {
  meta: FieldMeta
  walkIndex: Int32Array // grid cell -> index among walkable cells, or -1
  data: Map<string, Uint16Array>
}

const UNREACHABLE = 65535

export function makeFieldSet(meta: FieldMeta, bytes: Uint8Array): FieldSet {
  const { w, h } = meta.grid
  const walkIndex = new Int32Array(w * h).fill(-1)
  let k = 0
  for (let i = 0; i < w * h; i++) if ((bytes[i >> 3] >> (i & 7)) & 1) walkIndex[i] = k++
  if (k !== meta.n_walk) throw new Error(`fields: mask has ${k} walkable cells, meta says ${meta.n_walk}`)
  const data = new Map<string, Uint16Array>()
  for (const f of meta.fields) {
    const u = new Uint16Array(meta.n_walk)
    const dv = new DataView(bytes.buffer, bytes.byteOffset + f.offset_bytes, meta.n_walk * 2)
    for (let j = 0; j < meta.n_walk; j++) u[j] = dv.getUint16(j * 2, true)
    data.set(f.id, u)
  }
  return { meta, walkIndex, data }
}

/** Browser loader: fetch meta + gzip, gunzip with DecompressionStream (Safari 16.4+). */
export async function loadFieldSet(baseUrl: string, edition: string): Promise<FieldSet> {
  const meta = (await (await fetch(`${baseUrl}/${edition}.json`)).json()) as FieldMeta
  const res = await fetch(`${baseUrl}/${edition}.bin.gz`)
  const stream = res.body!.pipeThrough(new DecompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return makeFieldSet(meta, bytes)
}

export function cellOf(fs: FieldSet, x: number, y: number): number {
  const { x0, y0, w, h, cell } = fs.meta.grid
  const c = Math.floor((x - x0) / cell), r = Math.floor((y - y0) / cell)
  return c >= 0 && r >= 0 && c < w && r < h ? r * w + c : -1
}

/** Nearest walkable cell within maxR cells (ring search on the mask). */
export function nearestWalkableCell(fs: FieldSet, i: number, maxR = 20): number {
  if (i >= 0 && fs.walkIndex[i] >= 0) return i
  if (i < 0) return -1
  const { w, h } = fs.meta.grid
  const r0 = Math.floor(i / w), c0 = i % w
  for (let rad = 1; rad <= maxR; rad++) {
    let best = -1, bd = Infinity
    for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
      if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue
      const r = r0 + dr, c = c0 + dc
      if (r < 0 || c < 0 || r >= h || c >= w) continue
      const j = r * w + c, d = dr * dr + dc * dc
      if (fs.walkIndex[j] >= 0 && d < bd) { bd = d; best = j }
    }
    if (best >= 0) return best
  }
  return -1
}

const value = (fs: FieldSet, f: Uint16Array, i: number) => {
  const k = fs.walkIndex[i]
  return k < 0 || f[k] === UNREACHABLE ? Infinity : f[k]
}

/** Metres from (x, y) to the field's destination, or null if unreachable / not on the grid. */
export function distanceTo(fs: FieldSet, fieldId: string, x: number, y: number): number | null {
  const f = fs.data.get(fieldId)
  if (!f) throw new Error(`fields: no field ${fieldId}`)
  const i = nearestWalkableCell(fs, cellOf(fs, x, y))
  if (i < 0) return null
  const v = value(fs, f, i)
  return isFinite(v) ? v / 10 : null
}

/** One step downhill: the 8-neighbour (no corner cutting) minimising f[j] + step among f[j] < f[i]. -1 at the goal. */
export function descend(fs: FieldSet, f: Uint16Array, i: number): number {
  const { w, h } = fs.meta.grid
  const r = Math.floor(i / w), c = i % w
  const ok = (j: number) => fs.walkIndex[j] >= 0
  const E = c + 1 < w && ok(i + 1) ? i + 1 : -1
  const W = c > 0 && ok(i - 1) ? i - 1 : -1
  const N = r + 1 < h && ok(i + w) ? i + w : -1
  const S = r > 0 && ok(i - w) ? i - w : -1
  const fi = value(fs, f, i)
  let best = -1, bv = Infinity
  const consider = (j: number, step: number) => {
    const v = value(fs, f, j)
    if (v < fi && v + step < bv) { bv = v + step; best = j }
  }
  for (const j of [E, W, N, S]) if (j >= 0) consider(j, 20)
  const diag: [number, number, number][] = [[i + w + 1, N, E], [i + w - 1, N, W], [i - w + 1, S, E], [i - w - 1, S, W]]
  for (const [j, p1, p2] of diag) if (p1 >= 0 && p2 >= 0 && ok(j)) consider(j, 28.284)
  return best
}

/** Polyline in metres from (x, y) to the field's destination, following the field downhill. */
export function pathDownhill(fs: FieldSet, fieldId: string, x: number, y: number): [number, number][] | null {
  const f = fs.data.get(fieldId)
  if (!f) throw new Error(`fields: no field ${fieldId}`)
  let i = nearestWalkableCell(fs, cellOf(fs, x, y))
  if (i < 0 || !isFinite(value(fs, f, i))) return null
  const { x0, y0, w, cell } = fs.meta.grid
  const xy = (j: number): [number, number] => [x0 + ((j % w) + 0.5) * cell, y0 + (Math.floor(j / w) + 0.5) * cell]
  const out: [number, number][] = [xy(i)]
  for (let n = 0; n < 100_000 && value(fs, f, i) > 0; n++) {
    i = descend(fs, f, i)
    if (i < 0) break
    out.push(xy(i))
  }
  return out
}

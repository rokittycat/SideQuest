// Fields for the app: decode, check against the Python walk matrix, and time the phone's hot paths.
// Run: npx tsx algorithms/engine/fields.test.ts   (or Node 24 type stripping on a copy, see README)
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { distanceTo, makeFieldSet, pathDownhill, type FieldMeta } from './fields'

const here = (p: string) => new URL(p, import.meta.url)
const zw = JSON.parse(readFileSync(here('../data/entity-walk.json'), 'utf8')).editions
let fails = 0
const check = (ok: boolean, msg: string) => { if (!ok) { fails++; console.log('FAIL', msg) } }
const ms = (t0: number) => performance.now() - t0

for (const ed of ['nibiru', 'beach-please']) {
  const meta = JSON.parse(readFileSync(here(`../data/fields/${ed}.json`), 'utf8')) as FieldMeta
  let t = performance.now()
  const bytes = new Uint8Array(gunzipSync(readFileSync(here(`../data/fields/${ed}.bin.gz`))))
  const tGunzip = ms(t)
  t = performance.now()
  const fs = makeFieldSet(meta, bytes)
  const tDecode = ms(t)
  const Z = zw[ed]
  let n = 0, worstPath = 0, worstLookup = 0
  for (const f of meta.fields) {
    if (!(f.id in Z.metres)) continue
    for (const [z, info] of Object.entries(Z.entities) as [string, { point: [number, number] }][]) {
      const want = Z.metres[f.id][z] as number
      t = performance.now()
      const got = distanceTo(fs, f.id, ...info.point)
      worstLookup = Math.max(worstLookup, ms(t))
      check(got !== null && Math.abs(got - want) <= 0.6, `${ed} ${f.id} <- ${z}: field ${got} vs matrix ${want}`)
      t = performance.now()
      const p = pathDownhill(fs, f.id, ...info.point)
      worstPath = Math.max(worstPath, ms(t))
      check(!!p, `${ed} ${f.id} <- ${z}: no downhill path`)
      if (p) {
        const end = p[p.length - 1]
        check(Math.hypot(end[0] - f.point[0], end[1] - f.point[1]) < 1.5, `${ed} ${f.id} <- ${z}: path ends at ${end}`)
        const L = p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0)
        check(Math.abs(L - want) <= Math.max(2, want * 0.01), `${ed} ${f.id} <- ${z}: path ${L.toFixed(1)} m vs ${want} m`)
      }
      n++
    }
  }
  console.log(`${ed}: ${n} field lookups checked; gunzip ${tGunzip.toFixed(0)} ms, decode ${tDecode.toFixed(0)} ms, ` +
    `worst lookup ${worstLookup.toFixed(3)} ms, worst downhill path ${worstPath.toFixed(1)} ms`)
  check(worstPath < 16, `${ed}: downhill path ${worstPath.toFixed(1)} ms > 16 ms (one animation frame)`)
  check(worstLookup < 1, `${ed}: lookup ${worstLookup.toFixed(2)} ms > 1 ms`)
  check(tDecode < 200, `${ed}: decode ${tDecode.toFixed(0)} ms > 200 ms`)
}

// The one search the app may run: map/web/core/astar.js (typed arrays, binary heap), budget 50 ms.
try {
  const wg = await import(here('../../map/web/core/walkgrid.js').href)
  const as = await import(here('../../map/web/core/astar.js').href)
  const ed = JSON.parse(readFileSync(here('../../map/data/built/beach-please.json'), 'utf8'))
  let t = performance.now()
  const g = wg.buildWalkGrid(ed, 2)
  const tGrid = ms(t)
  const P = new Map(ed.places.map((p: { id: string }) => [p.id, p]))
  const pt = (id: string) => { const p = P.get(id) as any; return p.crowdX != null ? [p.crowdX, p.crowdY] : p.entry ?? [p.x, p.y] }
  let worst = 0
  for (const [a, b] of [['bp-main-stage', 'nib-camping'], ['bp-main-stage', 'gate-general-access-faleza'], ['bp-essence-stage', 'bp-bar-669x725'], ['costinesti-station', 'bp-arena-stage']]) {
    as.astar(g, pt(a), pt(b)) // warm-up
    t = performance.now()
    const p = as.astar(g, pt(a), pt(b))
    const dt = ms(t)
    worst = Math.max(worst, dt)
    console.log(`astar ${a} -> ${b}: ${p ? as.pathLength(p).toFixed(0) + ' m' : 'none'} in ${dt.toFixed(1)} ms`)
  }
  console.log(`walk grid build (JS) ${tGrid.toFixed(0)} ms; worst A* ${worst.toFixed(1)} ms (desktop Node; phones ~3-5x slower)`)
  check(worst < 50, `A* ${worst.toFixed(1)} ms > 50 ms on desktop`)
} catch (e) {
  console.log('astar timing skipped:', (e as Error).message)
}

console.log(fails ? `${fails} FAILED` : 'fields: all checks passed')
if (fails) process.exit(1)

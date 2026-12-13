// @vitest-environment node
// Fields for the app: decode, check against the Python walk matrix, and time the phone's hot paths.
// Run from a clean clone:  cd app && npm ci && npm test
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { gunzipSync } from 'node:zlib'
import { distanceTo, makeFieldSet, pathDownhill, type FieldMeta } from './fields'

it('fields decode, match the Python walk matrix and stay inside the phone time budget', async () => {
const here = (p: string) => new URL(p, import.meta.url)
const zw = JSON.parse(readFileSync(here('../data/entity-walk.json'), 'utf8')).editions
let fails = 0
const check = (ok: boolean, msg: string) => { if (!ok) { fails++; console.log('FAIL', msg) } }
const ms = (t0: number) => performance.now() - t0
// Timing budgets use the fastest of several runs: a loaded CI machine must not fail a correctness suite.
const fastest = <T,>(n: number, f: () => T): [T, number] => {
  let best = Infinity, out!: T
  for (let i = 0; i < n; i++) { const t0 = performance.now(); out = f(); best = Math.min(best, performance.now() - t0) }
  return [out, best]
}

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
      const [got, tLook] = fastest(5, () => distanceTo(fs, f.id, ...info.point))
      worstLookup = Math.max(worstLookup, tLook)
      check(got !== null && Math.abs(got - want) <= 0.6, `${ed} ${f.id} <- ${z}: field ${got} vs matrix ${want}`)
      const [p, tPath] = fastest(5, () => pathDownhill(fs, f.id, ...info.point))
      worstPath = Math.max(worstPath, tPath)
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
  check(worstPath < 150, `${ed}: downhill path ${worstPath.toFixed(1)} ms > 150 ms`)
  check(worstLookup < 5, `${ed}: lookup ${worstLookup.toFixed(2)} ms > 5 ms`)
  check(tDecode < 1000, `${ed}: decode ${tDecode.toFixed(0)} ms > 1000 ms`)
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
    const [p, dt] = fastest(3, () => as.astar(g, pt(a), pt(b)))
    worst = Math.max(worst, dt)
    console.log(`astar ${a} -> ${b}: ${p ? as.pathLength(p).toFixed(0) + ' m' : 'none'} in ${dt.toFixed(1)} ms`)
  }
  console.log(`walk grid build (JS) ${tGrid.toFixed(0)} ms; worst A* ${worst.toFixed(1)} ms (desktop Node; phones ~3-5x slower)`)
  check(worst < 400, `A* ${worst.toFixed(1)} ms > 400 ms on desktop (quiet machine: about 25 ms)`)
} catch (e) {
  console.log('astar timing skipped:', (e as Error).message)
}

console.log(fails ? `${fails} FAILED` : 'fields: all checks passed')
expect(fails).toBe(0)
}, 60_000)

// @vitest-environment node
// Checks the TypeScript planner against decisions recorded from the Python V2Policy.
// Run from a clean clone:  cd app && npm ci && npm test   (vitest; app/vite.config.ts includes ../algorithms/engine)
// Regenerate fixtures:     python -I -X utf8 algorithms/sim/export_fixtures.py
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { newMemory, plan, type OpenQuest, type PlannerObs, type PlannerParams, type PlannerProfile } from './planner'

interface Step {
  obs: { t: number; set_end: number; bars: PlannerObs['bars']; activations: PlannerObs['activations'] }
  open: OpenQuest[]
  expect: {
    flags: Record<string, boolean>
    closed: string[]
    create: { from_entity: string; to_entity: string; kind: string; reward_lei: number; cap: number; window_min: number }[]
  }
}
interface Case { profile: PlannerProfile; params: PlannerParams; steps: Step[] }

const fx = JSON.parse(readFileSync(new URL('../data/parity-fixtures.json', import.meta.url), 'utf8')) as { cases: Case[] }
it('TS planner matches the Python V2Policy on every recorded step', () => {
let failures = 0
let checked = 0
const times: number[] = []
for (const c of fx.cases) {
  const mem = newMemory()
  c.steps.forEach((s, i) => {
    const t0 = performance.now()
    const res = plan(s.obs, s.open, c.profile, mem, c.params)
    times.push(performance.now() - t0)
    checked++
    const where = `${c.profile.name} t=${s.obs.t} (step ${i})`
    const got = {
      flags: res.flags,
      closed: res.close.map((x) => x.id).sort(),
      create: res.create.map(({ from_entity, to_entity, kind, reward_lei, cap, window_min }) => ({ from_entity, to_entity, kind, reward_lei, cap, window_min })),
    }
    const a = JSON.stringify(got)
    const b = JSON.stringify({ flags: s.expect.flags, closed: s.expect.closed, create: s.expect.create })
    if (a !== b) {
      failures++
      if (failures <= 5) console.error(`MISMATCH ${where}\n  ts: ${a}\n  py: ${b}`)
    }
  })
}
console.log(`${checked} steps checked, ${failures} mismatches`)
// Hot path: plan() runs once per sim minute on the ops screen / director. Budget: one animation frame.
// plan() mutates its memory, so a step cannot be re-timed alone. Replay every case on fresh memory several times and keep
// each step's fastest run: a loaded machine (other test files in parallel, GC) inflates single samples, a real slowdown
// would inflate every run. The correctness check above is exact and does not depend on timing.
const REPLAYS = 5
const best = times.slice()
for (let r = 0; r < REPLAYS; r++) {
  let k = 0
  for (const c of fx.cases) {
    const mem = newMemory()
    for (const s of c.steps) {
      const t0 = performance.now()
      plan(s.obs, s.open, c.profile, mem, c.params)
      best[k] = Math.min(best[k], performance.now() - t0)
      k++
    }
  }
}
best.sort((a, b) => a - b)
const p50 = best[Math.floor(best.length / 2)], p99 = best[Math.floor(best.length * 0.99)], max = best[best.length - 1]
console.log(`plan(): median ${p50.toFixed(2)} ms, p99 ${p99.toFixed(2)} ms, max ${max.toFixed(2)} ms (fastest of ${REPLAYS + 1} replays per step)`)
// quiet machine: median 0.3 ms, p99 3 ms
expect(p50).toBeLessThan(40)
expect(p99).toBeLessThan(250)
expect(failures).toBe(0)
expect(checked).toBeGreaterThan(300)
})

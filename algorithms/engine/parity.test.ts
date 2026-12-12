// Checks the TypeScript planner against decisions recorded from the Python V2Policy.
// Run from the repo root:  npx tsx algorithms/engine/parity.test.ts
// Regenerate fixtures:     python -I -X utf8 algorithms/sim/export_fixtures.py
import { readFileSync } from 'node:fs'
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
let failures = 0
let checked = 0
for (const c of fx.cases) {
  const mem = newMemory()
  c.steps.forEach((s, i) => {
    const res = plan(s.obs, s.open, c.profile, mem, c.params)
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
if (failures) process.exit(1)

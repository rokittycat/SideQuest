// One sim-host step for whichever engine the night runs (see ./scenarios.ts). Shared by the
// in-browser mock (src/mock/simulation.ts) and the Supabase sim host (src/backend/supabase.ts).
import type { LiveState } from '../lib/types'
import { advance, propose, type CarryRef, type Proposal, type QuestClose } from './engine'
import { engineOf, scenarioOf } from './scenarios'
import { createV2State, stepV2, type V2State } from './v2/adapter'

export interface HostRuntime {
  carry: CarryRef // v1: simulated agents not yet booked
  v2: V2State | null
  key: string // night the v2 state belongs to: scenario + reset epoch
}

export const createRuntime = (): HostRuntime => ({ carry: { v: 0 }, v2: null, key: '' })

export function hostStep(
  rt: HostRuntime, d: LiveState, dtSimMin: number, now: number,
): { proposals: Proposal[]; alerts: string[]; close: QuestClose[] } {
  if (engineOf(d) === 'v1') {
    advance(d, dtSimMin, rt.carry)
    return { ...propose(d, now), close: [] }
  }
  const sc = scenarioOf(d)
  const key = `${sc.key}:${d.sim.epoch ?? 0}`
  if (!rt.v2 || rt.key !== key) {
    rt.v2 = createV2State(sc, d)
    rt.key = key
  }
  return stepV2(rt.v2, d, dtSimMin)
}

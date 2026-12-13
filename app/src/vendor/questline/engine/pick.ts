// Which quest picker the sim host runs: the tuned planner (v2) by default; ?engine=v1 runs the old rules for comparison.
// Read once when the page loads.
import type { LiveState } from '../lib/types'
import { propose } from './engine'
import { createV2State, proposeV2 } from './v2/adapter'

const asked = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('engine')
export const ENGINE: 'v1' | 'v2' = asked === 'v1' ? 'v1' : 'v2'

export type Decide = (d: LiveState, now: number) => ReturnType<typeof proposeV2>

export function createDecider(engine: 'v1' | 'v2'): Decide {
  const v2 = createV2State()
  return (d, now) => (engine === 'v1' ? { ...propose(d, now), close: [] } : proposeV2(d, v2))
}

export const decide: Decide = createDecider(ENGINE)

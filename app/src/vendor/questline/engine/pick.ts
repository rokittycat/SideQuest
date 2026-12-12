// Which quest picker the sim host runs: ?engine=v2 (planner), otherwise v1 (old rules).
// Read once when the page loads.
import type { LiveState } from '../lib/types'
import { propose } from './engine'
import { createV2State, proposeV2 } from './v2/adapter'

const asked = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('engine')
export const ENGINE: 'v1' | 'v2' = asked === 'v2' ? 'v2' : 'v1'

export type Decide = (d: LiveState, now: number) => ReturnType<typeof proposeV2>

export function createDecider(engine: 'v1' | 'v2'): Decide {
  const v2 = createV2State()
  return (d, now) => (engine === 'v1' ? { ...propose(d, now), close: [] } : proposeV2(d, v2))
}

export const decide: Decide = createDecider(ENGINE)

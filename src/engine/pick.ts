// Which quest picker the sim host runs: ?engine=v1 (old rules) or ?engine=v2 (planner, default).
// Remembered for this tab, so it survives moving between screens.
import type { LiveState } from '../lib/types'
import { propose } from './engine'
import { createV2State, proposeV2 } from './v2/adapter'

function chosen(): 'v1' | 'v2' {
  if (typeof window === 'undefined') return 'v2'
  const asked = new URLSearchParams(window.location.search).get('engine')
  if (asked === 'v1' || asked === 'v2') sessionStorage.setItem('engine', asked)
  return sessionStorage.getItem('engine') === 'v1' ? 'v1' : 'v2'
}

export const ENGINE = chosen()
const v2 = createV2State()

export function decide(d: LiveState, now: number): ReturnType<typeof proposeV2> {
  return ENGINE === 'v1' ? { ...propose(d, now), close: [] } : proposeV2(d, v2)
}

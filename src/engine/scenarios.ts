// The two demo nights /ops can run, and which engine runs them.
//   v1: the scripted NIBIRU night with the current rule (src/engine/engine.ts). NIBIRU only.
//   v2: the crowd model (v2/world.ts) driven by the set end, with the QUESTLINE v2 planner.
import type { EngineKey, LiveState, ScenarioKey } from '../lib/types'
import { SCENARIO } from '../lib/zones'
import { BEACH_PLEASE, NIBIRU, type EventProfile } from './v2/profiles'

export interface DemoScenario {
  key: ScenarioKey
  name: string // ops header and mode picker
  venue: string // LED header
  headline: string // the set whose end drives the night
  set_end_clock: number // sim clock (minutes since 00:00 of the festival day)
  start_clock: number
  agents: number // crowd size label on /ops
  stage_fill: Record<string, number> // fill of a stage zone before the set ends (others ~45%)
  profile: EventProfile
  engines: EngineKey[]
}

export const SCENARIOS: Record<ScenarioKey, DemoScenario> = {
  nibiru: {
    key: 'nibiru',
    name: 'NIBIRU night',
    venue: 'NIBIRU · Costinești',
    headline: `${SCENARIO.headliner_event.title} (ends ${SCENARIO.headliner_event.end.slice(11, 16)})`,
    set_end_clock: SCENARIO.headliner_end_clock,
    start_clock: SCENARIO.start_clock,
    agents: 5000,
    stage_fill: { [SCENARIO.headliner_zone]: 0.92 },
    profile: NIBIRU,
    engines: ['v2', 'v1'],
  },
  // Sat 11 Jul 2026: Future plays the Main Stage 01:20-02:20 (algorithms/10-parameters.md). The
  // Main Stage is not an app zone; the walk matrix has its crowd anchor on the SW lawn.
  'beach-please': {
    key: 'beach-please',
    name: 'Beach, Please! 2026',
    venue: 'Beach, Please! · Costinești',
    headline: 'Future @ Main Stage, Sat 11 Jul (ends 02:20)',
    set_end_clock: 1440 + 140,
    start_clock: 1440 + 133,
    agents: 155_000,
    stage_fill: { 'nibiru-arena': 0.67 },
    profile: BEACH_PLEASE,
    engines: ['v2'],
  },
}

export const DEFAULT_SCENARIO: ScenarioKey = 'nibiru'
export const DEFAULT_ENGINE: EngineKey = 'v2'

export const scenarioOf = (d: Pick<LiveState, 'sim'>): DemoScenario => SCENARIOS[d.sim.scenario ?? DEFAULT_SCENARIO]

/** The engine that actually runs: v1 only exists for scenarios that list it. */
export function engineOf(d: Pick<LiveState, 'sim'>): EngineKey {
  const e = d.sim.engine ?? DEFAULT_ENGINE
  return scenarioOf(d).engines.includes(e) ? e : 'v2'
}

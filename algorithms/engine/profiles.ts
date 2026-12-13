// Event profiles for the planner. Same numbers as algorithms/sim/profiles.py (the planner's
// nominal beliefs; the simulator draws the "truth" around them). Sources: algorithms/10-parameters.md
import type { PlannerProfile } from './planner'

// Entities are place ids in map/data/built/<edition>.json (walk times: ../data/entity-walk.json, per edition).
const NIBIRU_BARS = ['ursus-beer-station', 'ursus-remix', 'ursus-cooler', 'beer-garden'] // the app's 4 bar entities
// Beach, Please! poster bars: 4 nearest the Main Stage crowd + 2 nearest the Arena (walkgraph.py bp_bars)
const BP_BARS = ['bp-bar-669x725', 'bp-bar-678x700', 'bp-bar-896x683', 'bp-bar-889x820', 'bp-bar-859x940', 'bp-bar-889x881']
const ACTIVATIONS = ['aryo-gaming', 'hype-play', 'energy-games-roller-rink', 'ferris-wheel'] // NIBIRU
// Beach, Please! (map 87a05b8 removed the NIBIRU tenants there): Funfair = pista-cu-masinute, Space Theatre. The Ferris wheel (400), Zipline and courts are too small to be a destination: places of 150-400 people filled past 80% in the sim, up to 63 min of breach on a night
const BP_ACTIVATIONS = ['hype-play', 'pista-cu-masinute', 'space-theater']

export interface EventProfile extends PlannerProfile {
  label: string
  bar_capacity: Record<string, number> // density guard denominator per bar entity
  service_rate: Record<string, number> // people/min; falls back to the entity's service_rate
}

export const NIBIRU: EventProfile = {
  name: 'nibiru',
  label: 'NIBIRU night: Smiley @ Center Stage ends 23:45',
  bars: NIBIRU_BARS,
  activations: ACTIVATIONS,
  stages: [{ entity: 'center-stage', crowd: 3000, leave_share: 0.65 }],
  drink_share: 0.3,
  modelled_bar_share: 1,
  activation_capacity: { 'aryo-gaming': 600, 'hype-play': 500, 'energy-games-roller-rink': 300, 'ferris-wheel': 200 },
  bar_capacity: { 'ursus-beer-station': 250, 'ursus-remix': 200, 'ursus-cooler': 200, 'beer-garden': 400 },
  service_rate: {},
}

// Worst case: Sat 11 Jul 2026 (155k on site, the record day). Main Stage changes over Future -> Che
// at 02:50 (map ops schedule; start times only). Arena (03:00) and Essence (04:00) change over later:
// not simultaneous, not modelled. Same numbers as algorithms/sim/profiles.py.
export const BEACH_PLEASE: EventProfile = {
  name: 'beach-please',
  label: 'Beach, Please! Sat 11 Jul 2026: Main Stage changeover Future -> Che at 02:50',
  bars: BP_BARS,
  activations: BP_ACTIVATIONS,
  // ASSUMPTION: crowd = mapped area x assumed density (lawn 15,436 m2 x 3 + overflow 12,184 m2 x 2 +
  // Golden Circle 3,609 m2 x 3 p/m2). No 2026 capacity is published; the 100k figure is 2025 design.
  stages: [{ entity: 'bp-main-stage', crowd: 81_500, leave_share: 0.35 }],
  drink_share: 0.15,
  modelled_bar_share: 0.56, // logit on walk over all 19 poster bars (beta 0.3)
  activation_capacity: { 'hype-play': 2500, 'pista-cu-masinute': 1500, 'space-theater': 1200 }, // [EST]
  bar_capacity: Object.fromEntries(BP_BARS.map((b) => [b, 600])),
  service_rate: Object.fromEntries(BP_BARS.map((b) => [b, 14 * 1.45])), // 14 POS x 1.45/min
}

export const PROFILES: Record<string, EventProfile> = { nibiru: NIBIRU, 'beach-please': BEACH_PLEASE }

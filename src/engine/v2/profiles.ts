// Event profiles for the planner and the demo crowd model (./world.ts). Same numbers as
// algorithms/sim/profiles.py (the planner's nominal beliefs; the simulator draws the "truth"
// around them). Sources: algorithms/10-parameters.md
import type { PlannerProfile } from './planner'

const BARS = ['ursus-beer-station', 'ursus-remix', 'ursus-cooler', 'beer-garden']
const ACTIVATIONS = ['aryo-gaming', 'hype-play', 'energy-games-roller-rink', 'ferris-wheel']

export interface EventProfile extends PlannerProfile {
  label: string
  bar_capacity: Record<string, number> // density guard denominator per bar zone
  service_rate: Record<string, number> // people/min; falls back to the zone's service_rate
  base_utilisation: number // bars' load before the surge (crowd model)
  activation_base_fill: Record<string, number> // activations' fill before any quest (crowd model)
  reach: number // share of queue joiners who tap the queue-entrance reader (crowd model)
}

export const NIBIRU: EventProfile = {
  name: 'nibiru',
  label: 'NIBIRU night: Smiley @ Center Stage ends 23:45',
  bars: BARS,
  activations: ACTIVATIONS,
  stages: [{ zone: 'center-stage', crowd: 3000, leave_share: 0.65 }],
  drink_share: 0.3,
  modelled_bar_share: 1,
  activation_capacity: { 'aryo-gaming': 600, 'hype-play': 500, 'energy-games-roller-rink': 300, 'ferris-wheel': 200 },
  bar_capacity: { 'ursus-beer-station': 250, 'ursus-remix': 200, 'ursus-cooler': 200, 'beer-garden': 400 },
  service_rate: {},
  base_utilisation: 0.75,
  activation_base_fill: { 'aryo-gaming': 0.22, 'hype-play': 0.45, 'energy-games-roller-rink': 0.45, 'ferris-wheel': 0.45 },
  reach: 0.5,
}

// Worst case: 155k on site (Sat 11 Jul 2026), ~100k in front of the Main Stage when Future ends.
// 'main-stage' is not an app zone; the walk matrix has it (SW lawn crowd anchor, map x -179 z -15; see 2026 beach-please-layout.json).
export const BEACH_PLEASE: EventProfile = {
  name: 'beach-please',
  label: 'Beach, Please! Sat 11 Jul 2026: Future ends on the Main Stage',
  bars: BARS,
  activations: ACTIVATIONS,
  stages: [
    { zone: 'main-stage', crowd: 100_000, leave_share: 0.35 },
    { zone: 'nibiru-arena', crowd: 20_000, leave_share: 0.25 },
  ],
  drink_share: 0.15,
  modelled_bar_share: 4 / 15,
  activation_capacity: { 'aryo-gaming': 1500, 'hype-play': 2500, 'energy-games-roller-rink': 800, 'ferris-wheel': 400 },
  bar_capacity: { 'ursus-beer-station': 600, 'ursus-remix': 600, 'ursus-cooler': 600, 'beer-garden': 600 },
  service_rate: Object.fromEntries(BARS.map((b) => [b, 14 * 1.45])), // 14 POS x 1.45/min
  base_utilisation: 0.78,
  activation_base_fill: { 'aryo-gaming': 0.35, 'hype-play': 0.55, 'energy-games-roller-rink': 0.5, 'ferris-wheel': 0.6 },
  reach: 0.5,
}

export const PROFILES: Record<string, EventProfile> = { nibiru: NIBIRU, 'beach-please': BEACH_PLEASE }

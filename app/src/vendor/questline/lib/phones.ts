// Phone telemetry on the ops map. Shared positions (location_share, latitude/longitude) are placed with the
// site projection; the simulated phones are some of the simulated people the heatmap already draws, so the
// phone dots and the heat always agree and cost nothing to store.
import data from '../data/entities.json'
import type { Entity, LiveState } from './types'

// Same projection as scripts/generate-data.mjs (and scripts/build-map.py)
const { lat0, lng0 } = data.projection
const KX = 111320 * Math.cos((lat0 * Math.PI) / 180)
const KY = 110540

/** Map metres (east / south of the site centre) for a latitude and longitude. */
export const toMapPoint = (lat: number, lon: number) => ({ x: (lon - lng0) * KX, y: -(lat - lat0) * KY })

/** Simulated people drawn around a place when it is full. */
export const SIM_DOTS_PER_ENTITY = 16
/** One simulated person in this many shares their phone's location. */
export const SIM_PHONE_EVERY = 3
/** At most this many simulated phones on the map, so a full site stays readable and cheap to draw. */
export const SIM_PHONES_MAX = 150

const RING = 14 // just outside the place's marker (radius 11)

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

export interface SimDot {
  entity_id: string
  x: number
  y: number
  i: number
}

/** The heatmap's simulated people: round(fill × 16) per place, at fixed seeded spots around it. */
export function simDots(entities: Entity[], state: Pick<LiveState, 'entities'>): SimDot[] {
  return entities.flatMap((z, zi) => {
    const n = Math.round((state.entities[z.id]?.fill ?? 0) * SIM_DOTS_PER_ENTITY)
    return Array.from({ length: n }, (_, i) => {
      const ang = rand(zi * 100 + i) * Math.PI * 2
      const rad = RING + rand(zi * 100 + i + 50) * 16
      return { entity_id: z.id, x: z.x + Math.cos(ang) * rad, y: z.y + Math.sin(ang) * rad, i }
    })
  })
}

/** The simulated people who share their phone's location: every third, capped. */
export const simPhones = (entities: Entity[], state: Pick<LiveState, 'entities'>) =>
  simDots(entities, state).filter((d) => d.i % SIM_PHONE_EVERY === 0).slice(0, SIM_PHONES_MAX)

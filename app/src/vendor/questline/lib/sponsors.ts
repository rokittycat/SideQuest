// Who sponsors each place, the category they buy exclusivity in, and whether they sell alcohol (docs/targeting.md).
// Set by hand from the NIBIRU brand descriptions (demo-data/entities.json); places with no brand (stages, the
// Ferris wheel) have no entry. supabase/migrations/0025_targeting.sql seeds the same table. Keyed by entity id,
// with type-only imports, so Node tests and the LED page can load it.
import type { Quest } from './types'

export type Category =
  | 'beer' | 'spirits' | 'food' | 'coffee' | 'groceries' | 'fashion' | 'toys' | 'rides' | 'gaming' | 'play'
  | 'skating' | 'padel' | 'gadgets' | 'tattoo' | 'wellness' | 'banking' | 'music'

export interface Sponsor {
  brand: string
  category: Category
  alcohol: boolean
}

const s = (brand: string, category: Category, alcohol = false): Sponsor => ({ brand, category, alcohol })

export const SPONSORS: Record<string, Sponsor> = {
  '31cc3063-2191-4b79-a297-1d706b2e13df': s('Ursus', 'beer', true), // ursus-beer-station
  '80b9474f-8671-4e66-beef-e764a4b2697d': s('Ursus', 'beer', true), // ursus-remix
  '23905154-dbd8-4772-9d84-118789ee5a27': s('Ursus', 'beer', true), // ursus-cooler
  // The data does not say whose beer the Beer Garden pours: treated as a competitor of Ursus until the organiser says.
  '1612e1d1-d3cc-48dc-904a-6431f50e100f': s('Beer Garden', 'beer', true), // beer-garden
  'f4ba2778-e492-4104-a829-ae70fe99815b': s('Altos', 'spirits', true), // nuba-2, Altos Bar
  '22dd1d5b-a9d1-4863-925a-a94d0a3254db': s('Aryo', 'gaming'), // aryo-gaming
  'e2907948-f0d3-4862-b50b-74b8adadeb8d': s('Hype Play', 'play'), // hype-play
  '1655cafe-5546-4d8a-82f3-913435526ba8': s('Energy Games', 'skating'), // energy-games-roller-rink
  'bfe4c5b4-5595-4bee-8da5-bfca4757e07a': s('Treevi/Bao House', 'food'), // treevi-bao-house
  '49c06115-b754-4d60-8fc8-4c2a85a4ad10': s('Burgr Factory', 'food'), // burgr-factory
  '10b08938-ef6c-4178-9735-a1c61f2ae49a': s('Cartofisserie', 'food'), // cartofisserie-2
  '3590f509-dcaa-40d8-9415-d08146b9c671': s('LIDL', 'groceries'), // lidl-2
  '2b70fd3d-7417-4542-8d3c-a569ff383ee8': s('Girl Code', 'fashion'), // girl-code
  '6681e89c-88fb-4d9b-9c66-aba1aa5e27ff': s('Noriel', 'toys'), // noriel
  '19c18307-245e-4336-96e0-fa69cc07e08f': s('Enterprise', 'rides'), // enterprise
  '8ccb39c6-37f2-4b76-a2ec-1129078c405a': s('Scena', 'music'), // scena-2
  'b6ac651a-3331-4998-8eeb-4621e0c867f8': s('Hama', 'gadgets'), // hama, Stay Fit
  '895883a3-3c1b-4f17-9b85-5bb24e8fe70e': s('Padel Court', 'padel'), // padel-court-2
  '3aca2a8f-8192-4af1-92c5-b7554c903035': s('Soundwaves Tattoo', 'tattoo'), // sound-waves
  '9ffbfa0c-0547-4e51-ba5f-54a39cc49fc4': s('KAF', 'coffee'), // kaf
  '0418abd0-8cdd-4245-91da-d000399a8109': s('Buzz Over', 'wellness'), // buzz-over
  '15169f96-5a87-4697-8dac-4b4b55004e35': s('BT', 'banking'), // bt
}

export const sponsorOf = (entity_id: string): Sponsor | null => SPONSORS[entity_id] ?? null

/** True when sending people from one place to the other would take them from a sponsor to its competitor. */
export function competes(from_entity: string, to_entity: string): boolean {
  const a = sponsorOf(from_entity)
  const b = sponsorOf(to_entity)
  return !!a && !!b && a.category === b.category && a.brand !== b.brand
}

/** A place that sells alcohol: a quest there is 18+ only and never on the LED wall. */
export const alcoholAt = (entity_id: string) => !!sponsorOf(entity_id)?.alcohol

/** A quest that promotes alcohol: its destination sells it, or the partner marked its item as alcohol. */
export const isAlcoholQuest = (q: Pick<Quest, 'to_entity' | 'partner'>) => alcoholAt(q.to_entity) || !!q.partner?.alcohol

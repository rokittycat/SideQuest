// Stands in for the vendored lib/api.ts inside vendored code (vite.config.ts, questlineSeam). That file picks
// Supabase whenever the build has it configured; the fan app picks Live or Local at run time (live/mode.ts), and
// in Local mode the demo fans of the in-browser night must not tap the live project (verifier P1-5).
// Add a name here when vendored code imports one more from lib/api: the build fails until then.
import type { Backend } from '@vendor/backend/types'
import { backend } from './mode'

export const tap: Backend['tap'] = (event) => backend.tap(event)
export const questAccept: Backend['questAccept'] = (offer_id, band_id) => backend.questAccept(offer_id, band_id)

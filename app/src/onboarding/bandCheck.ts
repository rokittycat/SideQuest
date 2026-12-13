// /demo/ Reset wipes the store, profiles included, but this phone still says "Linked".
// A linked band with no profile gets no offers, so the app forgets the link and starts the first run again.
import type { PartnerBackend } from '@vendor/backend/partnerTypes'
import { DONE_KEY, outcome } from './store'

export const BAND_KEY = 'questline:band' // the vendored band id (src/lib/band.ts)
export const FLOW_KEY = 'sq:flow:v2' // questFlow.ts
const NOTE_KEY = 'sq:reset-note' // sessionStorage: survives the reload, not a new visit
export const RESET_NOTE = 'The demo was reset.'

/**
 * True when it cleared the link: the band was linked and the store no longer has its profile.
 * A failed read (offline, network) changes nothing.
 */
export async function forgetIfReset(backend: Pick<PartnerBackend, 'getMine'>, band: string): Promise<boolean> {
  if (outcome() !== 'linked') return false
  let profile
  try { ({ profile } = await backend.getMine(band)) } catch { return false }
  if (profile || outcome() !== 'linked') return false
  for (const k of [BAND_KEY, DONE_KEY, FLOW_KEY]) localStorage.removeItem(k)
  sessionStorage.setItem(NOTE_KEY, '1')
  return true
}

/** The one-line note on the first-run sheet after a reset, until the sheet closes. */
export const resetNote = (): string | null => (sessionStorage.getItem(NOTE_KEY) === '1' ? RESET_NOTE : null)
export const clearResetNote = () => sessionStorage.removeItem(NOTE_KEY)

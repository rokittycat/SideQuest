// First run: link your wristband, then try your first mission.
// The sheet opens once by itself. After the fan links or skips, it never opens by itself again;
// the profile button in the top bar opens it on request.
import { useSyncExternalStore } from 'react'
import type { PartnerBackend } from '@vendor/backend/partnerTypes'
import type { AgeBand, Interest, Language, Profile } from '@vendor/lib/partnerRules'

export const DONE_KEY = 'sq:onboarding'
export type Outcome = 'linked' | 'skipped'

export function outcome(): Outcome | null {
  const v = localStorage.getItem(DONE_KEY)
  return v === 'linked' || v === 'skipped' ? v : null
}

/** Remember that the first run is over. Skipping after linking keeps 'linked'. */
export function finish(o: Outcome) {
  if (o === 'skipped' && outcome() === 'linked') return
  localStorage.setItem(DONE_KEY, o)
}

/**
 * Opens by itself only on a first visit. ?onboarding=1 forces it (rehearsal, screenshots);
 * ?onboarding=0 or a ?select= deep link keeps it shut so other screens can be shown directly.
 */
export function shouldAutoOpen(search = location.search): boolean {
  const q = new URLSearchParams(search)
  if (q.get('onboarding') === '1') return true
  if (q.get('onboarding') === '0' || q.has('select')) return false
  return outcome() === null
}

// Open/closed, shared by the profile button and the sheet.
let open = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
export function setOnboardingOpen(v: boolean) {
  if (open === v) return
  open = v
  emit()
}
export function useOnboardingOpen(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => open)
}

export interface Choices {
  age_band: AgeBand
  interests: Interest[]
  language: Language
  partner_offers: boolean
  /** Share the phone's approximate position while the app is open. Off unless the fan turns it on. */
  location: boolean
}

/**
 * Saves the profile through the vendored call, unchanged. Linking means quests may be
 * personalised; location sharing and partner offers are the fan's own choices, both off
 * until they turn them on. The backend turns off whatever the age band does not allow.
 */
export async function linkProfile(backend: Pick<PartnerBackend, 'saveProfile'>, band: string, c: Choices): Promise<Profile> {
  const profile = await backend.saveProfile(band, {
    age_band: c.age_band,
    interests: c.interests,
    language: c.language,
    switches: { personalised_quests: true, location: c.location, partner_offers: c.partner_offers },
  })
  finish('linked')
  return profile
}

/** The short code printed on the band, from the band id. */
export const bandCode = (band: string) => 'NB-' + band.replace(/-/g, '').slice(-4).toUpperCase()

export const defaultLanguage = (): Language => (navigator.language?.toLowerCase().startsWith('ro') ? 'ro' : 'en')

/** What the location switch says, at link time and in the Wristband tab. */
export const LOCATION_HELP =
  'Your approximate position, only while the app is open, so the festival can spot queues early and offer you quests nearby. ' +
  'Ops sees a dot on the map, not who you are. Only the latest position is kept, and turning this off deletes it.'
export const LOCATION_MINOR = 'Not available under 16.'

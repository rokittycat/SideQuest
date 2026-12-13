// Consented phones per place for /ops (Targeting's phoneCounts: positions from the last 2 minutes, counted
// at the nearest place within 40 m). Counts only, no band ids.
import { partner, usePolled } from '../lib/partnerApi'

export function usePhoneCounts(): Record<string, number> | undefined {
  const [counts] = usePolled(() => partner.phoneCounts(), 3000)
  return counts
}

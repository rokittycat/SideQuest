// The /ops impact card is titled from the crowd quests themselves, not the scenario's bar: a quest from
// Ursus Remix must not read "Impact · Ursus Beer Station queue". Type-only imports, so Node can test it.
import type { Quest } from './types'

/** Where the night's live crowd quests sent people from, most recent first, without repeats. */
export function impactSources(quests: Quest[]): string[] {
  const live = quests
    .filter((q) => !q.campaign_id && (q.status === 'approved' || q.accepts > 0 || q.completed > 0))
    .sort((a, b) => b.created_at - a.created_at)
  return [...new Set(live.map((q) => q.from_entity))]
}

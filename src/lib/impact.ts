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

/**
 * People moved by crowd quests only (partner campaigns are always on and are not the crowd story).
 * A crowd quest's `completed` counts everyone who arrived: fans with the app (completed offers) and the
 * simulated crowd the engine models following it. `live` is false before any crowd quest went out.
 */
export function impactCounts(quests: Quest[], offers: { quest_id: string; state: string }[]) {
  const crowd = quests.filter((q) => !q.campaign_id && (q.status === 'approved' || q.accepts > 0 || q.completed > 0))
  const ids = new Set(crowd.map((q) => q.quest_id))
  const withApp = offers.filter((o) => o.state === 'completed' && ids.has(o.quest_id)).length
  const moved = Math.max(withApp, crowd.reduce((n, q) => n + q.completed, 0))
  return { live: crowd.length > 0, moved, withApp, simulated: moved - withApp }
}

/** "1 person moved", "0 people moved", "21 people moved": the card's label for a count. */
export const movedLabel = (n: number) => (n === 1 ? 'Person moved' : 'People moved')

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

/** What a crowd-quest partner sees on /partner: the crowd quests to their place and what they did. */
export interface FunderResults {
  quests: number // crowd quests to the place that went out tonight
  moved: number // people who arrived (fans with the app and the simulated crowd), counted as on the /ops impact card
  withApp: number
  rewards: number // the partner's item, given on arrival, on quests that carried it
  cost_lei: number // rewards × the planner's value of the item (the partner's cost; fans never see lei)
  rows: { quest_id: string; from_entity: string; status: Quest['status']; moved: number; rewards: number; cost_lei: number; item: string | null }[]
}

/** The partner's results, from the same quests and offers the /ops impact card counts (impactCounts). */
export function funderResults(entity_id: string, quests: Quest[], offers: { quest_id: string; state: string }[]): FunderResults {
  const rows = quests
    .filter((q) => !q.campaign_id && q.to_entity === entity_id && (q.status === 'approved' || q.accepts > 0 || q.completed > 0))
    .sort((a, b) => b.created_at - a.created_at)
    .map((q) => {
      const withApp = offers.filter((o) => o.state === 'completed' && o.quest_id === q.quest_id).length
      const moved = Math.max(withApp, q.completed)
      const item = q.partner && q.partner.reward !== 'none' ? (q.partner.item?.en ?? q.partner.reward) : null
      const rewards = item ? moved : 0
      return { quest_id: q.quest_id, from_entity: q.from_entity, status: q.status, moved, withApp, rewards, cost_lei: rewards * (q.reward_lei ?? 0), item }
    })
  const sum = (k: 'moved' | 'withApp' | 'rewards' | 'cost_lei') => rows.reduce((n, r) => n + r[k], 0)
  return { quests: rows.length, moved: sum('moved'), withApp: sum('withApp'), rewards: sum('rewards'), cost_lei: sum('cost_lei'), rows: rows.map(({ withApp: _, ...r }) => r) }
}

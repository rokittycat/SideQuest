// The database snapshot (public_snapshot / ops_snapshot) turned into a LiveState. No module state:
// used by the browser and by the server-side host.
import { withAllEntities } from '../lib/entityStates'
import type { LiveState, Quest, QuestOffer } from '../lib/types'

type Ms = number | null

/* The snapshot is JSON from the database; its shape is defined in 0002_functions.sql. */
export function fromSnapshot(s: any, now = Date.now()): { state: LiveState; offset: number } {
  const offset = now - s.server_now // local clock minus server clock
  const shift = (ms: Ms | undefined): Ms => (ms === null || ms === undefined ? null : ms + offset)
  const shiftQuest = (q: Quest): Quest => ({
    ...q,
    expires_at: shift(q.expires_at) as number,
    created_at: shift(q.created_at) as number,
    closed_at: shift(q.closed_at),
  })
  const shiftOffer = (o: QuestOffer): QuestOffer => ({
    ...o,
    shown_at: shift(o.shown_at) as number,
    accepted_at: shift(o.accepted_at),
    completed_at: shift(o.completed_at),
    deadline_at: shift(o.deadline_at),
    expires_at: shift(o.expires_at) as number,
    ended: o.ended ?? undefined, // null from the database: the card has not ended early
  })
  const state: LiveState = {
    sim: s.sim,
    host: s.host ? { tab_id: s.host.tab_id, heartbeat: now - s.host.age_ms } : null,
    ...withAllEntities(s.entities),
    quests: s.quests.map(shiftQuest),
    offers: s.offers.map(shiftOffer),
    bands: Object.fromEntries(
      Object.entries(s.bands).map(([id, b]: [string, any]) => [id, { ...b, last_interrupt_at: shift(b.last_interrupt_at) }]),
    ),
    alerts: (s.alerts ?? []).map((a: any) => ({ ...a, ts: shift(a.ts) })),
    audience: (s.audience ?? []).map((a: any) => ({ ...a, ts: shift(a.ts) })),
    history: s.history ?? [],
    impact: s.impact ?? { people_moved: 0, queue_min_saved: 0 },
    emergency: s.emergency,
    tap_log: [],
  }
  return { state, offset }
}

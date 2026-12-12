// The sim host: works the crowd out from the taps and decides quests, through the SQL functions.
// Runs on the server (worker/host.ts) or, as a fallback, in an /ops tab. No browser APIs here.
import { distill, type Move } from '../engine/distill'
import { fromTaps, type TapCounts, type Trend } from '../engine/crowd'
import type { Decide } from '../engine/pick'
import type { LiveState } from '../lib/types'
import { fromSnapshot } from './snapshot'

export type Rpc = <T = any>(fn: string, args: Record<string, unknown>) => Promise<T>

export function createHost(o: { rpc: Rpc; passcode: () => string | null; tabId: string; decide: Decide }) {
  const trend: Trend = {}
  let isHost = false
  const auth = () => ({ p_passcode: o.passcode() })

  async function claim(force: boolean) {
    isHost = await o.rpc<boolean>('ops_claim_host', { ...auth(), p_tab_id: o.tabId, p_force: force })
    return isHost
  }

  async function tick(): Promise<'hosting' | 'standby'> {
    if (!isHost && !(await claim(false))) return 'standby' // another host is live

    const { state } = fromSnapshot(await o.rpc('ops_snapshot', { ...auth(), p_band_id: null }))
    const payload: Record<string, unknown> = {}
    const taps = state.sim.running ? await o.rpc<TapCounts>('sim_counts', auth()) : {}
    // no taps yet (the simulation was never started): leave the numbers as they are
    if (Object.keys(taps).length) {
      const draft: LiveState = structuredClone(state)
      fromTaps(draft, taps, trend)
      const point = distill(draft, await o.rpc<Move[]>('sim_moves', auth()))
      const { proposals, alerts, close } = o.decide(draft, Date.now())
      // closed first, so the server accepts a replacement quest
      for (const c of close) await o.rpc('ops_close_quest', { ...auth(), p_quest_id: c.quest_id, p_reason: c.reason })

      Object.assign(payload, {
        impact: draft.impact,
        history: point,
        entities: Object.values(draft.entities).map((z) => ({
          entity_id: z.entity_id,
          occupancy: z.occupancy,
          queue_len: z.queue_len,
          wait_min: z.wait_min,
          forecast_wait_10: z.forecast_wait_10,
          flag: z.flag,
          confidence: z.confidence,
        })),
        proposals,
        alerts: alerts.map((text) => ({ level: 'warn', text })),
      })
    }
    const res = await o.rpc<{ ok: boolean }>('sim_write_state', { ...auth(), p_tab_id: o.tabId, p_payload: payload })
    if (!res.ok) {
      isHost = false
      return 'standby'
    }
    // Partner offers. Not awaited, so the game keeps ticking if migration 0005 is not applied yet.
    void o.rpc('partner_tick', { ...auth(), p_tab_id: o.tabId }).catch((e) => console.warn('partner_tick', e.message))
    return 'hosting'
  }

  return { tick, claim }
}

// The sim host: works the crowd out from the taps and decides quests, through the SQL functions.
// Runs on the server (worker/host.ts) or, as a fallback, in an /ops tab. No browser APIs here.
import { distill, type Credited, type Move } from '../engine/distill'
import { fromTaps, type FanCounts, type TapCounts, type Trend } from '../engine/crowd'
import type { Decide } from '../engine/pick'
import type { LiveState } from '../lib/types'
import { fromSnapshot } from './snapshot'

export type Rpc = <T = any>(fn: string, args: Record<string, unknown>) => Promise<T>

/**
 * The planner's own close is closed_expired, as in the mock (host_close_quest, migration 0028); any other close is
 * the ops close. Before 0028 is applied the function is missing: fall back to the ops close (closed_by_ops).
 */
export function closer(rpc: Rpc, auth: () => Record<string, unknown>) {
  let hostClose = true
  return async (c: { quest_id: string; reason: string; status?: string }) => {
    const args = { ...auth(), p_quest_id: c.quest_id, p_reason: c.reason }
    if (c.status === 'closed_expired' && hostClose) {
      try {
        return await rpc('host_close_quest', args)
      } catch (e) {
        const missing = (e as { code?: string }).code === 'not_found' || /could not find the function|host_close_quest/i.test(String((e as Error)?.message))
        if (!missing) throw e
        hostClose = false
      }
    }
    await rpc('ops_close_quest', args)
  }
}

export function createHost(o: { rpc: Rpc; passcode: () => string | null; tabId: string; decide: Decide }) {
  const trend: Trend = {}
  const credited: Credited = {} // arrivals per quest already in queue minutes saved
  let isHost = false
  let lastTick: number | null = null
  const auth = () => ({ p_passcode: o.passcode() })

  async function claim(force: boolean) {
    isHost = await o.rpc<boolean>('ops_claim_host', { ...auth(), p_tab_id: o.tabId, p_force: force })
    return isHost
  }

  const closeQuest = closer(o.rpc, auth)

  async function tick(): Promise<'hosting' | 'standby'> {
    if (!isHost && !(await claim(false))) return 'standby' // another host is live

    const { state } = fromSnapshot(await o.rpc('ops_snapshot', { ...auth(), p_band_id: null }))
    const payload: Record<string, unknown> = {}
    const taps = state.sim.running ? await o.rpc<TapCounts>('sim_counts', auth()) : {}
    const fans = await o.rpc<FanCounts>('fan_counts', auth())
    const now = Date.now()
    const passed = lastTick === null ? 0 : (now - lastTick) / 60_000
    lastTick = now
    // no taps yet (the simulation was never started): leave the numbers as they are
    if (fans.source === 'fans' || Object.keys(taps).length) {
      const draft: LiveState = structuredClone(state)
      // a real event has no /admin moving the clock: it runs in real time
      if (fans.source === 'fans') payload.clock = draft.sim.clock = state.sim.clock + passed
      fromTaps(draft, taps, trend, fans)
      const point = distill(draft, await o.rpc<Move[]>('sim_moves', auth()), credited)
      const { proposals, alerts, close } = o.decide(draft, Date.now())
      // closed first, so the server accepts a replacement quest
      for (const c of close) await closeQuest(c)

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
    // the copy the phones read
    await o.rpc('publish_snapshot', auth())
    // Partner offers. Not awaited, so the game keeps ticking if migration 0005 is not applied yet.
    void o.rpc('partner_tick', { ...auth(), p_tab_id: o.tabId }).catch((e) => console.warn('partner_tick', e.message))
    return 'hosting'
  }

  return { tick, claim }
}

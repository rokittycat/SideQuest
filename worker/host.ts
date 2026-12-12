// The sim host on the server: api/host.js runs this inside a Vercel function (see docs/deploy.md).
import { createClient } from '@supabase/supabase-js'
import { createDecider } from '../src/engine/pick'
import { createHost, type Rpc } from '../src/host/hostLoop'

const TICK_MS = 1000

/** Ticks until maxMs, until another host takes over, or until there is nothing to host. */
export async function runHost(env: NodeJS.ProcessEnv, maxMs: number): Promise<'done' | 'standby'> {
  const client = createClient(env.VITE_SUPABASE_URL!, env.VITE_SUPABASE_ANON_KEY!, { auth: { persistSession: false } })
  // what the last tick saw, to know when to stop
  let running = true
  let fromFans = false
  const rpc: Rpc = async (fn, args) => {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw new Error(error.message)
    if (fn === 'ops_snapshot') running = data.sim.running
    if (fn === 'fan_counts') fromFans = data.source === 'fans'
    return data
  }
  const host = createHost({
    rpc,
    passcode: () => env.OPS_PASSCODE!,
    tabId: `vercel_${Math.random().toString(36).slice(2, 8)}`,
    decide: createDecider(env.HOST_ENGINE === 'v2' ? 'v2' : 'v1'),
  })

  if (!(await host.claim(false))) return 'standby'
  const end = Date.now() + maxMs
  while (Date.now() < end) {
    const started = Date.now()
    try {
      if ((await host.tick()) === 'standby') return 'standby'
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (message.includes('passcode')) throw e
      console.warn('tick', message) // network blip: try again on the next tick
    }
    if (!running && !fromFans) break
    await new Promise((r) => setTimeout(r, Math.max(0, TICK_MS - (Date.now() - started))))
  }
  return 'done'
}

// Every database call goes through here: a client timeout, typed errors, and retries for reads.
// The standard is docs/api-standard.md. No browser or Vite APIs: the server-side host uses it too.
import type { SupabaseClient } from '@supabase/supabase-js'

export type ApiCode = 'offline' | 'timeout' | 'auth' | 'invalid' | 'not_found' | 'rate_limited' | 'server'

export class ApiError extends Error {
  code: ApiCode
  fn: string
  status: number
  /** Postgres or PostgREST error code, '' when the request never got an answer. */
  dbCode: string
  constructor(code: ApiCode, fn: string, status: number, dbCode: string, message: string) {
    super(message) // the database's own message: screens and the host match on it
    this.name = 'ApiError'
    this.code = code
    this.fn = fn
    this.status = status
    this.dbCode = dbCode
  }
}

interface Policy {
  timeoutMs: number
  retries: number
}

// Supabase stops anon statements after 3 s, so the client waits a little longer than that.
const READ: Policy = { timeoutMs: 5000, retries: 2 } // safe to repeat
const FAST: Policy = { timeoutMs: 4000, retries: 0 } // the next tick or reading replaces it
const WRITE: Policy = { timeoutMs: 8000, retries: 0 } // may have happened even when we gave up

const POLICY: Record<string, Policy> = {
  public_snapshot: READ,
  ops_snapshot: READ,
  profile_get: READ,
  ops_verify: READ,
  ops_campaigns: READ,
  ops_locations: READ,
  partner_campaigns: READ,
  partner_patterns: READ,
  tap: { timeoutMs: 5000, retries: 0 }, // the outbox resends with the same event_id
  location_share: FAST,
  ops_claim_host: FAST,
  sim_feed: FAST,
  sim_counts: FAST,
  fan_counts: FAST,
  sim_moves: FAST,
  sim_write_state: FAST,
  publish_snapshot: FAST,
  partner_tick: FAST,
}

interface DbError {
  message: string
  code?: string
}

function classify(status: number, dbCode: string, timedOut: boolean): ApiCode {
  if (timedOut || dbCode === '57014') return 'timeout'
  if (status === 0) return 'offline'
  if (status === 401 || status === 403 || dbCode === '28000') return 'auth'
  if (status === 404) return 'not_found' // usually a migration that is not applied
  if (status === 429) return 'rate_limited'
  return status < 500 ? 'invalid' : 'server'
}

export async function callApi<T = any>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { timeoutMs, retries } = POLICY[fn] ?? WRITE
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.timeout(timeoutMs)
    const { data, error, status } = await client.rpc(fn, args).abortSignal(signal)
    if (!error) return data as T
    const { message, code: dbCode = '' } = error as DbError
    const code = classify(status, dbCode, status === 0 && signal.aborted)
    const failure = new ApiError(code, fn, status, dbCode, message)
    if (attempt >= retries || !['offline', 'timeout', 'server', 'rate_limited'].includes(code)) throw failure
    await new Promise((r) => setTimeout(r, 300 * 2 ** attempt + Math.random() * 200))
  }
}

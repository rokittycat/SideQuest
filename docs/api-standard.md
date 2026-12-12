# API standard: Vite app → Supabase REST

Research and recommendation, 12 December 2026. Step 1 of the order of work is implemented in `src/lib/callApi.ts`;
request IDs, latency logging and screen messages are not.

## What happened before step 1

- Every call is an RPC: `POST /rest/v1/rpc/<function>`.
- Three separate `rpc` helpers (`src/backend/supabase.ts`, `src/backend/partnerSupabase.ts`, `worker/host.ts`) keep only `error.message`. The error code and HTTP status are lost, so screens cannot tell "offline" from "wrong passcode" from "bad input".
- No call has a client timeout. A request that hangs keeps `refresh` (screens), `ticking` (host) or `busy` (tap outbox) set, so that part stops until the browser gives up on its own.
- Most `catch` blocks are silent.
- Retries: the library retries only GET/HEAD/OPTIONS (503, 520, network). Our RPCs are POST, so only the tap outbox retries.

## Recommendation: one thin wrapper around `supabase-js`

One `callApi` in `src/lib/`, used by all three places. No new dependency. The sketch is shortened; the code is the reference.

| Option | Verdict |
| --- | --- |
| Wrapper around `supabase.rpc` | **Recommended.** Knows which function it calls, so timeout and retry can differ per call |
| `global.fetch` wrapper (e.g. `fetch-retry`) | Cannot tell safe calls from unsafe ones |
| Own REST gateway (Vercel or Edge functions) with OpenAPI | Real resource URLs, but an extra hop, more latency and more deployments. Not worth it now |

```ts
export type ApiCode = 'offline' | 'timeout' | 'auth' | 'invalid' | 'not_found' | 'rate_limited' | 'server'
export class ApiError extends Error {
  constructor(readonly code: ApiCode, readonly fn: string, readonly status: number,
    readonly dbCode: string, readonly requestId: string, message: string) { super(message) }
}

export async function callApi<T>(fn: ApiName, args: Record<string, unknown>): Promise<T> {
  const { timeoutMs, retries } = POLICY[fn]
  for (let attempt = 0; ; attempt++) {
    const signal = AbortSignal.timeout(timeoutMs)
    const { data, error, status } = await getSupabase().rpc(fn, args).abortSignal(signal)
    if (!error) return data as T
    const e = toApiError(fn, status, error, signal.aborted)
    if (attempt >= retries || !['offline', 'timeout', 'server'].includes(e.code)) throw e
    await sleep(Math.random() * 300 * 2 ** attempt)
  }
}
```

(`requestId` and the latency log are left out of the sketch.)

### Errors

| `code` | When | The screen does |
| --- | --- | --- |
| `offline` | status 0, not aborted | keep last data, show "offline" |
| `timeout` | our signal fired, or database `57014` | keep last data, retry if safe |
| `auth` | 401, 403, database `28000` | ask for the passcode again |
| `invalid` | 400, `22023`, other 4xx | show the message, never retry |
| `not_found` | 404 (function missing: migration not applied) | say the database is behind |
| `rate_limited` | 429 | wait, then retry |
| `server` | other 5xx, `55000` | retry if safe, log |

- New database errors: `raise sqlstate 'PT409' using message = '...', hint = '...'` sets the HTTP status. Do not raise `40001` for a business error: it is treated as transient and retried.
- Keep `{ "result": "rejected", "reason": "..." }` with status 200 for expected outcomes of `tap`, offers and `location_share`. The outbox depends on a reply being final.
- Never show raw database messages to fans; map `code` to our own text.

### Timeouts and latency

Supabase stops `anon` statements after 3 s by default, so the client waits a bit longer than that.

| Calls | Client timeout | Retries | Target (p95, proposed, unmeasured) |
| --- | --- | --- | --- |
| `public_snapshot`, `ops_snapshot`, `profile_get` | 5 s | 2 | 500 ms |
| `tap` | 5 s | 0 (the outbox retries with the same `event_id`) | 800 ms |
| `location_share` | 4 s | 0 (the next reading replaces it) | 800 ms |
| `profile_save`, `profile_delete`, ops actions | 8 s | 0 | 1 s |
| Host tick calls | 4 s | 0 (next tick) | 300 ms |

- Retry only what is safe to repeat. Before retrying a write, check that repeating it changes nothing.
- Do not switch reads to `{ get: true }` to get the library's retries: band IDs and the ops passcode would end up in URLs and logs.
- A client that gives up does not mean the write failed. After a timeout on a write, re-read before offering "try again".
- Log `fn`, status, code, duration and a request ID for failures and for calls over the target. Never log arguments.
- A slow function can get its own limit with `alter function ... set statement_timeout = '5s'`. Fix the query first.
- `createClient(..., { db: { timeout } })` also exists (2.120.0) as a catch-all; with a per-call signal as well, whichever fires first ends the request.

## Postman's practices, applied here

| Practice | Here |
| --- | --- |
| One error shape with a stable code | Adopt (`ApiError`) |
| Meaningful status codes | Adopt for errors (`PT` codes); keep 200 for expected rejections |
| Idempotency key | Already on `tap` (`event_id`) |
| Rate limiting with 429 | `tap` limits per band but answers 200 `rejected`; leave it, the outbox handles it |
| Request ID, latency and error logging | Adopt |
| Nouns for resources, HTTP verbs | Skip: functions are the security boundary, tables are not writable |
| Versioning | Add fields freely; a breaking change gets a new function name (`tap_v2`) and the old one stays for a while |
| Document with working examples, test failure cases | Adopt: add examples per function to `docs/tap-contract.md` |
| Pagination, field selection | Not needed yet; revisit if the snapshot grows |

The article has no guidance on timeouts, latency targets or retry policy; those parts above come from the Supabase docs and from reading our code.

## Order of work

1. `callApi` with timeouts and `ApiError`; switch the three helpers. Fixes the stuck-screen risk.
2. Screens react to `code` instead of failing silently.
3. Failure and slow-call logging.
4. Measure p95 on the live project, then adjust the numbers above.

`app/` has its own copy of the backend, so it gets this only after it re-copies it.

## Sources

- [Postman: REST API best practices](https://blog.postman.com/rest-api-best-practices/)
- [Supabase: automatic retries](https://supabase.com/docs/guides/api/automatic-retries-in-supabase-js)
- [Supabase: database timeouts](https://supabase.com/docs/guides/database/postgres/timeouts)
- [PostgREST: errors](https://docs.postgrest.org/en/v14/references/errors.html)

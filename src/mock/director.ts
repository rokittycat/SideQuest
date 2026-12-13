// One tab runs the demo night: the demo director.
//
// The mock keeps its state in localStorage, shared by every tab on the origin. Two tabs that both
// read-modify-write it overwrite each other (Chrome caches localStorage per tab and syncs it later),
// which is why START used to flip back while /ops was open. So exactly one tab writes:
//   - Election: navigator.locks. The tab holding the lock `questline-director-v1` is the director.
//     The other tabs queue for the same lock, so when the director closes the browser hands the
//     lock to the next one at once: no heartbeats, no stale leases, no split brain.
//   - Every write (taps, accepts, approvals, partner calls, START/STOP, pace) is a command. A
//     follower posts it on the BroadcastChannel `questline-rpc-v1`; the director runs it and replies.
//   - The director alone runs the night (the feed, the host and the partner tick: ./night.ts).
//   - Followers only read: the store re-reads localStorage when the director says it changed.
// Without navigator.locks (an http:// page on a LAN address is not a secure context) or outside a
// browser (tests), the tab runs everything itself, as before: "solo".
//
// Static pages can drive the demo too (the /demo/ page): see docs/demo-director.md for the protocol.

export const LOCK = 'questline-director-v1'
export const RPC_CHANNEL = 'questline-rpc-v1'
const ATTEMPT_MS = 3000
const ATTEMPTS = 4
/** How long the director remembers a request id, so a retry of a slow command is answered, not run again. */
const DONE_MS = 60_000

export type Role = 'solo' | 'pending' | 'leader' | 'follower'

type Handler = (...args: any[]) => unknown
const handlers = new Map<string, Handler>()

let role: Role = 'solo'
let joined = false
let ready: Promise<void> = Promise.resolve()
let channel: BroadcastChannel | null = null
const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>()
type Outcome = { ok: true; value: unknown } | { ok: false; error: string }
const done = new Map<string, { at: number; outcome: Promise<Outcome> }>()
const roleListeners = new Set<() => void>()
const leadHooks = new Set<() => void | (() => void)>()

class Timeout extends Error {}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`

export const getRole = () => role
/** True when this tab may write the shared state: it is the director, or it runs alone. */
export const isWriter = () => role === 'leader' || role === 'solo'

export function onRoleChange(fn: () => void): () => void {
  roleListeners.add(fn)
  return () => roleListeners.delete(fn)
}

function setRole(next: Role) {
  role = next
  for (const fn of roleListeners) fn()
}

/** Runs when this tab becomes the director (at once if it already is). The returned function runs if it stops. */
export function onLead(hook: () => void | (() => void)) {
  leadHooks.add(hook)
  if (isWriter() && joined) hook()
}

/** Registers each method of `impl` as a command and returns a copy whose methods run on the director. */
export function routed<T extends object>(ns: string, impl: T): T {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(impl)) {
    if (typeof value !== 'function') {
      out[key] = value
      continue
    }
    const name = `${ns}.${key}`
    handlers.set(name, value.bind(impl) as Handler)
    out[key] = (...args: unknown[]) => call(name, args)
  }
  return out as T
}

/** Registers one command by name (for commands that are not methods of a backend object). */
export function command(name: string, fn: Handler) {
  handlers.set(name, fn)
}

/** Runs a command on the director: here if this tab is it (or alone), otherwise over the channel. */
export async function call(name: string, args: unknown[]): Promise<any> {
  const local = handlers.get(name)
  if (!local) throw new Error(`Unknown demo command ${name}`)
  if (!joined || role === 'solo') return local(...args)
  await ready
  // one id for every attempt: a director that was only slow answers a retry from its memory
  const id = newId()
  for (let attempt = 1; ; attempt++) {
    if (isWriter()) return local(...args)
    try {
      return await send(id, name, args)
    } catch (e) {
      // the director closed mid-call: the next tab in the queue takes the lock within a moment
      if (!(e instanceof Timeout) || attempt >= ATTEMPTS) throw e instanceof Timeout ? new Error('The demo is not running in any tab.') : e
    }
  }
}

function send(id: string, name: string, args: unknown[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Timeout())
    }, ATTEMPT_MS)
    pending.set(id, { resolve, reject, timer })
    channel!.postMessage({ kind: 'req', id, name, args })
  })
}

async function onMessage(e: MessageEvent) {
  const m = e.data
  if (!m || typeof m !== 'object') return
  if (m.kind === 'res') {
    const p = pending.get(m.id)
    if (!p) return
    pending.delete(m.id)
    clearTimeout(p.timer)
    if (m.ok) p.resolve(m.value)
    else p.reject(new Error(m.error))
  } else if (m.kind === 'req' && role === 'leader') {
    const now = Date.now()
    for (const [id, d] of done) if (now - d.at > DONE_MS) done.delete(id)
    let entry = done.get(m.id)
    if (!entry) {
      entry = { at: now, outcome: run(m.name, m.args) }
      done.set(m.id, entry)
    }
    channel!.postMessage({ kind: 'res', id: m.id, ...(await entry.outcome) })
  }
}

async function run(name: string, args: unknown): Promise<Outcome> {
  const fn = handlers.get(name)
  try {
    if (!fn) throw new Error(`Unknown demo command ${name}`)
    return { ok: true, value: await fn(...(Array.isArray(args) ? args : [])) }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Sends a message to every other tab (the director's status line for static pages). */
export function broadcast(message: Record<string, unknown>) {
  channel?.postMessage(message)
}

function lead(): Promise<never> {
  setRole('leader')
  const stops = [...leadHooks].map((h) => h())
  // Held until the tab closes. A closed tab releases the lock and the next tab in the queue leads.
  return new Promise<never>(() => {
    void stops
  })
}

/**
 * Takes part in the election. Call once per tab, from every screen that runs on the mock.
 * Returns nothing to undo: a tab leaves the election by closing.
 */
export function joinDirector() {
  if (joined) return
  joined = true
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  if (!locks || typeof BroadcastChannel === 'undefined') {
    setRole('solo')
    for (const h of leadHooks) h()
    return
  }
  channel = new BroadcastChannel(RPC_CHANNEL)
  channel.addEventListener('message', (e) => void onMessage(e))
  let settle = () => {}
  ready = new Promise<void>((r) => (settle = r))
  setRole('pending')
  void locks.request(LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) {
      settle()
      return lead()
    }
    setRole('follower')
    settle()
    // wait in line: the browser grants the lock when the director's tab closes
    void locks.request(LOCK, () => lead())
  })
}

// Offline outbox for /tap (spec section 9). Every tap is written to IndexedDB with its event_id
// BEFORE any network call, and removed only after the server replies. Replays go in order, one at
// a time, with exponential backoff (1 s doubling to 30 s) and random jitter. Resending is safe:
// the server counts an event_id once.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TapEvent, TapReply } from './types'

export interface OutboxItem {
  event: TapEvent
  attempts: number
  next_at: number
}

const DB = 'questline-v2' // v1 queued taps with the old zone field, which the server no longer accepts
const STORE = 'outbox'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'event.event_id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

const readAll = () => run<OutboxItem[]>('readonly', (s) => s.getAll())
const save = (item: OutboxItem) => run('readwrite', (s) => s.put(item))
const remove = (event_id: string) => run('readwrite', (s) => s.delete(event_id))
const sortByTs = (items: OutboxItem[]) => items.sort((a, b) => a.event.ts - b.event.ts)

export function backoffMs(attempts: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(0, attempts - 1)) + Math.random() * 400
}

// The demo's offline switch shows the backoff: the first replays after reconnecting often "fail".
const FLAKY_ATTEMPTS = 2
const FLAKY_FAILURE_RATE = 0.5

export function useOutbox(
  online: boolean,
  send: (event: TapEvent) => Promise<TapReply>,
  onReply: (reply: TapReply, event: TapEvent, replayed: boolean) => void,
) {
  const [items, setItems] = useState<OutboxItem[]>([])
  const [synced, setSynced] = useState(0)
  const busy = useRef(false)
  const handlers = useRef({ send, onReply })
  useEffect(() => {
    handlers.current = { send, onReply }
  })

  const reload = useCallback(async () => {
    setItems(sortByTs(await readAll()))
  }, [])

  useEffect(() => {
    readAll().then((all) => setItems(sortByTs(all)))
  }, [])

  // Write first, then try the network. Returns the reply if it was delivered right away, else null
  // (offline, a network error, or earlier taps still waiting: those go first, in order).
  const submit = useCallback(
    async (event: TapEvent): Promise<TapReply | null> => {
      await save({ event, attempts: 0, next_at: 0 })
      await reload()
      const head = sortByTs(await readAll())[0]
      if (!online || busy.current || head.event.event_id !== event.event_id) return null
      busy.current = true
      try {
        const reply = await handlers.current.send(event)
        await remove(event.event_id)
        setSynced((n) => n + 1)
        await reload()
        return reply
      } catch {
        await save({ event, attempts: 1, next_at: Date.now() + backoffMs(1) })
        await reload()
        return null
      } finally {
        busy.current = false
      }
    },
    [online, reload],
  )

  useEffect(() => {
    if (!online) return
    const id = setInterval(async () => {
      if (busy.current) return
      busy.current = true
      try {
        const item = sortByTs(await readAll())[0] // strictly in order: only the oldest tap may go
        if (!item || item.next_at > Date.now()) return
        let reply: TapReply | null = null
        if (!(item.attempts < FLAKY_ATTEMPTS && Math.random() < FLAKY_FAILURE_RATE)) {
          try {
            reply = await handlers.current.send(item.event)
          } catch {
            reply = null
          }
        }
        if (reply) {
          await remove(item.event.event_id)
          setSynced((n) => n + 1)
          handlers.current.onReply(reply, item.event, true)
        } else {
          await save({ ...item, attempts: item.attempts + 1, next_at: Date.now() + backoffMs(item.attempts + 1) })
        }
        await reload()
      } finally {
        busy.current = false
      }
    }, 250)
    return () => clearInterval(id)
  }, [online, reload])

  return { items, synced, submit }
}

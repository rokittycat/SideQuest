// Offline outbox for /tap: taps wait in IndexedDB and replay through the same tap() call,
// with exponential backoff and jitter. Event IDs make replays idempotent.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { TapEvent, TapReply } from './types'

export interface OutboxItem {
  event: TapEvent
  attempts: number
  next_at: number
}

const DB = 'questline'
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
  return Math.min(8000, 500 * 2 ** attempts) + Math.random() * 400
}

// The mock network drops the first replays after reconnecting, so the backoff is visible.
const FLAKY_ATTEMPTS = 2
const FLAKY_FAILURE_RATE = 0.5

export function useOutbox(
  online: boolean,
  send: (event: TapEvent) => Promise<TapReply>,
  onReply: (reply: TapReply, event: TapEvent) => void,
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

  const enqueue = useCallback(
    async (event: TapEvent) => {
      await save({ event, attempts: 0, next_at: 0 })
      await reload()
    },
    [reload],
  )

  useEffect(() => {
    if (!online) return
    const id = setInterval(async () => {
      if (busy.current) return
      busy.current = true
      try {
        const all = sortByTs(await readAll())
        const item = all.find((i) => i.next_at <= Date.now())
        if (!item) return
        // Visible backoff on reconnect: the first replays fail, then real network errors retry the same way.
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
          handlers.current.onReply(reply, item.event)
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

  return { items, synced, enqueue }
}

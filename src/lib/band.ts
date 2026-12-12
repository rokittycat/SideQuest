// Anonymous "virtual band" for audience phones: a random uuid, no login (spec principle 5).
export const BAND_KEY = 'questline:band'

export function uuid(): string {
  const c = globalThis.crypto
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  // Older browsers and insecure origins (plain http on a LAN) have no randomUUID.
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export function getVirtualBand(): string {
  let id = localStorage.getItem(BAND_KEY)
  if (!id) {
    id = uuid()
    localStorage.setItem(BAND_KEY, id)
  }
  return id
}

// Generated once per tap and reused on every resend.
export const newEventId = uuid

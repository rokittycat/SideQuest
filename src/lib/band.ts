// Anonymous "virtual band" for audience phones: a session ID, no login.
export const BAND_KEY = 'questline:band'

export function getVirtualBand(): string {
  let id = localStorage.getItem(BAND_KEY)
  if (!id) {
    id = `vb_${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem(BAND_KEY, id)
  }
  return id
}

export function newEventId(band_id: string): string {
  const seqKey = `questline:seq:${band_id}`
  const seq = Number(localStorage.getItem(seqKey) ?? '0') + 1
  localStorage.setItem(seqKey, String(seq))
  return `${band_id}-${seq}`
}

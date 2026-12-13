// Phone location telemetry: the fan's position goes to Alexa's location share (shareLocation, migration 0022),
// tied to the wristband profile. The backend keeps it only while the profile's location switch is on and
// answers no_profile / no_consent otherwise, so the app just sends and lets the backend decide.
// In the demo the position is the simulated dot; on a real phone it would be the GPS reading.
import { toWgs } from '@map/core/project.js'
import type { LocationReply, Position } from '@vendor/backend/partnerTypes'
import { position } from '../map/usePosition'

/** At most one reading per this many ms, and only after the phone has moved. */
export const SHARE_MS = 5000
/** The simulated dot is exact; a phone's GPS is typically good to a few metres. */
const ACCURACY_M = 5
/** After a rejection (not linked yet, location off) or a failed call, try the same place again this much later (a new place goes at once). */
export const RETRY_MS = 30_000

type XY = [number, number]

/** A reading for map metres (x east, y north of the site origin) at time `ts`. */
export function readingAt([x, y]: XY, ts: number): Position {
  const [lon, lat] = toWgs(x, y)
  return { lat, lon, accuracy_m: ACCURACY_M, ts }
}

interface Options {
  band: string
  share: (band: string, at: Position) => Promise<LocationReply>
}

/** Sends the current position now, then the latest one each interval in which it changed. Returns stop. */
export function startLocationShare({ band, share }: Options): () => void {
  let sent: XY | null = null
  // the back-off holds only the position that failed: a move (Move me here, right after linking the band) goes at once
  let failedPos: XY | null = null
  let retryAt = 0
  const send = () => {
    const pos = position.get().pos
    if (!pos || pos === sent || (pos === failedPos && Date.now() < retryAt)) return
    sent = pos
    const failed = () => { sent = null; failedPos = pos; retryAt = Date.now() + RETRY_MS }
    share(band, readingAt(pos, Date.now())).then((r) => { if (r.result !== 'ok') failed() }, failed)
  }
  send()
  const timer = setInterval(send, SHARE_MS)
  return () => clearInterval(timer)
}

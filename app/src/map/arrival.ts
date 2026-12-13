// Arriving at the place you asked directions to: the route and the place sheet go, and a short
// "You've arrived" note shows instead. A quest's own check-in (quests/missions.ts) runs on its own.
import { position, type XY } from './usePosition'

/** Within this distance of a place's destination point you are there. */
export const ARRIVE_M = 15
/** How long "You've arrived at …" stays up. */
export const ARRIVED_NOTE_MS = 3000

export const isHere = (pos: XY | null | undefined, dest: XY, m = ARRIVE_M): boolean =>
  !!pos && Math.hypot(pos[0] - dest[0], pos[1] - dest[1]) <= m

/**
 * Calls `onArrive` when the dot comes to rest within ARRIVE_M of `dest`: a walk ending, Skip, or
 * "Move me here". It watches changes only, so opening the sheet of the place you're standing at
 * doesn't count as arriving. Returns the unsubscribe.
 */
export function watchArrival(dest: () => XY | null, onArrive: () => void): () => void {
  return position.watch((s) => (s.walking ? null : s.pos), (pos) => {
    const d = dest()
    if (d && isHere(pos, d)) onArrive()
  })
}

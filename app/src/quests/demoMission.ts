// "Try your first mission" (Local demo only): run the festival fast until a partner mission is live
// at a crowded place, put your dot there and tap your wristband, so the mission is offered.
// The offer is a partner mission when the fan's profile allows partner offers (an adult who switched them on);
// otherwise the tap is just a tap, or a crowd mission if one is approved there.
import type { Edition } from '@map/core/data.js'
import { getState } from '@vendor/mock/store'
import { backend, mode } from '../live/mode'
import { placeIdOf } from '../live/entityIds'
import { position } from '../map/usePosition'
import { destinationOf } from '../map/crowd'

const PREFER = 'ursus-beer-station'
const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

export type DemoMissionResult = 'tapped' | 'not_local' | 'no_mission'

/** A queue worth walking away from: the story the demo tells. */
export const DEMO_QUEUE_MIN = 10

/** Where a live partner mission starts, the longest queue first (Ursus Beer Station on a tie), or null. */
export function partnerMissionSource(ed: Edition): { place: string; wait: number } | null {
  const s = getState()
  const from = s.quests
    .filter((q) => q.campaign_id && q.status === 'approved' && ed.placeById.has(placeIdOf(q.from_entity)))
    .map((q) => ({ place: placeIdOf(q.from_entity), wait: s.entities[q.from_entity]?.wait_min ?? 0 }))
    .sort((a, b) => b.wait - a.wait || Number(b.place === PREFER) - Number(a.place === PREFER))
  return from[0] ?? null
}

export async function startDemoMission(
  quest: { tapAt(placeId: string): Promise<void> },
  ed: Edition,
  opts: { timeoutMs?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<DemoMissionResult> {
  if (mode !== 'local') return 'not_local' // Live: the festival's own sim host runs the crowd, not this phone
  const sleep = opts.sleep ?? realSleep
  const until = Date.now() + (opts.timeoutMs ?? 45_000)
  // Run fast until a partner mission starts at a real queue; at the time limit, take the best there is.
  let source = partnerMissionSource(ed)
  if (!source || source.wait < DEMO_QUEUE_MIN) {
    await backend.setRunning(true)
    await backend.setSpeed(10)
    while ((!source || source.wait < DEMO_QUEUE_MIN) && Date.now() < until) {
      await sleep(500)
      source = partnerMissionSource(ed)
    }
    await backend.setSpeed(1)
  }
  if (!source) return 'no_mission'
  position.setPos(destinationOf(ed.placeById.get(source.place)!))
  await quest.tapAt(source.place)
  return 'tapped'
}

// The demo fans of a run. /admin makes them tap like real phones (tap() writes each tap to the
// database): a fan at a place a promoted campaign draws from is offered it, about half accept, and
// those who accept tap the stand after the walk. Their taps count as phones: only those get offers.
import mocks from '../data/mocks.json'
import { questAccept, tap } from '../lib/api'
import { newEventId } from '../lib/band'
import { walkMinutes } from '../lib/entities'
import { partner } from '../lib/partnerApi'
import type { LiveState } from '../lib/types'
import { SIM_MIN_PER_SEC } from './engine'

export const ACCEPT_RATE = 0.5
/** The only seed campaigns a run promotes, each in its category's turn (engine.ts). */
export const RUN_CAMPAIGNS = [
  { name: 'KAF sample', from: 0 },
  { name: 'Enterprise challenge', from: 10 },
  { name: 'Burgr Factory merch', from: 20 },
]
/** Which of them is on, t minutes into the night. */
export const turnOf = (t: number) => RUN_CAMPAIGNS.reduce((n, c, i) => (t >= c.from ? i : n), 0)

const FANS = mocks.fans.filter((f) => f.partner_offers && f.age_band === '18+')
const used = new Set<string>() // a fan is offered one thing per run
const walking = new Set<ReturnType<typeof setTimeout>>()

/** Switches this turn's campaign on and every other demo campaign off. */
export async function onlyRunCampaigns(turn = 0) {
  for (const c of await partner.opsCampaigns()) {
    if (!c.demo || (c.status !== 'live' && c.status !== 'paused')) continue
    const wanted = RUN_CAMPAIGNS[turn].name === `${c.partner_name} ${c.type}`
    if (wanted !== (c.status === 'live')) await partner.setEnabled(c.stand_id, c.campaign_id, wanted)
  }
}

export function resetFans() {
  used.clear()
  for (const t of walking) clearTimeout(t)
  walking.clear()
}

const send = (band_id: string, entity_id: string) =>
  tap({ event_id: newEventId(), band_id, entity_id, type: 'totem', ts: Date.now(), source: 'audience' })

async function visit(band_id: string, from: string, speed: number) {
  const reply = await send(band_id, from)
  if (reply.result !== 'quest' || Math.random() >= ACCEPT_RATE) return
  const answer = await questAccept(reply.offer_id, band_id)
  if (answer.result !== 'accepted') return
  const { to_entity, from_entity } = reply.quest
  const timer = setTimeout(
    () => {
      walking.delete(timer)
      void send(band_id, to_entity).catch(() => {})
    },
    (walkMinutes(from_entity, to_entity) / (SIM_MIN_PER_SEC * speed)) * 1000,
  )
  walking.add(timer)
}

/** One more fan taps for each campaign that is promoted right now. */
export function fanTaps(state: LiveState) {
  const promoted = state.quests.filter(
    (q) => q.campaign_id && q.status === 'approved' && (q.partner?.promo_until ?? 0) > Date.now(),
  )
  for (const q of new Map(promoted.map((x) => [x.campaign_id, x])).values()) {
    const fan = FANS.find((f) => !used.has(f.band_id))
    if (!fan) return
    used.add(fan.band_id)
    void visit(fan.band_id, q.from_entity, state.sim.speed).catch(() => {}) // a lost tap is just a lost tap
  }
}

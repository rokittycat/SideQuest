// Stand-in for the sim host engine (person A owns the real one under src/engine/).
// Scripted headliner night: Bar B clogs after the Main Stage set ends; the Gaming Zone starts quiet.
import type { LiveState, Quest } from '../lib/types'
import { ZONES, zoneName } from '../lib/zones'
import { START_CLOCK, uid, update } from './store'
import { APPROVAL_MS, DENSITY_CAP, closeQuest, pushAlert } from './tapRules'

export const TICK_MS = 500
export const HOST_STALE_MS = 5000
// Simulated minutes per real second at 1×
const SIM_MIN_PER_SEC = 0.1
const AGENTS_PER_SIM_MIN = 60
const FLAG_FORECAST_MIN = 17
const QUEST_CAP = 600
const REPROPOSE_AFTER_MS = 60_000

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const wobble = (t: number, seed: number, amp: number) => Math.sin(t * 0.9 + seed) * amp

function barBBaseline(t: number) {
  const rising = t >= 2 && t < 10.2
  const wait = 4 + clamp((t - 2) * 2.2, 0, 18) - clamp((t - 25) * 0.8, 0, 14)
  // Forecast confidence builds over the first minutes of the trend
  const ramp = clamp((t - 2) / 3, 0, 1)
  return { wait, slope: rising ? 2.2 * ramp : 0 }
}

function questMoved(d: LiveState, from: string) {
  return d.quests.filter((q) => q.from_zone === from && q.status !== 'proposed').reduce((n, q) => n + q.sent, 0)
}

function questCopy(from: string, to: string, wait: number, reward: number) {
  const f = zoneName(from)
  const t = zoneName(to)
  return {
    title_en: `Side quest: ${t}`,
    body_en: `${f}: ~${wait} min wait. The ${t} bar is 2 min away: tap there within 5 min for ${reward} lei credit.`,
    body_ro: `${f}: ~${wait} min de așteptare. Barul din ${t} e la 2 minute: atinge brățara acolo în 5 min pentru ${reward} lei credit.`,
  }
}

let carry = 0

function step(d: LiveState, dt: number) {
  const now = Date.now()
  d.sim.clock += dt
  const t = d.sim.clock - START_CLOCK
  const afterHeadliner = Math.max(0, t - 7)

  // Simulated agents follow active quests away from the bottleneck
  for (const q of d.quests) {
    if (q.status !== 'active' || q.from_zone !== 'barB') continue
    carry += AGENTS_PER_SIM_MIN * dt
    const whole = Math.floor(carry)
    carry -= whole
    q.sent = Math.min(q.cap, q.sent + whole)
    q.completed = Math.min(q.sent, q.completed + Math.floor(whole * 0.85))
  }

  const moved = questMoved(d, 'barB')
  const base = barBBaseline(t)
  const barBWait = Math.max(3, base.wait - moved * 0.03)
  const questActive = d.quests.some((q) => q.status === 'active' && q.from_zone === 'barB')
  const barBForecast = clamp(barBWait + base.slope * 10 * (questActive ? 0.3 : 1), 0, 30)
  const gamingFill = clamp(0.22 + moved / 900 + wobble(t, 4, 0.01), 0, 1)

  for (const z of ZONES) {
    const s = d.zones[z.id]
    const i = ZONES.indexOf(z)
    switch (z.id) {
      case 'main':
        s.fill = clamp(t < 7 ? 0.92 : 0.92 - afterHeadliner * 0.05, 0.4, 1)
        s.wait_min = 1
        break
      case 'barB':
        s.wait_min = barBWait
        s.forecast_min = barBForecast
        s.fill = clamp(barBWait / 22, 0.1, 1)
        break
      case 'barA':
        s.wait_min = 6 + Math.min(3, afterHeadliner * 0.4) + wobble(t, i, 0.6)
        s.fill = clamp(s.wait_min / 22, 0.1, 1)
        break
      case 'gaming':
        s.fill = gamingFill
        s.wait_min = 1 + gamingFill * 3
        break
      case 'toilets':
        s.wait_min = 3 + Math.min(4, afterHeadliner * 0.5) + wobble(t, i, 0.5)
        s.fill = clamp(s.wait_min / 10, 0.1, 1)
        break
      default:
        s.fill = clamp(0.45 + Math.min(0.15, afterHeadliner * 0.02) + wobble(t, i, 0.04), 0, 1)
        s.wait_min = z.kind === 'topup' ? 2 + wobble(t, i, 0.5) : 1
    }
    if (z.id !== 'barB') s.forecast_min = s.wait_min + (z.kind === 'bar' && t > 6 && t < 12 ? 2 : 0)

    if (s.forecast_min >= FLAG_FORECAST_MIN) {
      s.flag = 'bottleneck'
      s.confidence = clamp(0.5 + (s.forecast_min - FLAG_FORECAST_MIN) / 20, 0.5, 0.95)
    } else if (z.id === 'main' && t >= 7 && t < 15) {
      s.flag = 'exit_surge'
      s.confidence = 0.8
    } else if ((z.kind === 'activation' || z.kind === 'stage') && s.fill < 0.3) {
      s.flag = 'quiet'
      s.confidence = 0.7
    } else {
      s.flag = null
      s.confidence = 0
    }
  }

  // Impact: each person moved saves the gap between the two queues
  const gained = moved - d.impact.people_moved
  if (gained > 0) {
    d.impact.queue_min_saved += gained * Math.max(0, barBWait - d.zones.gaming.wait_min)
    d.impact.people_moved = moved
  }

  const lastPoint = d.history[d.history.length - 1]
  if (!lastPoint || d.sim.clock - lastPoint.clock >= 0.5) {
    d.history = [
      ...d.history,
      { clock: d.sim.clock, actual: barBWait, forecast_no_quest: clamp(base.wait, 0, 30) },
    ].slice(-120)
  }

  // Quest lifecycle
  for (const q of d.quests) {
    if (q.status === 'proposed' && q.approve_by !== null && now > q.approve_by) {
      closeQuest(d, q, 'approval expired (2 min)')
    } else if (q.status === 'active') {
      if (d.zones[q.to_zone].fill >= DENSITY_CAP) closeQuest(d, q, `${zoneName(q.to_zone)} is full now`, 'warn')
      else if (q.sent >= q.cap) closeQuest(d, q, 'cap reached', 'warn')
      else if (q.expires_at !== null && now > q.expires_at) closeQuest(d, q, 'time window ended')
    }
  }
  for (const o of d.offers) {
    if ((o.status === 'offered' || o.status === 'accepted') && now > o.expires_at) {
      if (o.status === 'accepted') {
        const q = d.quests.find((x) => x.id === o.quest_id)
        const band = d.bands[o.band_id]
        if (q && band) band.pending_lei = Math.max(0, band.pending_lei - q.reward_lei)
      }
      o.status = 'expired'
    }
  }

  // Propose quests for new bottlenecks (rule-based picker)
  if (!d.emergency) {
    for (const z of ZONES) {
      const s = d.zones[z.id]
      if (s.flag !== 'bottleneck') continue
      const open = d.quests.some((q) => q.from_zone === z.id && q.status !== 'closed')
      const recent = d.quests.some((q) => q.from_zone === z.id && now - q.created_at < REPROPOSE_AFTER_MS)
      if (open || recent) continue
      const dest = ZONES.filter((c) => c.kind === 'activation' && d.zones[c.id].fill < 0.5).sort(
        (a, b) => d.zones[a.id].fill - d.zones[b.id].fill,
      )[0]
      if (!dest) {
        const text = `Bottleneck at ${z.name}, no destination below density cap`
        if (!d.alerts.some((a) => a.text === text && now - a.ts < REPROPOSE_AFTER_MS)) pushAlert(d, 'warn', text)
        continue
      }
      const reward = 10
      const quest: Quest = {
        id: uid('q'),
        from_zone: z.id,
        to_zone: dest.id,
        reward_lei: reward,
        reward_kind: 'drink_credit',
        ...questCopy(z.id, dest.id, Math.round(Math.min(s.forecast_min, 25)), reward),
        status: 'proposed',
        risk: QUEST_CAP > 500 ? 'medium' : 'low',
        window_min: 5,
        cap: QUEST_CAP,
        sent: 0,
        completed: 0,
        declined: 0,
        created_at: now,
        approve_by: now + APPROVAL_MS,
        expires_at: null,
        closed_reason: null,
      }
      d.quests.push(quest)
      pushAlert(
        d,
        'warn',
        `Bottleneck forming at ${z.name}: forecast ${Math.round(s.forecast_min)} min (confidence ${s.confidence.toFixed(2)}). Quest proposed → ${dest.name}.`,
        quest.id,
      )
    }
  }

  d.audience = d.audience.filter((a) => now - a.ts < 90_000)
}

export function hostTick(tab_id: string, realSeconds: number) {
  update((d) => {
    if (d.host && d.host.tab_id !== tab_id && Date.now() - d.host.heartbeat < HOST_STALE_MS) return
    d.host = { tab_id, heartbeat: Date.now() }
    if (d.sim.running) step(d, realSeconds * SIM_MIN_PER_SEC * d.sim.speed)
  })
}

export function takeOverHost(tab_id: string) {
  update((d) => {
    d.host = { tab_id, heartbeat: Date.now() }
  })
}

export function setSpeed(speed: 1 | 10) {
  update((d) => {
    d.sim.speed = speed
  })
}

export function setRunning(running: boolean) {
  update((d) => {
    d.sim.running = running
  })
}

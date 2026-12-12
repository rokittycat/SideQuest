// Crowd model behind the v2 demo: a TypeScript port of World in algorithms/sim/sim.py, with the
// crowd's behaviour fixed at the middle of the ranges the simulator draws and no sensor noise, so
// a demo night is repeatable. The planner never reads this state: the adapter hands it the same
// observations real taps would give (waits, join rates, activation fill).
import { rnd, shape, walk } from './planner'
import type { EventProfile } from './profiles'

export const DT = 0.25 // minutes per step, as in sim.py
const SHAPE_AREA = 11

// Midpoints of sim.py Truth ranges (algorithms/10-parameters.md)
const TRUTH = {
  beta: 0.3,
  r: 1.125,
  info_weight: 0.4,
  renege_k: 0.005,
  complete: 0.835,
  dwell: 17.5,
  p_return: 0.675,
}

/** Research-fitted acceptance logit (algorithms/10-parameters.md). */
export function pAcceptTruth(reward: number, walkMin: number, netGain: number) {
  const logit = -2.77 + 0.227 * Math.min(reward, 15) - 0.172 * walkMin + 0.08 * netGain
  return Math.min(0.95, 1 / (1 + Math.exp(-logit)))
}

/** Share of the set-end exit flow released by tau minutes after the set ends (0..1). */
function released(tau: number) {
  if (tau <= 0) return 0
  if (tau < 2) return (tau * tau) / 4 / SHAPE_AREA
  if (tau < 8) return (1 + (tau - 2)) / SHAPE_AREA
  if (tau < 16) return (16 * tau - (tau * tau) / 2 - 96) / 8 / SHAPE_AREA + 7 / SHAPE_AREA
  return 1
}

/** A live quest as the crowd sees it. `accepts` is the quest's running total (audience included). */
export interface WorldQuest {
  id: string
  from_zone: string
  to_zone: string
  reward_lei: number
  cap: number
  accepts: number
}

interface Arrival {
  zone: string
  n: number
  kind: 'surge' | 'mover' | 'return'
  origin: string
}

export interface WorldInit {
  wait?: Record<string, number> // bar waits to resume from (minutes)
  fill?: Record<string, number> // activation fills to resume from
}

export class World {
  readonly L: Record<string, number> = {}
  readonly act: Record<string, number> = {}
  readonly stats = { queue_pmin: 0, moved: 0, lei: 0, accepted: 0, reneged: 0 }
  private readonly bg: Record<string, number> = {}
  private readonly cap: Record<string, number>
  private readonly arrivals = new Map<number, Arrival[]>()
  private readonly actLeave = new Map<number, [string, number][]>()
  private readonly joins: Record<string, number> = {}
  private joinsSince: number
  private k = 0
  private readonly p: EventProfile
  private readonly mu: Record<string, number>
  private readonly t0: number
  private readonly setEnd: number

  constructor(p: EventProfile, mu: Record<string, number>, t0: number, setEnd: number, init: WorldInit = {}) {
    this.p = p
    this.mu = mu
    this.t0 = t0
    this.setEnd = setEnd
    this.cap = { ...p.bar_capacity, ...p.activation_capacity }
    for (const b of p.bars) {
      this.bg[b] = p.base_utilisation * mu[b]
      this.L[b] = init.wait?.[b] !== undefined ? init.wait[b] * mu[b] : this.bg[b] * 2 // warm start: a short queue
      this.joins[b] = 0
    }
    for (const a of p.activations) this.act[a] = (init.fill?.[a] ?? p.activation_base_fill[a] ?? 0) * this.cap[a]
    this.joinsSince = t0
  }

  get clock() {
    return this.t0 + this.k * DT
  }

  wait(b: string) {
    return this.L[b] / this.mu[b]
  }

  /** Bars: people queuing / capacity. Activations: people inside / capacity. */
  fill(zone: string) {
    const n = zone in this.L ? this.L[zone] : (this.act[zone] ?? 0)
    return this.cap[zone] ? n / this.cap[zone] : 0
  }

  /** Share of a stage's crowd still there (1 before its set ends). */
  stageLeft(zone: string) {
    const s = this.p.stages.find((x) => x.zone === zone)
    return s ? 1 - s.leave_share * released(this.clock - this.setEnd) : 1
  }

  private schedule(step: number, a: Arrival) {
    const list = this.arrivals.get(step)
    if (list) list.push(a)
    else this.arrivals.set(step, [a])
  }

  private surgeDrinkersPerMin(t: number) {
    const out: [string, string, number][] = []
    for (const s of this.p.stages) {
      const n = s.crowd * s.leave_share * this.p.drink_share * this.p.modelled_bar_share
      const rate = (n * shape(t - this.setEnd)) / SHAPE_AREA
      if (rate <= 0) continue
      const u = this.p.bars.map((b) => -TRUTH.beta * (walk(s.zone, b) + TRUTH.r * TRUTH.info_weight * this.wait(b)))
      const m = Math.max(...u)
      const z = u.reduce((acc, v) => acc + Math.exp(v - m), 0)
      this.p.bars.forEach((b, i) => out.push([s.zone, b, (rate * Math.exp(u[i] - m)) / z]))
    }
    return out
  }

  /** n people about to join bar b's queue; a live quest from b may win some of them over. */
  private join(b: string, n: number, quests: WorldQuest[], accepted: Record<string, number>) {
    const q = quests.find((x) => x.from_zone === b)
    if (q && n > 0) {
      const offers = n * this.p.reach
      const w = walk(b, q.to_zone)
      const destW = q.to_zone in this.L ? this.wait(q.to_zone) : 0
      let acc = offers * pAcceptTruth(q.reward_lei, w, this.wait(b) - destW - w)
      acc = Math.min(acc, Math.max(0, q.cap - q.accepts))
      q.accepts += acc
      accepted[q.id] = (accepted[q.id] ?? 0) + acc
      const go = acc * TRUTH.complete
      this.stats.accepted += acc
      this.stats.moved += go
      this.stats.lei += go * q.reward_lei
      this.schedule(this.k + Math.max(1, rnd(w / DT)), { zone: q.to_zone, n: go, kind: 'mover', origin: b })
      n -= acc
    }
    this.L[b] += n
    this.joins[b] += n
  }

  /** One DT step. Returns the accepts each quest won in this step (fractional people). */
  step(quests: WorldQuest[]): Record<string, number> {
    const accepted: Record<string, number> = {}
    const t = this.clock
    for (const a of this.arrivals.get(this.k) ?? []) {
      if (a.zone in this.L) {
        this.L[a.zone] += a.n
        this.joins[a.zone] += a.n
      } else if (a.kind === 'mover') {
        this.act[a.zone] += a.n
        const back = this.k + rnd(TRUTH.dwell / DT)
        const leave = this.actLeave.get(back)
        if (leave) leave.push([a.zone, a.n])
        else this.actLeave.set(back, [[a.zone, a.n]])
        this.schedule(back + Math.max(1, rnd(walk(a.zone, a.origin) / DT)), {
          zone: a.origin, n: a.n * TRUTH.p_return, kind: 'return', origin: a.zone,
        })
      }
    }
    for (const [zone, n] of this.actLeave.get(this.k) ?? []) this.act[zone] -= n
    this.arrivals.delete(this.k)
    this.actLeave.delete(this.k)

    for (const b of this.p.bars) this.join(b, this.bg[b] * DT, quests, accepted)
    for (const [stage, b, rate] of this.surgeDrinkersPerMin(t)) {
      this.schedule(this.k + Math.max(1, rnd(walk(stage, b) / DT)), { zone: b, n: rate * DT, kind: 'surge', origin: stage })
    }

    for (const b of this.p.bars) {
      const w = this.wait(b)
      const served = Math.min(this.L[b], this.mu[b] * DT)
      const reneg = Math.min(this.L[b] * TRUTH.renege_k * Math.max(0, w - 8) * DT, this.L[b] - served)
      this.L[b] -= served + reneg
      this.stats.reneged += reneg
      this.stats.queue_pmin += this.L[b] * DT
    }
    this.k += 1
    return accepted
  }

  /** What sensors would report: posted waits, queue-entrance join rate since the last call, fills. */
  observe() {
    const minutes = Math.max(DT, this.clock - this.joinsSince)
    const bars: Record<string, { wait: number; mu: number; join_rate: number; cap: number }> = {}
    for (const b of this.p.bars) {
      bars[b] = { wait: this.wait(b), mu: this.mu[b], join_rate: this.joins[b] / minutes, cap: this.cap[b] }
      this.joins[b] = 0
    }
    const activations: Record<string, { fill: number }> = {}
    for (const a of this.p.activations) activations[a] = { fill: Math.min(1, this.fill(a)) }
    this.joinsSince = this.clock
    return { bars, activations }
  }

  /** Completion share the crowd model uses (accepted -> actually goes). */
  static readonly COMPLETE = TRUTH.complete
}

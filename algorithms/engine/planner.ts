// QUESTLINE quest planner v2: line-for-line port of V2Policy (db_compat path) in
// algorithms/sim/policy.py. Pure: no React, no Supabase, no src/ imports. The adapter
// (./adapter.ts) turns LiveState into PlannerObs and the plan into engine.ts Proposals.
//
// What it does each minute (docs: algorithms/04, 05, 10):
//  1. sense    EWMA of each bar's join rate; background rate learnt outside surges
//  2. predict  fluid queue roll-forward for 45 min: schedule surge + background + decaying
//              residual + in-flight quest arrivals; flag with hysteresis (T_on / T_off)
//  3. decide   per flagged bar: candidates = substitute bars and time-shift activations,
//              sized by equalisation / deferral, guarded at 80% of capacity; destination and
//              reward chosen together by expected (queue-minutes saved - lei)
//  4. output   new quests (cap = people to move, life = `pace` minutes) and quests to close
import walkData from '../data/entity-walk.json'

export const STEP = 0.5 // forecast resolution, minutes
type WalkMatrix = Record<string, Record<string, number | null>>
/** Walk minutes per edition (profile.name): algorithms/prototypes/walkgraph.py on map/data/built/<edition>.json. */
export const WALK: Record<string, WalkMatrix> = Object.fromEntries(
  Object.entries(walkData.editions as Record<string, { minutes: WalkMatrix }>).map(([ed, e]) => [ed, e.minutes]),
)

/** Round half up, same as the Python side's rnd(). */
export const rnd = (x: number) => Math.floor(x + 0.5)

export interface PlannerParams {
  T_on: number
  T_off: number
  H: number
  H_long: number
  h: number
  r: number
  pace: number
  lam_r: number
  auto_low: number
  reach: number
  complete: number
  util_max: number
  dwell: number
  ret: number
  rewards: number[]
  allow_activation: boolean
  allow_substitute: boolean
  stick: number
  guard_mult: number // destination guard uses a pessimistic forecast: surge x this
  info: number // belief: how much of the posted queue people weigh when choosing a bar
}

// Untuned defaults = V2Policy.DEFAULTS. TUNED_PARAMS (./tuned.ts) overrides them.
export const DEFAULT_PARAMS: PlannerParams = {
  T_on: 12, T_off: 7, H: 10, H_long: 45, h: 2, r: 1.1, pace: 5, lam_r: 1, auto_low: 150,
  reach: 0.5, complete: 0.85, util_max: 0.8, dwell: 15, ret: 0.7, rewards: [0, 5, 10, 15],
  allow_activation: true, allow_substitute: true, stick: 1.3, guard_mult: 1.5, info: 0.4,
}

export interface StageEnd {
  entity: string // walk-matrix id of the stage
  crowd: number // people at the stage when the set ends
  leave_share: number
}

export interface PlannerProfile {
  name: string
  bars: string[] // order matters (ties): same as profiles.py BARS
  activations: string[]
  stages: StageEnd[]
  drink_share: number
  modelled_bar_share: number
  activation_capacity: Record<string, number>
}

export interface PlannerObs {
  t: number // minutes (any origin, same as set_end)
  set_end: number // minutes, same origin as t
  bars: Record<string, { wait: number; mu: number; join_rate: number; cap: number }>
  activations: Record<string, { fill: number }>
}

export interface OpenQuest {
  id: string
  from_entity: string
  to_entity: string
  kind: 'bar' | 'activation'
  accepts: number
}

export interface NewQuest {
  from_entity: string
  to_entity: string
  kind: 'bar' | 'activation'
  reward_lei: number
  cap: number
  window_min: number
  life_min: number
  risk_tier: 'low' | 'medium'
  walk_min: number
  expected_wait_saved: number // net minutes a mover gains (for the copy)
}

export interface PlannerMemory {
  lam: Record<string, number>
  bg: Record<string, number>
  flag: Record<string, boolean>
  ledger: [number, string, number][] // arrival t, entity, people
  prevAccepts: Record<string, number>
  flips: number
}

export const newMemory = (): PlannerMemory => ({ lam: {}, bg: {}, flag: {}, ledger: [], prevAccepts: {}, flips: 0 })

export interface PlanResult {
  flags: Record<string, boolean>
  forecasts: Record<string, number[]> // wait at 0, 0.5, ..., H_long
  peak: Record<string, number> // max forecast wait within H
  close: { id: string; reason: 'source_cleared' | 'better_destination' }[]
  create: NewQuest[]
  /** Why a flagged bar has no quest yet. Explanation only: it never changes a decision (parity ignores it). */
  hold: Record<string, HoldReason>
}

export interface HoldReason {
  /** minutes for people sent now to walk, spend the activation time and walk back (nearest activation) */
  return_in_min: number
  /** the forecast queue wait at that moment */
  return_wait: number
  /** a time-shift is only sent when the queue at the return is below this (T_off) */
  limit: number
  /** minutes from now until a quest sent then would return to a queue under the limit; null if not within the horizon */
  act_in_min: number | null
}

const walk = (p: PlannerProfile, a: string, b: string) => WALK[p.name]?.[a]?.[b] ?? 99

function shape(tau: number) {
  if (tau < 0 || tau > 16) return 0
  return tau < 2 ? tau / 2 : tau < 8 ? 1 : (16 - tau) / 8
}

// Choice shares depend only on (profile, stage, posted waits, kq), not on the time or the bar asked
// for, so they are computed once per plan() call (the waits object is new each call). Same caching
// as policy.py's _share; keeps plan() O(bars x steps) instead of O(bars^2 x steps).
const shareCache = new WeakMap<object, Map<string, number>>()

function choiceShare(p: PlannerProfile, stage: string, b: string, waits: Record<string, number>, kq: number) {
  let c = shareCache.get(waits)
  if (!c) shareCache.set(waits, (c = new Map()))
  const key = `${p.name}|${stage}|${kq}`
  if (!c.has(key + '|' + b)) {
    const u = p.bars.map((x) => -0.3 * (walk(p, stage, x) + kq * (waits[x] ?? 0)))
    const m = Math.max(...u)
    const z = u.reduce((acc, v) => acc + Math.exp(v - m), 0)
    p.bars.forEach((x, k) => c!.set(key + '|' + x, Math.exp(u[k] - m) / z))
  }
  return c.get(key + '|' + b)!
}

/** Set-end drinkers arriving at bar b at tArr. Choice = logit on walk + r*info*posted wait. */
export function surgeModel(p: PlannerProfile, tArr: number, b: string, setEnd: number, waits: Record<string, number> = {}, kq = 0) {
  let rate = 0
  for (const s of p.stages) {
    const n = s.crowd * s.leave_share * p.drink_share * p.modelled_bar_share
    const sh = shape(tArr - walk(p, s.entity, b) - setEnd)
    if (sh === 0) continue
    rate += ((n * sh) / 11.0) * choiceShare(p, s.entity, b, waits, kq)
  }
  return rate
}

const postedWaits = (obs: PlannerObs) => Object.fromEntries(Object.entries(obs.bars).map(([b, o]) => [b, o.wait]))

function forecast(k: PlannerParams, mem: PlannerMemory, p: PlannerProfile, obs: PlannerObs, b: string, surgeMult = 1) {
  const ob = obs.bars[b]
  const mu = ob.mu
  const t = obs.t
  const W = postedWaits(obs)
  const resid = mem.lam[b] - (mem.bg[b] + surgeModel(p, t, b, obs.set_end, W, k.r * k.info))
  const arrivals = mem.ledger.filter(([ta, z]) => z === b && ta > t).map(([ta, , n]) => [ta - t, n] as const)
  let L = ob.wait * mu
  let tau = 0
  const out = [ob.wait]
  while (tau < k.H_long - 1e-9) {
    tau += STEP
    const lam = mem.bg[b] + surgeMult * surgeModel(p, t + tau, b, obs.set_end, W, k.r * k.info) + resid * Math.exp(-tau / 5)
    L = Math.max(0, L + (Math.max(0, lam) - mu) * STEP)
    for (const [a, n] of arrivals) if (tau - STEP < a && a <= tau) L += n
    out.push(L / mu)
  }
  return out
}

const at = (F: number[], minutes: number) => F[Math.min(F.length - 1, Math.max(0, rnd(minutes / STEP)))]

function busyLeft(F: number[], fromMin = 0) {
  const i0 = rnd(fromMin / STEP)
  for (let i = i0; i < F.length; i++) if (F[i] < 0.5) return (i - i0) * STEP
  return (F.length - i0) * STEP + F[F.length - 1]
}

export function pAccept(reward: number, walkMin: number, net: number) {
  const logit = -2.77 + 0.227 * Math.min(reward, 15) - 0.172 * walkMin + 0.08 * net
  return Math.min(0.95, 1 / (1 + Math.exp(-logit)))
}

interface Cand {
  to: string
  kind: 'bar' | 'activation'
  n: number
  walk: number
  net: number
  value: number
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

function candidates(
  k: PlannerParams, mem: PlannerMemory, p: PlannerProfile, obs: PlannerObs,
  s: string, F: Record<string, number[]>, reserved: Record<string, number>, Fhi: Record<string, number[]>,
): Cand[] {
  const muS = obs.bars[s].mu
  const npace = rnd(k.pace / STEP)
  const ws = sum(F[s].slice(0, npace + 1)) / (npace + 1)
  const out: Cand[] = []
  if (k.allow_substitute) {
    for (const d of p.bars) {
      if (d === s || mem.flag[d]) continue
      const w = walk(p, s, d)
      const muD = obs.bars[d].mu
      const wd = at(F[d], w) + (reserved[d] ?? 0) / muD
      const nEq = (ws - wd - (w + k.h) / k.r) / (1 / muS + 1 / muD)
      // worst pessimistic wait from arrival to 10 min after (the movers are still there)
      const i0 = Math.min(Fhi[d].length - 1, Math.max(0, rnd(w / STEP)))
      const wdHi = Math.max(...Fhi[d].slice(i0, i0 + rnd(10 / STEP) + 1)) + (reserved[d] ?? 0) / muD
      const room = k.util_max * obs.bars[d].cap - wdHi * muD
      const n = Math.min(nEq, room)
      if (n >= 5) {
        const net = ws - wd - w / k.r
        const ext = busyLeft(F[s]) - busyLeft(F[d], w)
        out.push({ to: d, kind: 'bar', n, walk: w, net, value: net + Math.max(0, ext) })
      }
    }
  }
  if (k.allow_activation) {
    for (const a of p.activations) {
      const fill = obs.activations[a].fill
      const w = walk(p, s, a)
      const room = (k.util_max - fill) * (p.activation_capacity[a] ?? 0) - (reserved[a] ?? 0)
      const back = w + k.dwell + w
      const wBack = at(F[s], back)
      if (wBack >= k.T_off) continue
      const nLater = ((k.T_off - wBack) * muS) / k.ret
      const nNow = (Math.max(...F[s].slice(0, rnd(k.H / STEP) + 1)) - k.T_off) * muS
      const n = Math.min(nLater, nNow, room)
      if (n >= 5) {
        const net = ws - wBack - ((2 * w) / k.r) * 0.5
        const ext = busyLeft(F[s]) - k.ret * busyLeft(F[s], back)
        out.push({ to: a, kind: 'activation', n, walk: w, net, value: net + Math.max(0, ext) })
      }
    }
  }
  return out
}

/** One planning step. Mutates `mem`. `open` = quests still proposed or approved. */
export function plan(
  obs: PlannerObs, open: OpenQuest[], p: PlannerProfile, mem: PlannerMemory,
  params: Partial<PlannerParams> = {},
): PlanResult {
  const k: PlannerParams = { ...DEFAULT_PARAMS, ...params }
  const t = obs.t
  const W = postedWaits(obs)
  for (const b of p.bars) {
    const jr = obs.bars[b].join_rate
    mem.lam[b] = b in mem.lam ? 0.5 * mem.lam[b] + 0.5 * jr : jr
    if (!(b in mem.bg)) mem.bg[b] = jr
    else if (surgeModel(p, t, b, obs.set_end, W, k.r * k.info) < 0.05 * Math.max(1, mem.bg[b])) mem.bg[b] = 0.8 * mem.bg[b] + 0.2 * jr
    mem.flag[b] ??= false
  }
  for (const q of open) {
    const fresh = q.accepts - (mem.prevAccepts[q.id] ?? 0)
    mem.prevAccepts[q.id] = q.accepts
    if (fresh > 0) {
      const w = walk(p, q.from_entity, q.to_entity)
      if (q.kind === 'bar') mem.ledger.push([t + w, q.to_entity, fresh * k.complete])
      else mem.ledger.push([t + 2 * w + k.dwell, q.from_entity, fresh * k.complete * k.ret])
    }
  }
  mem.ledger = mem.ledger.filter(([ta]) => ta > t)

  const F: Record<string, number[]> = {}
  const Fhi: Record<string, number[]> = {}
  for (const b of p.bars) {
    F[b] = forecast(k, mem, p, obs, b)
    Fhi[b] = forecast(k, mem, p, obs, b, k.guard_mult)
  }
  const nH = rnd(k.H / STEP) + 1
  const peak: Record<string, number> = {}
  for (const b of p.bars) {
    peak[b] = Math.max(...F[b].slice(0, nH))
    if (!mem.flag[b] && peak[b] >= k.T_on) {
      mem.flag[b] = true
      mem.flips += 1
    } else if (mem.flag[b] && peak[b] <= k.T_off) mem.flag[b] = false
  }

  const close: PlanResult['close'] = []
  let live = open.filter((q) => {
    if (mem.flag[q.from_entity]) return true
    close.push({ id: q.id, reason: 'source_cleared' })
    return false
  })

  const create: NewQuest[] = []
  const reserved: Record<string, number> = {}
  const sources = p.bars.filter((b) => mem.flag[b]).sort((a, b) => peak[b] - peak[a])
  for (const s of sources) {
    const cands = candidates(k, mem, p, obs, s, F, reserved, Fhi)
    if (!cands.length) continue
    const offersPm = mem.lam[s] * k.reach
    let best: { score: number; c: Cand; r: number } | null = null
    for (const c of cands) {
      for (const r of k.rewards) {
        const pa = pAccept(r, c.walk, c.net)
        const moved = Math.min(c.n, pa * offersPm * k.pace) * k.complete
        const score = moved * c.value - k.lam_r * r * moved
        if (best === null || score > best.score) best = { score, c, r }
      }
    }
    if (!best || best.score <= 0) continue
    let { c, r: reward } = best
    const cur = live.find((q) => q.from_entity === s)
    if (cur && cur.to_entity !== c.to) {
      const kc = cands.find((x) => x.to === cur.to_entity)
      if (kc) {
        // Python: max over (score, reward) tuples -> ties go to the larger reward
        let ks: [number, number] | null = null
        for (const r of k.rewards) {
          const v = Math.min(kc.n, pAccept(r, kc.walk, kc.net) * offersPm * k.pace) * k.complete * (kc.value - k.lam_r * r)
          if (ks === null || v > ks[0] || (v === ks[0] && r > ks[1])) ks = [v, r]
        }
        if (ks && ks[0] * k.stick >= best.score) {
          c = kc
          reward = ks[1]
        }
      }
    }
    reserved[c.to] = (reserved[c.to] ?? 0) + c.n
    const existing = live.find((q) => q.from_entity === s)
    if (existing && existing.to_entity === c.to) continue
    if (existing) {
      close.push({ id: existing.id, reason: 'better_destination' })
      live = live.filter((q) => q !== existing)
    }
    create.push({
      from_entity: s, to_entity: c.to, kind: c.kind, reward_lei: reward,
      cap: Math.max(1, rnd(c.n)),
      window_min: Math.ceil(c.walk * 1.5) + 2,
      life_min: Math.max(k.pace, 1),
      risk_tier: c.n <= k.auto_low ? 'low' : 'medium',
      walk_min: c.walk,
      expected_wait_saved: c.net,
    })
  }
  const hold: Record<string, HoldReason> = {}
  if (k.allow_activation) {
    for (const s of sources) {
      if (create.some((c) => c.from_entity === s) || live.some((q) => q.from_entity === s)) continue
      let best: HoldReason | null = null
      for (const a of p.activations) {
        const back = 2 * walk(p, s, a) + k.dwell
        const wBack = at(F[s], back)
        if (best === null || wBack < best.return_wait) {
          const i = F[s].findIndex((v, j) => v < k.T_off && j * STEP >= back)
          best = { return_in_min: back, return_wait: wBack, limit: k.T_off, act_in_min: i < 0 ? null : Math.max(0, i * STEP - back) }
        }
      }
      if (best) hold[s] = best
    }
  }
  return { flags: { ...mem.flag }, forecasts: F, peak, close, create, hold }
}

"""Meso simulator of a set-end bar surge on the real NIBIRU / Beach, Please! site.

Pure stdlib. Two halves that must not share assumptions:
  World   = the "truth": how people actually move, queue, renege and accept quests.
  policies = what the engine sees (noisy observations) and decides.
The engine never reads World internals; it gets an Obs each minute.

Run:  python -I -X utf8 algorithms/sim/sim.py [nibiru|beach-please] [seed]
"""
import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from profiles import POS_RATE, PROFILES  # noqa: E402
from policy import BaselinePolicy, V2Policy, Quest  # noqa: E402

WALK_ALL = {ed: e["minutes"] for ed, e in json.loads(
    (HERE.parent / "data" / "entity-walk.json").read_text(encoding="utf8"))["editions"].items()}

DT = 0.25          # sim minutes per step
T_SET = 20.0       # set ends 20 min into the run
T_END = 80.0


def surge_shape(tau):
    """Exit outflow after a set end, unnormalised: 2-min ramp, plateau to 8 min, decay to 16 min.
    RES-F: flow jumps almost immediately to peak, plateau 3-5 min, clearance 15-35 min."""
    if tau < 0 or tau > 16:
        return 0.0
    if tau < 2:
        return tau / 2
    if tau < 8:
        return 1.0
    return (16 - tau) / 8


SHAPE_AREA = 1.0 + 6.0 + 4.0  # integral of surge_shape


class Truth:
    """Behavioural parameters of the crowd. Drawn per run so the engine can't overfit them."""

    def __init__(self, rng, stress):
        j = lambda lo, hi: rng.uniform(lo, hi)  # noqa: E731
        self.crowd_mult = j(0.8, 1.2) * stress.get("crowd", 1.0)
        self.drink_mult = j(0.7, 1.3)
        self.beta = j(0.2, 0.4)           # logit per minute (RES-W 0.20-0.40 for different venues)
        self.r = j(0.85, 1.4)             # wait/walk disutility ratio (RES-W 1.10, range 0.85-1.40)
        self.info_weight = j(0.2, 0.6)    # how much of the queue length people know when choosing
        # Acceptance (RES-N): odds -15.8%/walk-minute; info-only small; ~EUR2 is the first effective step
        self.acc_scale = j(0.6, 1.4) * stress.get("acceptance", 1.0)
        # per min per min of wait above 8. RES-F: stadium reneging 0-15%, ~33% leave after 5 min (vendor);
        # a festival bar queue is a sunk cost, so we stay at the low end [EST]
        self.renege_k = j(0.002, 0.008)
        self.complete = j(0.75, 0.92)     # accepted -> actually goes
        self.dwell = j(10.0, 25.0)        # minutes at an activation on a time-shift quest [EST]
        self.p_return = j(0.5, 0.85)      # share who still come back for a drink afterwards [EST]

    def p_accept(self, reward, walk, net_gain):
        logit = -2.77 + 0.227 * min(reward, 15) - 0.172 * walk + 0.08 * net_gain
        p = 1 / (1 + math.exp(-logit))
        return min(0.95, p * self.acc_scale)


class World:
    def __init__(self, profile, seed, stress=None):
        self.p = profile
        self.BARS, self.ACTS = profile["bars"], profile["activations"]
        self.W = WALK_ALL[profile["name"]]
        self.rng = random.Random(seed)
        self.truth = Truth(self.rng, stress or {})
        # the set really ends t_set; the engine only ever sees the published time T_SET (jitter = max minutes off)
        jit = (stress or {}).get("set_jitter", 0.0)
        self.t_set = T_SET + (self.rng.uniform(-jit, jit) if jit else 0.0)
        self.noise = (stress or {}).get("noise", 0.15)
        self.reach = (stress or {}).get("reach", profile["reach"])  # share of joiners who tap the queue reader
        self.mu = {b: profile["pos_per_bar"] * POS_RATE for b in self.BARS}
        self.cap = dict(profile["bar_capacity"]) | dict(profile["activation_capacity"])
        self.L = {b: 0.0 for b in self.BARS}
        self.bg = {b: profile["base_utilisation"] * self.mu[b] for b in self.BARS}
        for b in self.BARS:  # warm start: a short queue already exists
            self.L[b] = self.bg[b] * 2.0
        self.act = {a: profile["activation_base_fill"][a] * self.cap[a] for a in self.ACTS}
        self.arrivals = {}  # step -> list of (entity, n, kind, origin)
        self.joins_window = {b: 0.0 for b in self.BARS}
        self.stats = {"queue_pmin": 0.0, "peak_wait": 0.0, "peak_bar": None, "reneged": 0.0, "moved": 0.0,
                      "lei": 0.0, "breach_min": 0.0, "accepted": 0.0, "offers": 0.0}
        self.last_dest_arrival = {}
        self.wait_trace = {b: [] for b in self.BARS}

    # ---- truth dynamics -------------------------------------------------------------
    def wait(self, b):
        return self.L[b] / self.mu[b]

    def surge_drinkers_per_min(self, t):
        total = 0.0
        out = {}
        for stage, s in self.p["stages"].items():
            n = (s["crowd"] * self.truth.crowd_mult * s["leave_share"] * self.p["drink_share"]
                 * self.truth.drink_mult * self.p["modelled_bar_share"])
            rate = n * surge_shape(t - self.t_set) / SHAPE_AREA
            if rate <= 0:
                continue
            # logit choice over bars on walk + partially known wait
            u = {b: -self.truth.beta * (self.W[stage][b] + self.truth.r * self.truth.info_weight * self.wait(b))
                 for b in self.BARS}
            m = max(u.values())
            z = sum(math.exp(v - m) for v in u.values())
            for b in self.BARS:
                share = math.exp(u[b] - m) / z
                out[(stage, b)] = rate * share
                total += rate * share
        return out

    def schedule(self, step, entity, n, kind, origin):
        self.arrivals.setdefault(step, []).append((entity, n, kind, origin))

    def step(self, k, quests):
        t = k * DT
        # 1. people arriving (surge walkers, quest movers, activation returners)
        for entity, n, kind, origin in self.arrivals.pop(k, []):
            if entity in self.L:
                self.L[entity] += n
                self.joins_window[entity] += n
                if kind == "mover":
                    self.last_dest_arrival[entity] = t
            elif kind == "mover":
                self.act[entity] += n
                self.last_dest_arrival[entity] = t
                back = k + round(self.truth.dwell / DT)
                self.act_leave = getattr(self, "act_leave", {})
                self.act_leave.setdefault(back, []).append((entity, n))
                self.schedule(back + max(1, round(self.W[entity][origin] / DT)), origin, n * self.truth.p_return, "return", entity)
        for entity, n in getattr(self, "act_leave", {}).pop(k, []):
            self.act[entity] -= n

        # 2. new demand heading for each bar: background (local) + surge (walks there first)
        for b in self.BARS:
            self.join(b, self.bg[b] * DT, k, quests, walked_from=None)
        for (stage, b), rate in self.surge_drinkers_per_min(t).items():
            steps = max(1, round(self.W[stage][b] / DT))
            self.schedule(k + steps, b, rate * DT, "surge", stage)

        # 3. service and reneging
        for b in self.BARS:
            w = self.wait(b)
            served = min(self.L[b], self.mu[b] * DT)
            reneg = self.L[b] * self.truth.renege_k * max(0.0, w - 8.0) * DT
            reneg = min(reneg, self.L[b] - served)
            self.L[b] -= served + reneg
            self.stats["reneged"] += reneg
            self.stats["queue_pmin"] += self.L[b] * DT
            w = self.wait(b)
            if w > self.stats["peak_wait"]:
                self.stats["peak_wait"], self.stats["peak_bar"] = w, b
            self.wait_trace[b].append(round(w, 2))

        # 4. density breaches attributable to quests: an entity that received movers in the last
        #    10 min sitting at >= 80% of its capacity
        for entity, ta in self.last_dest_arrival.items():
            if t - ta <= 10:
                occ = self.L[entity] if entity in self.L else self.act[entity]
                if occ / self.cap[entity] >= 0.8:
                    self.stats["breach_min"] += DT

    def join(self, b, n, k, quests, walked_from):
        """n people about to join bar b's queue. An active quest from b may intercept some."""
        q = next((q for q in quests if q.from_entity == b and q.live), None)
        if q is not None and n > 0:
            reach = n * self.reach
            offers = min(reach, q.offer_budget)  # pacing: engine only offers so many per minute
            q.offer_budget -= offers
            walk = self.W[b][q.to_entity]
            dest_w = self.wait(q.to_entity) if q.to_entity in self.L else 0.0
            p = self.truth.p_accept(q.reward, walk, self.wait(b) - dest_w - walk)
            acc = offers * p
            acc = min(acc, max(0.0, q.cap - q.accepts))
            q.accepts += acc
            self.stats["offers"] += offers
            self.stats["accepted"] += acc
            go = acc * self.truth.complete
            self.stats["moved"] += go
            self.stats["lei"] += go * q.reward
            self.schedule(k + max(1, round(walk / DT)), q.to_entity, go, "mover", b)
            n -= acc  # accepted people don't join here (non-completers drift off)
        self.L[b] += n
        self.joins_window[b] += n

    # ---- what the engine is allowed to see ------------------------------------------
    def observe(self, t):
        rng = self.rng
        noisy = lambda v: max(0.0, v * (1 + rng.gauss(0, self.noise)))  # noqa: E731
        obs = {
            "t": t,
            "set_end": T_SET,
            "bars": {b: {"wait": noisy(self.wait(b)), "mu": self.mu[b], "join_rate": noisy(self.joins_window[b]),
                         "cap": self.cap[b]} for b in self.BARS},
            "activations": {a: {"fill": min(1.0, noisy(self.act[a] / self.cap[a]))} for a in self.ACTS},
        }
        for b in self.BARS:
            self.joins_window[b] = 0.0  # per-minute window
        return obs


def run(profile_name, policy, seed, stress=None, trace=False):
    profile = PROFILES[profile_name]
    w = World(profile, seed, stress)
    quests = []
    steps_per_min = round(1 / DT)
    flips = 0
    for k in range(round(T_END / DT)):
        t = k * DT
        if k % steps_per_min == 0:
            obs = w.observe(t)
            for q in quests:
                q.tick(t, obs, w.cap)  # the database's rules: expiry, cap, destination >= 80%
            quests = [q for q in quests if not q.closed]
            quests = policy.decide(obs, t, quests, profile)
        w.step(k, quests)
    s = w.stats
    s["flips"] = getattr(policy, "flips", 0)
    s["quests"] = getattr(policy, "created", 0)
    s = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in s.items()}
    if trace:
        s["trace"] = w.wait_trace
    return s


def objective(s):
    """J from 02-problem-decomposition.md: queue-minutes + lei + oscillation; breaches dominate."""
    return s["queue_pmin"] + s["lei"] + 20 * s["flips"] + 2 * s["reneged"] + 1000 * s["breach_min"]


if __name__ == "__main__":
    name = sys.argv[1] if len(sys.argv) > 1 else "nibiru"
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 1
    for label, pol in [("none", None), ("baseline", BaselinePolicy()), ("v2", V2Policy())]:
        from policy import NoPolicy  # noqa: E402
        s = run(name, pol or NoPolicy(), seed)
        print(f"{label:9s} J={objective(s):9.0f}", {k: v for k, v in s.items()})

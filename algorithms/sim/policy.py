"""Quest policies. They only see Obs (noisy, per minute), never the World.

BaselinePolicy = src/engine/engine.ts propose() as built (forecast >= 17 -> emptiest activation,
                 cap 600, 10 lei, ops approval ~1 min, 10-min quest, no pacing).
V2Policy       = algorithms/04 + 05: schedule-aware fluid forecast with online correction,
                 hysteresis, two quest types (substitute bar / time-shift to an activation),
                 sizing from the forecast, in-flight ledger, pacing, cost-aware reward,
                 risk tier from the computed size.
"""
import itertools
import json
import math
from pathlib import Path

# Walk minutes per edition (algorithms/prototypes/walkgraph.py on map/data/built/<edition>.json)
WALK_ALL = {ed: e["minutes"] for ed, e in json.loads(
    (Path(__file__).resolve().parent.parent / "data" / "entity-walk.json").read_text(encoding="utf8"))["editions"].items()}
DENSITY_CAP = 0.8  # the database rule (tap contract section 8)
STEP = 0.5         # forecast resolution, minutes


def rnd(x):
    """Round half up, like JavaScript Math.round (Python's round() is banker's rounding)."""
    return math.floor(x + 0.5)


_QUEST_IDS = itertools.count(1)


class Quest:
    def __init__(self, from_entity, to_entity, kind, reward, cap, t, active_from, duration=10.0):
        self.uid = next(_QUEST_IDS)  # stable id (Python id() is reused after garbage collection)
        self.from_entity, self.to_entity, self.kind, self.reward = from_entity, to_entity, kind, reward
        self.cap, self.accepts, self.created = cap, 0.0, t
        self.active_from, self.expires = active_from, active_from + duration
        self.closed, self.now = False, t
        self.offer_budget = math.inf
        self.offers_per_min = math.inf
        self.window = 5

    @property
    def live(self):
        return not self.closed and self.now >= self.active_from

    def tick(self, t, obs, cap):
        """What the database enforces on every write (spec sections 7-8)."""
        self.now = t
        if t > self.expires or self.accepts >= self.cap - 1e-9:
            self.closed = True
        d = self.to_entity
        fill = (obs["bars"][d]["wait"] * obs["bars"][d]["mu"] / cap[d]) if d in obs["bars"] else obs["activations"][d]["fill"]
        if fill >= DENSITY_CAP:
            self.closed = True
        self.offer_budget = self.offers_per_min  # refilled every minute (pacing)


class NoPolicy:
    def decide(self, obs, t, quests, profile):
        return quests


class BaselinePolicy:
    """Mirror of engine.ts as of 1ed2f9c."""

    def __init__(self):
        self.hist = {}
        self.flag = {}
        self.flips = 0
        self.created = 0
        self.all = []

    def decide(self, obs, t, quests, profile):
        _bind(self, profile)
        for b in self.BARS:
            w = obs["bars"][b]["wait"]
            self.hist[b].append(w)
            slope = max(0.0, (w - self.hist[b][-3]) / 2) if len(self.hist[b]) >= 3 else 0.0
            forecast = min(30.0, w + slope * 10)
            on = forecast >= 17
            if on and not self.flag[b]:
                self.flips += 1
            self.flag[b] = on
            if not on:
                continue
            if any(q.from_entity == b for q in quests) or any(q.from_entity == b and t - q.created < 1 for q in self.all):
                continue
            cands = [a for a in self.ACTS if obs["activations"][a]["fill"] < 0.5]
            if not cands:
                continue
            dest = min(cands, key=lambda a: obs["activations"][a]["fill"])
            q = Quest(b, dest, "activation", 10, 600, t, active_from=t + 1.0)  # medium risk: one click
            self.created += 1
            quests.append(q)
            self.all.append(q)
        return quests


def _bind(pol, profile):
    """Entities and walk matrix come from the event profile, set on the first decide()."""
    if getattr(pol, "BARS", None) is None:
        pol.BARS, pol.ACTS, pol.W = profile["bars"], profile["activations"], WALK_ALL[profile["name"]]
        for b in pol.BARS:
            pol.flag.setdefault(b, False)
            if hasattr(pol, "hist"):
                pol.hist.setdefault(b, [])


def _shape(tau):
    if tau < 0 or tau > 16:
        return 0.0
    return tau / 2 if tau < 2 else (1.0 if tau < 8 else (16 - tau) / 8)


class V2Policy:
    DEFAULTS = {
        "T_on": 12.0, "T_off": 7.0,  # hysteresis on the peak forecast wait in the next H min
        "H": 10.0,                   # flag horizon (min)
        "H_long": 45.0,              # planning horizon: covers a time-shift round trip
        "h": 2.0,                    # hassle margin (min) on top of the walk, substitute quests
        "r": 1.1,                    # wait/walk disutility ratio (RES-W default 1.10)
        "pace": 5.0,                 # spread a quest's target over this many minutes
        "lam_r": 1.0,                # lei per queue-minute (objective weight)
        "auto_low": 150,             # n <= this -> low risk, auto-approve
        "reach": 0.5,                # belief: share of joiners reachable by an offer
        "complete": 0.85,            # belief: accepted -> arrives
        "util_max": 0.8,             # destination guard (matches the database rule)
        "dwell": 15.0,               # belief: minutes spent at an activation
        "ret": 0.7,                  # belief: share of time-shifters who come back for a drink
        "rewards": (0, 5, 10, 15),
        "allow_activation": True,
        "allow_substitute": True,
        "stick": 1.3,                # keep the current destination unless a new one scores 30% better
        # db_compat: only what the tap contract supports. A quest's cap and reward are fixed at
        # creation and tap() offers to every eligible joiner (no per-minute budget). Pacing is
        # approximated by a short quest life (`pace` min) and a fresh proposal when it closes.
        "db_compat": True,
        "guard_mult": 1.5,           # destination guard uses a pessimistic forecast: surge x this
        "info": 0.4,                 # belief: how much of the posted queue people weigh when choosing
    }

    def __init__(self, **kw):
        self.k = dict(self.DEFAULTS) | kw
        self.lam, self.bg = {}, {}
        self.flag = {}
        self.flips = self.created = 0
        self.ledger = []        # (arrival_t, entity, n): expected arrivals caused by our quests
        self.prev_accepts = {}

    # engine's own nominal model of the set-end surge (doc 04); the World draws different values
    def surge_model(self, profile, t_arr, b, set_end, waits=None):
        """Set-end drinkers arriving at bar b at t_arr. Choice = logit on walk + r*info*posted wait,
        so the model expects people to spill over to emptier bars on their own (they do)."""
        rate = 0.0
        waits = waits or {}
        kq = self.k["r"] * self.k["info"]
        if getattr(self, "_share", None) is None:  # reset by decide() each minute (posted waits change)
            self._share = {}
            for stage in profile["stages"]:
                u = {x: -0.3 * (self.W[stage][x] + kq * waits.get(x, 0.0)) for x in self.BARS}
                m = max(u.values())
                z = sum(math.exp(v - m) for v in u.values())
                for x in self.BARS:
                    self._share[(stage, x)] = math.exp(u[x] - m) / z
        for stage, s in profile["stages"].items():
            n = s["crowd"] * s["leave_share"] * profile["drink_share"] * profile["modelled_bar_share"]
            shape = _shape(t_arr - self.W[stage][b] - set_end)
            if shape == 0:
                continue
            rate += n * shape / 11.0 * self._share[(stage, b)]
        return rate

    def forecast(self, obs, b, t, profile, extra=(), surge_mult=1.0):
        """Wait (min) at 0, 0.5, ..., H_long with no new action. extra = [(minutes_from_now, n)].
        surge_mult > 1 gives the pessimistic forecast used by the destination guard."""
        ob = obs["bars"][b]
        mu = ob["mu"]
        resid = self.lam[b] - (self.bg[b] + self.surge_model(profile, t, b, obs["set_end"], self.waits))
        arrivals = [(ta - t, n) for ta, z, n in self.ledger if z == b and ta > t] + list(extra)
        L, tau, out = ob["wait"] * mu, 0.0, [ob["wait"]]
        series = self._series[b]  # surge rate at t + i*STEP, computed once per decide()
        i = 0
        while tau < self.k["H_long"] - 1e-9:
            tau += STEP
            i += 1
            lam = self.bg[b] + surge_mult * series[i] + resid * math.exp(-tau / 5)
            L = max(0.0, L + (max(0.0, lam) - mu) * STEP)
            L += sum(n for a, n in arrivals if tau - STEP < a <= tau)
            out.append(L / mu)
        return out

    @staticmethod
    def at(F, minutes):
        return F[min(len(F) - 1, max(0, rnd(minutes / STEP)))]

    @staticmethod
    def busy_left(F, from_min=0.0):
        """Minutes the queue stays busy from `from_min` on; a removed person saves ~this much
        queue time in total for the people behind (fluid queue: shifts the busy period)."""
        i0 = rnd(from_min / STEP)
        for i in range(i0, len(F)):
            if F[i] < 0.5:
                return (i - i0) * STEP
        return (len(F) - i0) * STEP + F[-1]

    def p_accept_belief(self, reward, walk, net):
        logit = -2.77 + 0.227 * min(reward, 15) - 0.172 * walk + 0.08 * net
        return min(0.95, 1 / (1 + math.exp(-logit)))

    def candidates(self, s, F, obs, t, reserved, F_hi=None):
        k = self.k
        mu_s = obs["bars"][s]["mu"]
        npace = rnd(k["pace"] / STEP)
        ws = sum(F[s][: npace + 1]) / (npace + 1)  # wait a joiner faces during the pacing window
        out = []
        if k["allow_substitute"]:
            for d in self.BARS:
                if d == s or self.flag[d]:
                    continue
                walk, mu_d = self.W[s][d], obs["bars"][d]["mu"]
                wd = self.at(F[d], walk) + reserved.get(d, 0.0) / mu_d
                n_eq = (ws - wd - (walk + k["h"]) / k["r"]) / (1 / mu_s + 1 / mu_d)
                # worst pessimistic wait from arrival to 10 min after (the movers are still there)
                Fh = (F_hi or F)[d]
                i0 = min(len(Fh) - 1, max(0, rnd(walk / STEP)))
                wd_hi = max(Fh[i0: i0 + rnd(10 / STEP) + 1]) + reserved.get(d, 0.0) / mu_d
                room = k["util_max"] * obs["bars"][d]["cap"] - wd_hi * mu_d
                n = min(n_eq, room)
                if n >= 5:
                    net = ws - wd - walk / k["r"]
                    ext = self.busy_left(F[s]) - self.busy_left(F[d], walk)
                    out.append({"to": d, "kind": "bar", "n": n, "walk": walk, "net": net, "value": net + max(0.0, ext)})
        if k["allow_activation"]:
            for a in self.ACTS:
                fill = obs["activations"][a]["fill"]
                walk = self.W[s][a]
                room = (k["util_max"] - fill) * obs["activations"][a].get("cap", 0) - reserved.get(a, 0.0)
                back = walk + k["dwell"] + walk  # minutes until they're back at the source bar
                w_back = self.at(F[s], back)
                if w_back >= k["T_off"]:
                    continue  # source still busy when they return: deferring doesn't flatten anything
                # defer until the queue at return time would reach T_off
                n_later = (k["T_off"] - w_back) * mu_s / k["ret"]
                n_now = (max(F[s][: rnd(k["H"] / STEP) + 1]) - k["T_off"]) * mu_s
                n = min(n_later, n_now, room)
                if n >= 5:
                    net = ws - w_back - 2 * walk / k["r"] * 0.5  # walking to something fun counts half
                    ext = self.busy_left(F[s]) - k["ret"] * self.busy_left(F[s], back)
                    out.append({"to": a, "kind": "activation", "n": n, "walk": walk, "net": net, "value": net + max(0.0, ext)})
        return out

    def decide(self, obs, t, quests, profile):
        _bind(self, profile)
        k = self.k
        self.waits = {b: obs["bars"][b]["wait"] for b in self.BARS}
        self._share = None
        n_steps = rnd(k["H_long"] / STEP) + 1
        self._series = {b: [self.surge_model(profile, t + i * STEP, b, obs["set_end"], self.waits) for i in range(n_steps + 1)]
                        for b in self.BARS}
        for b in self.BARS:  # sensing: EWMA join rate; background learnt while no surge is predicted
            jr = obs["bars"][b]["join_rate"]
            self.lam[b] = jr if b not in self.lam else 0.5 * self.lam[b] + 0.5 * jr
            if b not in self.bg:
                self.bg[b] = jr
            elif self.surge_model(profile, t, b, obs["set_end"], self.waits) < 0.05 * max(1.0, self.bg[b]):
                self.bg[b] = 0.8 * self.bg[b] + 0.2 * jr
        for a in self.ACTS:
            obs["activations"][a]["cap"] = profile["activation_capacity"][a]
        # in-flight ledger: new accepts become expected arrivals at the destination (and returns)
        for q in quests:
            new = q.accepts - self.prev_accepts.get(q.uid, 0.0)
            self.prev_accepts[q.uid] = q.accepts
            if new > 0:
                walk = self.W[q.from_entity][q.to_entity]
                if q.kind == "bar":
                    self.ledger.append((t + walk, q.to_entity, new * k["complete"]))
                else:
                    self.ledger.append((t + 2 * walk + k["dwell"], q.from_entity, new * k["complete"] * k["ret"]))
        self.ledger = [x for x in self.ledger if x[0] > t]

        F = {b: self.forecast(obs, b, t, profile) for b in self.BARS}
        F_hi = {b: self.forecast(obs, b, t, profile, surge_mult=k["guard_mult"]) for b in self.BARS}
        nH = rnd(k["H"] / STEP) + 1
        self.peak = {b: max(F[b][:nH]) for b in self.BARS}  # read-only, for explanations (decision_card.py)
        for b in self.BARS:
            peak = max(F[b][:nH])
            if not self.flag[b] and peak >= k["T_on"]:
                self.flag[b] = True
                self.flips += 1
            elif self.flag[b] and peak <= k["T_off"]:
                self.flag[b] = False

        for q in quests:  # done early: the source cleared
            if not self.flag[q.from_entity]:
                q.closed = True
        quests = [q for q in quests if not q.closed]

        reserved = {}
        for s in sorted((b for b in self.BARS if self.flag[b]), key=lambda b: -max(F[b][:nH])):
            cands = self.candidates(s, F, obs, t, reserved, F_hi)
            if not cands:
                continue
            offers_pm = self.lam[s] * k["reach"]
            best = None
            for c in cands:  # pick destination AND reward together
                for r in k["rewards"]:
                    p = self.p_accept_belief(r, c["walk"], c["net"])
                    moved = min(c["n"], p * offers_pm * k["pace"]) * k["complete"]
                    score = moved * c["value"] - k["lam_r"] * r * moved
                    if best is None or score > best[0]:
                        best = (score, c, r, p)
            score, c, reward, p = best
            if score <= 0:
                continue
            cur = next((q for q in quests if q.from_entity == s), None)
            if cur is not None and cur.to_entity != c["to"]:
                keep = [x for x in cands if x["to"] == cur.to_entity]
                if keep:  # destination hysteresis: re-score the current one, switch only if clearly worse
                    kc = keep[0]
                    ks = max((min(kc["n"], self.p_accept_belief(r, kc["walk"], kc["net"]) * offers_pm * k["pace"])
                              * k["complete"] * (kc["value"] - k["lam_r"] * r), r) for r in k["rewards"])
                    if ks[0] * k["stick"] >= score:
                        c, reward = kc, ks[1]
                        p = self.p_accept_belief(reward, c["walk"], c["net"])
            n, d = c["n"], c["to"]
            reserved[d] = reserved.get(d, 0.0) + n
            existing = next((q for q in quests if q.from_entity == s), None)
            if k["db_compat"]:
                if existing and existing.to_entity == d:
                    continue  # can't resize a live quest; it closes at its cap or after `pace` min
                if existing:
                    existing.closed = True  # ops_close_quest, then propose the better destination
                    quests = [x for x in quests if x is not existing]
                low = n <= k["auto_low"]
                q = Quest(s, d, c["kind"], reward, max(1, rnd(n)), t, active_from=t if low else t + 1.0,
                          duration=max(k["pace"], 1.0))
                q.window = math.ceil(c["walk"] * 1.5) + 2
                q.now = t
                quests.append(q)
                self.created += 1
                continue
            if existing and existing.to_entity == d:
                q = existing
                q.cap, q.reward = q.accepts + n, reward
                q.expires = max(q.expires, t + 10)
            else:
                if existing:
                    existing.closed = True
                    quests = [x for x in quests if x is not existing]
                low = n <= k["auto_low"]
                q = Quest(s, d, c["kind"], reward, n, t, active_from=t if low else t + 1.0)
                q.window = math.ceil(c["walk"] * 1.5) + 2
                quests.append(q)
                self.created += 1
            q.offers_per_min = (n / k["pace"]) / max(p, 0.02)
            q.offer_budget = q.offers_per_min
            q.now = t
        return quests

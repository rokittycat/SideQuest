"""Per-seed evaluation, in parallel, with the statistics we publish: means, p10-p90, paired gaps.

One task = one (profile, scenario, seed): it runs no-quests, the current rule and the tuned planner on the
same random night (common random numbers) and returns the per-night numbers. Safety is judged on every
night, not on a mean: a single breach on any night disqualifies a config (see `breach_nights`).

Run as a library from tune.py / holdout.py. Default is 100 seeds (SAFETY_SEEDS).
"""
import statistics
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import BaselinePolicy, NoPolicy, V2Policy  # noqa: E402
from sim import objective, run  # noqa: E402

SAFETY_SEEDS = 100            # held-out nights per scenario for any safety claim (seeds 500..599)
HOLDOUT_START = 500
KEYS = ("saved_pct", "queue_pmin", "peak_wait", "moved", "lei", "flips", "quests", "breach_min", "J", "J_none")


def make(kind, cfg):
    if kind == "rule":
        return BaselinePolicy()
    if kind == "v2":
        return V2Policy(**(cfg or {}))
    raise ValueError(kind)


def night(args):
    """Run one night for every policy in `kinds`. Returns {kind: per-night stats}."""
    prof, stress, sd, kinds = args
    base = run(prof, NoPolicy(), sd, stress)
    out = {"none": {"queue_pmin": base["queue_pmin"], "peak_wait": base["peak_wait"]}}
    for name, (kind, cfg) in kinds.items():
        s = run(prof, make(kind, cfg), sd, stress)
        s["J"], s["J_none"] = objective(s), objective(base)
        s["saved_pct"] = 100 * (base["queue_pmin"] - s["queue_pmin"]) / base["queue_pmin"]
        out[name] = {k: s[k] for k in KEYS}
    return out


def pct(xs, p):
    xs = sorted(xs)
    i = (len(xs) - 1) * p
    lo = int(i)
    hi = min(lo + 1, len(xs) - 1)
    return xs[lo] + (xs[hi] - xs[lo]) * (i - lo)


def summarise(xs):
    return {"mean": statistics.fmean(xs), "p10": pct(xs, 0.1), "p90": pct(xs, 0.9)}


def evaluate_nights(profiles, scenarios, seeds, kinds, workers=None, jitter=None):
    """{(profile, scenario): {policy: [per-night dict, ...]}} with nights in seed order."""
    tasks, keys = [], []
    for prof in profiles:
        for sc, stress in scenarios.items():
            st = dict(stress)
            if jitter is not None:
                st.setdefault("set_jitter", jitter)
            for sd in seeds:
                tasks.append((prof, st, sd, kinds))
                keys.append((prof, sc))
    with ProcessPoolExecutor(max_workers=workers) as ex:
        res = list(ex.map(night, tasks, chunksize=4))
    out = {}
    for key, r in zip(keys, res):
        d = out.setdefault(key, {})
        for pol, v in r.items():
            d.setdefault(pol, []).append(v)
    return out


def digest(nights):
    """Per (profile, scenario): for every policy, mean and p10-p90 of each metric, plus paired comparisons."""
    out = {}
    for key, pols in nights.items():
        row = {"n": len(pols["none"]), "policies": {}}
        for name, rows in pols.items():
            if name == "none":
                continue
            row["policies"][name] = {k: summarise([r[k] for r in rows]) for k in KEYS if k in rows[0]}
            row["policies"][name]["breach_nights"] = sum(1 for r in rows if r["breach_min"] > 0)
            row["policies"][name]["worst_breach_min"] = max(r["breach_min"] for r in rows)
        row["none"] = {k: summarise([r[k] for r in pols["none"]]) for k in ("queue_pmin", "peak_wait")}
        names = [n for n in pols if n != "none"]
        if "rule" in pols and len(names) > 1:
            for name in names:
                if name == "rule":
                    continue
                gap = [a["saved_pct"] - b["saved_pct"] for a, b in zip(pols[name], pols["rule"])]
                sd = statistics.pstdev(gap) if len(gap) > 1 else 0
                row["policies"][name]["vs_rule"] = {
                    "gap_pts": summarise(gap), "gap_ci95": 1.96 * sd / len(gap) ** 0.5,
                    "nights_better": sum(1 for g in gap if g > 0),
                    "lei_ratio": row["policies"][name]["lei"]["mean"] / max(1e-9, row["policies"]["rule"]["lei"]["mean"]),
                    "cheaper_nights": sum(1 for a, b in zip(pols[name], pols["rule"]) if a["lei"] < b["lei"]),
                }
        out[f"{key[0]}/{key[1]}"] = row
    return out


def breach_nights(nights, policy):
    """Nights with any breach, per scenario, for one policy."""
    return {f"{k[0]}/{k[1]}": sum(1 for r in p[policy] if r["breach_min"] > 0) for k, p in nights.items()}

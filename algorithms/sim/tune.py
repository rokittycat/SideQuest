"""Tune V2Policy against the simulator (doc 08): random search, common random numbers,
robustness across stress scenarios, zero tolerance for density breaches.

Run:  python -I -X utf8 algorithms/sim/tune.py [n_configs] [n_seeds]
Writes algorithms/data/tuning-results.json
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import BaselinePolicy, NoPolicy, V2Policy  # noqa: E402
from sim import objective, run  # noqa: E402

SCENARIOS = {
    "nominal": {},
    "big-crowd": {"crowd": 1.3},
    "huge-crowd": {"crowd": 1.5},  # safety margin: a config that only just avoids breaching at 1.3x breached on held-out seeds
    "low-acceptance": {"acceptance": 0.4},
    "noisy-sensors": {"noise": 0.35},
    "low-reach": {"reach": 0.25},  # half as many joiners tap the queue-entrance reader as the engine assumes
}
PROFILES = ["beach-please", "nibiru"]
SPACE = {
    "T_on": (9.0, 16.0), "T_off": (4.0, 9.0), "h": (0.5, 4.0), "pace": (2.0, 8.0),
    "stick": (1.0, 2.0), "auto_low": (60, 300), "guard_mult": (1.0, 2.5),
}
REWARD_SETS = [(0, 5, 10, 15), (0, 5, 10), (0, 10), (10,)]


_NONE = {}


def evaluate(make, seeds):
    """Returns {(profile, scenario): mean stats} and the mean saving vs no quests."""
    out = {}
    for prof in PROFILES:
        for sc, stress in SCENARIOS.items():
            agg = None
            for sd in seeds:
                key = (prof, sc, sd)
                if key not in _NONE:  # the no-quest reference never changes: simulate it once
                    _NONE[key] = run(prof, NoPolicy(), sd, stress)
                base = _NONE[key]
                s = run(prof, make(), sd, stress)
                s["J"] = objective(s)
                s["J_none"] = objective(base)
                s["saved_pct"] = 100 * (base["queue_pmin"] - s["queue_pmin"]) / base["queue_pmin"]
                if agg is None:
                    agg = {k: 0.0 for k, v in s.items() if isinstance(v, (int, float))}
                for k in agg:
                    agg[k] += s[k] / len(seeds)
            out[(prof, sc)] = {k: round(v, 2) for k, v in agg.items()}
    return out


def score(res):
    """Mean relative J improvement over 'none'; the worst scenario counts double (robustness).
    Any breach disqualifies."""
    if any(v["breach_min"] > 0 for v in res.values()):
        return -1e9
    rel = [(v["J_none"] - v["J"]) / v["J_none"] for v in res.values()]
    return sum(rel) / len(rel) + min(rel)


def main():
    n_cfg = int(sys.argv[1]) if len(sys.argv) > 1 else 40
    n_seed = int(sys.argv[2]) if len(sys.argv) > 2 else 6
    seeds = list(range(100, 100 + n_seed))
    rng = random.Random(7)
    results = {}
    results["baseline"] = evaluate(BaselinePolicy, seeds)
    results["v2-default"] = evaluate(V2Policy, seeds)
    print(f"baseline   score={score(results['baseline']):+.4f}")
    print(f"v2-default score={score(results['v2-default']):+.4f}")
    best = ("v2-default", V2Policy.DEFAULTS, score(results["v2-default"]))
    for i in range(n_cfg):
        cfg = {k: (rng.uniform(*b) if isinstance(b[0], float) else rng.randint(*b)) for k, b in SPACE.items()}
        if cfg["T_off"] >= cfg["T_on"] - 1:
            cfg["T_off"] = cfg["T_on"] - 2
        cfg["rewards"] = rng.choice(REWARD_SETS)
        res = evaluate(lambda: V2Policy(**cfg), seeds)
        sc = score(res)
        if sc > best[2]:
            best = (f"cfg{i}", cfg, sc)
            results["v2-tuned"] = res
            print(f"  new best cfg{i} score={sc:+.4f} {cfg}")
    if "v2-tuned" not in results:
        results["v2-tuned"] = results["v2-default"]
    out = {
        "seeds": seeds, "scenarios": SCENARIOS, "best_config": best[1], "best_score": best[2],
        "scores": {k: score(v) for k, v in results.items()},
        "results": {name: {f"{p}/{s}": v for (p, s), v in res.items()} for name, res in results.items()},
    }
    path = HERE.parent / "data" / "tuning-results.json"
    path.write_text(json.dumps(out, indent=1, default=list), encoding="utf8")
    print("wrote", path)
    print(f"\n{'policy':11s} {'profile/scenario':28s} {'saved%':>7s} {'peakW':>6s} {'moved':>6s} {'lei':>7s} {'flips':>5s} {'quests':>6s} {'breach':>6s}")
    for name in ("baseline", "v2-default", "v2-tuned"):
        for key, v in out["results"][name].items():
            print(f"{name:11s} {key:28s} {v['saved_pct']:7.1f} {v['peak_wait']:6.1f} {v['moved']:6.0f} {v['lei']:7.0f} {v['flips']:5.1f} {v['quests']:6.1f} {v['breach_min']:6.1f}")


if __name__ == "__main__":
    main()

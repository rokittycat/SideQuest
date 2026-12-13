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
from robust import SAFETY_SEEDS, HOLDOUT_START, evaluate_nights  # noqa: E402

SCENARIOS = {
    "nominal": {},
    "big-crowd": {"crowd": 1.3},
    "huge-crowd": {"crowd": 1.5},  # safety margin: a config that only just avoids breaching at 1.3x breached on held-out seeds
    "low-acceptance": {"acceptance": 0.4},
    "noisy-sensors": {"noise": 0.35},
    "low-reach": {"reach": 0.25},  # half as many joiners tap the queue-entrance reader as the engine assumes
}
PROFILES = ["beach-please", "nibiru"]
JITTER = 5.0  # sets really end up to +-5 min off the published time (the engine only sees the published one)
SPACE = {
    "T_on": (9.0, 16.0), "T_off": (4.0, 9.0), "h": (0.5, 4.0), "pace": (2.0, 8.0),
    "stick": (1.0, 2.0), "auto_low": (60, 300), "guard_mult": (1.0, 2.5),
}
REWARD_SETS = [(0, 5, 10, 15), (0, 5, 10), (0, 10), (10,)]


def evaluate(make, seeds, kind=None, cfg=None, jitter=None):
    """Returns {(profile, scenario): mean stats} (means over `seeds`). Runs nights in parallel.
    `make` is only used to name the policy; pass kind/cfg ("rule" or "v2"+config) so workers can rebuild it."""
    if kind is None:
        kind, cfg = ("rule", None) if make is BaselinePolicy else ("v2", getattr(make, "cfg", None))
    nights = evaluate_nights(PROFILES, SCENARIOS, seeds, {"p": (kind, cfg)}, jitter=jitter)
    out = {}
    for key, pols in nights.items():
        rows = pols["p"]
        out[key] = {k: round(sum(r[k] for r in rows) / len(rows), 2) for k in rows[0]}
        out[key]["breach_nights"] = sum(1 for r in rows if r["breach_min"] > 0)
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
    results["baseline"] = evaluate(BaselinePolicy, seeds, jitter=JITTER)
    dflt = dict(V2Policy.DEFAULTS, allow_substitute=False)
    results["v2-default"] = evaluate(None, seeds, "v2", dflt, jitter=JITTER)
    print(f"baseline   score={score(results['baseline']):+.4f}")
    print(f"v2-default score={score(results['v2-default']):+.4f}")
    best = ("v2-default", dflt, score(results["v2-default"]))
    for i in range(n_cfg):
        cfg = {k: (rng.uniform(*b) if isinstance(b[0], float) else rng.randint(*b)) for k, b in SPACE.items()}
        if cfg["T_off"] >= cfg["T_on"] - 1:
            cfg["T_off"] = cfg["T_on"] - 2
        cfg["rewards"] = rng.choice(REWARD_SETS)
        cfg["allow_substitute"] = False  # substitute quests were what breached on 100 held-out seeds (doc 11)
        res = evaluate(None, seeds, "v2", cfg, jitter=JITTER)
        sc = score(res)
        if sc > best[2]:
            best = (f"cfg{i}", cfg, sc)
            results["v2-tuned"] = res
            print(f"  new best cfg{i} score={sc:+.4f} {cfg}", flush=True)
    if "v2-tuned" not in results:
        results["v2-tuned"] = results["v2-default"]
    # Safety gate: the search only sees a handful of seeds, so the winner must also have ZERO breach nights
    # on SAFETY_SEEDS held-out nights (seeds 500..) in every scenario. Otherwise it is not published.
    hold = list(range(HOLDOUT_START, HOLDOUT_START + SAFETY_SEEDS))
    gate = evaluate(None, hold, "v2", best[1], jitter=JITTER)
    bad = {k: v["breach_nights"] for k, v in gate.items() if v["breach_nights"]}
    print("safety gate on", len(hold), "held-out seeds:", "PASS (0 breach nights)" if not bad else f"FAIL {bad}")
    if bad:
        raise SystemExit("tuned config breaches on held-out nights; not writing tuning-results.json")
    out = {
        "seeds": seeds, "set_jitter": JITTER, "safety_seeds": [hold[0], hold[-1]], "scenarios": SCENARIOS, "best_config": best[1], "best_score": best[2],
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

"""Evaluate baseline / V2 default / V2 tuned on seeds the tuner never saw.

Run:  python -I -X utf8 algorithms/sim/holdout.py [n_seeds]
Writes algorithms/data/holdout-results.json and prints the table used in 11-simulation-results.md
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import BaselinePolicy, V2Policy  # noqa: E402
from tune import evaluate, score  # noqa: E402

if __name__ == "__main__":
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 12
    seeds = list(range(500, 500 + n))
    tuned = json.loads((HERE.parent / "data" / "tuning-results.json").read_text(encoding="utf8"))["best_config"]
    rows = {"current rule": evaluate(BaselinePolicy, seeds), "v2 default": evaluate(V2Policy, seeds),
            "v2 tuned": evaluate(lambda: V2Policy(**tuned), seeds)}
    out = {"seeds": seeds, "tuned": tuned, "scores": {k: score(v) for k, v in rows.items()},
           "results": {k: {f"{p}/{s}": v for (p, s), v in r.items()} for k, r in rows.items()}}
    (HERE.parent / "data" / "holdout-results.json").write_text(json.dumps(out, indent=1), encoding="utf8")
    print("score (mean rel. J gain + worst scenario; >0 beats no quests):", {k: round(v, 4) for k, v in out["scores"].items()})
    print(f"| policy | event / scenario | queue time saved | peak wait | people moved | lei paid | flag flips | quests | breach min |")
    print("|---|---|---|---|---|---|---|---|---|")
    for name, r in out["results"].items():
        for key, v in r.items():
            print(f"| {name} | {key} | {v['saved_pct']:.1f}% | {v['peak_wait']:.1f} | {v['moved']:.0f} | {v['lei']:.0f} | {v['flips']:.1f} | {v['quests']:.1f} | {v['breach_min']:.1f} |")

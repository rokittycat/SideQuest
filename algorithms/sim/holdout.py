"""Evaluate the current rule / V2 default / V2 tuned on nights the tuner never saw (seeds 500..599).

Run:  python -I -X utf8 algorithms/sim/holdout.py [n_seeds=100] [jitter ...]
      jitter = max minutes a set ends off its published time (default: 0 and 5, both are reported).
Writes algorithms/data/holdout-results.json (machine-readable: mean, p10, p90 per metric, paired gaps,
breach nights, per night) and prints the tables used in 11-simulation-results.md.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import V2Policy  # noqa: E402
from robust import HOLDOUT_START, SAFETY_SEEDS, digest, evaluate_nights  # noqa: E402
from tune import PROFILES, SCENARIOS  # noqa: E402

DATA = HERE.parent / "data"


def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else SAFETY_SEEDS
    jitters = [float(x) for x in sys.argv[2:]] or [0.0, 5.0]
    seeds = list(range(HOLDOUT_START, HOLDOUT_START + n))
    tuned = json.loads((DATA / "tuning-results.json").read_text(encoding="utf8"))["best_config"]
    kinds = {"rule": ("rule", None), "v2 default": ("v2", None), "v2 tuned": ("v2", tuned),
             # same planner, but it may only send information (reward 0): what the gain is without partner items
             "v2 tuned, info only": ("v2", dict(tuned, rewards=[0]))}
    out = {"seeds": [seeds[0], seeds[-1]], "n_seeds": n, "tuned": tuned, "v2_default": V2Policy.DEFAULTS,
           "scenarios": SCENARIOS, "by_jitter": {}, "nights": {}}
    for jit in jitters:
        nights = evaluate_nights(PROFILES, SCENARIOS, seeds, kinds, jitter=jit if jit else None)
        out["by_jitter"][str(jit)] = digest(nights)
        out["nights"][str(jit)] = {f"{k[0]}/{k[1]}": {p: [{m: round(v, 2) for m, v in r.items()} for r in rows]
                                                    for p, rows in pols.items()} for k, pols in nights.items()}
        print(f"\n### set-end jitter +-{jit:g} min, {n} held-out nights per row (mean [p10-p90])\n")
        print("| event / scenario | policy | queue time saved | gap vs rule (pts) | nights better | lei paid | quests | flips | breach nights |")
        print("|---|---|---|---|---|---|---|---|---|")
        for key, row in out["by_jitter"][str(jit)].items():
            for name, p in row["policies"].items():
                f = lambda m, d=1: f"{p[m]['mean']:.{d}f} [{p[m]['p10']:.{d}f}-{p[m]['p90']:.{d}f}]"  # noqa: E731
                vs = p.get("vs_rule")
                gap = f"{vs['gap_pts']['mean']:+.1f} ± {vs['gap_ci95']:.1f}" if vs else ""
                better = f"{vs['nights_better']}/{n}" if vs else ""
                print(f"| {key} | {name} | {f('saved_pct')}% | {gap} | {better} | {f('lei', 0)} | {p['quests']['mean']:.1f} | {p['flips']['mean']:.1f} | {p['breach_nights']}/{n} |")
    (DATA / "holdout-results.json").write_text(json.dumps(out, indent=1), encoding="utf8")
    print("\nwrote", DATA / "holdout-results.json")


if __name__ == "__main__":
    main()

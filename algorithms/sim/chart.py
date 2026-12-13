"""Pitch chart: worst bar wait over the simulated night for no quests / current rule / V2 tuned.
Averaged over seeds so one lucky run doesn't carry the story.

Run:  python -I -X utf8 algorithms/sim/chart.py [beach-please|nibiru] [n_seeds]
Writes algorithms/data/chart-<profile>.svg
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import BaselinePolicy, NoPolicy, V2Policy  # noqa: E402
from sim import DT, T_SET, run  # noqa: E402

COLORS = {"No quests": "#9aa0a6", "Current rule": "#e8710a", "SideQuest planner v2": "#1a73e8"}


def mean_trace(make, profile, seeds):
    acc = None
    for sd in seeds:
        tr = run(profile, make(), sd, trace=True)["trace"]
        worst = [max(tr[b][i] for b in tr) for i in range(len(next(iter(tr.values()))))]
        acc = worst if acc is None else [a + w for a, w in zip(acc, worst)]
    return [a / len(seeds) for a in acc]


def svg(series, title, subtitle):
    W, H, L, R, T, B = 760, 360, 56, 20, 64, 44
    n = len(next(iter(series.values())))
    ymax = max(5.0, max(max(v) for v in series.values()) * 1.1)
    x = lambda i: L + (W - L - R) * i / (n - 1)  # noqa: E731
    y = lambda v: T + (H - T - B) * (1 - v / ymax)  # noqa: E731
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" font-family="system-ui,sans-serif">',
           f'<rect width="{W}" height="{H}" fill="#fff"/>',
           f'<text x="{L}" y="26" font-size="17" font-weight="600" fill="#202124">{title}</text>',
           f'<text x="{L}" y="46" font-size="12" fill="#5f6368">{subtitle}</text>']
    for v in range(0, int(ymax) + 1, 5):
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{y(v):.1f}" y2="{y(v):.1f}" stroke="#e8eaed"/>')
        out.append(f'<text x="{L - 8}" y="{y(v) + 4:.1f}" font-size="11" text-anchor="end" fill="#5f6368">{v}′</text>')
    set_i = round(T_SET / DT)
    out.append(f'<line x1="{x(set_i):.1f}" x2="{x(set_i):.1f}" y1="{T}" y2="{H - B}" stroke="#202124" stroke-dasharray="4 4"/>')
    out.append(f'<text x="{x(set_i) + 6:.1f}" y="{T + 12}" font-size="11" fill="#202124">set ends</text>')
    for m in range(0, int(n * DT) + 1, 10):
        out.append(f'<text x="{x(round(m / DT)):.1f}" y="{H - B + 18}" font-size="11" text-anchor="middle" fill="#5f6368">{m - int(T_SET):+d} min</text>')
    lx = W - R - 150
    for k, (name, vals) in enumerate(series.items()):
        pts = " ".join(f"{x(i):.1f},{y(v):.1f}" for i, v in enumerate(vals) if i % 2 == 0)
        out.append(f'<polyline points="{pts}" fill="none" stroke="{COLORS[name]}" stroke-width="2.5"/>')
        out.append(f'<line x1="{lx}" x2="{lx + 18}" y1="{T + 10 + 18 * k}" y2="{T + 10 + 18 * k}" stroke="{COLORS[name]}" stroke-width="3"/>')
        out.append(f'<text x="{lx + 24}" y="{T + 14 + 18 * k}" font-size="12" fill="#202124">{name} (peak {max(vals):.1f}′)</text>')
    out.append(f'<text x="{L}" y="{H - 6}" font-size="11" fill="#5f6368">Worst bar wait (min), mean of seeds. Simulated on the real site geometry; numbers are model output, not measurements.</text>')
    out.append("</svg>")
    return "\n".join(out)


if __name__ == "__main__":
    profile = sys.argv[1] if len(sys.argv) > 1 else "beach-please"
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 10
    seeds = list(range(500, 500 + n))
    res_path = HERE.parent / "data" / "tuning-results.json"
    tuned = json.loads(res_path.read_text(encoding="utf8"))["best_config"] if res_path.exists() else {}
    series = {
        "No quests": mean_trace(NoPolicy, profile, seeds),
        "Current rule": mean_trace(BaselinePolicy, profile, seeds),
        "SideQuest planner v2": mean_trace(lambda: V2Policy(**tuned), profile, seeds),
    }
    title = {"beach-please": "Beach, Please! Saturday: Main Stage headliner ends",
             "nibiru": "NIBIRU night: Center Stage set ends"}[profile]
    out = HERE.parent / "data" / f"chart-{profile}.svg"
    out.write_text(svg(series, title, f"4 bars nearest the stages, {n} simulated nights each (held-out seeds {seeds[0]}–{seeds[-1]})"), encoding="utf8")
    print("wrote", out, {k: round(max(v), 1) for k, v in series.items()})

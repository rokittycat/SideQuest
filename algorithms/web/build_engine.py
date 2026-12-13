"""Builds algorithms/web/engine.html: one static, self-contained page (no build step, no network).

Run:  python -I -X utf8 algorithms/web/build_engine.py
Reads data/holdout-results.json (numbers), runs the simulator on the held-out seeds for the wait
curves, embeds data/flow-beach-please.png. Re-run after sim/holdout.py so the page never drifts from the results.
"""
import base64
import html
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ALG = HERE.parent
sys.path.insert(0, str(ALG / "sim"))
from chart import mean_trace  # noqa: E402
from policy import BaselinePolicy, NoPolicy, V2Policy  # noqa: E402
from sim import DT, T_SET  # noqa: E402

H = json.loads((ALG / "data" / "holdout-results.json").read_text(encoding="utf8"))
TUNED, N = H["tuned"], H["n_seeds"]
SEEDS = list(range(H["seeds"][0], H["seeds"][1] + 1))
J0, J5 = H["by_jitter"]["0.0"], H["by_jitter"]["5.0"]
BP, NB = "beach-please", "nibiru"
RULE, V2, INFO = "rule", "v2 tuned", "v2 tuned, info only"
FLOW = json.loads((ALG / "data" / "flow-beach-please.json").read_text(encoding="utf8"))
FLOW_UNV = json.loads((ALG / "data" / "flow-beach-please-lidl-gap-open.json").read_text(encoding="utf8"))
SCEN = ["nominal", "big-crowd", "huge-crowd", "low-acceptance", "noisy-sensors", "low-reach"]
SCEN_NAME = {"nominal": "Nominal", "big-crowd": "Crowd 1.3×", "huge-crowd": "Crowd 1.5×", "low-acceptance": "Fewer accept",
             "noisy-sensors": "Noisy sensors", "low-reach": "Fewer tap"}


def pct(x):
    return f"{x:.1f}%"


def cell(J, prof, sc, pol):
    return J[f"{prof}/{sc}"]["policies"][pol]


def rng(m, d=1, unit="%"):
    return f"{m['mean']:.{d}f}{unit} [{m['p10']:.{d}f}–{m['p90']:.{d}f}]"


def breach_total(J, pol):
    return sum(cell(J, p, s, pol)["breach_nights"] for p in (BP, NB) for s in SCEN)


# ---------------------------------------------------------------- chart (inline SVG, responsive)
def wait_chart(series):
    W, Hh, L, Rr, T, B = 720, 400, 56, 16, 20, 46
    n = len(next(iter(series.values())))
    ymax = max(5.0, max(max(v) for v in series.values()) * 1.12)
    x = lambda i: L + (W - L - Rr) * i / (n - 1)  # noqa: E731
    y = lambda v: T + (Hh - T - B) * (1 - v / ymax)  # noqa: E731
    col = {"No quests": "#9a96a8", "Current rule": "#f59e0b", "SideQuest planner": "#ff2fa8"}
    o = [f'<svg viewBox="0 0 {W} {Hh}" role="img" aria-label="Worst bar wait over the night for three policies">']
    for v in range(0, int(ymax) + 1, 5):
        o.append(f'<line x1="{L}" x2="{W - Rr}" y1="{y(v):.1f}" y2="{y(v):.1f}" class="grid"/>')
        o.append(f'<text x="{L - 8}" y="{y(v) + 4:.1f}" text-anchor="end" class="tick">{v}</text>')
    s = round(T_SET / DT)
    o.append(f'<line x1="{x(s):.1f}" x2="{x(s):.1f}" y1="{T}" y2="{Hh - B}" class="set"/>')
    o.append(f'<text x="{x(s) + 6:.1f}" y="{T + 12}" class="tick">set ends</text>')
    for m in range(0, int(n * DT) + 1, 10):
        o.append(f'<text x="{x(round(m / DT)):.1f}" y="{Hh - B + 24}" text-anchor="middle" class="tick">{m - int(T_SET):+d}</text>')
    o.append(f'<text x="{L}" y="{Hh - 6}" class="tick">minutes from the end of the set</text>')
    for name, vals in series.items():
        pts = " ".join(f"{x(i):.1f},{y(v):.1f}" for i, v in enumerate(vals) if i % 2 == 0)
        o.append(f'<polyline points="{pts}" fill="none" stroke="{col[name]}" stroke-width="{3 if name.startswith("SideQ") else 2}" stroke-linejoin="round"/>')
    o.append("</svg>")
    legend = "".join(f'<span><i style="background:{col[k]}"></i>{k} <b>(peak {max(v):.0f} min)</b></span>' for k, v in series.items())
    return "\n".join(o), legend


# ---------------------------------------------------------------- range plot (inline SVG, responsive)
def range_plot(J, prof, title):
    W, row, L, Rr, T = 720, 46, 128, 18, 30
    Hh = T + row * len(SCEN) + 34
    xmax = 25.0
    x = lambda v: L + (W - L - Rr) * max(0, min(v, xmax)) / xmax  # noqa: E731
    o = [f'<svg viewBox="0 0 {W} {Hh}" role="img" aria-label="{html.escape(title)}: queue time saved, mean and middle 80% of nights, planner and simple rule">']
    o.append(f'<text x="{L}" y="16" class="tick" style="font-weight:700">{html.escape(title)}</text>')
    for v in range(0, int(xmax) + 1, 5):
        o.append(f'<line x1="{x(v):.1f}" x2="{x(v):.1f}" y1="{T - 6}" y2="{Hh - 30}" class="grid"/>')
        o.append(f'<text x="{x(v):.1f}" y="{Hh - 10}" text-anchor="middle" class="tick">{v}%</text>')
    for i, sc in enumerate(SCEN):
        y0 = T + i * row
        o.append(f'<text x="{L - 10}" y="{y0 + 24}" text-anchor="end" class="tick">{SCEN_NAME[sc]}</text>')
        for k, (pol, col) in enumerate(((RULE, "#f59e0b"), (V2, "#ff2fa8"))):
            m = cell(J, prof, sc, pol)["saved_pct"]
            yy = y0 + 12 + k * 14
            o.append(f'<line x1="{x(m["p10"]):.1f}" x2="{x(m["p90"]):.1f}" y1="{yy}" y2="{yy}" stroke="{col}" stroke-width="6" stroke-linecap="round" opacity=".38"/>')
            o.append(f'<circle cx="{x(m["mean"]):.1f}" cy="{yy}" r="5.5" fill="{col}" stroke="#fff" stroke-width="1.5"/>')
    o.append("</svg>")
    return "\n".join(o)


def table(J, prof):
    o = ["<thead><tr><th></th><th>Policy</th><th>Queue time saved</th><th>Gap vs rule (pts)</th><th>Better on</th><th>Reward cost (lei)</th><th>Quests</th><th>Flag flips</th><th>Breach nights</th></tr></thead><tbody>"]
    for sc in SCEN:
        for pol, label in ((RULE, "Simple rule"), (V2, "Planner")):
            p = cell(J, prof, sc, pol)
            vs = p.get("vs_rule")
            gap = f"{vs['gap_pts']['mean']:+.1f} ± {vs['gap_ci95']:.1f}" if vs else ""
            better = f"{vs['nights_better']}/{N}" if vs else ""
            hl = ' class="hl"' if vs else ""
            first = f'<th rowspan="2">{SCEN_NAME[sc]}</th>' if pol == RULE else ""
            o.append(f"<tr>{first}<td style=\"text-align:left\">{label}</td><td{hl}>{rng(p['saved_pct'])}</td><td>{gap}</td><td>{better}</td>"
                     f"<td>{rng(p['lei'], 0, '')}</td><td>{p['quests']['mean']:.0f}</td><td>{p['flips']['mean']:.1f}</td><td>{p['breach_nights']}/{N}</td></tr>")
    o.append("</tbody>")
    return "".join(o)


def png64(p):
    return base64.b64encode(p.read_bytes()).decode()


def main():
    seeds = SEEDS[:10]
    tr = {"No quests": mean_trace(NoPolicy, BP, seeds), "Current rule": mean_trace(BaselinePolicy, BP, seeds),
          "SideQuest planner": mean_trace(lambda: V2Policy(**TUNED), BP, seeds)}
    chart, legend = wait_chart(tr)
    a, b = cell(J0, BP, "nominal", RULE), cell(J0, BP, "nominal", V2)
    vs = b["vs_rule"]
    lei_chg = 100 * (b["lei"]["mean"] - a["lei"]["mean"]) / a["lei"]["mean"]
    nights = 2 * 12 * N
    bn_v2 = breach_total(J0, V2) + breach_total(J5, V2)
    bn_cur0, bn_cur5 = breach_total(J0, RULE), breach_total(J5, RULE)
    faleza = next(o for o in FLOW["openings"] if o["opening"].endswith("faleza"))
    faleza_u = next(o for o in FLOW_UNV["openings"] if o["opening"].endswith("faleza"))
    wins = sum(1 for p in (BP, NB) for s_ in SCEN if cell(J0, p, s_, V2)["vs_rule"]["gap_pts"]["mean"] > 0)
    claim = (f"The planner saves {pct(b['saved_pct']['mean'])} of queueing time against {pct(a['saved_pct']['mean'])} for the simple rule, "
             f"and is the better of the two on {vs['nights_better']} of {N} nights. It costs {abs(lei_chg):.0f}% {'more' if lei_chg > 0 else 'less'} "
             f"in partner items and changes its busy flag about {a['flips']['mean'] / b['flips']['mean']:.0f}x less often ({b['flips']['mean']:.1f} against {a['flips']['mean']:.1f} a night).")
    bj, rj = cell(J5, BP, "nominal", V2), cell(J5, BP, "nominal", RULE)
    nj, nr = cell(J5, NB, "nominal", V2), cell(J5, NB, "nominal", RULE)
    ib, inb = cell(J0, BP, "nominal", INFO), cell(J0, NB, "nominal", INFO)
    qsave = a_none = None
    none_q = J0[f"{BP}/nominal"]["none"]["queue_pmin"]["mean"]
    qmin = none_q * b["saved_pct"]["mean"] / 100
    page = TEMPLATE
    rep = {
        "CLAIM": claim, "NSEEDS": str(N), "SEED_RANGE": f"{SEEDS[0]}–{SEEDS[-1]}",
        "SAVED_V2": pct(b["saved_pct"]["mean"]), "SAVED_CUR": pct(a["saved_pct"]["mean"]),
        "RANGE_V2": f"{b['saved_pct']['p10']:.1f}–{b['saved_pct']['p90']:.1f}%", "RANGE_CUR": f"{a['saved_pct']['p10']:.1f}–{a['saved_pct']['p90']:.1f}%",
        "BETTER": str(vs["nights_better"]), "GAP": f"{vs['gap_pts']['mean']:+.1f} ± {vs['gap_ci95']:.1f}",
        "LEI_BIG": f"{'+' if lei_chg > 0 else '−'}{abs(lei_chg):.0f}%", "LEI_WORD": "more" if lei_chg > 0 else "less",
        "LEI_V2": f"{b['lei']['mean']:,.0f}", "LEI_CUR": f"{a['lei']['mean']:,.0f}",
        "Q_V2": f"{b['quests']['mean']:.0f}", "Q_CUR": f"{a['quests']['mean']:.0f}",
        "FLIPS_V2": f"{b['flips']['mean']:.1f}", "FLIPS_CUR": f"{a['flips']['mean']:.1f}",
        "BREACH_LINE": f"No density breach in any of {nights:,} planner nights." if bn_v2 == 0 else f"{bn_v2} breach nights in {nights:,}.",
        "BREACH_CUR": f"{bn_cur0 + bn_cur5} of {nights:,}",
        "J_SAVED_V2": pct(bj["saved_pct"]["mean"]), "J_SAVED_CUR": pct(rj["saved_pct"]["mean"]),
        "J_GAP": f"{bj['vs_rule']['gap_pts']['mean']:+.1f}", "J_BETTER": str(bj["vs_rule"]["nights_better"]),
        "J_NB_GAP": f"{nj['vs_rule']['gap_pts']['mean'] + 0.0:+.1f}".replace("-0.0", "0.0").replace("+0.0", "0.0"), "J_NB_V2": pct(nj["saved_pct"]["mean"]), "J_NB_CUR": pct(nr["saved_pct"]["mean"]),
        "J_BREACH": str(breach_total(J5, V2)), "J_NIGHTS": f"{12 * N:,}",
        "INFO_SAVED": pct(ib["saved_pct"]["mean"]), "INFO_NB_SAVED": pct(inb["saved_pct"]["mean"]), "NB_SAVED_V2": pct(cell(J0, NB, "nominal", V2)["saved_pct"]["mean"]),
        "LEI_PER_MIN": f"{b['lei']['mean'] / qmin:.2f}", "QMIN_SAVED": f"{qmin:,.0f}", "MOVED": f"{b['moved']['mean']:.0f}",
        "RANGE_BP0": range_plot(J0, BP, "Beach, Please!, sets end on time"), "RANGE_NB0": range_plot(J0, NB, "NIBIRU, sets end on time"),
        "RANGE_BP5": range_plot(J5, BP, "Beach, Please!, sets end up to 5 min off"), "RANGE_NB5": range_plot(J5, NB, "NIBIRU, sets end up to 5 min off"),
        "TABLE_BP0": table(J0, BP), "TABLE_NB0": table(J0, NB), "TABLE_BP5": table(J5, BP), "TABLE_NB5": table(J5, NB),
        "PEAK_V2": f"{max(tr['SideQuest planner']):.0f}", "PEAK_NONE": f"{max(tr['No quests']):.0f}",
        "CHART": chart, "LEGEND": legend,
        "FLOW_IMG": png64(ALG / "data" / "flow-beach-please.png"),
        "FALEZA": f"{faleza['share']:.0%}", "FALEZA_U": f"{faleza_u['share']:.0%}",
        "T_ON": f"{TUNED['T_on']:.1f}", "PACE": f"{TUNED['pace']:.1f}", "GUARD": f"{TUNED['guard_mult']:.2f}",
        "REWARDS": ", ".join(str(r) for r in TUNED["rewards"]),
    }
    for k, v in rep.items():
        page = page.replace("{{" + k + "}}", v)
    assert "{{" not in page, page[page.index("{{"):][:60]
    (HERE / "engine.html").write_text(page, encoding="utf8")
    print("wrote", HERE / "engine.html", len(page) // 1024, "KB")
    write_ranges(a, b, vs, J0, J5, qmin)


def write_ranges(a, b, vs, J0, J5, qmin):
    """algorithms/RANGES.md + data/ranges.json: the headline numbers with ranges, for the intro and the README."""
    def line(J, prof, sc):
        p, r = cell(J, prof, sc, V2), cell(J, prof, sc, RULE)
        v = p["vs_rule"]
        return {"saved_planner": p["saved_pct"], "saved_rule": r["saved_pct"], "gap_pts": v["gap_pts"]["mean"], "gap_ci95": v["gap_ci95"],
                "nights_better": v["nights_better"], "n": N, "lei_planner": p["lei"], "lei_rule": r["lei"], "quests_planner": p["quests"]["mean"],
                "quests_rule": r["quests"]["mean"], "flips_planner": p["flips"]["mean"], "flips_rule": r["flips"]["mean"],
                "breach_nights_planner": p["breach_nights"], "breach_nights_rule": r["breach_nights"]}
    out = {"n_nights_per_scenario": N, "seeds": [SEEDS[0], SEEDS[-1]], "note": "mean with p10-p90 over held-out simulated nights; saved = queue-minutes saved against no quests",
           "headline_beach_please_nominal": line(J0, BP, "nominal"), "headline_nibiru_nominal": line(J0, NB, "nominal"),
           "set_end_jitter_5min_beach_please_nominal": line(J5, BP, "nominal"), "set_end_jitter_5min_nibiru_nominal": line(J5, NB, "nominal"),
           "info_only_beach_please_nominal": cell(J0, BP, "nominal", INFO)["saved_pct"], "info_only_nibiru_nominal": cell(J0, NB, "nominal", INFO)["saved_pct"],
           "queue_minutes_saved_beach_please_nominal": qmin, "people_moved_beach_please_nominal": b["moved"],
           "breach_nights_planner_total": breach_total(J0, V2) + breach_total(J5, V2), "nights_planner_total": 2 * 12 * N,
           "breach_nights_rule_total": breach_total(J0, RULE) + breach_total(J5, RULE)}
    (ALG / "data" / "ranges.json").write_text(json.dumps(out, indent=1), encoding="utf8")
    f = lambda m, d=1: f"{m['mean']:.{d}f} ({m['p10']:.{d}f}–{m['p90']:.{d}f})"  # noqa: E731
    h, j = out["headline_beach_please_nominal"], out["set_end_jitter_5min_beach_please_nominal"]
    n0, nj = out["headline_nibiru_nominal"], out["set_end_jitter_5min_nibiru_nominal"]
    md = f"""# Headline numbers, with ranges (for the intro and the README)

Generated by `algorithms/web/build_engine.py` from `data/holdout-results.json`. Simulated nights, never used for tuning: {N} per scenario (seeds {SEEDS[0]}-{SEEDS[-1]}). **Mean (10th-90th percentile).** "Saved" is queueing time saved against sending no quests.
Machine-readable copy: `data/ranges.json`.

## Beach, Please!, Main Stage changeover, nominal crowd
- Queue time saved: **planner {f(h['saved_planner'])}%**, simple rule {f(h['saved_rule'])}%. Gap {h['gap_pts']:+.1f} ± {h['gap_ci95']:.1f} points; the planner is better on **{h['nights_better']} of {N} nights**.
- Reward cost: {f(h['lei_planner'], 0)} lei a night for the planner, {f(h['lei_rule'], 0)} for the rule. Quests per night: {h['quests_planner']:.0f} vs {h['quests_rule']:.0f}. Flag flips: {h['flips_planner']:.1f} vs {h['flips_rule']:.1f}.
- About {qmin:,.0f} queue-minutes saved a night and {out['people_moved_beach_please_nominal']['mean']:.0f} people moved.
- Without partner rewards (information only) the same planner saves {f(out['info_only_beach_please_nominal'])}%.

## NIBIRU, nominal crowd
- Planner {f(n0['saved_planner'])}%, simple rule {f(n0['saved_rule'])}%. Gap {n0['gap_pts']:+.1f} ± {n0['gap_ci95']:.1f}; better on {n0['nights_better']} of {N} nights. Reward cost {f(n0['lei_planner'], 0)} vs {f(n0['lei_rule'], 0)} lei.
- Information only: {f(out['info_only_nibiru_nominal'])}%.

## If a set ends up to 5 minutes off the published time (the planner sees only the published time)
- Beach, Please!: planner {f(j['saved_planner'])}% vs rule {f(j['saved_rule'])}%, gap {j['gap_pts']:+.1f} ± {j['gap_ci95']:.1f}, better on {j['nights_better']} of {N}.
- NIBIRU: planner {f(nj['saved_planner'])}% vs rule {f(nj['saved_rule'])}%, gap {nj['gap_pts']:+.1f} ± {nj['gap_ci95']:.1f}, better on {nj['nights_better']} of {N}.

## Safety
- Planner: {out['breach_nights_planner_total']} nights with a density breach out of {out['nights_planner_total']:,} (both events, six scenarios including 1.3x and 1.5x crowds, with and without timetable error).
- Simple rule: {out['breach_nights_rule_total']} of {out['nights_planner_total']:,}.

## Copy that matches these numbers
"13% less bar queueing vs 10% for a simple rule, over 100 simulated nights (the planner is better on {h['nights_better']} of them). About {abs(100*(h['lei_planner']['mean']-h['lei_rule']['mean'])/h['lei_rule']['mean']):.0f}% more reward cost. About 5x steadier signal. The gain depends on partner rewards: with information alone it is about {out['info_only_beach_please_nominal']['mean']:.0f}%."
"""
    (ALG / "RANGES.md").write_text(md, encoding="utf8")
    print("wrote", ALG / "RANGES.md")


TEMPLATE = (HERE / "engine.template.html").read_text(encoding="utf8")

if __name__ == "__main__":
    main()

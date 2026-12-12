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
R, TUNED, SEEDS = H["results"], H["tuned"], H["seeds"]
BP, NB = "beach-please", "nibiru"
cur, v2 = R["current rule"], R["v2 tuned"]
FLOW = json.loads((ALG / "data" / "flow-beach-please.json").read_text(encoding="utf8"))
FLOW_UNV = json.loads((ALG / "data" / "flow-beach-please-lidl-gap-open.json").read_text(encoding="utf8"))


def pct(x):
    return f"{x:.1f}%"


def breach_nights(res):
    return sum(1 for v in res.values() if v["breach_min"] > 0)


# ---------------------------------------------------------------- chart (inline SVG, responsive)
def wait_chart(series):
    W, Hh, L, Rr, T, B = 720, 400, 56, 16, 20, 46
    n = len(next(iter(series.values())))
    ymax = max(5.0, max(max(v) for v in series.values()) * 1.12)
    x = lambda i: L + (W - L - Rr) * i / (n - 1)  # noqa: E731
    y = lambda v: T + (Hh - T - B) * (1 - v / ymax)  # noqa: E731
    col = {"No quests": "#9a96a8", "Current rule": "#f59e0b", "QUESTLINE planner": "#ff2fa8"}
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
        o.append(f'<polyline points="{pts}" fill="none" stroke="{col[name]}" stroke-width="{3 if name.startswith("QUEST") else 2}" stroke-linejoin="round"/>')
    o.append("</svg>")
    legend = "".join(f'<span><i style="background:{col[k]}"></i>{k} <b>(peak {max(v):.0f} min)</b></span>' for k, v in series.items())
    return "\n".join(o), legend


def scen_table(prof):
    rows = []
    for key in cur:
        if not key.startswith(prof + "/"):
            continue
        a, b = cur[key], v2[key]
        name = key.split("/")[1].replace("-", " ")
        rows.append(f"<tr><th>{name}</th><td>{pct(a['saved_pct'])}</td><td class=\"hl\">{pct(b['saved_pct'])}</td>"
                    f"<td>{a['lei']:.0f}</td><td class=\"hl\">{b['lei']:.0f}</td>"
                    f"<td>{a['breach_min']:.1f}</td><td class=\"hl\">{b['breach_min']:.1f}</td></tr>")
    return "".join(rows)


def png64(p):
    return base64.b64encode(p.read_bytes()).decode()


def main():
    seeds = SEEDS[:10]
    tr = {"No quests": mean_trace(NoPolicy, BP, seeds), "Current rule": mean_trace(BaselinePolicy, BP, seeds),
          "QUESTLINE planner": mean_trace(lambda: V2Policy(**TUNED), BP, seeds)}
    chart, legend = wait_chart(tr)
    a, b = cur[f"{BP}/nominal"], v2[f"{BP}/nominal"]
    lei_cut = 100 * (a["lei"] - b["lei"]) / a["lei"]
    nights = len(v2) * len(SEEDS)
    bn_cur, bn_v2 = breach_nights(cur), breach_nights(v2)
    faleza = next(o for o in FLOW["openings"] if o["opening"].endswith("faleza"))
    faleza_u = next(o for o in FLOW_UNV["openings"] if o["opening"].endswith("faleza"))
    breach_line = ("no density breach in any of the %d simulated nights" % nights if bn_v2 == 0 else
                   "density breaches in %d of %d scenarios (see the table)" % (bn_v2, len(v2)))
    lei_chg = 100 * (b["lei"] - a["lei"]) / a["lei"]
    d_save = b["saved_pct"] - a["saved_pct"]
    more = lei_chg > 0
    if abs(d_save) <= 1.5:
        claim = (f"About the same queue relief as the current rule ({pct(b['saved_pct'])} vs {pct(a['saved_pct'])} less queueing), "
                 f"for {abs(lei_chg):.0f}% {'more' if more else 'less'} reward cost and {b['flips']:.0f} instead of {a['flips']:.0f} flag flips per night.")
        relief = "Almost the same relief."
    else:
        claim = (f"{'More' if d_save > 0 else 'Less'} queue relief than the current rule ({pct(b['saved_pct'])} vs {pct(a['saved_pct'])} less queueing), "
                 f"at {abs(lei_chg):.0f}% {'higher' if more else 'lower'} reward cost, with {b['flips']:.0f} instead of {a['flips']:.0f} flag flips per night.")
        relief = f"{abs(d_save):.1f} points {'more' if d_save > 0 else 'less'} relief."
    page = TEMPLATE
    rep = {
        "CLAIM": claim, "RELIEF_NOTE": relief, "LEI_BIG": f"{abs(lei_chg):.0f}%", "LEI_WORD": "more" if more else "less",
        "SAVED_V2": pct(b["saved_pct"]), "SAVED_CUR": pct(a["saved_pct"]),
        "LEI_CUT": f"{lei_cut:.0f}%", "LEI_V2": f"{b['lei']:.0f}", "LEI_CUR": f"{a['lei']:.0f}",
        "BREACH_V2": "0" if bn_v2 == 0 else str(bn_v2), "BREACH_LINE": breach_line[0].upper() + breach_line[1:],
        "BREACH_CUR": f"{bn_cur} of {len(cur)}",
        "FLIPS_CUR": f"{a['flips']:.0f}", "FLIPS_V2": f"{b['flips']:.0f}",
        "PEAK_V2": f"{max(tr['QUESTLINE planner']):.0f}", "PEAK_NONE": f"{max(tr['No quests']):.0f}",
        "NSEEDS": str(len(SEEDS)), "NIGHTS": str(nights), "SEED_RANGE": f"{SEEDS[0]}–{SEEDS[-1]}",
        "CHART": chart, "LEGEND": legend,
        "BP_ROWS": scen_table(BP), "NB_ROWS": scen_table(NB),
        "FLOW_IMG": png64(ALG / "data" / "flow-beach-please.png"),
        "FALEZA": f"{faleza['share']:.0%}", "FALEZA_U": f"{faleza_u['share']:.0%}",
        "T_ON": f"{TUNED['T_on']:.1f}", "PACE": f"{TUNED['pace']:.1f}", "GUARD": f"{TUNED['guard_mult']:.2f}",
        "REWARDS": ", ".join(str(r) for r in TUNED["rewards"]),
        "NB_SAVED_V2": pct(v2[f"{NB}/nominal"]["saved_pct"]), "NB_SAVED_CUR": pct(cur[f"{NB}/nominal"]["saved_pct"]),
    }
    for k, v in rep.items():
        page = page.replace("{{" + k + "}}", v)
    assert "{{" not in page, page[page.index("{{"):][:60]
    (HERE / "engine.html").write_text(page, encoding="utf8")
    print("wrote", HERE / "engine.html", len(page) // 1024, "KB")


TEMPLATE = (HERE / "engine.template.html").read_text(encoding="utf8")

if __name__ == "__main__":
    main()

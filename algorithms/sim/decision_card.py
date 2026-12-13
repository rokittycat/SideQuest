"""Real decisions from a held-out night, for the intro's example card (nothing is invented).

Run:  python -I -X utf8 algorithms/sim/decision_card.py [profile=beach-please] [seed=501]
Replays the tuned planner on one simulated held-out night and writes algorithms/data/decision-card.json
(+ decision-card.md): the first few quests it created, with the numbers it saw at that minute.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from policy import V2Policy  # noqa: E402
from profiles import PROFILES  # noqa: E402
from sim import DT, T_END, T_SET, World  # noqa: E402

DATA = HERE.parent / "data"
BUILT = HERE.parent.parent / "map" / "data" / "built"


def fan_names(profile):
    d = json.loads((BUILT / f"{profile}.json").read_text(encoding="utf8"))
    return {p["id"]: p["name"].replace("\u2013", "\u00b7").replace(" - ", " \u00b7 ") for p in d["places"]}

START = {"beach-please": (2, 30), "nibiru": (23, 25)}  # clock at t=0: the set ends T_SET min later (BP 02:50; NIBIRU 23:45)
NAMES = {"hype-play": "Hype Play", "ferris-wheel": "the Ferris wheel", "pista-cu-masinute": "the Funfair", "space-theater": "the Space Theatre",
         "poster-tiroliana-lidl": "the Zipline", "basketball-court": "the Basketball court", "aryo-gaming": "Aryo Gaming",
         "energy-games-roller-rink": "the Roller rink"}


def hhmm(t, start):
    m = (start[0] * 60 + start[1] + int(t)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"


def main():
    prof_name = sys.argv[1] if len(sys.argv) > 1 else "beach-please"
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 501
    tuned = json.loads((DATA / "tuning-results.json").read_text(encoding="utf8"))["best_config"]
    prof = PROFILES[prof_name]
    w, pol = World(prof, seed), V2Policy(**tuned)
    start = START[prof_name]
    quests, seen, rows, first_flag = [], set(), [], {}
    for k in range(round(T_END / DT)):
        t = k * DT
        if k % round(1 / DT) == 0:
            obs = w.observe(t)
            for q in quests:
                q.tick(t, obs, w.cap)
            quests = [q for q in quests if not q.closed]
            before = {q.uid for q in quests}
            quests = pol.decide(obs, t, quests, prof)
            for b, f in pol.flag.items():
                if f and b not in first_flag:
                    first_flag[b] = {"clock": hhmm(t, start), "wait_now_min": round(obs["bars"][b]["wait"], 1), "forecast_peak_min": round(pol.peak[b], 1)}
            for q in quests:
                if q.uid in before or q.uid in seen:
                    continue
                seen.add(q.uid)
                d = q.to_entity
                fill = obs["activations"][d]["fill"] if d in obs["activations"] else None
                rows.append({
                    "night": f"simulated night {seed}, {prof_name}", "clock": hhmm(t, start), "minutes_after_set_end": round(t - T_SET),
                    "source_bar": q.from_entity, "source_wait_now_min": round(obs["bars"][q.from_entity]["wait"], 1),
                    "forecast_peak_min": round(pol.peak[q.from_entity], 1), "threshold_min": round(tuned["T_on"], 1),
                    "flagged_since": first_flag[q.from_entity]["clock"], "flag_forecast_min": first_flag[q.from_entity]["forecast_peak_min"], "flag_wait_min": first_flag[q.from_entity]["wait_now_min"],
                    "kind": q.kind, "destination": d, "walk_min": round(pol.W[q.from_entity][d], 1),
                    "destination_fill_pct": None if fill is None else round(100 * fill), "people_n": q.cap, "reward_lei": q.reward,
                    "tap_window_min": q.window, "risk": "low" if q.cap <= tuned["auto_low"] else "medium",
                })
        w.step(k, quests)
    names = fan_names(prof_name)
    for r in rows:
        dest = NAMES.get(r["destination"], r["destination"])
        item = f"a partner item worth about {r['reward_lei']} lei" if r["reward_lei"] else "information only (no reward)"
        bar = f"{names.get(r['source_bar'], r['source_bar'])} ({r['source_bar']})"
        r["source_bar_name"] = names.get(r["source_bar"])
        r["plain"] = (f"{r['clock']} ({r['minutes_after_set_end']} min after the set ended): {bar} has been flagged since {r['flagged_since']}, when the forecast was "
                      f"{r['flag_forecast_min']} min against a {r['threshold_min']}-min threshold while the wait was {r['flag_wait_min']} min. Now the wait is {r['source_wait_now_min']} min. "
                      f"The planner offers up to {r['people_n']} people a stop at {dest} ({r['walk_min']} min walk, {r['destination_fill_pct']}% full) with {item}, "
                      f"to tap within {r['tap_window_min']} min and come back when the queue is short.")
    out = {"profile": prof_name, "seed": seed, "note": "Replay of the tuned planner on one simulated held-out night. Not field data.",
           "first_flags": first_flag, "decisions": rows[:6]}
    (DATA / "decision-card.json").write_text(json.dumps(out, indent=1), encoding="utf8")
    md = [f"# Real decisions from simulated night {seed} ({prof_name})", "", out["note"], "", "First flags (before any queue exists):"]
    md += [f"- {b}: flag at {v['clock']}, wait now {v['wait_now_min']} min, forecast peak {v['forecast_peak_min']} min" for b, v in first_flag.items()]
    md += [""] + [f"{i + 1}. {r['plain']}" for i, r in enumerate(rows[:6])]
    md += ["", "Note: the planner treats a VIP bar like any other bar. A VIP-only bar should only ever send VIP guests, because they are the ones in that queue."]
    (DATA / "decision-card.md").write_text("\n".join(md) + "\n", encoding="utf8")
    print("\n".join(md))


if __name__ == "__main__":
    main()

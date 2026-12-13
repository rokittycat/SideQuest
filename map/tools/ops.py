"""Operations data for simulations: when, who, how many, and access rules, per edition.

Inputs (written by the research passes, every fact sourced there):
  map/data/src/nibiru-operations.json        -> map/docs/research/nibiru-2026-operations.md
  map/data/src/bp-2026-schedule.json         -> map/docs/research/beach-please-2026-operations.md
Times are local (EEST, UTC+3). A time before 12:00 belongs to the previous festival night.
null always means "not published", never zero.
"""
import json
from pathlib import Path

SRC = Path(__file__).resolve().parents[1] / "data" / "src"

BP_STAGE_PLACE = {"main": "bp-main-stage", "essence": "bp-essence-stage", "arena": "bp-arena-stage"}

# Beach, Please! 2026 facts (map/docs/research/beach-please-2026-operations.md, sections 1-3).
BP_ATTENDANCE = [
    {"date": "2026-07-08", "people": 90000, "kind": "lower bound", "note": "\">90,000 had already arrived\"; Essence stage only"},
    {"date": "2026-07-09", "people": None, "kind": "not published", "note": None},
    {"date": "2026-07-10", "people": 134000, "kind": "reported", "note": "Euronews: >120,000; G4Media/Adevarul: 134,000"},
    {"date": "2026-07-11", "people": 155000, "kind": "reported", "note": "\"record\""},
    {"date": "2026-07-12", "people": None, "kind": "not published", "note": None},
]
BP_RULES = {
    "doors": "16:00 every festival day (regulation art. 2.1)",
    "early_entry_scan_by": "17:00 (Early Entry GA)",
    "close": None,
    "reentry": {"entries_per_day": 3, "exits_per_day": 2, "wristband_scanned": "at entry and exit"},
    "security": "bag and body search for everyone at the entrance; Jandarmeria filters at access points and on access routes",
    "bag_max_cm": [29, 21, 12],
    "capacity_closure": "organiser may close any area that reaches its authorised capacity",
    "ticket_tiers": [
        {"tier": "GA", "zones": ["audience"]},
        {"tier": "GA Plus", "zones": ["audience"], "note": "priority entrance lanes"},
        {"tier": "VIP", "zones": ["audience", "bp-vip-platform"], "note": "own bar and toilets"},
        {"tier": "Ultra VIP + Golden Circle", "zones": ["audience", "bp-vip-platform", "golden-circle"],
         "note": "front-of-stage pit; its outline is not published"},
    ],
    "genius_fast_lane": "separate gate for eMAG Genius members; location not published",
    "camping": "200 m from the access points; separate camping wristband plus a festival ticket",
}


def load(name):
    return json.loads((SRC / name).read_text(encoding="utf8"))


def bp_ops():
    s = load("bp-2026-schedule.json")
    days = []
    for d in s["days"]:
        sets = []
        for x in d["sets"]:
            stage = x["stage"]
            sets.append({**x, "place": BP_STAGE_PLACE.get(stage)})
        days.append({"date": d["date"], "doors": d["doors"], "close": d["close"], "sets": sets})
    return {
        "festival": "Beach, Please! 2026", "dates": ["2026-07-08", "2026-07-12"], "timezone": "Europe/Bucharest",
        "rules": BP_RULES, "attendance": BP_ATTENDANCE,
        "attendance_total": {"people": 600000, "kind": "organiser, attendances over 5 days (>600,000)"},
        "schedule": days, "schedule_notes": s.get("notes", []),
        # 2026 figures only (Zile si Nopti, 2026-07-07, https://zilesinopti.ro/2026/07/07/start-beach-please-2026/).
        # 2025 said 4 medical points; that is superseded.
        "site": {"medical": {"points": 1, "mobile_hospitals": 2}, "security_staff": 1000, "cameras": "150+",
                 "area_ha": 22, "area_note": "22 ha site + 15 ha related areas and parking (G4Media 2026-07-13, advertorial)"},
        "golden_circle": {"zone": "bp-golden-circle", "gate": "bp-golden-circle-gate", "ticket": "Ultra VIP + Golden Circle",
                          "price_eur_5_days": 398, "capacity": None,
                          "note": "Outline inferred from the official 2025 map (organiser: almost the same as 2025); "
                                  "capacity not published"},
        "unknown": ["gate closing / last entry", "exit-only gates", "per-stage capacity", "Golden Circle capacity",
                    "Genius Fast Lane location", "water point locations (press: free water from taps and hydration "
                    "stations; neither poster draws them)", "end time of the last set per stage",
                    "toilet capacity (the poster draws 4 WC icons for up to 155,000 a day; real counts not published)",
                    "food and shop vendors and where they stand (no 2026 source; NIBIRU's tenants are not shown)",
                    "lockers (none drawn on the BP poster)"],
        "sources": ["map/docs/research/beach-please-2026-operations.md"] + s.get("source", []),
    }


def nibiru_ops(ed):
    o = load("nibiru-operations.json")
    have = {p["id"] for p in ed["places"]}
    areas = [{**a, "place": a["id"] if a["id"] in have else None} for a in o["areas"]]
    rides = [{**r, "place": r["id"] if r["id"] in have else None} for r in o["rides"]]
    return {
        "venue": "NIBIRU 2026", "season": o["season"], "timezone": "Europe/Bucharest",
        "areas": areas, "rides": rides, "gates": o["gates"], "bus_stop": o["bus_stop"],
        "visitors": {"daily_average": 42000, "daily_peak_organiser": 50000,
                     "note": "organiser: 2M+ season visitors, ~42,000/day, peaks ~50,000; press reported 70,000 "
                             "(18 Jul) and 82,000 (19 Jul) for the whole resort"},
        "unknown": ["ride throughput / duration / height limits", "per-gate entry/exit use",
                    "Arena and Beer Garden checkpoint locations", "step-free routes",
                    "water point locations (none on the official map)",
                    "toilet capacity (the official map shows 3 toilet places for ~42,000 a day)",
                    "locations of 10 OMNIS vendors (listed under unplaced)"],
        "sources": ["map/docs/research/nibiru-2026-operations.md"] + o.get("source", []),
    }


def tag_barriers(ed, ops):
    """Copy the access facts onto the enclosure barriers that they describe."""
    by_place = {a["place"]: a for a in ops.get("areas", []) if a.get("place")}
    enclosure_place = {"nib-155": "nibiru-arena", "nib-162": "beer-garden"}
    for b in ed.get("barriers", []):
        if b["kind"] == "enclosure":
            a = by_place.get(enclosure_place.get(b["building"]))
            if a:
                b["access"] = a["access"]
                b["capacity"] = a.get("capacity")
                b["hours"] = a.get("hours")
        if b["kind"] == "perimeter":
            b["access"] = "ticketed"

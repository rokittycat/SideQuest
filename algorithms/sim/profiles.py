"""Event profiles for the simulator: a NIBIRU night vs the Beach, Please! peak.

Every number names its source. RES-F/N/W/M/L/D = the Gemini Deep Research reports in
algorithms/*.txt (Bar & Egress / Nudge / Waiting-vs-Walking / Mass-event systems /
Logistics / Density). [EST] = an estimate, ours or the report's.
"""

POS_RATE = 1.45  # customers/min per cashless POS (RES-F: 2000trees 40 s; Handel & Borrmann 41.6 s)

BARS = ["ursus-beer-station", "ursus-remix", "ursus-cooler", "beer-garden"]  # the app's 4 bar entities
ACTIVATIONS = ["aryo-gaming", "hype-play", "energy-games-roller-rink", "ferris-wheel"]

NIBIRU = {
    "name": "nibiru",
    "label": "NIBIRU night: Smiley @ Center Stage ends 23:45 (the app's demo scenario)",
    # stage -> crowd at set end, share leaving in the surge
    "stages": {"center-stage": {"crowd": 3_000, "leave_share": 0.65}},  # app cap 3000; RES-F 65-75% leave
    "drink_share": 0.30,          # of leavers who head for a bar [EST; not in any report]
    "modelled_bar_share": 1.0,    # the 4 app bars are the bars near this stage
    "pos_per_bar": 5.5,           # app service_rate 8/min / 1.45 per POS
    "bar_capacity": {b: c for b, c in zip(BARS, [250, 200, 200, 400])},  # app entities.json
    "activation_capacity": {"aryo-gaming": 600, "hype-play": 500, "energy-games-roller-rink": 300, "ferris-wheel": 200},
    "activation_base_fill": {"aryo-gaming": 0.22, "hype-play": 0.45, "energy-games-roller-rink": 0.45, "ferris-wheel": 0.45},
    "base_utilisation": 0.75,     # bars run at 75% before the surge (RES-F target 75-80%)
    "reach": 0.5,                 # share of queue joiners who tap a reader at queue entry [EST]
}

BEACH_PLEASE = {
    "name": "beach-please",
    "label": "Beach, Please! Sat 11 Jul 2026: Future (01:20-02:20) ends on the Main Stage",
    "stages": {
        "main-stage": {"crowd": 100_000, "leave_share": 0.35},   # press 100-140k in front (RES-L) [EST];
                                                                 # multi-stage night -> flatter exit (RES-F)
        "nibiru-arena": {"crowd": 20_000, "leave_share": 0.25},  # official cap 30k (RES-L), part full [EST]
    },
    "drink_share": 0.15,          # [EST]
    "modelled_bar_share": 4 / 15, # app models 4 of ~15 bar entities (RES-L: 13 in 2024, 15-20 est.)
    "pos_per_bar": 14,            # big festival bar entity [EST] -> ~20/min
    "bar_capacity": {b: 600 for b in BARS},  # entity around a big bar; density guard uses it [EST]
    "activation_capacity": {"aryo-gaming": 1_500, "hype-play": 2_500, "energy-games-roller-rink": 800, "ferris-wheel": 400},
    "activation_base_fill": {"aryo-gaming": 0.35, "hype-play": 0.55, "energy-games-roller-rink": 0.5, "ferris-wheel": 0.6},
    "base_utilisation": 0.78,
    "reach": 0.5,
}

PROFILES = {"nibiru": NIBIRU, "beach-please": BEACH_PLEASE}

"""Event profiles for the simulator: a NIBIRU night vs the Beach, Please! peak.

Every number names its source. RES-F/N/W/M/L/D = the Gemini Deep Research reports in
algorithms/*.txt (Bar & Egress / Nudge / Waiting-vs-Walking / Mass-event systems /
Logistics / Density). [EST] = an estimate, ours or the report's.
"""

POS_RATE = 1.45  # customers/min per cashless POS (RES-F: 2000trees 40 s; Handel & Borrmann 41.6 s)

# Entities are place ids in map/data/built/<edition>.json; walk times per edition come from
# algorithms/data/entity-walk.json (algorithms/prototypes/walkgraph.py).
ACTIVATIONS = ["aryo-gaming", "hype-play", "energy-games-roller-rink", "ferris-wheel"]  # NIBIRU
# Beach, Please! (map 87a05b8 removed the NIBIRU tenants there): Funfair = pista-cu-masinute, Space Theatre, Zipline
BP_ACTIVATIONS = ["hype-play", "ferris-wheel", "pista-cu-masinute", "space-theater", "poster-tiroliana-lidl", "basketball-court"]
NIBIRU_BARS = ["ursus-beer-station", "ursus-remix", "ursus-cooler", "beer-garden"]  # the app's 4 bar entities
# Beach, Please! poster bars: the 4 nearest the Main Stage crowd + the 2 nearest the Arena, by walk
# time (walkgraph.py bp_bars). Order = walkgraph's roles["bar"].
BP_BARS = ["bp-bar-669x725", "bp-bar-678x700", "bp-bar-896x683", "bp-bar-889x820", "bp-bar-859x940", "bp-bar-889x881"]

NIBIRU = {
    "name": "nibiru",
    "bars": NIBIRU_BARS,
    "activations": ACTIVATIONS,
    "label": "NIBIRU night: Smiley @ Center Stage ends 23:45 (the app's demo scenario)",
    # stage -> crowd at set end, share leaving in the surge
    "stages": {"center-stage": {"crowd": 3_000, "leave_share": 0.65}},  # app cap 3000; RES-F 65-75% leave
    "drink_share": 0.30,          # of leavers who head for a bar [EST; not in any report]
    "modelled_bar_share": 1.0,    # the 4 app bars are the bars near this stage
    "pos_per_bar": 5.5,           # app service_rate 8/min / 1.45 per POS
    "bar_capacity": {b: c for b, c in zip(NIBIRU_BARS, [250, 200, 200, 400])},  # app entities.json
    "activation_capacity": {"aryo-gaming": 600, "hype-play": 500, "energy-games-roller-rink": 300, "ferris-wheel": 200},
    "activation_base_fill": {"aryo-gaming": 0.22, "hype-play": 0.45, "energy-games-roller-rink": 0.45, "ferris-wheel": 0.45},
    "base_utilisation": 0.75,     # bars run at 75% before the surge (RES-F target 75-80%)
    "reach": 0.5,                 # share of queue joiners who tap a reader at queue entry [EST]
}

BEACH_PLEASE = {
    "name": "beach-please",
    "label": "Beach, Please! Sat 11 Jul 2026 (155k, record day): Main Stage changeover Future -> Che at 02:50",
    "bars": BP_BARS,
    "activations": BP_ACTIVATIONS,
    # map ops schedule: only start times are published; a set ends when the next one on that stage
    # starts. Arena changes over at 03:00 and Essence at 04:00: not simultaneous, not modelled here.
    "stages": {
        # [ASSUMPTION] crowd = mapped area x assumed density. No 2026 source gives the Main Stage capacity
        # (the "100k/120k in front of the stage" figure is a 2025 design figure, not used). Map a8858bb:
        # audience lawn surf-125 15,436 m2 free x 3 p/m2 = 46,300; overflow lawns surf-069 + surf-070
        # 12,184 m2 x 2 p/m2 = 24,400; Golden Circle ~3,609 m2 x 3 p/m2 = 10,800. Total ~81,500.
        "bp-main-stage": {"crowd": 81_500, "leave_share": 0.35},  # multi-stage night -> flatter exit (RES-F)
    },
    "drink_share": 0.15,          # [EST; no report has it]
    # share of Main Stage drinkers who pick one of the 6 modelled bars rather than the other 13 poster
    # bars: logit on walk minutes over all 19 (beta 0.3 -> 0.56; truth range beta 0.2-0.4 -> 0.48-0.63)
    "modelled_bar_share": 0.56,
    "pos_per_bar": 14,            # big festival bar entity [EST] -> ~20/min
    "bar_capacity": {b: 600 for b in BP_BARS},  # entity around a big bar; density guard uses it [EST]
    "activation_capacity": {"hype-play": 2_500, "ferris-wheel": 400, "pista-cu-masinute": 1_500, "space-theater": 1_200, "poster-tiroliana-lidl": 150, "basketball-court": 300},  # [EST] sizes of the places; only Hype Play and the Ferris wheel kept their earlier figures
    "activation_base_fill": {"hype-play": 0.55, "ferris-wheel": 0.6, "pista-cu-masinute": 0.5, "space-theater": 0.4, "poster-tiroliana-lidl": 0.5, "basketball-court": 0.4},
    "base_utilisation": 0.78,
    "reach": 0.5,
}

PROFILES = {"nibiru": NIBIRU, "beach-please": BEACH_PLEASE}

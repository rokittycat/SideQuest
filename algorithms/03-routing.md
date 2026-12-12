# 03 · Walking graph and routing

Every decision needs "how long to walk from A to B, and is the way safe?". The map has polygons, a fence, gates and walls, but no path network, so we route on a raster.

## Method (implemented: `prototypes/fields.py`, `walkgraph.py`)

Input: the rebuilt map, `map/data/built/nibiru.json` and `beach-please.json` (map commit 7183f6a). The format is in `map/docs/data-format.md`. Local metres are x east, y north of 43.964672 N, 28.643956 E.

1. **Raster.** `map/tools/walkgrid.py` is the map's reference rasteriser and is imported, not re-implemented. It is a 2 m grid over `walkBounds` (site, station, parking, camping):
   - outside streets and paths (OSM, with width) are walkable;
   - ground is walkable except rail;
   - open-floor buildings are walkable;
   - the fence, the Arena and Beer Garden walls, the railway and the Beach, Please! block zones (VIP platform, **Golden Circle**) are blocked;
   - only openings with `status: open` are passable.

   The raster must match each file's `gridCheck` exactly, or the run stops. Beach, Please! is currently walk 112,145 / block 13,784.
2. **Points.** Stages are reached at `crowdX/crowdY`; everything else at `entry || [x, y]`. The map guarantees these are walkable, and the test suite asserts it for every place, so there is no snapping on our side. The Golden Circle is a place whose `entry` is its gate (`bp-golden-circle-gate`).
3. **No shortcuts through enclosures.** A route may use the Arena's (or Beer Garden's) openings only if it starts or ends inside. Otherwise the openings are shut on a copy of the grid. In the NIBIRU season the Arena is ticketed separately; during Beach, Please! it is a packed stage.
4. **Distance fields, not searches.**
   - `fields.field()` runs one Dijkstra from a destination over typed arrays, with the 8-connected, no-corner-cutting rule of `walkgrid.astar`. For matrix rows it stops early once the row's targets are settled.
   - `fields.descend()` is the downhill step: an agent walks to its destination by stepping to the neighbour that minimises distance + step. That is O(1) per agent per tick, with no per-agent search.
   - The simulator works on cohorts with walk times from the matrix (O(1) lookups), and the exit-flow map traces its routes by descent.
5. **Cache.** Each edition's results carry a `key` (sha1 of `gridCheck` + code version + the points used). `walkgraph.py` recomputes an edition only when the key changes; a cache hit takes 0.05 s.
6. **Outputs** (`algorithms/data/`):
   - `entity-walk.json`: planner entities per edition, read by `sim/` and `engine/planner.ts`.
   - `walk-matrix.json`: stages, gates, bars, toilets, first aid and the planner zones, per edition. `map/web/test/index.html` checks the JS A* against it.
   - `fields/<edition>.json + .bin.gz`: distance fields for the app (below).
7. **Checks** (`prototypes/test_walk.py`, 6 tests, all pass):
   - the raster matches `gridCheck`;
   - every place's point is walkable and reachable from a site gate;
   - station → Parcare gate is 1,008 m (the map team's number);
   - every planner route traced by descent arrives at its target, has the matrix length (±1.5 m), never enters a block zone, crosses a barrier only at an `open` opening, never uses an unverified opening, and (outside-to-outside) never enters an enclosure;
   - the app field files decode to the exact values, and no reachable cell is left without one;
   - speed budgets.

## Planner zones

| | NIBIRU (the app's zone ids) | Beach, Please! (map place ids) |
|---|---|---|
| Surge source | `center-stage` (entry) | `bp-main-stage` (crowd point −218.9, −42.7: GA field, outside the Golden Circle) |
| Bars | ursus-beer-station 2.2, ursus-remix 1.9, ursus-cooler 4.7, beer-garden 6.9 min | 6 poster bars: the 4 nearest the Main Stage crowd + the 2 nearest the Arena: `bp-bar-669x725` 1.2, `-678x700` 1.4, `-859x940` 2.4*, `-889x881` 2.6*, `-985x995` 4.0*, `-889x820` 4.2 min (* inside the Arena) |
| Time-shift activations | aryo-gaming 1.8, hype-play 4.1, roller rink 7.0, ferris wheel 5.8 min | same places: roller rink 2.3, ferris wheel 2.7, aryo-gaming 6.1, hype-play 6.8 min |
| Gates | Faleza 6.9, Parcare 8.1 min | Parcare 4.8, Faleza 10.2 min |

The Beach, Please! bars are the poster's own (`bp-bar-*`). The festival hides NIBIRU's `ursus-*` and Beer Garden objects, so the app's NIBIRU bar ids do not exist in that edition.

## Exit flow and bottlenecks (`prototypes/flowmap.py`)

End-of-night exit on the same grid: one distance field per destination, and each source walks downhill on it. Stage crowds (and, at Beach, Please!, the Golden Circle via its gate: ~3,600 m² at an assumed 3 p/m² = ~10,800 people; capacity unpublished) walk to camping, the station, the two car parks and Costinești town (the Faleza gate) along shortest routes. The script counts the people through every opening and draws `data/flow-<edition>.png`. The crowd split and the destination shares are **assumptions** (listed in the script and in `flow-*.json`); no source publishes them.

Beach, Please! Saturday, 120,000 leaving:

| Opening | People through it | Share |
|---|---|---|
| Faleza gate (SE) | 81,600 | **68%** |
| Parcare gate (NW) | 38,400 | 32% |
| South rail crossing (to the station) | 30,000 | 25% |
| Arena gaps 1 and 2 (Arena crowd leaving) | 18,000 | 15% |

**Finding:** everyone going to camping leaves by the Faleza gate and walks up the coast road (Main Stage → camping 1.6 km). The map has no outside path from the Parcare gate to the camping. Two of the 3 `unverified` fence gaps would change this: the service road by the Lidl store on the east side, and the service-road gap beside the Parcare gate.
- In the `-unverified-open` variant, campers leave by the east service-road gap by the Lidl store; the Parcare-side gap carries nobody.
- Faleza then drops to 36% and Main Stage → camping to 1.1 km.

Which is true decides where the exit bottleneck is. Gate widths are not in the data: the map draws each OSM gate node as a ~7 m stroke. So we report minutes per 10 m of real gate width at 72 p/m/min (Green Guide level flow, derated for alcohol). 81,600 people through Faleza is 113 min per 10 m of gate.

## For the phone app (`engine/fields.ts`)

- **Lookups only.** `data/fields/<edition>.bin.gz` holds the walkable mask plus one distance field per main destination:
  - stages (crowd points);
  - the Golden Circle (its gate);
  - both site gates;
  - camping, the station and the two car parks.

  That is 9 fields for NIBIRU (1.28 MB gzipped) and 10 for Beach, Please! (1.40 MB). `distanceTo()` is one array read. `pathDownhill()` walks the field to the destination, giving the "river" polyline without a search.
- The mask ships with the fields, so indexing never depends on the app's own rasteriser (the JS one matches Python only to 0.2%).
- **One A\* at most**, for "walk here" to an arbitrary stand: `map/web/core/astar.js`, which already uses typed arrays and a binary heap. Run it in a Web Worker so nothing above 16 ms lands on the main thread during animation.
- **Caveat for the app:** `astar.js` has no enclosure rule. It cuts through the Arena (Main Stage → camping 1,534 m vs 1,604 m on the fields). Use the fields for the main destinations; for stand routes, consider shutting the Arena openings unless an end is inside.

Measured (desktop Node 24; a phone is typically 3–5× slower):

| Step | Time | Budget |
|---|---|---|
| gunzip + decode one edition's fields (once, at load) | 45–90 ms | off the animation path / in a worker |
| `distanceTo` lookup | ≤ 0.6 ms | 1 ms |
| `pathDownhill` (longest, to camping) | 1–9 ms | 16 ms |
| `astar.js`, stand to stand / across the site | 6–13 ms / 35 ms | 50 ms on the phone (cross-site routes should use the fields) |
| JS walk grid build | 120–130 ms | once |
| `plan()` (TS planner, per sim minute) | median 1.1–1.6 ms, p99 4–7 ms | 16 ms, asserted in `parity.test.ts` |

## Pipeline runtimes (pure Python 3.14, this machine)

| Step | Time |
|---|---|
| `walkgrid.build` + gridCheck, per edition | 0.6 s |
| One full distance field | 0.5 s; early-stopped matrix row 0.1–0.3 s; one agent step 5 µs; downhill path 4 ms |
| `walkgraph.py --force` (both editions: planner matrices 13×13 + 15×15, reference 58×58 + 38×38, 19 app fields) | 63 s (cache hit: 0.3 s) |
| `flowmap.py` (2 editions × 2 variants) | 28 s (6 s each, of which 5 s are distance fields) |
| `test_walk.py` (6 checks) | 35 s |
| `tune.py 80 6` (80 configs × 6 seeds × 5 scenarios × 2 events) | 1,241 s |
| `export_fixtures.py` | 1.2 s |
| `holdout.py 12` | 77 s |
| `chart.py` (both) | 7 s |

## Walking speed is a function of density

Use a fundamental diagram rather than a constant. Weidmann (1993):

```
v(ρ) = 1.34 · (1 − exp(−1.913 · (1/ρ − 1/5.4)))   m/s,  ρ in people/m²
```

| ρ (p/m²) | v (m/s) | Comment |
|---|---|---|
| 0.5 | 1.30 | free walking |
| 1.0 | 1.06 | festival "busy" |
| 2.0 | 0.61 | slow, contact likely |
| 3.0 | 0.33 | crowded |
| 4.0 | 0.16 | near standstill; danger zone for moving crowds |

The planner uses a flat 1.0 m/s. In production, edge cost = length / v(ρ) per cell, which is exactly the `cost(i)` hook of `map/web/core/astar.js`.

## Safety routing rule

A quest route must not cross an area whose density is above `ρ_route_max` (proposal: 2.0 p/m²). Right after a headliner ends, the exit surge fills the plazas; sending a queue *through* it to a quiet bar creates the crush the product is meant to prevent. Implementation: block those cells, re-run Dijkstra, and drop destinations that become unreachable or too far.

## Known gaps (from the map team; not invented here)

- No ticket checkpoint or bag-check positions, so gate service times are not modelled.
- No Golden Circle outline, so GA routes may cross the pit.
- Gate and opening widths are not measured.
- No ride throughput.
- The bus stop is a hand-drawn position (±150 m).
- The BP poster's gates sit 54 m and 127 m from the OSM gates; routing uses the OSM openings.
- Exit-only gates and gate closing times are not published.

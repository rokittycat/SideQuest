# 03 · Walking graph and routing

Every decision needs "how long to walk from A to B, and is the way safe?". The map has polygons, a fence, gates and walls, but no path network, so we route on a raster.

## Method (implemented: `prototypes/fields.py`, `walkgraph.py`)

Input: the rebuilt map, `map/data/built/nibiru.json` and `beach-please.json` (map commit 8d78c4c). The format is in `map/docs/data-format.md`. Local metres are x east, y north of 43.964672 N, 28.643956 E.

1. **Raster.** `map/tools/walkgrid.py` is the map's reference rasteriser and is imported, not re-implemented. It is a 2 m grid over `walkBounds` (site, station, parking, camping):
   - outside streets and paths (OSM, with width) are walkable;
   - ground is walkable except rail;
   - open-floor buildings are walkable;
   - the fence, the Arena and Beer Garden walls, the railway and the Beach, Please! block zones (VIP platform, **Golden Circle**) are blocked;
   - only openings with `status: open` are passable.

   The raster must match each file's `gridCheck` exactly, or the run stops. Beach, Please! is currently walk 110,422 / block 15,507 (NIBIRU 113,693 / 12,224); map commit 8d78c4c.
2. **Points.** Stages are reached at `crowdX/crowdY`; everything else at `entry || [x, y]`. The map guarantees these are walkable, and the test suite asserts it for every place, so there is no snapping on our side. The Golden Circle is a place whose `entry` is its gate (`bp-golden-circle-gate`).
3. **No shortcuts through enclosures.** A route may enter the Arena (or Beer Garden) only if it starts or ends inside. The map now gives a per-cell enclosure number (`g.enclosure` in `walkgrid.py`, the same rule `core/astar.js` and `walkgrid.astar` apply). `fields.closed_copy` blocks every enclosure cell on a copy of the grid, and a pair uses the full grid if either end is inside. In the NIBIRU season the Arena is ticketed separately; during Beach, Please! it is a packed stage.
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
| Surge source | `center-stage` (entry) | `bp-main-stage` (crowd point −236.0, 15.2: the GA audience lawn surf-125, outside the Golden Circle) |
| Bars | ursus-beer-station 2.1, ursus-remix 1.9, ursus-cooler 4.7, beer-garden 7.0 min | 6 poster bars: the 4 nearest the Main Stage crowd + the 2 nearest the Arena: `bp-bar-669x725` 0.1, `-678x700` 0.3, `-896x683` 2.8, `-889x820` 3.1, `-859x940` 3.4*, `-889x881` 3.4* min (* inside the Arena) |
| Time-shift activations | aryo-gaming 1.8, hype-play 4.0, roller rink 7.0, ferris wheel 5.8 min | same places: roller rink 2.0, ferris wheel 1.9, aryo-gaming 6.0, hype-play 6.9 min |
| Gates | Faleza 6.9, Parcare 8.1 min | Parcare 4.1, Faleza 10.1 min |

The Beach, Please! bars are the poster's own (`bp-bar-*`). The festival hides NIBIRU's `ursus-*` and Beer Garden objects, so the app's NIBIRU bar ids do not exist in that edition.

## Exit flow and bottlenecks (`prototypes/flowmap.py`)

End-of-night exit on the same grid: one distance field per destination, and each source walks downhill on it. The script counts the people through every opening (an Arena gap counts only for routes that actually enter the Arena) and on every unverified connector, and draws `data/flow-<edition>[-variant].png`. The crowd split and the destination shares are **assumptions** (listed in the script and in `flow-*.json`); no source publishes them.

**Crowd sizes are derived, not quoted.** "100k/120k in front of the stage" is a 2025 design figure and is not used. ASSUMPTION: mapped area × an assumed density:
- the Main Stage audience lawn (surf-125, 15,436 m² free) at 3 p/m² = 46,300;
- the overflow lawns (surf-069 + surf-070, 12,184 m²) at 2 p/m² = 24,400;
- the Golden Circle (~3,609 m², inferred outline) at 3 p/m² = 10,800, leaving by its gate.

So ~70,700 GA plus 10,800 in the Golden Circle, which is 68% of the 120,000 assumed to leave on Saturday (155k on site). Arena and Essence take 16% each.

Beach, Please! Saturday, 120,000 leaving, four variants (the unverified features are closed by default; `flowmap.py` runs each on its own):

| | Map default | Only `connector-camping-parcare` open | Only the Lidl gap (`osm-1539057623-6`) open | All unverified open |
|---|---|---|---|---|
| Faleza gate (SE) | 79,920 (**67%**, 111 min per 10 m) | 43,920 (37%) | 43,920 (37%) | 43,920 (37%) |
| Parcare gate (NW) | 40,080 (33%) | 76,080 (**63%**, 106 min per 10 m) | 40,080 (33%) | 63,600 (53%) |
| Camping connector (3 m wide) | shut | 36,000 (30%, 167 min at its width) | shut | 30,240 (25%) |
| Lidl gap | shut | shut | 36,000 (30%) | 5,760 (5%) |
| South rail crossing (to the station) | 30,000 (25%) | 30,000 (25%) | 30,000 (25%) | 30,000 (25%) |
| Arena gaps (Arena crowd leaving) | 19,200 (16%) | 19,200 (16%) | 19,200 (16%) | 19,200 (16%) |
| Main Stage → camping | 1,596 m | 732 m | 1,118 m | 732 m |
| Camping → Parcare gate | 1,723 m | 485 m | 1,164 m | 485 m |

**Finding.** The exit bottleneck depends on two things the map cannot confirm:
- **Default:** all campers (30%) leave by Faleza and walk up the coast road: 67% of the crowd through one gate.
- **If the camping connector is real** (167 m from the camping's west end to the street outside the Parcare gate, outside the fence, so it needs no gate): campers use it and the Parcare gate becomes the bottleneck (63%), but the connector itself, 3 m wide, would carry 36,000 people. At 72 p/m/min that is about 170 min, far worse per metre than either gate. If it exists, it needs to be wide or stewarded.
- **If only the Lidl gap is open:** campers use it instead (30% through a gap whose width is unknown), and Faleza drops to 37%.

**Open questions for David.** (1) Does the camping connector exist and is it passable at night? It is unverified, closed by default and reported as its own variant. (2) Is the service-road gap by the Lidl store (`osm-1539057623-6`) a public gate, open at night? No source says. Each decides where a third of the exit goes.

Gate widths are not in the data: the map draws each OSM gate node as a ~7 m stroke. So we report minutes per 10 m of real gate width at 72 p/m/min (Green Guide level flow, derated for alcohol).

NIBIRU (30,000 leaving): Faleza 64% by default. With all unverified open, the west gap (`osm-1539057617-4`) takes 45% and camping drops from 1,408 m to 726 m.

## For the phone app (`engine/fields.ts`)

- **Lookups only.** `data/fields/<edition>.bin.gz` holds the walkable mask plus one distance field per main destination:
  - stages (crowd points);
  - the Golden Circle (its gate);
  - both site gates;
  - camping, the station and the two car parks.

  That is 9 fields for NIBIRU (1.28 MB gzipped) and 10 for Beach, Please! (1.40 MB). `distanceTo()` is one array read. `pathDownhill()` walks the field to the destination, giving the "river" polyline without a search.
- The mask ships with the fields, so indexing never depends on the app's own rasteriser (the JS one matches Python only to 0.2%).
- **One A\* at most**, for "walk here" to an arbitrary stand: `map/web/core/astar.js`, which already uses typed arrays and a binary heap. Run it in a Web Worker so nothing above 16 ms lands on the main thread during animation.
- `astar.js` applies the enclosure rule since map a8858bb (Main Stage → camping 1,576 m, the same as the fields).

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
| `flowmap.py` (2 editions × 4 variants) | 55 s (7 s each, of which 5.5 s are distance fields) |
| `test_walk.py` (6 checks) | 49 s |
| `tune.py 80 8` (80 configs × 8 seeds × 6 scenarios × 2 events) | 2,095 s |
| `export_fixtures.py` | 1.2 s |
| `holdout.py 12` | 57 s |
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
- The Golden Circle outline is inferred from the 2025 layout (block zone, ~3,609 m²); its 2026 outline and capacity are unpublished.
- Gate and opening widths are not measured.
- No ride throughput.
- The bus stop is a hand-drawn position (±150 m).
- The BP poster's gates sit 54 m and 127 m from the OSM gates; routing uses the OSM openings.
- Exit-only gates and gate closing times are not published.

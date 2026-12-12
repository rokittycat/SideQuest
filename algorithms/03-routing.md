# 03 · Walking graph and routing

Every decision needs "how long to walk from A to B, and is the way safe?". The data has polygons, not a path network, so we route on a raster. NIBIRU's own map widget does the same ("walkable-grid pedestrian routing").

## Method (implemented: `prototypes/walkgraph.py`)

1. Project WGS84 to local metres. The origin `43.964672 N, 28.643956 E` matches `map/shared/geo.js`, so outputs line up with the 3D map.
2. Rasterise at 3 m cells. Surfaces `alee, piațetă, beton, terasă, nisip, iarbă` are walkable; `sine` (rail) is blocked. Buildings are blocked, except open floors (arena, beer garden, Hype Play, camping, parking…), which are walkable.
3. Unmapped cells are **blocked**. Tested: treating them as walkable at 2× cost gives routes with a p90 detour of 4.2× (cutting through outside land), so that option is off.
4. 8-connected Dijkstra with no corner cutting, from each POI to every cell. A POI's "door" is the walkable cell nearest its centroid, because the data has no entrances.
5. Output `data/walk-matrix.json`: metres and minutes at 1.0 m/s between 27 POIs.

Result: one connected in-venue component. Median detour is 1.10× straight line. Camping, Parking and the Bus Stop are disconnected (roads missing), so treat them as external sources with fixed times to the gates.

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

The spike uses a flat 1.0 m/s. In production, edge cost = length / v(ρ_zone) and is recomputed each minute for the zones whose density changed. That is cheap: only the rows of the matrix for active quests need recomputing.

## Safety routing rule

A quest route must not cross a zone whose density is above `ρ_route_max` (proposal: 2.0 p/m²). The obvious case: right after a headliner ends, the exit surge from the arena fills the central plazas. Sending Bar B's queue *through* that surge to a quiet bar creates the crush the product is supposed to prevent. Implementation: set those cells to blocked, re-run Dijkstra from the source, and drop any destination that becomes unreachable or too far.

## Precision caveats

- POI doors are guessed (nearest walkable cell to the centroid). Expect ±20–40 m error, which is fine for minute-level decisions.
- Temporary festival fences (Golden Circle, VIP decks, backstage) are **not** in the geometry. For Beach, Please! they must be added as blocked polygons, or the graph will route GA fans through VIP. Needs the festival's ops plan.
- Grid resolution: 3 m resolves 3 m-wide alleys. Going to 2 m costs about 2.3× time (~10 s); it is only worth doing if narrow passages matter.

## Next steps

- Emit per-zone **areas** (m²) with the matrix, so density = estimated people ÷ area.
- Add the Beach, Please! overlay polygons (fences, temporary bars and toilets) as a second layer.
- Port Dijkstra-on-grid to TypeScript for the live engine (~100 lines), or ship the precomputed matrix and only recompute on density changes.

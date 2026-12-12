# Walking directions

How the fan app draws a route (the "river") and its walk time. Code: `src/map/routing.ts`, `footprints.ts`, `river.ts`.

## How a route is made

1. **A\*** on the map's 2 m walk grid (`map/web/core/astar.js`), from your dot to the place's destination (`destinationOf`: the stage crowd point, else the entrance, else the centre). The crowd field raises the cost of busy cells, so routes bend around crowds.
2. **Footprints.** The router also uses the exact polygons from the map data (`footprints.ts`): closed buildings (stands, bars, stages, vending, boxes), block zones, and the fence, enclosure and railway lines, which can be crossed only within 3.5 m of an open gate. A* may not enter a footprint unless the route starts or ends inside it. Cells within 1.5 m of a footprint cost 20× more, so the line keeps clear of stand corners.
3. **Straightening** (`pullString`). The 8-direction grid path is a staircase, so the router joins points with straight legs when the leg is walkable on the grid, does not cut a grid corner, stays out of other enclosures, crosses no footprint and adds no crowd cost.
4. **Drawn as is.** `showRiver` draws `route.path` unchanged, and the dot walks that same path. Corners are rounded only by the stroke.

The walk time is metres at 1.0 m/s (`algorithms/data/entity-walk.json`). `walkMinutes` rounds to the nearest minute, with a minimum of 1, and the sheet and the walking capsule both use it.

## Framing

`routeFrame` fits the route between the legend (150 px from the top) and the half-height place sheet, with 40 px at each side.

## Checked

- `routing.test.ts` routes a sample of place pairs in both editions. It checks that every leg stays on walkable cells, crosses no footprint and has at most 6 bends per 100 m.
- On 2026-12-12 we routed every ordered pair of places in both editions and checked them against the footprints. The results are in the commit message.

## Known data faults (map owners)

The walk grid marks a cell walkable when its centre is, and it paints buildings in list order. A closed stand inside an open enclosure that comes later in the list is therefore repainted walkable. This affects BAR 16 · VIP (`nib-010`) and House of Glo (`nib-011`) inside Nibiru Arena (`nib-155`), and the Ursus Beer Garden Bar pieces (`nib-168`, `nib-321` to `nib-325`) and Receptie (`nib-178`) inside Beer Garden (`nib-162`). The footprint check above works around this in the app. The real fix belongs in `map/web/core/walkgrid.js`: paint open buildings before closed ones.

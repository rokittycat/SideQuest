# The simulated crowd (`src/map/crowd.ts`)

The map's heat layer is a **simulation**, labelled "Simulated crowd" in the app. It is not measured. `crowdField` turns the
engine's live numbers (`fill` per game place) and a demo profile for everything else into one density field (people per m²)
on the 4 m heat grid. This file records what shapes it draws and what it costs.

## Shapes

| Place | Footprint |
|---|---|
| Stage with a mapped audience area (Beach, Please! Main Stage: the lawn, `bp-main-audience`) | Fills that polygon, densest at the front (the edge nearest the stage), thinning toward the back. Clipped to the walkable floor. |
| Any other stage | A fan in front of the stage: axis from the stage pin to its crowd point (`crowdX/Y`, else `entry`, else `face`), front barrier just ahead of the crowd point, opens toward the back, nothing behind it. Clipped to the walkable floor. |
| Bar, food, coffee, toilet, top-up, ride, gate | A queue lump that starts at the entrance and runs outward along the approach (pin to `entry`), with a bulb at the door. Round if the entry is on the pin. |
| Ambient | A low uneven background plus up to 70 loose groups on the walkable floor. |

All of them get a slow, smooth texture: lattice value noise that drifts with `clock`, so nothing flickers between frames and the
result is deterministic.

## What did not change

- **The reading at a destination.** Every footprint is normalised so the 3 x 3 cells around the place's destination peak at 1 before
  it is scaled (game places: `3.2 x fill`; others: the old half-amplitude demo profile). The texture is blended to exactly 1 within
  5 m of the destination, so `densityAt()` there gives the same Free / Busy / Packed reading as the round blobs. `status.test.ts` and
  the existing `crowd.test.ts` cases pass unchanged.
- **Game places still scale with the live `fill`.**
- Non-game stages (Beach, Please! has no game places) used to draw nothing. They now swell slowly between 0.5 and 1.1 p/m²
  (a labelled demo, busy but never packed).

## Cost

Footprints are built once per edition and heat-field geometry (a `WeakMap` keyed on the edition), as sparse lists of (cell, weight, x, y).
A tick only scales and adds them, then adds the ambient layer: about 36,800 cells, no allocation besides the field's own array.
`crowd.test.ts` times it (`crowdField ... ms per tick`, asserted < 25 ms on a desktop; measured 7 ms on the full 197,538-cell test field; the app's cropped field of about 36,800 cells is about 5x smaller). `useCrowd` still runs it once a second.

## Limits

- The footprints do not follow paths: a queue leaves the door in a straight line, then the walkable mask cuts it.
- The heat field is cropped to the site plus 60 m and fades over the outer 40 m. The Beach, Please! Main Stage lawn lies at the west edge of that crop,
  so its outer part is faded (`useCrowd.ts`, not changed here).
- Before/after renders: `docs/crowd/{before,after}-{overview,stage,bar}.png` (the app at 390 x 844, Local mode) and `docs/crowd/nibiru-{before,after}.png` (the field alone, a surge at Center Stage).

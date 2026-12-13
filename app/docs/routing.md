# Walking directions

How the fan app draws a route (the "river") and its walk time. Code: `src/map/routing.ts`, `footprints.ts`, `surface.ts`, `river.ts`.

## How a route is made

1. **A\*** on the map's 2 m walk grid (`map/web/core/astar.js`), from your dot to the place's destination (`destinationOf`: the stage crowd point, else the entrance, else the centre). Each cell's cost is its ground times its crowd:
   - **Ground** (`surface.ts`, from the map's ground polygons): walkways, squares, concrete and terraces cost 1, sand 1.6, grass 2.5. The open floors (Camping, the Arena and Beer Garden floors, the bus stop and car parks) count as paved. A route therefore keeps to the walkways and crosses a lawn only when the walkway detour would be much longer.
   - **Crowd**: the crowd field raises the cost of busy cells. The crowd is a light touch: the router plans with and without it, and keeps the crowd-aware route only if it is at most 20% longer. Otherwise it shows the plain route.
2. **Footprints.** The router also uses the exact polygons from the map data (`footprints.ts`): closed buildings (stands, bars, stages, vending, boxes), block zones, and the fence, enclosure and railway lines, which can be crossed only within 3.5 m of an open gate. A* may not enter a footprint unless the route starts or ends inside it. Cells within 1.5 m of a footprint cost 20× more, so the line keeps clear of stand corners.
3. **Straightening** (`pullString`). The 8-direction grid path is a staircase, so the router joins points with straight legs when the leg is walkable on the grid, does not cut a grid corner, stays out of other enclosures, crosses no footprint and adds no ground or crowd cost.
4. **Drawn as is.** `showRiver` draws `route.path` unchanged, and the dot walks that same path. Corners are rounded only by the stroke.

The walk time is metres at 1.0 m/s (`algorithms/data/entity-walk.json`). `walkMinutes` rounds to the nearest minute, with a minimum of 1, and the sheet and the walking capsule both use it.

## Framing

`routeFrame` fits the route between the legend (150 px from the top) and the half-height place sheet, with 40 px at each side.

## Checked

- `routing.test.ts` routes a sample of place pairs in both editions. It checks that every leg stays on walkable cells, crosses no footprint and has at most 6 bends per 100 m.
- The paved tests route across a lawn with a walkway round it, and check that the route takes the walkway; the crowd test checks the 20% cap.
- Routes to the closed areas (Hype Play, VIP Zone and the others closed in `8d78c4c`) end at their entrance, 1.5 m outside the building, from every place.
- Share of route metres on paved ground, over a sample of place pairs (before → after the ground cost): NIBIRU 83.5% → 97.1% (grass 15.0% → 1.9%), total length +2%; Beach, Please! 80.8% → 96.0% (grass 18.2% → 3.6%), total length +1%.
- On 2026-12-12 we routed every ordered pair of places in both editions and checked them against the footprints. The results are in the commit message.

## Fixed data faults

Fixed on main in `26c0e40` (the grid now paints open buildings first). Before that, the walk grid marks a cell walkable when its centre is, and it paints buildings in list order. A closed stand inside an open enclosure that comes later in the list is therefore repainted walkable. This affects BAR 16 · VIP (`nib-010`) and House of Glo (`nib-011`) inside Nibiru Arena (`nib-155`), and the Ursus Beer Garden Bar pieces (`nib-168`, `nib-321` to `nib-325`) and Receptie (`nib-178`) inside Beer Garden (`nib-162`). The footprint check above works around this in the app. The footprint check stays as a second guard.

## 3D view

The 2D | 3D switch on the map (`ViewSwitch.tsx`, `viewMode.ts`) chooses the renderer. 2D is the default; the choice is remembered, and `?view=3d` opens in 3D. Three.js loads only when 3D is chosen (`map3d` chunk, 149 KB gzipped). If the 3D map cannot load (no WebGL), the app goes back to 2D.

In 3D the route is the 3D map's route ribbon (`setRoute` with this router's path), the destination gets the beacon with its name and distance (`setTarget`), and the camera follows heading-up while directions or a quest route are shown (`setFollow('heading')`). The camera is released when the route is cleared. `setPadding` keeps the scene between the legend and the half sheet. The puck (`setMe`) points 8 m ahead along the route (`headingAt`), and the look is `time: 'day'`.

`vite.config.ts` dedupes `three`, so `map/web/render3d` resolves it from `app/node_modules`.

## Finding a place

- **Opening view.** The map opens on the renderer's focus box (stages, stands and paths, without the camping field and car parks), framed between the legend and the search bar. 2D uses `routeFrame`; 3D flies to the box centre, and its padding keeps the bars clear.
- **Search** (`map/find.ts`, `searchPlaces`). It matches the name, then `brand`, other names (`aka`) and the category label, ignoring case and diacritics. The same name within 40 m is listed once. Each result shows the real route time.
- **Chips: Toilets · Food · Bars · First aid** (`nearestFor`). A chip picks the quickest free or busy place, ranked by walk + 1.1 × the same wait estimate as "Better option". If every one is packed, it picks the nearest. First aid always picks the nearest. The place opens with its route. The map data has no drinking-water points, so there is no Water chip.
- **Places a fan can't enter** (`map/access.ts`, `fanCanEnter`): category `vip` or `staff`, or "VIP", "backstage", "staff", "crew" or "artist" in the name or id. They are never searched, chipped or suggested as a "Better option" (BAR 16 · VIP was suggested before).
- **Place sheet.** It has one primary action: Directions, then "Walk me there" once the route shows. The stand-ins for a real phone and wristband ("Tap wristband", "Move me here") sit in a small row labelled Demo. The description is the map data's English line (the Romanian copy was replaced in the map data).

## Arriving

`map/arrival.ts`: you have arrived when the dot comes to rest within 15 m (`ARRIVE_M`) of the place's
destination point. That happens when a walk ends, on Skip, on "Move me here", or on Directions from where you already stand.
The route line, the place sheet and the walk state clear, and an "Arrived · X" pill shows for 3 s.
Only changes of position count, so opening the sheet of the place you're standing at doesn't close it.
At an active quest's destination the quest's own check-in (`quests/missions.ts`, 25 m) speaks instead of the pill.

Search ranks a match on a place's own name (the part before " · ") or on the start of a word in it first,
so "central" lists the stage before "Cup return · NIBIRU Central Stage".

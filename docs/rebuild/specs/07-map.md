# QUESTLINE: Map spec

**Last updated:** 2026-12-12

The authority for this part is the carried-over `map/docs/2026-12-12-map-rebuild-design.md`. This page only says how it fits the rebuild.

- One verified data layer per edition, a 2D vector map and a tilted semi-3D map drawn from the same data, with a demo heat layer and walking route.
- Every derived position carries its source and, where fitted, an error estimate. No invented figures. No hotlinked artwork.
- Projection origin is the one in part 2; here y points north, so SVG flips it.
- Do not recreate the original 3D map or its documents: the rebuild design says they mix real and unsourced data.

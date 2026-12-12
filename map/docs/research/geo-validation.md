# NIBIRU venue-geometry.geojson: georeferencing check (2026-12-12)

Source tested: `nibiru-data/venue-geometry.geojson` (749 features: 221 buildings, 159 surfaces, 369 prop3d points).
References: OpenStreetMap (Overpass, data timestamp 2026-12-12T12:42Z) and Esri World Imagery tiles.
All distances are in a local metric frame centred at 43.9647 N, 28.6440 E. Scripts are in the research scratch folder (not kept).

## Verdict

**The geojson is correctly georeferenced. Our estimate is 3 m or better, and in any case under 5 m. We found no measurable rotation (|rot| < 0.6 deg) and no scale error.** You can use it directly as the base layer, on the same WGS84 / Web Mercator frame as OSM, with no shift applied.

| Test | Result |
|---|---|
| Railway (`sine` strip vs OSM line 800/813, way 398720943) | Bearing 22.03 deg vs 22.62 deg, so a **-0.59 deg** difference over 1.6 km. Within the strip's y-range, 9 of 18 OSM track vertices fall inside the strip, and OSM vertices are mean **1.9 m** / max 6.0 m from the strip edge. Strip centre minus OSM main track = **+1.7 m** (std 4.8 m; the strip widens at the station and sidings). Strip vertices to the OSM rail: mean 5.1 m, max 10.5 m (this is the strip half-width, not an error). |
| Paths: the OSM NIBIRU pedestrian network (21 ways, ids 15390576xx, mapped 2025-26) vs geojson walkable polygons (alee/piațetă/beton/terasă) | Without any transform, 53% of the densified OSM path points (2 m spacing) fall inside geo walkable polygons. The median distance is 0 m and p90 is 12.5 m (the p90 is driven by paths that have no matching polygon). The grid-searched best rigid fit is **rot -0.5 deg, shift 2 m W / 2 m S (about 2.8 m)**. It improves the mean (clipped at 15 m) only from 3.17 to 3.06 m, so the optimum is flat and no systematic offset can be detected. |
| Gardens (25 OSM `leisure=garden`) vs geo `iarbă` | 12 matched by centroid and area. Raw centroid offset: median 12 m. Rigid fit: rot 0.56 deg, shift (7.3 E, -7.4 N), residual 8 m. This is a weak test because the polygons are cut differently in the two datasets; the path test is the reliable one. |
| Camping | Geo `nib-351 Camping` vs OSM way 1300278469 "Beach Please Camping": **IoU 1.00**, the same polygon. One of the two was copied from the other, so this match proves nothing about accuracy. |
| Satellite (Vantor Vivid, **2025-04-16**, 0.34 m, Esri states 5 m accuracy) | The geo outlines sit on the features visible in the image within a few metres: the graded promenade arc, the gravel loop road, the rail corridor and the SW container yard. |

## What the satellite image shows

The image is from April 2025, before the 2026 build-out. The site is under construction. You can see:
- the large graded semicircular promenade/arc in the east half, with the gravel loop road around it;
- earthworks and gravel tracks in the NW, next to the rail crossing;
- a container/temporary-building cluster along the south edge;
- grass everywhere else.

Most of the 2026 buildings (stalls, Arena, Hype Play) are not in the image yet, so building-level checks against imagery are impossible. The surfaces and roads that can be seen agree with the geo outlines.

## OSM coverage of the NIBIRU interior

- **No buildings at all.** OSM has 0 building ways inside the venue polygon. The geojson has 217 buildings inside it.
- It does have the venue outline: way 1366545872, `amenity=events_venue`, name "Nibiru", alt_name "Beach Please". Area 20.4 ha, about 711 x 581 m.
- It has the 2026 pedestrian network (`highway=pedestrian`, ids 1539057598–1539057623) and 25 gardens / 5 grass areas (ids 15454510xx). These are good for a routing graph, and they agree with the geojson to about 3 m.

## Extents and coverage

- Geojson bbox: lon 28.63347–28.64869, lat 43.95857–43.97321, which is **1.22 km E-W x 1.62 km N-S**. The bbox is that large only because of the 1.6 km rail strip and the north-side parking/bus polygons. The core park matches the OSM venue polygon: about 0.71 x 0.58 km, 20 ha.
- What the geojson contains beyond the core park:
  - `Camping` (identical to OSM);
  - `Parking 1` (nib-402, 4.5 ha) and `Parking 2` (nib-403, 4.3 ha);
  - `Bus Stop` (nib-401, 1.5 ha), west of the rail at the north end;
  - the rail strip.
- Parking 1/2 and Bus Stop carry the note "adaugat vizual v143" (added by hand). They **do not match** OSM's Nibiru parkings: IoU 0 against both, and their centroids are 218–646 m away. The OSM parkings are way 1300278466 (`amenity=parking`, operator "Nibiru Parking", 10.8 ha, about 1 km W of the park) and way 1300278467 (8.2 ha, NW across the rail). On the imagery, the OSM ones line up with marked-out field lots. Treat the geo parking and bus polygons as rough sketches.
- **Heliport:** not in the geojson, and there is no festival helipad in OSM. The only helipads nearby are at Tuzla airport (43.984 N, 28.61 E, about 3 km NW). The poster's heliport has to be placed by hand.
- **Bus station:** OSM has no `amenity=bus_station`. The poster's "Statie autobuz" is covered only by geo `Bus Stop` (sketch).
- **Sea and beach:** the poster suggests the park touches the sea, but it does not. The closest geo vertex is **170 m** from the OSM coastline, with Str. Emil Costinescu and a residential strip in between. The two geo `nisip` polygons are sand areas inside the park, 250–750 m from the coast, and they do not overlap any OSM beach.
- **DN39:** this is the trunk road (ways 289616188 and others) at about 28.610 E level with the site, about 2.7 km west. It is outside the requested bbox. The poster draws it next to the parking, which is schematic, not to scale.
- **Roads:** Str. Henri Coandă (way 223104038) runs along the south side, and Str. Emil Costinescu (ways 250114705, 292712819, 13671224) runs N-S east of the park and then along the coast to the south. Both are about 80–120 m (median) from the nearest geo surface edge. They are not part of the geojson.

## Recommended surroundings layers (from OSM)

| Layer | OSM filter / ids |
|---|---|
| Rail | `railway=rail` (main way 398720943; station sidings 848487475/7), platforms, `railway=station` node (Gara Costinești) |
| Roads | `highway=*` minus the NIBIRU interior pedestrian ways. Key ways: Henri Coandă 223104038; Emil Costinescu 250114705/292712819/13671224; Tineretului DC4; DN39 (trunk, outside bbox) |
| Coast | `natural=coastline` (2 ways), `natural=beach` (Plaja Costinești 220266725/1411131515, others), `man_made=breakwater` |
| Camping | 1300278469 (Beach Please Camping), the same as geo nib-351 |
| Parking | 1300278466 and 1300278467 (operator Nibiru Parking). Use these, not geo nib-402/403 |
| Venue boundary | 1366545872 (Nibiru events_venue) |
| In-park routing | OSM `highway=pedestrian` 15390576xx as the graph skeleton, plus geo walkable polygons for area. They agree to about 3 m |
| Buildings | Geojson only (OSM has none inside the venue). Use OSM buildings for the town context (about 970 `building=yes` in the bbox) |

## Files

- OSM full extract (raw, all elements in bbox 43.950–43.980 / 28.625–28.660): `research/osm/osm_all.json`
- DN39 / aeroway / bus extract: `research/osm/osm_dn39_aeroway.json`
- Tag summary: `research/osm/summary.txt`
- Numeric output: `research/osm/analysis.txt`, `research/osm/fit.txt`
- Overlays (`research/overlay/`):
  - `z17_site_geo_osm.png`: whole area, geo and OSM layers together
  - `z17_site_plain.png`: whole area, imagery only
  - `z18_core_geo.png`: core park, geo outlines (red = buildings, green = iarbă, white = alee, pink = piațetă, orange = terasă, yellow = sine)
  - `z18_core_osm.png`: core park, OSM layers (blue = pedestrian, cyan = rail, orange = venue/parking, magenta = camp/parking, red = buildings, green = gardens)
  - `z18_core_plain.png`: core park, imagery only
  - `z18_zoom_promenade_geo.png`, `z18_zoom_promenade_osm.png`, `z18_zoom_sw_geo.png`: zoomed crops
- Tiles: `research/tiles/` (z17 and z18 JPGs)

(These image files lived in a temporary research folder and are not kept in the repo: the satellite tiles are Esri World Imagery and may not be redistributed. Regenerate them with the Overpass query in `map/tools/osm_extract.py` and Esri tiles at z17–18.)

`map/data/nibiru-surroundings.json` was not decoded. It is a custom binary-encoded format with 3255 items and would take extra work.

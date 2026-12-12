# Map visual audit, 2026-12-12

An audit of `map/web/app.html` as of `c733b68`. Both editions were checked in 2D and 3D, at phone size (430×932) and on desktop (1440×900), along with the flows: search, place card, "Walk here", layers, heat, accuracy, edition switch and deep links. The reference was nibiru.net/harta (2D poster and 3D night model). Screenshots are in the session scratch folder and are not committed.

Findings, worst first.

## Fans see things that are not for them

1. **Internal notes in the place card.**
   - Golden Circle prints its whole sourcing paragraph ("Arrangement from the official 2025 festival map (Kanal D copy…") because `note` is shown whenever `inferred` is set.
   - 11 `desc` texts end with NIBIRU's own CMS note, for example "Entitate de confirmat inainte de mapare: ent-ted-s". This affects The Fool, Domino's, Tanz Coffee, both padel courts and others.
   - Every card shows "Coordinates 43.96…, 28.64…" and a "Position: NIBIRU map geometry, ≈ 3 m" row. Fans don't need either one.
2. **Staff clutter.** There are 18 `staff` places (Tehnic 01–11, Backstage 01–03, Depozitare, Birou), drawn as grey padlock pins with labels, and a "Staff" chip in the layers panel. Staff-only buildings are also drawn in their own grey.
3. **Duplicate gates.** NIBIRU "Entrance 1" and OSM "General Access · Parcare" are the same physical gate, and so are "Entrance 2" and "General Access · Faleza" (see `ops.gates[].notes`). They are about 100 m apart on the map and use the same icon, so fans see four entrances where there are two.
4. **Data words in the legend.** The legend reads "Path / plaza, Lawn, Venue building, Open floor". These are model categories, and none of them helps anyone find anything.
5. **"Demo" labels in fan UI.** "Demo route: …" toasts, DEMO badges on the layers, and "packed (demo)" on the heat legend.

## 3D looks broken

6. **The Beach, Please! Main Stage is a 14 m flat lime slab.** It has no front, roof or wings, and it is the brightest thing on the screen. The stage-top "glow" slab is the same colour.
7. **Shadow acne.** The extruded walls show moiré striping: the "black and white tiling". The cause is one 2048² shadow map stretched over 960 m (about 0.5 m per texel) at a grazing sun, with a bias that is too small. The town blocks show it too.
8. **The NIBIRU "Museum of Planets"** (21 spheres and 2 domes) looks like random coloured balls on the lawn. The domes are hot pink.
9. **The fit framing is poor.** The 3D view opens with the venue as a small blob in the middle of the screen. About 40% of the phone screen is empty land or sea, and the venue is about 200 px wide.
10. **Beach, Please! is nearly black.** The land is `#0d100e`, and the ground, roads and buildings sit within a few percent of it, so you can't read the site. The buildings are random orange, blue and purple toy boxes, because the roof colour is lerped 45% towards the category tint.

## The 2D map has no hierarchy

11. **Everything is a tinted box.** Food is peach, bars are pink, shops are lilac and stages are hot magenta (`#ff3db8` slabs), so the map reads as confetti. In NIBIRU, Scena 02 and the Central Stage are flat magenta parallelograms.
12. **The pin system.**
    - There are too many pins, and the collision test ignores label boxes against later dots, so pins and labels overlap.
    - Facilities appear at 1.6 m/px, which on a phone means "the whole site".
    - At street zoom, "First aid" ×3, "Bar" ×6 and "Toilets" ×3 each get the same generic label.
    - Every pin has a heavy white ring and a drop shadow; there is no quiet tier.
    - There are 24 categories with about 14 distinct colours. Bars (magenta), stages (magenta) and the accent all clash in NIBIRU.
13. **Planet spheres and domes appear in 2D as coloured dots** scattered on the lawn, with no meaning given.
14. **The Golden Circle and audience zones** use dashed outlines in lime, orange and yellow on top of one another (Beach, Please!), which reads like a debug overlay.

## UI chrome

15. **Fonts.** There are three families (Space Grotesk, Inter, Anton), loaded from Google Fonts at runtime, which blocks first paint on 4G. Weights and sizes vary from panel to panel.
16. **The top bar on a phone:**
    - the brand card, the edition switch and the search bar stack into two rows that take 130 px;
    - the edition switch is a pill in the accent colour, which competes with the stage pins;
    - the brand subtitle "Costinești · season 2026" carries no information.
17. **The right rail.** It sits mid-screen on the phone, over the map, mixing the 2D/3D switch with zoom buttons. The compass floats below it on its own.
18. **Search results.** "Toilets / Toilets" appears three times, with nothing to tell the results apart: no area and no distance.
19. **The route.**
    - Every route starts at the "main gate", whatever the fan picks.
    - The toast covers the search bar.
    - The end marker is a big blue disc that hides the destination's pin.
20. **Heat.** The demo heat is drawn opaque over the whole site and hides the map. The accuracy rings (dashed orange) add more noise on top.
21. **Place card.**
    - It doesn't use `ops`: the hours, prices and access that we do have (NIBIRU areas and rides; Beach, Please! doors and stage sets) are not shown.
    - Descriptions are in Romanian without diacritics, inside an English UI. This is a data fact; keep the text, but show it as the venue's own blurb.
22. **Attribution** is centred along the bottom edge, where it collides with the card and the scale bar on a phone.

## Fine as is, keep

- The data: geometry, entries, routing (A* to `entry` and to `crowdX/Y`), and the walk grid.
- Render on demand in 3D; the shared HTML pin overlay; the deep links `?place=&z=`.
- The NIBIRU 2D base (OSM context, ground types) is a reasonable foundation. The trouble is the colour and the clutter on top of it.

# Map visual and product rework: brief

**For:** a fresh agent doing a full rework of the map **app** (`map/web/`). David asked for this on 2026-12-12.

**His words:** the map "still looks super shit and vibecoded (like Gemini left it)"; "a lot of stuff just doesn't make sense at all"; "inspect it all again".

He wants a real rework, not tweaks.

## What the map is for

- **SideQuest** is a fan app for two festivals on the same site in Costinești, Romania:
  - **NIBIRU**, a summer park, season 2026;
  - **Beach, Please! 2026**, 8–12 July, about 155k people a day at peak.
- The map shows fans where things are and walks them there.
- The same data feeds routing, crowd heatmaps and simulations (`algorithms/`).
- **Deliverables:** a **2D map** and a **semi-3D map** (tilted, GTA-style).
- **Test device:** iPhone 14 Pro Max, as a PWA.
- The partner's fan app (`app/`) embeds these modules directly; see "Hard constraints".

## The quality bar

- It should feel hand-crafted and deliberate, like Apple Maps, Google Maps or a top festival app.
- It should look like what NIBIRU's own map does at https://nibiru.net/harta: clean, well modelled, readable. Look at it.
- **Every element must serve a visitor.** Before adding or keeping anything, ask "who uses this?" If the answer isn't a fan (or routing, with nothing else covering it), remove it.
- Do not draw any of these:
  - production structures (FOH, catwalks, B-stages, delay towers);
  - staff-only buildings or pins;
  - internal or source notes in fan-facing UI.

  David was rightly angry that a catwalk/B-stage rendered as a pointless "FOH control tower". It has been removed from the data.
- Judge by **screenshots**, as a designer, before claiming anything is done. Review both editions, in 2D and 3D, light and dark, phone-sized (430×932) and desktop.

## Defects already seen (a starting list, not the whole audit)

1. **Beach, Please! Main Stage in 3D:**
   - It is a flat 14 m lime slab.
   - Its walls show **shadow-acne striping**: the "black and white tiling" David saw.
   - Stages should read as stages: a recognisable form with a front, in a tasteful colour, without acne. Fix the shadows globally (bias/normalBias, shadow-map extent, or drop shadows where they cost more than they give).
2. **Beach, Please! dark theme:** nearly black; buildings are random orange and blue toy boxes (category tints).
3. **NIBIRU 3D:**
   - The Museum of Planets spheres look like random coloured balls on the lawn.
   - Pink domes, scattered props, and "Venue building / Open floor" legend jargon.
4. **Place cards show internal notes to fans.** Example: the Golden Circle card prints the full sourcing paragraph ("Arrangement from the official 2025 festival map (Kanal D copy…").
   - Fans see the name, what it is, and opening hours/prices where `ops` has them.
   - Provenance belongs in a small, optional "accuracy" line, not paragraphs. `note` is never fan-facing.
5. **Pins:**
   - too many, overlapping;
   - duplicate-looking gates: NIBIRU "Entrance 1/2" and the outer OSM "General Access" gates both shown with the same icon;
   - padlock "staff" pins;
   - check-in/ATM/locker clutter at every zoom.

   Fix with a real label/collision and priority system per zoom: stages and gates first, then facilities when zoomed in.
6. **Legend:** shows data-model words (Path / plaza, Venue building, Open floor) instead of what fans care about.
7. **General:** inconsistent colours and type, weak hierarchy, the "vibecoded" feel.

Audit **everything** beyond this list: every control, every layer, every label, every colour, every interaction (search, place card, "Walk here", tilt and rotate, edition switch, deep links, accuracy layer, heat layer). Write the findings down before fixing.

## What is solid and must not regress

The **data** is the accurate part; keep it. Read:
- `map/README.md`;
- `map/docs/data-format.md`;
- `map/docs/sources-and-accuracy.md`.

Accuracy rules:
- Geometry comes from NIBIRU's own model, about 3 m accurate. All 182 official labels are present. The fence, gates and rail come from OSM, surveyed on site.
- Beach, Please! overlays are fitted to the poster with a per-point `err_m`. The Golden Circle is inferred and flagged.
- Do not invent positions, structures, numbers or names.
- Data changes go through `map/tools/build.py`, with the tests:
  - `python -I -X utf8 map/tools/test_build.py`
  - `python -I -X utf8 map/tools/test_access.py`

  Never hand-edit `map/data/built/*.json`.
- If a fix needs data the sources don't have, say so instead of faking it.

## Hard constraints

- **Ownership:** only edit `map/` (and `algorithms/` or `app/` only if David asks). The partner owns everything else, including `nibiru-data/` (read-only).
- **Module APIs:** the fan app (`app/`, see `app/src/map/mapweb.d.ts` and `app/vite.config.ts` alias `@map` → `map/web`) imports these modules:
  - `core/data.js`, `core/walkgrid.js`, `core/astar.js`, `core/heat.js`;
  - `editions/themes.js` (`THEMES`, `CATEGORIES`, `applyTheme`, `pinColor`);
  - `ui/icons.js` (`iconSvg`);
  - `render2d/map2d.js` (`createMap2D`);
  - `render3d/map3d.js` (`createMap3D`, `setTilt`).

  Keep those exports and their signatures working. If you must change one, update `mapweb.d.ts` and tell David, so the app owner knows. Run the app's checks if `app/` has a test script.
- **Built-file format:** `map/data/built/*.json` is read by `algorithms/` and `app/`. Keep its shape.
- **Stack:** zero-build plain ES modules and Three.js 0.160. No bundler for `map/web`.
- **Performance on the iPhone:**
  - render on demand;
  - 60 fps pan and zoom in 2D;
  - smooth 3D;
  - no frame over 16 ms on the main thread during interaction;
  - first paint quick on 4G.

## How to run and check

- **Serve the repo root:** `python -m http.server 8770 --bind 127.0.0.1`. Then open `http://127.0.0.1:8770/map/web/app.html?edition=nibiru|beach-please&view=2d|3d`, optionally with `&place=<id>&z=<m per px>`.
- **Browser tests:** `map/web/test/index.html`. Keep them green and extend them.
- **Headless screenshots:**
  - Chrome needs `--use-angle=swiftshader --enable-unsafe-swiftshader --virtual-time-budget=30000`.
  - Add `&shot=1` to the URL. Headless doesn't composite WebGL or fire rAF, and shot mode handles both.
  - Copy screenshots to new filenames each time, because the image viewer caches by path.

## Process

1. Audit and write the findings (a short list, worst first) in `map/docs/` with screenshots in your scratch folder.
2. Propose the visual direction in a few lines: palette per edition, building and stage treatment, pin and label system, legend. Show David a before/after mockup or screenshot early. He cares how it looks, so get his reaction before polishing everything.
3. Rework, screenshot, self-critique, repeat.
4. Commit in small steps.
   - **Git:** no identity is configured. Use `GIT_AUTHOR_NAME="David Petrea" GIT_AUTHOR_EMAIL=davidpetrea@ambasada.id GIT_COMMITTER_NAME="David Petrea" GIT_COMMITTER_EMAIL=davidpetrea@ambasada.id`.
   - End messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
   - Fetch and rebase on `origin/main`, then `git push origin HEAD:main`. Never force-push.
5. Report with screenshots: what changed, what you removed and why, and what is still weak.

The data and Algorithms side is handled by the existing "Map" chat (`orca_session_id:52c9852b-46d4-4a00-ab3c-1e21f534a119`; send with `orca agent send <id> "<text>"`). Message it if you find a data problem rather than patching the build yourself in a way that fights it.

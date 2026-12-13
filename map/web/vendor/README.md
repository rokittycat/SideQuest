# Vendored files for the standalone map page

The map page (`app.html`) loads nothing from a CDN. A festival phone on weak 4G or offline still gets the fonts and the 3D view. The fan app (`app/`) bundles its own copies through npm.

- `three/`: three.js 0.160.0 (MIT, `three/LICENSE`).
  - `three.module.min.js` from `build/`.
  - `addons/` holds the three `examples/jsm` files the renderer imports: `controls/MapControls.js`, `controls/OrbitControls.js` and `utils/BufferGeometryUtils.js`. They are unchanged.
- `fonts/`: Inter, Space Grotesk and Anton from Fontsource, as Latin and Latin Extended `woff2` files, with `fonts.css`. They are under the SIL Open Font License; see `fonts/LICENSE-*.txt`.

To update three, copy the same files from `app/node_modules/three` and change the version above.

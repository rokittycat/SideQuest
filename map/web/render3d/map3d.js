// 3D map, same API as render2d, in two presets:
//   tilt (default)  the semi-3D map: a tilted map camera over simplified blocks
//   full            the detailed 3D map: night scene, stand kiosks, rides, fences and gates, and a free
//                   camera that can come down to street level (createMap3D(el, ed, theme, { detail: 'full' }))
// World axes: X = east, Y = up, Z = south (so local (x, y) -> (x, h, -y)).
import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createOverlay } from '../ui/overlay.js'
import { fieldToCanvas } from '../core/heat.js'
import { stageSymbol } from '../core/stage.js'
import { standParts, isStand, special, buildFences, buildTrees, buildPlanets, edgeLines, pavingTexture, grassTexture } from './detail.js'

const deg = THREE.MathUtils.degToRad
const PRESETS = {
  tilt: { fov: 30, maxTilt: deg(62), tilt: deg(48), near: 5, minDistance: 60 },
  full: { fov: 40, maxTilt: deg(80), tilt: deg(56), near: 1, minDistance: 14 },
}
// Default bearing: railway vertical on screen, the orientation fans know from the official NIBIRU poster.
const DEFAULT_BEARING = deg(-22.5)
// Headless test/screenshot mode (?shot=1): rAF does not tick under virtual time, so drive frames with timers.
const SHOT = typeof location !== 'undefined' && /[?&]shot=1/.test(location.search)
const nextFrame = SHOT ? (f) => setTimeout(() => f(performance.now()), 16) : (f) => requestAnimationFrame(f)
const cancelFrame = SHOT ? clearTimeout : cancelAnimationFrame

export function createMap3D(container, ed, theme, opts = {}) {
  const full = opts.detail === 'full'
  const P = full ? PRESETS.full : PRESETS.tilt
  const FOV = P.fov, MAX_TILT = P.maxTilt, DEFAULT_TILT = P.tilt
  const world3 = (full && theme.night) || theme      // the scene's palette; the pins keep the edition theme
  container.classList.add('map3d')
  const handlers = { select: [], view: [] }
  const emit = (k, v) => handlers[k].forEach((f) => f(v))
  const dark = world3.mode === 'dark'

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = dark ? (full ? 1.3 : 1.5) : 1.0
  container.appendChild(renderer.domElement)
  // Headless Chrome does not composite WebGL into --screenshot output; mirror frames into a 2D canvas there.
  const mirror = SHOT ? container.appendChild(document.createElement('canvas')) : null
  if (mirror) mirror.style.pointerEvents = 'none'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(world3.sky || world3.land)
  scene.fog = new THREE.Fog(world3.sky || world3.land, full ? 900 : 1400, full ? 2600 : 3200)
  const camera = new THREE.PerspectiveCamera(FOV, 1, P.near, 8000)
  if (SHOT) window.__map3d = { renderer, scene, camera }

  // Lights: sky fill + one sun from the south-west. Shadows: the shadow camera is fitted to the venue
  // (about 0.3 m per texel), only the ground receives them, and buildings cast but do not receive. That
  // removes the self-shadowing stripes ("acne") on walls, and the walls are shaded by the sun anyway.
  const L = world3.sun
  const hemi = new THREE.HemisphereLight(L.sky, L.ground, L.hemi)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(L.color, L.intensity)
  const [fx0, fy0, fx1, fy1] = ed.focus
  const fcx = (fx0 + fx1) / 2, fcy = (fy0 + fy1) / 2, fr = Math.hypot(fx1 - fx0, fy1 - fy0) / 2 + 40
  sun.position.set(fcx - 240, 320, -fcy + 180)
  sun.target.position.set(fcx, 0, -fcy)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -fr, right: fr, top: fr, bottom: -fr, near: 50, far: 900 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.5
  sun.shadow.radius = 3
  scene.add(sun, sun.target)

  const world = new THREE.Group()
  scene.add(world)
  buildWorld(world, ed, world3, full)

  const heatMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.85, blending: dark ? THREE.AdditiveBlending : THREE.NormalBlending })
  const heatMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), heatMat)
  heatMesh.rotation.x = -Math.PI / 2
  heatMesh.renderOrder = 5
  heatMesh.visible = false
  scene.add(heatMesh)

  const routeGroup = new THREE.Group()
  scene.add(routeGroup)
  const selGroup = new THREE.Group()
  scene.add(selGroup)
  const accGroup = buildAccuracy(ed)
  accGroup.visible = false
  scene.add(accGroup)

  const controls = new MapControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.12
  controls.maxPolarAngle = MAX_TILT
  controls.minDistance = P.minDistance
  controls.maxDistance = 2600
  controls.zoomSpeed = 1.2
  controls.screenSpacePanning = false

  const overlay = createOverlay(container, ed, theme, { onSelect: (p) => emit('select', p) })

  const v3 = new THREE.Vector3()
  const project = (x, y, h = 0) => {
    v3.set(x, h, -y).project(camera)
    if (v3.z > 1) return null
    return [(v3.x * 0.5 + 0.5) * container.clientWidth, (-v3.y * 0.5 + 0.5) * container.clientHeight]
  }
  const mpp = () => (2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.max(1, container.clientHeight)
  const k = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  const pv = new THREE.Vector3()
  const mppAt = (x, y) => (camera.position.distanceTo(pv.set(x, 0, -y)) * k) / Math.max(1, container.clientHeight)
  const bearingDeg = () => THREE.MathUtils.radToDeg(controls.getAzimuthalAngle())

  // Render on demand; keep looping only while something animates.
  let needs = true, raf = 0, animating = 0, routeTex = null, shotFrames = 20
  const invalidate = () => { needs = true }
  controls.addEventListener('change', invalidate)
  function frame(t) {
    raf = nextFrame(frame)
    const moving = controls.update()
    if (routeTex) { routeTex.offset.x = -(t / 1000) * 0.6; needs = true }
    if (!needs && !moving && !animating && !(SHOT && shotFrames-- > 0)) return
    needs = false
    renderer.render(scene, camera)
    if (mirror) {
      const c = renderer.domElement
      if (mirror.width !== c.width || mirror.height !== c.height) { mirror.width = c.width; mirror.height = c.height; mirror.style.width = c.style.width; mirror.style.height = c.style.height }
      mirror.getContext('2d').drawImage(c, 0, 0)
    }
    overlay.update(project, mppAt)
    emit('view', { mpp: mpp(), bearing: bearingDeg() })
  }

  function setCamera(tx, ty, dist, tilt = DEFAULT_TILT, bearing = DEFAULT_BEARING) {
    controls.target.set(tx, 0, -ty)
    // Spherical around the target: tilt from vertical, bearing = azimuth.
    const s = new THREE.Spherical(dist, Math.max(0.0001, tilt), bearing)
    camera.position.setFromSpherical(s).add(controls.target)
    camera.lookAt(controls.target)
    invalidate()
  }
  const distForMpp = (m) => (m * Math.max(1, container.clientHeight)) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)))

  // Frame the venue as the camera sees it: rotate its box by the bearing and allow for the tilt.
  function fit() {
    const [x0, y0, x1, y1] = ed.focus
    const W = container.clientWidth, H = container.clientHeight
    const c = Math.cos(DEFAULT_BEARING), s = Math.sin(DEFAULT_BEARING)
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) {
      const u = x * c - y * s, v = x * s + y * c
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
    }
    const m = Math.max((u1 - u0) / (W * 0.94), ((v1 - v0) * Math.cos(DEFAULT_TILT)) / (H * 0.62))
    animateTo((x0 + x1) / 2, (y0 + y1) / 2, distForMpp(m), DEFAULT_TILT, DEFAULT_BEARING)
  }

  function animateTo(tx, ty, dist, tilt, bearing, ms = SHOT ? 0 : 650) {
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
    const a = { tx: controls.target.x, tz: controls.target.z, d: sph.radius, phi: sph.phi, th: sph.theta }
    const b = { tx, tz: -ty, d: dist, phi: tilt ?? sph.phi, th: bearing ?? sph.theta }
    let dth = b.th - a.th
    dth = Math.atan2(Math.sin(dth), Math.cos(dth))
    const t0 = performance.now()
    animating++
    const step = (t) => {
      const u = Math.min(1, (t - t0) / ms), e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
      controls.target.set(a.tx + (b.tx - a.tx) * e, 0, a.tz + (b.tz - a.tz) * e)
      const d = Math.exp(Math.log(a.d) + (Math.log(b.d) - Math.log(a.d)) * e)
      camera.position.setFromSpherical(new THREE.Spherical(d, a.phi + (b.phi - a.phi) * e, a.th + dth * e)).add(controls.target)
      camera.lookAt(controls.target)
      needs = true
      if (u < 1) nextFrame(step); else animating--
    }
    nextFrame(step)
  }

  // Click picking: places by nearest pin handled in overlay; buildings by ray.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  let down = null
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return
    const r = renderer.domElement.getBoundingClientRect()
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const bm = world.getObjectByName('buildings')
    const hit = ray.intersectObject(bm, false)[0]
    const id = hit ? bm.userData.faceToBuilding(hit.faceIndex) : null
    const p = id && ed.places.find((q) => q.building === id)
    emit('select', p || null)
  })

  const ro = new ResizeObserver(() => {
    const W = container.clientWidth, H = container.clientHeight
    renderer.setSize(W, H, false)
    renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = H + 'px'
    camera.aspect = W / Math.max(1, H)
    camera.updateProjectionMatrix()
    invalidate()
  })
  ro.observe(container)
  setCamera(0, 0, 1200)
  nextFrame(() => { fit(); raf = nextFrame(frame) })

  return {
    kind: '3d',
    on(k, f) { handlers[k].push(f) },
    fit, project,
    get view() { return { mpp: mpp(), bearing: bearingDeg() } },
    // Flying to a stage in the detailed map turns the camera to the crowd's side, so the stage is seen
    // from the front (from behind, all you see is the back wall).
    flyTo(x, y, m = mpp()) {
      let bearing
      const p = full && ed.places.find((q) => q.cat === 'stage' && q.x === x && q.y === y && q.building)
      const b = p && ed.buildings.find((q) => q.id === p.building && q.model === 'stage')
      const f = b && stageSymbol(ed, b).house?.frame
      if (f) bearing = Math.atan2(f.fx, -f.fy)
      animateTo(x, y, distForMpp(m), f ? THREE.MathUtils.degToRad(66) : undefined, bearing)
    },
    zoomBy(k) {
      const off = camera.position.clone().sub(controls.target).multiplyScalar(k)
      const d = THREE.MathUtils.clamp(off.length(), controls.minDistance, controls.maxDistance)
      camera.position.copy(controls.target).add(off.setLength(d)); invalidate()
    },
    resetBearing() { animateTo(controls.target.x, -controls.target.z, camera.position.distanceTo(controls.target), undefined, 0) },
    setTilt(deg) { animateTo(controls.target.x, -controls.target.z, camera.position.distanceTo(controls.target), THREE.MathUtils.degToRad(deg), undefined) },
    setHeat(field) {
      heatMesh.visible = !!field
      if (field) {
        const cv = fieldToCanvas(field, heatMat.map?.image)
        if (!heatMat.map) { heatMat.map = new THREE.CanvasTexture(cv); heatMat.map.colorSpace = THREE.SRGBColorSpace; heatMat.map.magFilter = THREE.LinearFilter }
        heatMat.map.needsUpdate = true
        heatMat.needsUpdate = true
        const w = field.w * field.cell, h = field.h * field.cell
        heatMesh.scale.set(w, h, 1)
        heatMesh.position.set(field.x0 + w / 2, 0.35, -(field.y0 + h / 2))
      }
      invalidate()
    },
    setRoute(path) {
      routeGroup.clear(); routeTex = null
      if (path) { routeTex = buildRoute(routeGroup, path) }
      invalidate()
    },
    select(id) {
      overlay.select(id)
      selGroup.clear()
      const p = id && ed.placeById.get(id)
      const b = p?.building && ed.buildings.find((q) => q.id === p.building)
      if (b) {
        // Light the roof (or a stage's deck) in the accent, and ring the footprint on the ground.
        const top = b.model === 'stage' ? 1.7 : Math.max(0.4, heightOf(b)) + 0.05
        const outline = b.model === 'stage' ? stageSymbol(ed, b).deck : b.poly
        const cap = extrude(outline, 0.12, top)
        selGroup.add(new THREE.Mesh(cap, new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: b.model === 'stage' ? 0.28 : 0.55, depthWrite: false })))
        const ring = outline.map(([x, y]) => new THREE.Vector3(x, 0.4, -y))
        selGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: theme.accent })))
      }
      invalidate()
    },
    setPlaceStates(states) { overlay.setStates(states) },
    setLayers({ accuracy, hiddenCats } = {}) {
      if (accuracy !== undefined) accGroup.visible = accuracy
      if (hiddenCats) overlay.setHiddenCats(hiddenCats)
      invalidate()
    },
    destroy() {
      cancelFrame(raf); ro.disconnect(); controls.dispose()
      scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material || []).forEach((m) => { m.map?.dispose(); m.dispose() }) })
      renderer.dispose(); overlay.destroy(); container.replaceChildren(); container.classList.remove('map3d')
    },
  }
}

// ---------------------------------------------------------------- geometry helpers
const shapeOf = (pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
function flat(pts, h = 0) {
  const g = new THREE.ShapeGeometry(shapeOf(pts))
  g.rotateX(-Math.PI / 2)
  g.translate(0, h, 0)
  return g
}
function extrude(pts, h, base = 0) {
  const g = new THREE.ExtrudeGeometry(shapeOf(pts), { depth: h, bevelEnabled: false })
  g.rotateX(-Math.PI / 2)
  g.translate(0, base, 0)
  return g
}
function colorize(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return g
}
function strip(lines, width, h) {
  const geos = []
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i]
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy)
      if (L < 0.01) continue
      const nx = (-dy / L) * width / 2, ny = (dx / L) * width / 2
      geos.push(flat([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]], h))
    }
    for (const [x, y] of line) {
      const r = width / 2, pts = []
      for (let k = 0; k < 8; k++) pts.push([x + r * Math.cos((k * Math.PI) / 4), y + r * Math.sin((k * Math.PI) / 4)])
      geos.push(flat(pts, h))
    }
  }
  return geos.length ? mergeGeometries(geos.map((g) => g.index ? g.toNonIndexed() : g)) : null
}
// Roof colour on top, wall colour on the sides, so blocks read as volumes.
function colorizeBlock(g, roof, wall) {
  const top = new THREE.Color(roof), side = new THREE.Color(wall)
  const n = g.attributes.normal, cnt = g.attributes.position.count, arr = new Float32Array(cnt * 3)
  for (let i = 0; i < cnt; i++) {
    const c = n.getY(i) > 0.5 ? top : side
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return g
}
const heightOf = (b) => (b.model === 'stage' ? b.h : b.open ? 0.25 : Math.min(12, Math.max(2.6, b.h || 3)))
const mergeColored = (items) => mergeGeometries(items.map(([g, c]) => colorize(g.index ? g.toNonIndexed() : g, c)))

function mix(a, b, k) {
  return '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()
}

// A stage as a stage: the footprint as a low deck, and on it a stage house at the back (back wall,
// roof on two front columns, PA towers either side), facing the crowd. The house is a symbol scaled
// from the data (footprint, height, facing); the only accent is a thin light strip on the roof fascia.
// Without a known front the stage is drawn as its deck only.
function stageParts(ed, b, t, full = false) {
  const H = Math.max(8, heightOf(b))   // symbol height: placeholder heights (3.6 m) would read as a box
  const deckH = Math.min(1.6, Math.max(0.8, H * 0.1))
  const { deck, house } = stageSymbol(ed, b)
  const parts = [[extrude(deck, deckH), t.stage.deck, t.stage.deck]]
  const trims = [], screens = []
  if (!house) return { parts, trims, screens }
  const { cu, hw, vb, vf, quad } = house
  const roofT = Math.max(0.6, H * 0.07), col = Math.max(0.5, H * 0.05)
  parts.push([extrude(quad(cu - hw, cu + hw, vb, vb + Math.max(0.8, H * 0.08)), H - deckH, deckH), t.stage.structure, t.stage.structure])  // back wall
  parts.push([extrude(quad(cu - hw - col, cu + hw + col, vb, vf + col), roofT, H), full ? mix(t.stage.roof, t.stage.canopy, 0.25) : t.stage.canopy, t.stage.structure])                    // roof
  for (const u of [cu - hw - col, cu + hw]) parts.push([extrude(quad(u, u + col, vf - col, vf), H - deckH, deckH), t.stage.structure, t.stage.structure]) // columns
  for (const q of house.towers) parts.push([extrude(q, H * 0.72 - deckH, deckH), t.stage.structure, t.stage.structure])               // PA towers
  trims.push(extrude(quad(cu - hw - col, cu + hw + col, vf + col - 0.1, vf + col + Math.max(0.35, H * 0.03)), roofT * 0.7, H + roofT * 0.15)) // light strip
  // LED screen on the inside of the back wall, facing the crowd.
  const wallT = Math.max(0.8, H * 0.08)
  screens.push(extrude(quad(cu - hw * 0.78, cu + hw * 0.78, vb + wallT, vb + wallT + 0.12), (H - deckH) * 0.72, deckH + (H - deckH) * 0.12))
  return { parts, trims, screens }
}

// A stage screen: a soft gradient in the edition's accent, lit (unaffected by the night lighting).
function screenTexture(t) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 64, 64)
  gr.addColorStop(0, t.stage.trim); gr.addColorStop(0.55, '#3a2a8a'); gr.addColorStop(1, '#0d1030')
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace
  tex.repeat.set(1 / 20, 1 / 12)
  return tex
}

function buildWorld(world, ed, t, full = false) {
  const ctx = ed.context
  const dark = t.mode === 'dark'
  const mat = (o = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o })
  const add = (geo, m, name, shadow = { r: true }) => {
    if (!geo) return null
    const mesh = new THREE.Mesh(geo, m)
    mesh.receiveShadow = !!shadow.r; mesh.castShadow = !!shadow.c
    if (name) mesh.name = name
    world.add(mesh)
    return mesh
  }

  // Land + sea
  const land = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: t.land }))
  land.rotation.x = -Math.PI / 2; land.position.y = -0.05; land.receiveShadow = true
  world.add(land)
  add(colorize(flat(ctx.sea, 0.02), t.sea), mat(), 'sea')

  // Surroundings, flat
  const ctxFlat = []
  for (const p of ctx.beach) ctxFlat.push([flat(p, 0.04), t.beach])
  for (const p of ctx.green) ctxFlat.push([flat(p, 0.05), t.green])
  for (const p of ctx.parking) ctxFlat.push([flat(p.poly, 0.06), t.parking])
  for (const p of ctx.camping) ctxFlat.push([flat(p.poly, 0.06), t.green])
  for (const p of ctx.breakwaters) ctxFlat.push([flat(p, 0.07), t.roadCase])
  add(mergeColored(ctxFlat), mat(), 'context-flat')
  const roads = ctx.roads.filter((r) => !r.area)
  const W = { major: 9, minor: 6, track: 3.5, path: 2.2 }
  const roadGeos = []
  for (const cls of ['path', 'track', 'minor', 'major']) {
    const lines = roads.filter((r) => r.cls === cls).map((r) => r.line)
    const g = strip(lines, W[cls], cls === 'major' ? 0.11 : 0.1)
    if (g) roadGeos.push([g, cls === 'path' || cls === 'track' ? t.path : t.road])
  }
  const rail = strip(ctx.rail, 3, 0.12)
  if (rail) roadGeos.push([rail, t.rail])
  add(mergeColored(roadGeos), mat(), 'roads')

  // Town: low neutral blocks, deterministic heights; no shadows (outside the venue's shadow map).
  const town = ctx.buildings.map((p, i) => colorizeBlock(extrude(p, 4 + ((i * 2654435761) % 5)), t.town, mix(t.town, t.townEdge, 0.8)))
  add(mergeGeometries(town), mat(), 'town', { r: false, c: false })

  // Venue ground
  const order = { 'iarbă': 0.14, nisip: 0.15, beton: 0.16, 'terasă': 0.17, alee: 0.18, 'piațetă': 0.19, sine: 0.2 }
  const venueFlat = [[flat(ctx.venue, 0.13), t.venue]]
  for (const s of ed.ground) venueFlat.push([flat(s.poly, order[s.type] ?? 0.15), t.ground[s.type] || t.path])
  for (const z of ed.zones || []) if (z.kind === 'audience') venueFlat.push([flat(z.poly, 0.22), mix(t.ground.alee, t.zone.audience, dark ? 0.06 : 0.08)])
  for (const z of ed.zones || []) if (z.kind === 'golden-circle') venueFlat.push([flat(z.poly, 0.24), mix(t.ground.alee, t.zone['golden-circle'], dark ? 0.3 : 0.35)])
  if (full) {
    // Detailed: paving on paths and plazas, mottled grass elsewhere (UVs are metres, from the shapes).
    const paved = new Set(['alee', 'piațetă', 'terasă', 'beton'])
    const soft = [[flat(ctx.venue, 0.13), t.venue], ...ed.ground.filter((s) => !paved.has(s.type)).map((s) => [flat(s.poly, order[s.type] ?? 0.15), t.ground[s.type] || t.path])]
    const hard = [...ed.ground.filter((s) => paved.has(s.type)).map((s) => [flat(s.poly, order[s.type]), t.ground[s.type]]), ...venueFlat.slice(1 + ed.ground.length)]
    add(mergeColored(soft), mat({ map: grassTexture() }), 'ground')
    add(mergeColored(hard), mat({ map: pavingTexture() }), 'paving')
  } else add(mergeColored(venueFlat), mat(), 'ground')

  // Buildings and stages: one merged mesh with a face -> building lookup for picking.
  const items = [], ranges = [], trims = [], screens = []
  let faces = 0
  const push = (g, roof, wall, id) => {
    g = g.index ? g.toNonIndexed() : g
    items.push(colorizeBlock(g, roof, wall))
    ranges.push([faces, faces + g.attributes.position.count / 3, id])
    faces += g.attributes.position.count / 3
  }
  const B = t.building
  const placeOf = new Map(ed.places.filter((p) => p.building).map((p) => [p.building, p]))
  const awnings = [], glow = [], lit = [], glass = [], outlines = []
  for (const b of ed.buildings) {
    if (b.model === 'stage') {
      const s = stageParts(ed, b, t, full)
      for (const [g, roof, wall] of s.parts) push(g, roof, wall, b.id)
      trims.push(...s.trims); screens.push(...s.screens)
      continue
    }
    if (full) {
      const place = placeOf.get(b.id)
      if (isStand(b, place)) {
        const s = standParts(b, place, t)
        for (const [g, roof, wall] of s.blocks) push(g, roof, wall, b.id)
        awnings.push(...s.awnings); glow.push(...s.glow)
        continue
      }
      const sp = special(b, ed, t)
      if (sp) {
        for (const [g, roof, wall] of sp.blocks) push(g, roof, wall, b.id)
        lit.push(...sp.lit); glass.push(...sp.glass)
        for (const o of sp.extra) world.add(o)
        continue
      }
    }
    const h = heightOf(b)
    const roof = b.open ? B.open : B.roof
    for (const g of [extrude(b.poly, h), ...(b.tiers || []).filter((q) => q.h > h).map((q) => extrude(q.poly, q.h - h, h))]) {
      push(g, roof, B.wall, b.id)
      if (full && !b.open) outlines.push(g)
    }
  }
  for (const z of ed.zones || []) {
    if (z.kind !== 'vip') continue
    push(extrude(z.poly, 2.6), mix(B.roof, t.zone.vip, dark ? 0.35 : 0.25), mix(B.wall, t.zone.vip, 0.2), null)  // raised platform (beach-please.ro/vip)
  }
  const bmesh = add(mergeGeometries(items), mat(), 'buildings', { r: false, c: true })
  bmesh.userData.faceToBuilding = (fi) => (ranges.find((r) => fi >= r[0] && fi < r[1]) || [])[2] || null
  if (trims.length) world.add(new THREE.Mesh(mergeGeometries(trims.map((g) => (g.index ? g.toNonIndexed() : g))), new THREE.MeshBasicMaterial({ color: t.stage.trim })))
  if (screens.length) world.add(new THREE.Mesh(mergeGeometries(screens), new THREE.MeshBasicMaterial({ map: screenTexture(t) })))
  if (awnings.length) { const a = new THREE.Mesh(mergeGeometries(awnings), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); a.castShadow = true; world.add(a) }
  if (glow.length) world.add(new THREE.Mesh(mergeGeometries(glow), new THREE.MeshBasicMaterial({ color: '#ffe2a0' })))
  if (lit.length) world.add(new THREE.Mesh(mergeGeometries(lit), new THREE.MeshBasicMaterial({ color: '#ffffff' })))
  if (glass.length) world.add(new THREE.Mesh(mergeGeometries(glass), new THREE.MeshLambertMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.25, depthWrite: false })))
  if (outlines.length) world.add(edgeLines(outlines, t.building.edge))

  // The surveyed fence, enclosure walls and gate arches (both presets; posts only in the detailed one).
  world.add(buildFences(ed, t, full))

  if (full) { world.add(buildTrees(ed, t)); world.add(buildPlanets(ed)); return }
  // Trees: low-poly crowns + trunks, instanced.
  const trees = ed.props.filter((p) => p.kind === 'tree' || p.kind === 'tree2')
  if (trees.length) {
    const crown = new THREE.IcosahedronGeometry(2.1, 0)
    const trunk = new THREE.CylinderGeometry(0.22, 0.3, 2.2, 5)
    const cm = new THREE.MeshLambertMaterial({ color: t.tree, flatShading: true })
    const tm = new THREE.MeshLambertMaterial({ color: t.trunk })
    const ci = new THREE.InstancedMesh(crown, cm, trees.length), ti = new THREE.InstancedMesh(trunk, tm, trees.length)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3()
    trees.forEach((p, i) => {
      const k = 0.85 + ((i * 7919) % 30) / 100
      q.setFromEuler(new THREE.Euler(0, i, 0))
      m4.compose(new THREE.Vector3(p.x, 3.4 * k, -p.y), q, s.set(k, k * 1.1, k)); ci.setMatrixAt(i, m4)
      m4.compose(new THREE.Vector3(p.x, 1.1, -p.y), q, s.set(1, 1, 1)); ti.setMatrixAt(i, m4)
    })
    ci.castShadow = ti.castShadow = true
    world.add(ci, ti)
  }
  // The planet sculptures: one muted tone, so they read as a sculpture garden, not loose coloured balls.
  const planets = ed.props.filter((p) => p.kind === 'sphere' || p.kind === 'dome')
  if (planets.length) {
    const pm = new THREE.MeshLambertMaterial({ color: t.planet })
    for (const p of planets) {
      const r = p.kind === 'dome' ? 3.2 : Math.max(1, (p.h || 3) * 0.4)
      const g = p.kind === 'dome' ? new THREE.SphereGeometry(r, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.SphereGeometry(r, 20, 14)
      const m = new THREE.Mesh(g, pm)
      m.position.set(p.x, p.kind === 'dome' ? 0.2 : r + 0.3, -p.y)
      m.castShadow = true
      world.add(m)
    }
  }
}

function buildAccuracy(ed) {
  const g = new THREE.Group()
  const mat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.18, depthWrite: false })
  const edge = new THREE.LineBasicMaterial({ color: 0xf59e0b })
  for (const p of ed.places) {
    if (!p.err_m) continue
    const disc = new THREE.Mesh(new THREE.CircleGeometry(p.err_m, 40), mat)
    disc.rotation.x = -Math.PI / 2; disc.position.set(p.x, 0.4, -p.y)
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, (_, k) => new THREE.Vector3(p.x + p.err_m * Math.cos((k / 40) * Math.PI * 2), 0.45, -p.y - p.err_m * Math.sin((k / 40) * Math.PI * 2)))), edge)
    g.add(disc, ring)
  }
  return g
}

function buildRoute(group, path) {
  const base = strip([path], 3.4, 0.6)
  group.add(new THREE.Mesh(base, new THREE.MeshBasicMaterial({ color: 0x2563eb, depthWrite: false, transparent: true, opacity: 0.95 })))
  // Moving chevrons: a ribbon with UVs along its length and a repeating dash texture.
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 8
  const c2 = cv.getContext('2d'); c2.fillStyle = 'rgba(255,255,255,0)'; c2.fillRect(0, 0, 64, 8); c2.fillStyle = '#fff'; c2.fillRect(0, 2, 18, 4)
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = THREE.RepeatWrapping
  const pos = [], uv = []
  let s = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i]
    const L = Math.hypot(bx - ax, by - ay); if (L < 0.01) continue
    const nx = (-(by - ay) / L) * 0.7, ny = ((bx - ax) / L) * 0.7
    const q = [[ax + nx, ay + ny, s], [bx + nx, by + ny, s + L], [bx - nx, by - ny, s + L], [ax - nx, ay - ny, s]]
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], 0.7, -q[k][1]); uv.push(q[k][2] / 8, k === 2 || k === 3 ? 0 : 1) }
    s += L
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })))
  for (const [i, col] of [[0, 0xffffff], [path.length - 1, 0x2563eb]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.2, 24), new THREE.MeshBasicMaterial({ color: col }))
    m.position.set(path[i][0], 0.8, -path[i][1]); group.add(m)
  }
  return tex
}

// Semi-3D map (tilted camera, simplified extruded blocks), same API as render2d.
// World axes: X = east, Y = up, Z = south (so local (x, y) -> (x, h, -y)).
import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createOverlay } from '../ui/overlay.js'
import { fieldToCanvas } from '../core/heat.js'

const FOV = 30
const MAX_TILT = THREE.MathUtils.degToRad(62)
// Default bearing: railway vertical on screen, the orientation fans know from the official NIBIRU poster.
const DEFAULT_BEARING = THREE.MathUtils.degToRad(-22.5)
const DEFAULT_TILT = THREE.MathUtils.degToRad(48)
// Headless test/screenshot mode (?shot=1): rAF does not tick under virtual time, so drive frames with timers.
const SHOT = typeof location !== 'undefined' && /[?&]shot=1/.test(location.search)
const nextFrame = SHOT ? (f) => setTimeout(() => f(performance.now()), 16) : (f) => requestAnimationFrame(f)
const cancelFrame = SHOT ? clearTimeout : cancelAnimationFrame

export function createMap3D(container, ed, theme) {
  container.classList.add('map3d')
  const handlers = { select: [], view: [] }
  const emit = (k, v) => handlers[k].forEach((f) => f(v))
  const dark = theme.mode === 'dark'

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = dark ? 1.0 : 1.05
  container.appendChild(renderer.domElement)
  // Headless Chrome does not composite WebGL into --screenshot output; mirror frames into a 2D canvas there.
  const mirror = SHOT ? container.appendChild(document.createElement('canvas')) : null
  if (mirror) mirror.style.pointerEvents = 'none'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(theme.land)
  scene.fog = new THREE.Fog(theme.land, 1400, 3200)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 5, 8000)
  if (SHOT) window.__map3d = { renderer, scene, camera }

  // Lights: soft sky fill + one low sun from the south-west for long, readable shadows.
  const hemi = new THREE.HemisphereLight(dark ? 0x6b7f9a : 0xffffff, dark ? 0x101410 : 0xd9d4c8, dark ? 1.1 : 1.6)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(dark ? 0xb8c8ff : 0xfff3e2, dark ? 1.2 : 2.3)
  sun.position.set(-260, 340, 200)
  sun.target.position.set(0, 0, 0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -480, right: 480, top: 480, bottom: -480, near: 10, far: 1400 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.6
  scene.add(sun, sun.target)

  const world = new THREE.Group()
  scene.add(world)
  buildWorld(world, ed, theme)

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
  controls.minDistance = 60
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

  function fit() {
    const [x0, y0, x1, y1] = ed.focus
    const W = container.clientWidth, H = container.clientHeight
    // Rotated footprint is roughly the venue's long side; frame it with some margin.
    const span = Math.max(x1 - x0, y1 - y0)
    const m = Math.max(span / (W * 0.95), span / (H * 1.15))
    animateTo((x0 + x1) / 2, (y0 + y1) / 2 - 30, distForMpp(m), DEFAULT_TILT, DEFAULT_BEARING)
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
    flyTo(x, y, m = mpp()) { animateTo(x, y, distForMpp(m), undefined, undefined) },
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
        const g = extrude(b.poly, Math.max(0.4, heightOf(b)) + 0.25)
        const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.45, depthWrite: false }))
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: theme.accent }))
        selGroup.add(m, edges)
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
// Roofs keep the category colour; walls get a darker shade of it so blocks read as volumes.
function colorizeBlock(g, roof, wallK) {
  const top = new THREE.Color(roof), side = top.clone().multiplyScalar(wallK)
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

function buildWorld(world, ed, t) {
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
  for (const p of ctx.parking) ctxFlat.push([flat(p.poly, 0.06), mix(t.land, t.roadCase, 0.6)])
  for (const p of ctx.camping) ctxFlat.push([flat(p.poly, 0.06), mix(t.green, t.land, 0.2)])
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

  // Town: low neutral blocks, deterministic heights.
  const town = ctx.buildings.map((p, i) => colorizeBlock(extrude(p, 4 + ((i * 2654435761) % 5)), i % 3 ? t.town : t.townRoof, dark ? 0.75 : 0.86))
  add(mergeGeometries(town), mat(), 'town', { r: true, c: true })

  // Venue ground
  const order = { 'iarbă': 0.14, nisip: 0.15, beton: 0.16, 'terasă': 0.17, alee: 0.18, 'piațetă': 0.19, sine: 0.2 }
  const venueFlat = [[flat(ctx.venue, 0.13), mix(t.ground['iarbă'], t.land, 0.45)]]
  for (const s of ed.ground) venueFlat.push([flat(s.poly, order[s.type] ?? 0.15), t.ground[s.type] || t.path])
  for (const z of ed.zones || []) if (z.kind === 'audience') venueFlat.push([flat(z.poly, 0.22), mix(t.ground['iarbă'], t.zone.audience, dark ? 0.25 : 0.35)])
  for (const z of ed.zones || []) if (z.kind === 'golden-circle') venueFlat.push([flat(z.poly, 0.24), mix(t.ground['iarbă'], t.zone['golden-circle'], dark ? 0.55 : 0.6)])
  add(mergeColored(venueFlat), mat(), 'ground')

  // Buildings: one merged mesh, coloured per building, with a face -> building lookup for picking.
  const catOf = new Map(ed.places.filter((p) => p.building).map((p) => [p.building, p.cat]))
  const items = [], ranges = []
  let faces = 0
  for (const b of ed.buildings) {
    const h = heightOf(b)
    const cat = catOf.get(b.id)
    let c = b.open ? t.building.open : b.staff ? t.building.staff : t.building.roof
    if (b.model === 'stage') c = t.stageMesh
    else if (cat && t.catTint[cat] && !b.open) c = mix(t.building.roof, t.catTint[cat], dark ? 0.45 : 0.42)
    for (const g of [extrude(b.poly, h), ...(b.tiers || []).filter((t) => t.h > h).map((t) => extrude(t.poly, t.h - h, h))]) {
      items.push([g, c])
      ranges.push([faces, faces + g.attributes.position.count / 3, b.id])
      faces += g.attributes.position.count / 3
    }
  }
  for (const z of ed.zones || []) {
    if (z.kind !== 'vip') continue
    const g = extrude(z.poly, 2.6)  // elevated platform (beach-please.ro/vip)
    items.push([g, mix(t.building.roof, t.zone.vip, 0.55)])
    ranges.push([faces, faces + g.attributes.position.count / 3, null])
    faces += g.attributes.position.count / 3
  }
  const wallK = dark ? 0.7 : 0.8
  const bmesh = add(mergeGeometries(items.map(([g, c]) => colorizeBlock(g.index ? g.toNonIndexed() : g, c, wallK))), mat(), 'buildings', { r: true, c: true })
  bmesh.userData.faceToBuilding = (fi) => (ranges.find((r) => fi >= r[0] && fi < r[1]) || [])[2] || null

  // Stage glow (accent) for festival stages
  const stageGeos = ed.buildings.filter((b) => b.model === 'stage').map((b) => extrude(b.poly, 0.35, heightOf(b)))
  if (stageGeos.length) {
    const m = new THREE.Mesh(mergeGeometries(stageGeos), new THREE.MeshBasicMaterial({ color: t.stageMesh }))
    world.add(m)
  }

  // Trees: low-poly crowns + trunks, instanced.
  const trees = ed.props.filter((p) => p.kind === 'tree' || p.kind === 'tree2')
  if (trees.length) {
    const crown = new THREE.IcosahedronGeometry(2.1, 0)
    const trunk = new THREE.CylinderGeometry(0.22, 0.3, 2.2, 5)
    const cm = new THREE.MeshLambertMaterial({ color: dark ? 0x2f5a3a : 0x8cc97a, flatShading: true })
    const tm = new THREE.MeshLambertMaterial({ color: dark ? 0x3a3128 : 0x9b7d5c })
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
  // Domes and planet spheres
  for (const p of ed.props.filter((p) => p.kind === 'sphere' || p.kind === 'dome')) {
    const r = p.kind === 'dome' ? 4 : (p.h || 3) * 0.55
    const g = p.kind === 'dome' ? new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.SphereGeometry(r, 18, 12)
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: p.color || t.accent }))
    m.position.set(p.x, p.kind === 'dome' ? 0.2 : r + 0.6, -p.y)
    m.castShadow = true
    world.add(m)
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

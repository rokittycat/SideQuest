// 3D map, same API as render2d, in two presets:
//   tilt (default)  the semi-3D map: a tilted map camera over simplified blocks
//   full            the detailed 3D map: stand kiosks, rides, fences and gates, and a free
//                   camera that can come down to street level (createMap3D(el, ed, theme, { detail: 'full' }))
// Navigation (render3d/nav.js): setMe(x, y, headingDeg|null, accuracyM), setFollow('off'|'north'|'heading'),
// setRoute(path) as a glowing ribbon, setTarget(x, y, label|null) as a mission beacon; on('follow', fn).
// Throws an Error with code 'NO_WEBGL' when WebGL is missing, so the caller can fall back to the 2D map.
// World axes: X = east, Y = up, Z = south (so local (x, y) -> (x, h, -y)).
import * as THREE from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createOverlay } from '../ui/overlay.js'
import { isFanPlace } from '../editions/themes.js'
import { heatValues, heatMask, heatLut, heatOpacity } from '../core/heat.js'
import { stageSymbol } from '../core/stage.js'
import { buildRibbon, createMe, createBeacon, navColors } from './nav.js'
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

// Throws (with code 'NO_WEBGL') when the browser has no WebGL, so callers can fall back to the 2D map.
export function hasWebGL() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}

// opts.detail: 'tilt' (default) | 'full'.  opts.time: 'day' (default) | 'night' (the edition's night palette).
export function createMap3D(container, ed, theme, opts = {}) {
  if (!hasWebGL()) { const e = new Error('3D map unavailable: this browser has no WebGL'); e.code = 'NO_WEBGL'; throw e }
  const full = opts.detail === 'full'
  const P = full ? PRESETS.full : PRESETS.tilt
  const FOV = P.fov, MAX_TILT = P.maxTilt, DEFAULT_TILT = P.tilt
  const time = opts.time === 'night' ? 'night' : 'day'
  // The scene's palette; the pins keep the edition theme.
  const world3 = time === 'night' ? (theme.mode === 'dark' ? theme : theme.night || theme) : (theme.mode === 'dark' ? theme.day || theme : theme)
  container.classList.add('map3d')
  const handlers = { select: [], view: [], follow: [] }
  const emit = (k, v) => handlers[k].forEach((f) => f(v))
  const dark = world3.mode === 'dark'

  let renderer
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT }) } catch (err) {
    const e = new Error('3D map unavailable: could not create a WebGL context'); e.code = 'NO_WEBGL'; e.cause = err; throw e
  }
  const MAX_DPR = Math.min(window.devicePixelRatio || 1, 2)
  let dpr = MAX_DPR
  renderer.setPixelRatio(dpr)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap   // soft PCF costs several times more per pixel on phone GPUs
  renderer.shadowMap.autoUpdate = false     // the scene and sun are static: render the shadow map once
  renderer.shadowMap.needsUpdate = true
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
  if (SHOT || /[?&]perf=1/.test(location.search)) window.__map3d = { renderer, scene, camera }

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
  // The world never moves: compute its matrices once instead of on every frame.
  world.updateMatrixWorld(true)
  world.traverse((o) => { o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false })

  // Crowd heat, coloured on the GPU with the same smoothing, walk mask and ramp as the 2D canvas
  // (core/heat.js): each repaint uploads one byte per 4 m cell, not a full-resolution image.
  // The ramp's sRGB bytes go straight to the screen (no tone mapping or colour conversion), as in 2D.
  const heatMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uVal: { value: null }, uMask: { value: null }, uLut: { value: null }, uMap: { value: new THREE.Vector4() }, uOpacity: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uVal, uMask, uLut; uniform vec4 uMap; uniform float uOpacity; varying vec2 vUv;
      void main() {
        float m = texture2D(uMask, vec2(vUv.x, 1.0 - vUv.y)).r;
        if (m < 0.004) discard;
        float d = texture2D(uVal, uMap.xy + vUv * uMap.zw).r;
        vec4 c = texture2D(uLut, vec2(d * (511.0 / 512.0) + 0.5 / 512.0, 0.5));
        gl_FragColor = vec4(c.rgb, c.a * m * uOpacity);
      }`,
  })
  const heatTex = (data, w, h, format) => {
    const t = new THREE.DataTexture(data, w, h, format)
    t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true
    return t
  }
  heatMat.uniforms.uLut.value = heatTex(heatLut(dark), 512, 1, THREE.RGBAFormat)
  let heatField = null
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

  // The container's size, cached (read on resize only): reading clientWidth after the pins' style writes
  // forces a layout per pin, which cost ~20 ms a frame with a few hundred pins.
  const size = { W: container.clientWidth || 1, H: container.clientHeight || 1 }
  const v3 = new THREE.Vector3()
  const project = (x, y, h = 0) => {
    v3.set(x, h, -y).project(camera)
    if (v3.z > 1) return null
    return [(v3.x * 0.5 + 0.5) * size.W, (-v3.y * 0.5 + 0.5) * size.H]
  }
  const mpp = () => (2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / Math.max(1, size.H)
  const k = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))
  const pv = new THREE.Vector3()
  const mppAt = (x, y) => (camera.position.distanceTo(pv.set(x, 0, -y)) * k) / Math.max(1, size.H)
  const bearingDeg = () => THREE.MathUtils.radToDeg(controls.getAzimuthalAngle())

  // The scene is centred in the area the page's UI leaves free (setPadding top/bottom).
  function applyOffset() {
    const d = Math.round(((pad.top || 0) - (pad.bottom || 0)) / 2)
    if (d) camera.setViewOffset(size.W, size.H, 0, -d, size.W, size.H)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
  // ------------------------------------------------------------ navigation: me, follow camera, beacon
  const NC = navColors(theme, world3.mode === 'dark')
  const meView = createMe(NC); meView.group.visible = false; scene.add(meView.group)
  const beacon = createBeacon(NC); beacon.group.visible = false; scene.add(beacon.group)
  let ribbon = null
  // me: the latest fix; shown: where the puck is drawn (eases towards the fix, so 1 Hz GPS glides).
  const pad = { top: 0, right: 0, bottom: 0, left: 0 }   // screen edges covered by the app's own UI
  let me = null, shown = null, follow = 'off', followDist = null, target = null, userActive = false
  const label = document.createElement('div')
  label.className = 'nav-target'; label.hidden = true
  container.appendChild(label)
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
  const NAV = { tilt: deg(58), northTilt: deg(32), mpp: 0.17, ahead: 0.2 }
  function setFollowMode(mode) {
    if (mode === follow) return
    follow = mode
    overlay.setTierCap(mode === 'heading' ? 2 : 3)   // navigating: the route and the key pins, not every bar
    if (mode !== 'off') followDist = followDist || distForMpp(NAV.mpp)
    emit('follow', mode); invalidate()
  }
  // Any gesture on the map (drag, pinch, rotate, wheel) hands the camera back to the user.
  controls.addEventListener('start', () => { userActive = true })
  controls.addEventListener('end', () => { userActive = false })
  controls.addEventListener('change', () => { if (userActive && follow !== 'off') setFollowMode('off') })

  const sph = new THREE.Spherical()
  function stepNav(dt) {
    let moved = false
    if (me) {
      if (!shown) shown = { ...me }
      const k = SHOT ? 1 : 1 - Math.exp(-dt * 6)
      const dx = me.x - shown.x, dy = me.y - shown.y
      // A jump (a fresh fix far away) snaps rather than sliding across the site.
      if (Math.hypot(dx, dy) > 60) { shown.x = me.x; shown.y = me.y } else { shown.x += dx * k; shown.y += dy * k }
      if (me.h == null) shown.h = null
      else shown.h = shown.h == null ? me.h : shown.h + THREE.MathUtils.radToDeg(wrap(THREE.MathUtils.degToRad(me.h - shown.h))) * k
      shown.acc += ((me.acc || 0) - (shown.acc || 0)) * k
      moved = Math.abs(dx) + Math.abs(dy) > 0.01 || (me.h != null && Math.abs(wrap(THREE.MathUtils.degToRad(me.h - shown.h))) > 0.002)
      meView.update(shown.x, shown.y, shown.h, shown.acc, Math.max(0.9, mppAt(shown.x, shown.y) * 17))
      if (ribbon) ribbon.setDone(shown.x, shown.y)
    }
    if (me && follow !== 'off' && !userActive) {
      const heading = follow === 'heading' && shown.h != null
      const h = heading ? THREE.MathUtils.degToRad(shown.h) : 0
      const wantTheta = heading ? -h : 0
      const wantPhi = heading ? NAV.tilt : NAV.northTilt
      const d = followDist
      const ahead = heading ? d * NAV.ahead : 0          // look ahead: "me" sits below the centre
      const tx = shown.x + Math.sin(h) * ahead, ty = shown.y + Math.cos(h) * ahead
      sph.setFromVector3(camera.position.clone().sub(controls.target))
      const k = SHOT ? 1 : 1 - Math.exp(-dt * 4)
      const nx = controls.target.x + (tx - controls.target.x) * k, nz = controls.target.z + (-ty - controls.target.z) * k
      const th = sph.theta + wrap(wantTheta - sph.theta) * k, ph = sph.phi + (wantPhi - sph.phi) * k
      const r = Math.exp(Math.log(sph.radius) + (Math.log(d) - Math.log(sph.radius)) * k)
      const delta = Math.abs(nx - controls.target.x) + Math.abs(nz - controls.target.z) + Math.abs(th - sph.theta) * 50 + Math.abs(ph - sph.phi) * 50 + Math.abs(r - sph.radius)
      if (delta > 0.002) {
        controls.target.set(nx, 0, nz)
        camera.position.setFromSpherical(sph.set(r, ph, th)).add(controls.target)
        camera.lookAt(controls.target)
        moved = true
      }
    }
    if (target) {
      beacon.update(target.x, target.y, mppAt(target.x, target.y), performance.now() / 1000)
      const p = project(target.x, target.y, beacon.top)
      label.hidden = !p
      if (p) {
        // Kept on screen: a destination beyond the edge still shows its chip at the edge, GTA-style.
        const W = size.W, H = size.H, lw = label._w || 120, lh = 28
        const px = Math.min(W - pad.right - lw / 2 - 10, Math.max(pad.left + lw / 2 + 10, p[0])), py = Math.min(H - pad.bottom - 10, Math.max(pad.top + lh + 24, p[1]))
        label.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%) translateY(-14px)`
        // On a route that ends at the target: the walk left along it; else the straight-line distance.
        const along = me && ribbon && Math.hypot(ribbon.end[0] - target.x, ribbon.end[1] - target.y) < 15 ? ribbon.remaining(shown.x, shown.y) : null
        const dist = me ? (along ?? Math.hypot(target.x - shown.x, target.y - shown.y)) : null
        const txt = (target.label || '') + (dist != null ? `<span>${dist < 1000 ? Math.round(dist / 5) * 5 + ' m' : (dist / 1000).toFixed(1) + ' km'}</span>` : '')
        if (txt !== label._t) { label.innerHTML = txt; label._t = txt; label.hidden = !txt; label._w = label.offsetWidth }
        if (!txt) label.hidden = true
      }
    }
    return moved
  }

  // Frame governor, for slower phones. While frames come back to back (following, flying) it averages the
  // gaps: over 22 ms (under ~45 fps, uneven), it caps rendering at a steady 30 fps; if frames still take
  // over 40 ms, it lowers the pixel ratio a step (down to 1.25). One way only, so it never oscillates; the
  // first 90 frames (shader compilation, texture upload) do not count.
  let gSum = 0, gN = 0, gSkip = 90, frameCap = 0
  function govern(gap) {
    if (SHOT || gap > 100) { gSum = gN = 0; return }       // idle gaps are not frame times
    if (gSkip > 0) { gSkip--; return }
    gSum += gap; gN++
    if (gN < 40) return
    const avg = gSum / gN; gSum = gN = 0
    if (!frameCap && avg > 22) frameCap = 32
    else if (frameCap && avg > 40 && dpr > 1.25) { dpr = Math.max(1.25, dpr - 0.25); renderer.setPixelRatio(dpr); renderer.setSize(size.W, size.H, false) }
  }
  // Render on demand; keep looping only while something animates. Ambient animation alone (the route's
  // flow, the beacon's pulse) runs at 30 fps; camera and puck movement at full rate.
  let needs = true, raf = 0, animating = 0, shotFrames = 20, lastT = 0, lastDraw = 0
  const invalidate = () => { needs = true }
  controls.addEventListener('change', invalidate)
  function frame(t) {
    raf = nextFrame(frame)
    const dt = Math.min(0.1, Math.max(0, (t - (lastT || t)) / 1000)); lastT = t
    const moving = controls.update()
    const navMoved = stepNav(dt)
    const ambient = !!(ribbon || target)
    if (ribbon) ribbon.tick(t / 1000)
    const due = needs || moving || animating || navMoved || (SHOT && shotFrames-- > 0) || (ambient && t - lastDraw > 32)
    if (!due) return
    if (frameCap && t - lastDraw < frameCap) { needs = true; return }   // capped: draw on the next slot
    needs = false
    govern(t - lastDraw); lastDraw = t
    if (ribbon) ribbon.setSize(size.H)
    // Fog follows the camera: the far town fades, the part you are looking at never does.
    const cd = camera.position.distanceTo(controls.target)
    scene.fog.near = cd * 1.1 + 300; scene.fog.far = cd * 2.6 + 1200
    if (heatMesh.visible) heatMat.uniforms.uOpacity.value = heatOpacity(mpp())
    renderer.render(scene, camera)
    if (mirror) {
      const c = renderer.domElement
      if (mirror.width !== c.width || mirror.height !== c.height) { mirror.width = c.width; mirror.height = c.height; mirror.style.width = c.style.width; mirror.style.height = c.style.height }
      mirror.getContext('2d').drawImage(c, 0, 0)
    }
    overlay.update(project, mppAt)
    emit('view', { mpp: mpp(), bearing: bearingDeg(), follow })
  }

  function setCamera(tx, ty, dist, tilt = DEFAULT_TILT, bearing = DEFAULT_BEARING) {
    controls.target.set(tx, 0, -ty)
    // Spherical around the target: tilt from vertical, bearing = azimuth.
    const s = new THREE.Spherical(dist, Math.max(0.0001, tilt), bearing)
    camera.position.setFromSpherical(s).add(controls.target)
    camera.lookAt(controls.target)
    invalidate()
  }
  const distForMpp = (m) => (m * Math.max(1, size.H)) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)))

  // Frame a box (default: the venue) as the camera sees it: rotate it by the bearing and allow for the
  // tilt, inside the area the page's UI leaves free (setPadding), pad px in from its edges.
  function fit(box = ed.focus, padPx) {
    const [x0, y0, x1, y1] = box
    const fw = Math.max(40, size.W - pad.left - pad.right), fh = Math.max(40, size.H - pad.top - pad.bottom)
    const c = Math.cos(DEFAULT_BEARING), s = Math.sin(DEFAULT_BEARING)
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity
    // The venue: its own points (with the default bearing the site lines up with the screen, so its
    // rotated extent is far smaller than its box's). Any other box: its corners.
    const pts = box === ed.focus && ed.focusPts ? ed.focusPts : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
    for (const [x, y] of pts) {
      const u = x * c - y * s, v = x * s + y * c
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v)
    }
    const m0 = 16   // margin, metres
    // 0.86: under the tilt the near edge is wider on screen than the ground extent says.
    const T = Math.min(DEFAULT_TILT, deg(46))   // the overview opens a little flatter than street level
    const kw = padPx == null ? fw * 0.86 : fw - 2 * padPx, kh = padPx == null ? fh * 0.62 : (fh - 2 * padPx) * 0.7
    const m = Math.max((u1 - u0 + 2 * m0) / Math.max(20, kw), ((v1 - v0 + 2 * m0) * Math.cos(T)) / Math.max(20, kh))
    // Aim at the middle of the rotated extent (back to map axes), then centre it in the free area across.
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, cx = cu * c + cv * s, cy = -cu * s + cv * c
    const dx = ((pad.right - pad.left) / 2) * m, rx = Math.cos(DEFAULT_BEARING), ry = Math.sin(DEFAULT_BEARING)
    animateTo(cx + rx * dx, cy + ry * dx, distForMpp(m), T, DEFAULT_BEARING)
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
      const u = ms > 0 ? Math.min(1, Math.max(0, (t - t0) / ms)) : 1, e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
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
    const p = id && ed.places.find((q) => q.building === id && isFanPlace(q))   // staff buildings select nothing
    emit('select', p || null)
  })

  const ro = new ResizeObserver(() => {
    const W = container.clientWidth, H = container.clientHeight
    size.W = W || 1; size.H = H || 1
    renderer.setSize(W, H, false)
    renderer.domElement.style.width = W + 'px'; renderer.domElement.style.height = H + 'px'
    camera.aspect = W / Math.max(1, H)
    applyOffset()
    invalidate()
  })
  ro.observe(container)
  setCamera(0, 0, 1200)
  nextFrame(() => { fit(); raf = nextFrame(frame) })

  return {
    kind: '3d',
    on(k, f) { handlers[k].push(f) },
    fit(box, padPx) { setFollowMode('off'); fit(box || undefined, padPx) }, project,
    mode: world3.mode,   // the scene's light: 'light' (day) or 'dark' (night)
    get view() { return { mpp: mpp(), bearing: bearingDeg() } },
    // Flying to a stage in the detailed map turns the camera to the crowd's side, so the stage is seen
    // from the front (from behind, all you see is the back wall).
    flyTo(x, y, m = mpp(), ms) {
      setFollowMode('off')
      let bearing
      const p = full && ed.places.find((q) => q.cat === 'stage' && q.x === x && q.y === y && q.building)
      const b = p && ed.buildings.find((q) => q.id === p.building && q.model === 'stage')
      const f = b && stageSymbol(ed, b).house?.frame
      if (f) bearing = Math.atan2(f.fx, -f.fy)
      animateTo(x, y, distForMpp(m), f ? THREE.MathUtils.degToRad(66) : undefined, bearing, SHOT ? 0 : ms ?? 650)
    },
    zoomBy(k) {
      const off = camera.position.clone().sub(controls.target).multiplyScalar(k)
      const d = THREE.MathUtils.clamp(off.length(), controls.minDistance, controls.maxDistance)
      if (follow !== 'off') { followDist = d; invalidate(); return }   // the zoom buttons keep following
      camera.position.copy(controls.target).add(off.setLength(d)); invalidate()
    },
    resetBearing() { animateTo(controls.target.x, -controls.target.z, camera.position.distanceTo(controls.target), undefined, 0) },
    setTilt(deg) { animateTo(controls.target.x, -controls.target.z, camera.position.distanceTo(controls.target), THREE.MathUtils.degToRad(deg), undefined) },
    setHeat(field) {
      heatMesh.visible = !!field
      if (field) {
        const U = heatMat.uniforms
        if (heatField !== field.mask) {
          // A field of a new shape (fields of one shape share their mask array): new value and mask
          // textures, and the plane over its walkable ground.
          heatField = field.mask
          U.uVal.value?.dispose(); U.uMask.value?.dispose()
          U.uVal.value = heatTex(new Uint8Array(field.w * field.h), field.w, field.h, THREE.RedFormat)
          const mk = heatMask(field), w = mk.w * mk.px, h = mk.h * mk.px, yBot = mk.yTop - h
          U.uMask.value = heatTex(mk.wt, mk.w, mk.h, THREE.RedFormat)
          const FW = field.w * field.cell, FH = field.h * field.cell
          U.uMap.value.set((mk.x0 - field.x0) / FW, (yBot - field.y0) / FH, w / FW, h / FH)
          heatMesh.scale.set(w, h, 1)
          heatMesh.position.set(mk.x0 + w / 2, 0.35, -(yBot + h / 2))
          heatMesh.updateMatrixWorld()
        }
        heatValues(field, U.uVal.value.image.data)
        U.uVal.value.needsUpdate = true
      }
      invalidate()
    },
    // The walking route as a glowing ribbon (path: [[x, y], ...] local metres, or null to clear).
    setRoute(path) {
      if (ribbon) { routeGroup.remove(ribbon.group); ribbon.dispose(); ribbon = null }
      if (path && path.length > 1) { ribbon = buildRibbon(path, NC, FOV); routeGroup.add(ribbon.group) }
      invalidate()
    },
    // The visitor's position: local metres, compass heading in degrees (null: unknown), accuracy in metres.
    // Pass null to hide the puck.
    setMe(x, y, headingDeg = null, accuracyM = 0) {
      if (x == null) { me = shown = null; meView.group.visible = false; if (ribbon) ribbon.setDone(null); invalidate(); return }
      me = { x, y, h: headingDeg == null || !isFinite(headingDeg) ? null : headingDeg, acc: accuracyM || 0 }
      meView.group.visible = true; invalidate()
    },
    // 'off' | 'north' | 'heading'. Any gesture sets it back to 'off' (a 'follow' and a 'view' event fire).
    setFollow(mode = 'off') { setFollowMode(['north', 'heading'].includes(mode) ? mode : 'off') },
    get follow() { return follow },
    // How much of each screen edge the app's own UI covers (px): the beacon chip stays clear of it.
    // p.rects: the UI panels' rectangles (container px): pins and labels avoid them. top/bottom also
    // centre the scene in the free area between the app's top bar and bottom sheet.
    setPadding(p = {}) {
      const { rects, ...edges } = p
      Object.assign(pad, edges)
      if (rects) overlay.setChrome(rects)
      applyOffset(); invalidate()
    },
    // The mission destination: a beacon with a label chip (label null: no chip). setTarget(null) clears it.
    setTarget(x, y, labelText = null) {
      if (x == null) { target = null; beacon.group.visible = false; label.hidden = true; invalidate(); return }
      target = { x, y, label: labelText ? String(labelText).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) : '' }
      beacon.group.visible = true; label.classList.toggle('bare', !labelText); invalidate()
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
      for (const u of ['uVal', 'uMask', 'uLut']) heatMat.uniforms[u].value?.dispose()
      meView.dispose(); beacon.dispose(); ribbon?.dispose(); label.remove()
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
  // A big festival stage (house over 28 m wide) also gets its two portrait side screens, each on a
  // frame outside the PA towers, so the headline stage reads as one from across the site.
  if (hw > 14) {
    const sw = Math.min(9, Math.max(4, hw * 0.24)), sh = Math.min(H * 0.85, sw * 1.5), z0 = deckH + H * 0.22
    const gap = house.tw * 0.6 + house.tw + 1.2
    for (const [u0, u1] of [[cu - hw - gap - sw, cu - hw - gap], [cu + hw + gap, cu + hw + gap + sw]]) {
      parts.push([extrude(quad(u0 - 0.4, u1 + 0.4, vf - 1.4, vf - 0.6), sh + 0.8, z0 - 0.4), t.stage.structure, t.stage.structure])   // frame
      parts.push([extrude(quad((u0 + u1) / 2 - 0.4, (u0 + u1) / 2 + 0.4, vf - 1.4, vf - 0.6), z0 - 0.4 - deckH, deckH), t.stage.structure, t.stage.structure])   // post
      screens.push(extrude(quad(u0, u1, vf - 0.6, vf - 0.48), sh, z0))
    }
  }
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
  if (full) {
    // Detailed: paving on paths and plazas, mottled grass elsewhere (UVs are metres, from the shapes).
    const paved = new Set(['alee', 'piațetă', 'terasă', 'beton'])
    const soft = [[flat(ctx.venue, 0.13), t.venue], ...ed.ground.filter((s) => !paved.has(s.type)).map((s) => [flat(s.poly, order[s.type] ?? 0.15), t.ground[s.type] || t.path])]
    const hard = ed.ground.filter((s) => paved.has(s.type)).map((s) => [flat(s.poly, order[s.type]), t.ground[s.type]])
    add(mergeColored(soft), mat({ map: grassTexture() }), 'ground')
    add(mergeColored(hard), mat({ map: pavingTexture() }), 'paving')
  } else add(mergeColored(venueFlat), mat(), 'ground')
  // Festival zones as a tint over the ground beneath (lawn or paving), as in 2D: the audience field
  // faintly, the Golden Circle more, each with its edge.
  for (const [kind, a] of [['audience', dark ? 0.07 : 0.09], ['golden-circle', dark ? 0.2 : 0.24]]) {
    const zs = (ed.zones || []).filter((z) => z.kind === kind)
    if (!zs.length) continue
    const m = new THREE.Mesh(mergeGeometries(zs.map((z) => flat(z.poly, kind === 'audience' ? 0.22 : 0.24))), new THREE.MeshBasicMaterial({ color: t.zone[kind] || t.accent, transparent: true, opacity: a, depthWrite: false }))
    m.name = 'zone-' + kind; world.add(m)
    if (kind !== 'audience') for (const z of zs) world.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(z.poly.map(([x, y]) => new THREE.Vector3(x, 0.3, -y))), new THREE.LineBasicMaterial({ color: t.zone[kind], transparent: true, opacity: 0.8 })))
  }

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

  if (full) { world.add(buildTrees(ed, t)); world.add(buildPlanets(ed, t)); return }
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

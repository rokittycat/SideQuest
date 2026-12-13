// Navigation layer for the 3D map: the walking route as a glowing ribbon, the "me" puck with a heading
// cone, and the mission beacon at the destination. Everything here is sized in screen pixels (with a floor
// in metres), so it reads the same at street level and zoomed out, at any tilt and bearing.
// Local metric (x east, y north) -> three (x, h, -y), as in map3d.js.
import * as THREE from 'three'

// Nav colours per edition and time of day. The route is the edition's colour (NIBIRU pink, BP lime, as a
// GTA waypoint route), "me" is the universal location blue, the mission beacon is mission gold.
export function navColors(theme, night) {
  const bp = theme.id === 'beach-please'
  return {
    route: bp ? (night ? '#c6ff00' : '#a8e600') : '#ff2fa8',
    casing: night ? '#ffffff' : (bp ? '#2f4700' : '#a3005f'),
    glow: bp ? (night ? '#c6ff00' : '#9ccc00') : '#ff5cbc',
    done: night ? '#5d5a85' : '#a9a4b5',
    me: '#2f80ff',
    beacon: '#ffc23d',
    night,
  }
}

// ---------------------------------------------------------------- route ribbon
// Round each corner with a short curve (at most r metres from the corner), keeping the legs straight:
// the route stays where the router put it, clear of stands and fences.
function fillet(path, r = 2.5) {
  if (path.length < 3) return path
  const out = [path[0]]
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1], b = path[i], c = path[i + 1]
    const d1 = Math.hypot(a[0] - b[0], a[1] - b[1]), d2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    const rr = Math.min(r, d1 * 0.45, d2 * 0.45)
    if (rr < 0.05) { out.push(b); continue }
    const p1 = [b[0] + ((a[0] - b[0]) / d1) * rr, b[1] + ((a[1] - b[1]) / d1) * rr]
    const p2 = [b[0] + ((c[0] - b[0]) / d2) * rr, b[1] + ((c[1] - b[1]) / d2) * rr]
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t
      out.push([u * u * p1[0] + 2 * u * t * b[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * b[1] + t * t * p2[1]])
    }
  }
  out.push(path[path.length - 1])
  return out
}
// Drop near-duplicate and collinear points so the ribbon has clean joins.
function simplify(path) {
  const out = [path[0]]
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i], [px, py] = out[out.length - 1]
    if (Math.hypot(x - px, y - py) >= 0.8 || i === path.length - 1) out.push(path[i])
  }
  return out
}

const RIBBON_VS = /* glsl */`
attribute vec2 aDir; attribute float aSide; attribute float aS;
uniform float uPx; uniform float uMinW; uniform float uH; uniform float uK;
varying vec2 vUv; varying float vHw;
void main() {
  vec4 mvc = modelViewMatrix * vec4(position, 1.0);
  float wpp = -mvc.z * uK / uH;                 // metres per pixel at this depth
  float hw = max(uMinW, uPx * wpp);             // half-width of the whole ribbon, glow included
  vec3 p = position + vec3(aDir.x, 0.0, aDir.y) * aSide * hw;
  vUv = vec2(aS, aSide); vHw = hw;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`
const RIBBON_FS = /* glsl */`
uniform vec3 uCore; uniform vec3 uCase; uniform vec3 uGlow; uniform vec3 uDoneCol;
uniform float uTime; uniform float uDone; uniform float uOpacity; uniform float uGlowA;
varying vec2 vUv; varying float vHw;
void main() {
  float a = abs(vUv.y);
  float aa = max(fwidth(a), 0.002);
  float inCore = 1.0 - smoothstep(0.40 - aa, 0.40 + aa, a);
  float inCase = 1.0 - smoothstep(0.50 - aa, 0.50 + aa, a);
  float glow = 1.0 - smoothstep(0.5, 1.0, a); glow *= glow;
  // Chevrons flowing towards the destination (apex forward, in the middle of the core).
  float period = vHw * 3.4;
  float f = fract((vUv.x + a * vHw * 0.9 - uTime * 6.0) / period);
  float band = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.17, 0.22, f));
  float chev = band * (1.0 - smoothstep(0.24, 0.30, a));
  float done = 1.0 - step(uDone, vUv.x);
  vec3 core = mix(uCore, vec3(1.0), chev * 0.85 * (1.0 - done));
  core = mix(core, uDoneCol, done);
  vec3 col = mix(mix(uCase, uDoneCol, done), core, inCore);
  col = mix(uGlow, col, inCase);
  // The stretch already walked: a slimmer, quieter line with no glow.
  float doneA = (1.0 - smoothstep(0.30 - aa, 0.30 + aa, a)) * 0.75;
  float alpha = mix(max(inCase, glow * uGlowA), doneA, done);
  gl_FragColor = vec4(col, alpha * uOpacity);
}`

// The route as a ribbon draped just above the ground. Two passes share the geometry: the normal one, and
// an x-ray one drawn without depth test at low opacity, so a stretch behind a building still shows.
export function buildRibbon(path, C, fovDeg) {
  const pts = simplify(fillet(simplify(path)))
  const n = pts.length
  const pos = new Float32Array(n * 2 * 3), dir = new Float32Array(n * 2 * 2), side = new Float32Array(n * 2), sArr = new Float32Array(n * 2)
  const idx = []
  let s = 0
  const segDir = (i) => {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1]
    const L = Math.hypot(bx - ax, by - ay) || 1
    return [(bx - ax) / L, (by - ay) / L]
  }
  for (let i = 0; i < n; i++) {
    if (i > 0) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    const d0 = i > 0 ? segDir(i - 1) : segDir(0), d1 = i < n - 1 ? segDir(i) : segDir(n - 2)
    // Miter: the average normal, lengthened at the joint (capped so sharp turns do not spike).
    let tx = d0[0] + d1[0], ty = d0[1] + d1[1]
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl
    const nx = -ty, ny = tx
    const miter = Math.min(2, 1 / Math.max(0.5, nx * -d1[1] + ny * d1[0]))
    for (const sd of [1, -1]) {
      const j = i * 2 + (sd === 1 ? 0 : 1)
      pos[j * 3] = pts[i][0]; pos[j * 3 + 1] = 0.55; pos[j * 3 + 2] = -pts[i][1]
      dir[j * 2] = nx * miter; dir[j * 2 + 1] = -ny * miter      // local (x, y) normal -> three (x, -z)
      side[j] = sd; sArr[j] = s
    }
    if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aDir', new THREE.BufferAttribute(dir, 2))
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1))
  g.setAttribute('aS', new THREE.BufferAttribute(sArr, 1))
  g.setIndex(idx)
  g.computeBoundingSphere()
  g.boundingSphere.radius += 40

  const shared = {
    uPx: { value: 13 }, uMinW: { value: 2.9 }, uH: { value: 800 }, uK: { value: 2 * Math.tan(THREE.MathUtils.degToRad(fovDeg / 2)) },
    uCore: { value: new THREE.Color(C.route) }, uCase: { value: new THREE.Color(C.casing) }, uGlow: { value: new THREE.Color(C.glow) },
    uDoneCol: { value: new THREE.Color(C.done) }, uTime: { value: 0 }, uDone: { value: -1 }, uGlowA: { value: C.night ? 0.55 : 0.28 },
  }
  const mk = (opacity, depthTest, order) => {
    const m = new THREE.ShaderMaterial({
      uniforms: { ...shared, uOpacity: { value: opacity } }, vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS,
      transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide,
      extensions: { derivatives: true },
    })
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = order; mesh.frustumCulled = false
    return mesh
  }
  const group = new THREE.Group()
  group.add(mk(0.38, false, 20), mk(1, true, 21))
  // Arc-length lookup for progress: the nearest point on the smoothed line.
  const cum = [0]
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  function progressAt(x, y) {
    let best = Infinity, bs = 0
    for (let i = 0; i < n - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2))
      const d = Math.hypot(ax + dx * t - x, ay + dy * t - y)
      if (d < best) { best = d; bs = cum[i] + t * (cum[i + 1] - cum[i]) }
    }
    return best < 25 ? bs : -1
  }
  return {
    group, length: cum[n - 1],
    setSize(H) { shared.uH.value = H },
    tick(t) { shared.uTime.value = t },
    setDone(x, y) { shared.uDone.value = x == null ? -1 : progressAt(x, y) },
    // Metres left along the route from (x, y), or null when (x, y) is more than 25 m off it.
    remaining(x, y) { const p = progressAt(x, y); return p < 0 ? null : cum[n - 1] - p },
    end: pts[n - 1],
    dispose() { g.dispose(); group.children.forEach((m) => m.material.dispose()) },
  }
}

// ---------------------------------------------------------------- me
function coneTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d'), col = new THREE.Color(color)
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  gr.addColorStop(0, `rgba(${rgb},0.55)`); gr.addColorStop(0.55, `rgba(${rgb},0.22)`); gr.addColorStop(1, `rgba(${rgb},0)`)
  g.fillStyle = gr
  g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 128, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62); g.closePath(); g.fill()
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace
  return t
}
function softDisc(alpha) {
  const c = document.createElement('canvas'); c.width = c.height = 128
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  gr.addColorStop(0, `rgba(0,0,0,${alpha})`); gr.addColorStop(0.6, `rgba(0,0,0,${alpha * 0.5})`); gr.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}
const flatMat = (o) => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, ...o })

// The "me" puck: a white disc with a blue navigation arrow (heading known) or a blue dot (no heading),
// a soft heading cone ahead, a contact shadow, and the accuracy circle in true metres.
export function createMe(C) {
  const group = new THREE.Group(), puck = new THREE.Group()
  group.add(puck)
  const acc = new THREE.Mesh(new THREE.CircleGeometry(1, 64), flatMat({ color: C.me, opacity: 0.13 }))
  acc.rotation.x = -Math.PI / 2; acc.position.y = 0.5; acc.renderOrder = 30
  const accRing = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), flatMat({ color: C.me, opacity: 0.45 }))
  accRing.rotation.x = -Math.PI / 2; accRing.position.y = 0.51; accRing.renderOrder = 30
  group.add(acc, accRing)

  const cone = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), flatMat({ map: coneTexture(C.me) }))
  cone.geometry.rotateX(-Math.PI / 2); cone.position.y = 0.6; cone.renderOrder = 31
  const coneHolder = new THREE.Group(); coneHolder.add(cone)
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), flatMat({ map: softDisc(C.night ? 0.7 : 0.35) }))
  shadow.geometry.rotateX(-Math.PI / 2); shadow.position.set(0, 0.62, 0.25); shadow.renderOrder = 32
  // Flat on the map, like a navigation arrow lying on the road: a white disc, a blue dot or arrow on it.
  const disc = (r, color, y, order) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), flatMat({ color }))
    m.geometry.rotateX(-Math.PI / 2); m.position.y = y; m.renderOrder = order
    return m
  }
  const rim = disc(1, '#ffffff', 0.7, 33)
  const dot = disc(0.62, C.me, 0.72, 34)
  const as = new THREE.Shape([[0, 0.78], [0.58, -0.56], [0, -0.26], [-0.58, -0.56]].map(([x, y]) => new THREE.Vector2(x, y)))
  const arrowGeo = new THREE.ShapeGeometry(as); arrowGeo.rotateX(-Math.PI / 2)
  const arrow = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: C.me, depthTest: false, toneMapped: false, transparent: true }))
  arrow.position.y = 0.74; arrow.renderOrder = 35
  const arrowHolder = new THREE.Group(); arrowHolder.add(arrow)
  puck.add(coneHolder, shadow, rim, dot, arrowHolder)

  return {
    group,
    // x, y local metres; heading compass degrees or null; acc metres; s = puck scale (screen-constant).
    update(x, y, heading, accM, s) {
      group.position.set(x, 0, -y)
      puck.scale.setScalar(s)
      const r = Math.max(0.01, accM || 0)
      acc.visible = accRing.visible = r > 2.5
      acc.scale.setScalar(r); accRing.scale.setScalar(r)
      const has = heading != null
      coneHolder.visible = arrowHolder.visible = has
      dot.visible = !has
      if (has) {
        const ry = -THREE.MathUtils.degToRad(heading)
        coneHolder.rotation.y = arrowHolder.rotation.y = ry
        cone.position.set(0, 0.6, -3.6)
      }
    },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose() }) },
  }
}

// ---------------------------------------------------------------- mission beacon
const BEAM_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`
const BEAM_FS = `uniform vec3 uCol; uniform float uA; varying vec2 vUv;
void main(){ float k = 1.0 - vUv.y; float a = pow(k, 1.6) * uA; gl_FragColor = vec4(mix(uCol, vec3(1.0), 0.25 * k * k), a); }`

// The destination: a light column that rises above the roofs, a pulsing ring on the ground, and a gold
// diamond floating over it (always drawn on top). The label is an HTML chip the map places each frame.
export function createBeacon(C) {
  const group = new THREE.Group()
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(C.beacon) }, uA: { value: C.night ? 0.75 : 0.6 } },
    vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: C.night ? THREE.AdditiveBlending : THREE.NormalBlending,
  })
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); beamGeo.translate(0, 0.5, 0)
  const beam = new THREE.Mesh(beamGeo, beamMat); beam.renderOrder = 25
  const core = new THREE.Mesh(beamGeo, beamMat.clone()); core.material.uniforms.uA.value = 0.9; core.renderOrder = 26
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), flatMat({ color: C.beacon, opacity: 0.28, depthTest: true }))
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.58; disc.renderOrder = 24
  const ringMat = flatMat({ color: C.beacon, opacity: 0.9, depthTest: true })
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), ringMat)
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.6; ring.renderOrder = 24
  const pulse = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), flatMat({ color: C.beacon, opacity: 0.6, depthTest: true }))
  pulse.rotation.x = -Math.PI / 2; pulse.position.y = 0.6; pulse.renderOrder = 24
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: C.beacon, emissive: C.beacon, emissiveIntensity: 0.45, flatShading: true, depthTest: false }))
  gem.renderOrder = 40
  const gemEdge = new THREE.LineSegments(new THREE.EdgesGeometry(gem.geometry), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthTest: false }))
  gemEdge.renderOrder = 41; gem.add(gemEdge)
  group.add(beam, core, disc, ring, pulse, gem)
  let top = 10
  return {
    group,
    get top() { return top },
    // s: metres per pixel at the beacon; t: seconds (animation).
    update(x, y, mppHere, t) {
      group.position.set(x, 0, -y)
      const r = Math.max(2.2, mppHere * 13)
      disc.scale.setScalar(r); ring.scale.setScalar(r)
      const ph = (t * 0.7) % 1
      pulse.scale.setScalar(r * (1 + ph * 1.6)); pulse.material.opacity = 0.65 * (1 - ph)
      const bw = Math.max(0.5, mppHere * 3.2), bh = Math.max(60, mppHere * 340)
      beam.scale.set(bw * 1.9, bh, bw * 1.9); core.scale.set(bw * 0.7, bh * 0.85, bw * 0.7)
      const gs = Math.max(1.1, mppHere * 11)
      top = Math.max(9, mppHere * 46)
      gem.scale.set(gs * 0.72, gs, gs * 0.72)
      gem.position.y = top + Math.sin(t * 2.2) * gs * 0.18
      gem.rotation.y = t * 0.9
    },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose() }) },
  }
}

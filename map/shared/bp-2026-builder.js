import * as THREE from 'three';
import { createPolygonGeometry, extractRings, polygonBoundsXZ } from './geo.js';

const CANVAS_SUPPORTED = typeof document !== 'undefined' && typeof document.createElement === 'function';

function toRing(coords) {
  if (!Array.isArray(coords)) return [];
  const ring = [];
  for (let i = 0; i < coords.length; i++) {
    const pt = coords[i];
    if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])) {
      ring.push({ x: pt[0], z: pt[1] });
    } else if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.z)) {
      ring.push({ x: pt.x, z: pt.z });
    }
  }
  return ring;
}

function getXZ(arr) {
  if (!Array.isArray(arr) || arr.length < 2) return null;
  const x = Number(arr[0]);
  const z = Number(arr[1]);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  return { x, z };
}

function makeCanvas(width, height) {
  if (!CANVAS_SUPPORTED) return null;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function registerPickable(obj, featureId, safeCtx, featureIdsSet) {
  if (!obj || !featureId) return;
  obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = featureId;
      safeCtx.pickableMeshes.push(child);
    }
  });
  featureIdsSet.add(featureId);
}

function registerCenter(featureId, x, y, z, radius, safeCtx, featureIdsSet) {
  if (!featureId || !Number.isFinite(x) || !Number.isFinite(z)) return;
  safeCtx.featureCenters[featureId] = { x, y, z, radius };
  featureIdsSet.add(featureId);
}

/* ============================================================================
 * Self-contained Fallback Helpers (used if ctx omits them)
 * ========================================================================== */

function defaultMakeSignTexture(text, subtext, bg = '#101218', fg = '#ffffff', accent = '#00FF00') {
  const c = makeCanvas(512, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = fg;
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, subtext ? 46 : 64, 470);

  if (subtext) {
    ctx.fillStyle = accent;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtext, 256, 94, 470);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function defaultMakeAnimatedLED(title, subtitle, mode = 'bp-main', width = 512, height = 192) {
  const c = makeCanvas(width, height);
  if (!c) {
    return { tex: null, redraw: () => {} };
  }
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(elapsed = 0) {
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, width, height);

    if (mode === 'bp-bars') {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#07090e');
      grad.addColorStop(0.55, '#120c22');
      grad.addColorStop(1, '#06140c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const cols = 10;
      const cw = width / cols;
      for (let i = 0; i < cols; i++) {
        const lvl = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(elapsed * 3.1 + i * 0.7));
        const bh = Math.round(lvl * height * 0.82);
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(0, 255, 0, 0.52)'
            : i % 3 === 1
            ? 'rgba(226, 76, 248, 0.48)'
            : 'rgba(92, 165, 255, 0.42)';
        ctx.fillRect(i * cw + 3, height - bh, cw - 6, bh);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      for (let y = 16; y < height; y += 22) {
        ctx.fillRect(0, y, width, 2);
      }
    } else {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      if (mode === 'bp-essence') {
        grad.addColorStop(0, '#100a24');
        grad.addColorStop(0.5, '#2b1046');
        grad.addColorStop(1, '#08182e');
      } else {
        grad.addColorStop(0, '#07120c');
        grad.addColorStop(0.5, '#121826');
        grad.addColorStop(1, '#1a0b24');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const bars = 24;
      const bw = width / bars;
      for (let i = 0; i < bars; i++) {
        const wave = 0.25 + 0.35 * Math.abs(Math.sin(elapsed * 2.6 + i * 0.45));
        const bh = Math.max(8, wave * height * 0.65);
        ctx.fillStyle =
          mode === 'bp-essence'
            ? i % 2 === 0
              ? 'rgba(226, 76, 248, 0.38)'
              : 'rgba(0, 255, 0, 0.28)'
            : i % 3 === 0
            ? 'rgba(0, 255, 0, 0.28)'
            : 'rgba(226, 76, 248, 0.28)';
        ctx.fillRect(i * bw + 3, height - bh, bw - 6, bh);
      }

      if (title) {
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(height * 0.23)}px Impact, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, width / 2, height * 0.44, width * 0.88);
      }
      if (subtitle) {
        ctx.fillStyle = mode === 'bp-essence' ? '#e2a8ff' : '#96ff96';
        ctx.font = `700 ${Math.round(height * 0.115)}px system-ui, sans-serif`;
        ctx.fillText(subtitle, width / 2, height * 0.72, width * 0.86);
      }
    }

    tex.needsUpdate = true;
  }

  redraw(0);
  return { tex, redraw };
}

let fallbackBeamAlphaTex = null;
function defaultCreateBeamCones(count, spanWidth, height, colors) {
  const beamGroup = new THREE.Group();
  const beams = [];
  if (!fallbackBeamAlphaTex) {
    const c = makeCanvas(16, 128);
    if (c) {
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0.0, '#000000');
      g.addColorStop(0.28, '#2b2b2b');
      g.addColorStop(0.74, '#9a9a9a');
      g.addColorStop(0.95, '#ffffff');
      g.addColorStop(1.0, '#000000');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 16, 128);
      fallbackBeamAlphaTex = new THREE.CanvasTexture(c);
    }
  }

  const coneGeo = new THREE.CylinderGeometry(2.8, 0.42, 78, 16, 1, true);
  coneGeo.translate(0, -39, 0);

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) - 0.5 : 0;
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      alphaMap: fallbackBeamAlphaTex || null,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pivot = new THREE.Group();
    pivot.position.set(t * spanWidth, height, 0);
    const cone = new THREE.Mesh(coneGeo, mat);
    cone.rotation.x = Math.PI - 0.34;
    pivot.add(cone);
    beamGroup.add(pivot);
    beams.push({ pivot, phase: i * 1.15, dir: i % 2 === 0 ? 1 : -1 });
  }

  return { beamGroup, beams };
}

/* ============================================================================
 * Architectural Procedural Textures
 * ========================================================================== */

function makeHerasMeshTexture() {
  const c = makeCanvas(128, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Outer galvanized frame border
  ctx.strokeStyle = '#9aa3af';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 122, 122);

  // Subtle welded wire grid
  ctx.strokeStyle = 'rgba(176, 186, 198, 0.72)';
  ctx.lineWidth = 1.6;
  for (let x = 14; x < 120; x += 10) {
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, 122);
    ctx.stroke();
  }
  for (let y = 16; y < 120; y += 18) {
    ctx.beginPath();
    ctx.moveTo(6, y);
    ctx.lineTo(122, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCheckeredCarpetTexture() {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const tiles = 4;
  const s = 256 / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let col = 0; col < tiles; col++) {
      const isLight = (r + col) % 2 === 0;
      ctx.fillStyle = isLight ? '#d8dde3' : '#252932';
      ctx.fillRect(col * s, r * s, s, s);
      // Subtle stone paver joint bevel
      ctx.strokeStyle = isLight ? 'rgba(60, 68, 82, 0.22)' : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(col * s + 1, r * s + 1, s - 2, s - 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 12);
  tex.anisotropy = 8;
  return tex;
}

function makeFunfairCheckerTexture() {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const tiles = 4;
  const s = 256 / tiles;
  for (let r = 0; r < tiles; r++) {
    for (let col = 0; col < tiles; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#2b1944' : '#1b112c';
      ctx.fillRect(col * s, r * s, s, s);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

function makeSwirlEmblemTexture() {
  const c = makeCanvas(512, 512);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  // Subtle architectural stone medallion ring
  ctx.strokeStyle = 'rgba(220, 215, 200, 0.55)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(24, 28, 36, 0.42)';
  ctx.beginPath();
  ctx.arc(256, 256, 224, 0, Math.PI * 2);
  ctx.fill();

  // Concentric spiral arms
  ctx.strokeStyle = 'rgba(218, 226, 235, 0.72)';
  ctx.lineWidth = 8;
  for (let arm = 0; arm < 3; arm++) {
    ctx.beginPath();
    const baseAngle = (arm * Math.PI * 2) / 3;
    for (let i = 0; i <= 72; i++) {
      const t = i / 72;
      const rad = 18 + t * 184;
      const ang = baseAngle + t * Math.PI * 2.15;
      const px = 256 + Math.cos(ang) * rad;
      const py = 256 + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  // Subtle center accent ring
  ctx.strokeStyle = 'rgba(0, 255, 0, 0.52)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(256, 256, 36, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGloBadgeTexture(label = 'glo') {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e131b';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 84px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 130);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStripedDeckTexture(colorA = '#1c1f28', colorB = '#e24cf8') {
  const c = makeCanvas(256, 256);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = colorA;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = colorB;
  for (let x = -256; x < 512; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 20, 0);
    ctx.lineTo(x + 148, 256);
    ctx.lineTo(x + 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/* ============================================================================
 * Corridor Ribbon & Architectural Overlay Helpers
 * ========================================================================== */

function createRibbonGeometry(polylineXZ, widthMeters) {
  const pts = toRing(polylineXZ);
  if (pts.length < 2) return null;

  const halfW = Math.max(0.5, widthMeters * 0.5);
  const positions = [];
  const uvs = [];
  const indices = [];
  let accumDist = 0;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) {
      accumDist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    }

    let tx = 0;
    let tz = 0;
    if (i > 0) {
      const dx = p.x - pts[i - 1].x;
      const dz = p.z - pts[i - 1].z;
      const l = Math.hypot(dx, dz) || 1;
      tx += dx / l;
      tz += dz / l;
    }
    if (i < pts.length - 1) {
      const dx = pts[i + 1].x - p.x;
      const dz = pts[i + 1].z - p.z;
      const l = Math.hypot(dx, dz) || 1;
      tx += dx / l;
      tz += dz / l;
    }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;

    // Perpendicular normal in XZ
    const nx = -tz;
    const nz = tx;

    positions.push(p.x + nx * halfW, 0, p.z + nz * halfW);
    positions.push(p.x - nx * halfW, 0, p.z - nz * halfW);
    uvs.push(0, accumDist * 0.15);
    uvs.push(1, accumDist * 0.15);

    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createQuadGeometry(cornersXZ, repeatU = 1, repeatV = 1) {
  const pts = toRing(cornersXZ);
  if (pts.length < 4) return null;
  const positions = new Float32Array([
    pts[0].x, 0, pts[0].z,
    pts[1].x, 0, pts[1].z,
    pts[2].x, 0, pts[2].z,
    pts[3].x, 0, pts[3].z,
  ]);
  const uvs = new Float32Array([
    0, 0,
    repeatU, 0,
    repeatU, repeatV,
    0, repeatV,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeVertexNormals();
  return geo;
}

function addOverlayPolygon(corridorsOverlayGroup, polygonXZ, colorHex, y = 0.29) {
  const ring = toRing(polygonXZ);
  if (ring.length < 3) return;

  const geo = createPolygonGeometry(ring, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    roughness: 0.92,
    metalness: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  corridorsOverlayGroup.add(mesh);

  // Crisp dashed border framing
  const pts = ring.map((p) => new THREE.Vector3(p.x, y + 0.02, p.z));
  pts.push(pts[0].clone());
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const lineMat = new THREE.LineDashedMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    dashSize: 1.8,
    gapSize: 1.0,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  line.computeLineDistances();
  corridorsOverlayGroup.add(line);
}

function addOverlayRibbon(corridorsOverlayGroup, polylineXZ, widthMeters, colorHex, y = 0.29) {
  const pts = toRing(polylineXZ);
  if (pts.length < 2) return;

  const geo = createRibbonGeometry(pts, widthMeters);
  if (!geo) return;

  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    roughness: 0.92,
    metalness: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  corridorsOverlayGroup.add(mesh);

  // Subtle dashed centerline guide
  const centerPts = pts.map((p) => new THREE.Vector3(p.x, y + 0.025, p.z));
  const lineGeo = new THREE.BufferGeometry().setFromPoints(centerPts);
  const lineMat = new THREE.LineDashedMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.65,
    dashSize: 2.2,
    gapSize: 1.4,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  line.computeLineDistances();
  corridorsOverlayGroup.add(line);
}

function addOverlayCircle(corridorsOverlayGroup, centerXZ, radiusMeters, colorHex, y = 0.29) {
  const c = getXZ(centerXZ);
  if (!c || !Number.isFinite(radiusMeters) || radiusMeters <= 0) return;

  const geo = new THREE.CircleGeometry(radiusMeters, 36);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.42,
    roughness: 0.92,
    metalness: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(c.x, y, c.z);
  corridorsOverlayGroup.add(mesh);

  const ringPts = [];
  const segs = 36;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(c.x + Math.cos(a) * radiusMeters, y + 0.02, c.z + Math.sin(a) * radiusMeters));
  }
  const lineGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  const lineMat = new THREE.LineDashedMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    dashSize: 1.6,
    gapSize: 0.9,
  });
  const line = new THREE.Line(lineGeo, lineMat);
  line.computeLineDistances();
  corridorsOverlayGroup.add(line);
}

/* ============================================================================
 * High-Performance InstancedMesh Batcher
 * ========================================================================== */

class InfrastructureInstancedBatcher {
  constructor() {
    this.herasOpaquePanels = [];
    this.herasMeshPanels = [];
    this.fencePosts = [];
    this.fenceTopRails = [];
    this.concreteFeet = [];

    this.mojoPanels = [];
    this.mojoSteps = [];
    this.mojoRails = [];

    this.vipPanels = [];
    this.vipGoldCaps = [];

    this.queueBarriers = [];

    this.bollardPosts = [];
    this.bollardCaps = [];

    this.vipTables = [];
    this.vipSofas = [];

    this.palmTrunks = [];
    this.palmFronds = [];

    this._dummy = new THREE.Object3D();
  }

  _compose(x, y, z, rx, ry, rz, sx, sy, sz) {
    this._dummy.position.set(x, y, z);
    this._dummy.rotation.set(rx, ry, rz);
    this._dummy.scale.set(sx, sy, sz);
    this._dummy.updateMatrix();
    return this._dummy.matrix.clone();
  }

  addFencePolyline(polylineXZ, height = 2.4, opaque = true, bayLen = 3.5) {
    const pts = toRing(polylineXZ);
    if (pts.length < 2) return 0;
    let baysBuilt = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.4) continue;

      const rotY = -Math.atan2(dz, dx);
      const count = Math.max(1, Math.round(segLen / bayLen));
      const actualBay = segLen / count;

      for (let k = 0; k < count; k++) {
        const t0 = k / count;
        const t1 = (k + 1) / count;
        const tMid = (t0 + t1) * 0.5;
        const px = a.x + dx * t0;
        const pz = a.z + dz * t0;
        const mx = a.x + dx * tMid;
        const mz = a.z + dz * tMid;

        // Post & concrete ballast block at bay start
        this.fencePosts.push(this._compose(px, height * 0.5 + 0.08, pz, 0, rotY, 0, 1, height + 0.12, 1));
        this.concreteFeet.push(this._compose(px, 0.09, pz, 0, rotY, 0, 1, 1, 1));

        // Fence panel (opaque wind-scrim or galvanized mesh)
        const panelM = this._compose(mx, height * 0.5 + 0.14, mz, 0, rotY, 0, actualBay - 0.08, height - 0.18, 1);
        if (opaque) this.herasOpaquePanels.push(panelM);
        else this.herasMeshPanels.push(panelM);

        // Galvanized top rail
        this.fenceTopRails.push(this._compose(mx, height + 0.08, mz, 0, rotY, 0, actualBay, 1, 1));
        baysBuilt++;
      }

      // Closing post at end of segment
      if (i === pts.length - 2) {
        this.fencePosts.push(this._compose(b.x, height * 0.5 + 0.08, b.z, 0, rotY, 0, 1, height + 0.12, 1));
        this.concreteFeet.push(this._compose(b.x, 0.09, b.z, 0, rotY, 0, 1, 1, 1));
      }
    }
    return baysBuilt;
  }

  addMojoPolyline(polylineXZ, height = 1.25, bayLen = 2.2) {
    const pts = toRing(polylineXZ);
    if (pts.length < 2) return 0;
    let units = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.3) continue;

      const rotY = -Math.atan2(dz, dx);
      const count = Math.max(1, Math.round(segLen / bayLen));
      const actualBay = segLen / count;

      for (let k = 0; k < count; k++) {
        const tMid = (k + 0.5) / count;
        const mx = a.x + dx * tMid;
        const mz = a.z + dz * tMid;

        this.mojoPanels.push(this._compose(mx, height * 0.5, mz, 0, rotY, 0, actualBay - 0.05, height, 1));
        this.mojoSteps.push(this._compose(mx, 0.05, mz, 0, rotY, 0, actualBay - 0.04, 1, 1));
        this.mojoRails.push(this._compose(mx, height + 0.03, mz, 0, rotY, Math.PI / 2, 1, actualBay, 1));
        units++;
      }
    }
    return units;
  }

  addVipBarrierPolyline(polylineXZ, height = 2.2, bayLen = 3.0) {
    const pts = toRing(polylineXZ);
    if (pts.length < 2) return 0;
    let bays = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.3) continue;

      const rotY = -Math.atan2(dz, dx);
      const count = Math.max(1, Math.round(segLen / bayLen));
      const actualBay = segLen / count;

      for (let k = 0; k < count; k++) {
        const tMid = (k + 0.5) / count;
        const mx = a.x + dx * tMid;
        const mz = a.z + dz * tMid;
        this.vipPanels.push(this._compose(mx, height * 0.5, mz, 0, rotY, 0, actualBay - 0.06, height, 1));
        this.vipGoldCaps.push(this._compose(mx, height + 0.08, mz, 0, rotY, 0, actualBay, 1, 1));
        bays++;
      }
    }
    return bays;
  }

  addQueueRailPolyline(polylineXZ, height = 1.15, bayLen = 2.4) {
    const pts = toRing(polylineXZ);
    if (pts.length < 2) return 0;
    let countTotal = 0;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.3) continue;

      const rotY = -Math.atan2(dz, dx);
      const count = Math.max(1, Math.round(segLen / bayLen));
      const actualBay = segLen / count;

      for (let k = 0; k < count; k++) {
        const tMid = (k + 0.5) / count;
        const mx = a.x + dx * tMid;
        const mz = a.z + dz * tMid;
        this.queueBarriers.push(this._compose(mx, height * 0.5, mz, 0, rotY, 0, actualBay - 0.06, height, 1));
        countTotal++;
      }
    }
    return countTotal;
  }

  addBollard(x, z, height = 1.15) {
    this.bollardPosts.push(this._compose(x, height * 0.5, z, 0, 0, 0, 1, height, 1));
    this.bollardCaps.push(this._compose(x, height + 0.08, z, 0, 0, 0, 1, 1, 1));
  }

  addBollardsAlongPolyline(polylineXZ, spacing = 12.0, offsetSide = 0) {
    const pts = toRing(polylineXZ);
    if (pts.length < 2) return;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const steps = Math.max(1, Math.floor(len / spacing));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = a.x + dx * t + nx * offsetSide;
        const pz = a.z + dz * t + nz * offsetSide;
        this.addBollard(px, pz, 1.15);
      }
    }
  }

  addVipLoungeSet(x, y, z, rotY) {
    this.vipTables.push(this._compose(x, y + 0.42, z, 0, rotY, 0, 1, 1, 1));
    const sx = Math.sin(rotY);
    const cz = Math.cos(rotY);
    // Flanking curved lounge sofa benches
    this.vipSofas.push(this._compose(x - sx * 1.15, y + 0.42, z - cz * 1.15, 0, rotY, 0, 1, 1, 1));
    this.vipSofas.push(this._compose(x + sx * 1.15, y + 0.42, z + cz * 1.15, 0, rotY + Math.PI, 0, 1, 1, 1));
  }

  addPalmTree(x, z, height = 7.4, seed = 0) {
    const leanX = Math.sin(seed * 2.3) * 0.06;
    const leanZ = Math.cos(seed * 1.9) * 0.06;
    this.palmTrunks.push(this._compose(x, height * 0.48, z, leanX, 0, leanZ, 1, height, 1));

    const crownX = x - Math.sin(leanZ) * height * 0.46;
    const crownZ = z + Math.sin(leanX) * height * 0.46;
    const crownY = height * 0.94;
    const frondCount = 7;

    this._dummy.rotation.order = 'YXZ';
    for (let f = 0; f < frondCount; f++) {
      const ang = seed + (f / frondCount) * Math.PI * 2;
      const frondLen = 2.6 + ((f + Math.floor(Math.abs(seed) * 3)) % 3) * 0.35;
      const fx = crownX + Math.sin(ang) * (frondLen * 0.42);
      const fz = crownZ + Math.cos(ang) * (frondLen * 0.42);
      const droop = 0.28 + (f % 2) * 0.14;
      this.palmFronds.push(
        this._compose(fx, crownY - 0.12, fz, droop, ang, 0, 0.72, 0.14, frondLen)
      );
    }
    this._dummy.rotation.order = 'XYZ';
  }

  flush(parentGroup, nightMaterials) {
    let instancedMeshCount = 0;

    const pushInstanced = (matrices, geo, mat, castShadow = false, receiveShadow = false) => {
      if (!matrices.length) return null;
      const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) {
        inst.setMatrixAt(i, matrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = castShadow;
      inst.receiveShadow = receiveShadow;
      parentGroup.add(inst);
      instancedMeshCount++;
      return inst;
    };

    // 1. Opaque Heras wind-scrim perimeter panels
    pushInstanced(
      this.herasOpaquePanels,
      new THREE.BoxGeometry(1, 1, 0.09),
      new THREE.MeshStandardMaterial({ color: '#1b1f27', roughness: 0.84, metalness: 0.18 }),
      true,
      true
    );

    // 2. Galvanized steel mesh Heras panels
    const meshTex = makeHerasMeshTexture();
    pushInstanced(
      this.herasMeshPanels,
      new THREE.BoxGeometry(1, 1, 0.06),
      new THREE.MeshStandardMaterial({
        color: '#a3aebc',
        map: meshTex || null,
        transparent: Boolean(meshTex),
        alphaTest: meshTex ? 0.18 : 0,
        roughness: 0.48,
        metalness: 0.65,
        side: THREE.DoubleSide,
      }),
      false,
      false
    );

    // 3. Galvanized vertical posts
    pushInstanced(
      this.fencePosts,
      new THREE.CylinderGeometry(0.045, 0.048, 1, 6),
      new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.42, metalness: 0.72 }),
      false,
      false
    );

    // 4. Galvanized top rails
    pushInstanced(
      this.fenceTopRails,
      new THREE.BoxGeometry(1, 0.06, 0.07),
      new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.42, metalness: 0.72 }),
      false,
      false
    );

    // 5. Concrete ballast feet
    pushInstanced(
      this.concreteFeet,
      new THREE.BoxGeometry(0.28, 0.18, 0.64),
      new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.92, metalness: 0.04 }),
      false,
      true
    );

    // 6-8. Heavy-duty Mojo crowd crush barriers (panel + step plate + top bar)
    pushInstanced(
      this.mojoPanels,
      new THREE.BoxGeometry(1, 1, 0.16),
      new THREE.MeshStandardMaterial({ color: '#272c35', roughness: 0.52, metalness: 0.62 }),
      true,
      true
    );
    pushInstanced(
      this.mojoSteps,
      new THREE.BoxGeometry(1, 0.08, 0.74),
      new THREE.MeshStandardMaterial({ color: '#39414f', roughness: 0.68, metalness: 0.48 }),
      false,
      true
    );
    pushInstanced(
      this.mojoRails,
      new THREE.CylinderGeometry(0.055, 0.055, 1, 6),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.35, metalness: 0.78 }),
      false,
      false
    );

    // 9-10. Architectural West VIP dark-navy + champagne-gold privacy barriers
    pushInstanced(
      this.vipPanels,
      new THREE.BoxGeometry(1, 1, 0.14),
      new THREE.MeshStandardMaterial({ color: '#171b28', roughness: 0.58, metalness: 0.25 }),
      true,
      true
    );
    pushInstanced(
      this.vipGoldCaps,
      new THREE.BoxGeometry(1, 0.14, 0.2),
      new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.34, metalness: 0.68 }),
      false,
      false
    );

    // 11. Serpentine queue & turnstile steel stanchions
    pushInstanced(
      this.queueBarriers,
      new THREE.BoxGeometry(1, 1, 0.1),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.42, metalness: 0.68 }),
      false,
      true
    );

    // 12-13. Architectural lighting bollards
    pushInstanced(
      this.bollardPosts,
      new THREE.CylinderGeometry(0.085, 0.1, 1, 6),
      new THREE.MeshStandardMaterial({ color: '#20242e', roughness: 0.55, metalness: 0.5 }),
      false,
      false
    );
    const bollardGlowMat = new THREE.MeshStandardMaterial({
      color: '#ffefc2',
      emissive: '#ffc94d',
      emissiveIntensity: 0.7,
      roughness: 0.25,
    });
    nightMaterials.push({ mat: bollardGlowMat, baseIntensity: 1.4 });
    pushInstanced(this.bollardCaps, new THREE.CylinderGeometry(0.095, 0.095, 0.2, 6), bollardGlowMat);

    // 14-15. VIP lounge tables & sofas
    pushInstanced(
      this.vipTables,
      new THREE.CylinderGeometry(0.68, 0.55, 0.76, 8),
      new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.36, metalness: 0.52 }),
      false,
      true
    );
    pushInstanced(
      this.vipSofas,
      new THREE.BoxGeometry(2.1, 0.76, 0.84),
      new THREE.MeshStandardMaterial({ color: '#e6e1d6', roughness: 0.78, metalness: 0.05 }),
      false,
      true
    );

    // 16-17. Sculpted coastal palm trees (trunks + fronds)
    pushInstanced(
      this.palmTrunks,
      new THREE.CylinderGeometry(0.14, 0.26, 1, 7),
      new THREE.MeshStandardMaterial({ color: '#7a5c44', roughness: 0.92 }),
      true,
      true
    );
    pushInstanced(
      this.palmFronds,
      new THREE.IcosahedronGeometry(0.55, 1),
      new THREE.MeshStandardMaterial({ color: '#3b7340', roughness: 0.82, metalness: 0.04 }),
      true,
      true
    );

    return instancedMeshCount;
  }
}

/* ============================================================================
 * Section 1: Outer Security Perimeter Fences (6 Sectors)
 * ========================================================================== */

function buildOuterPerimeterFences(bpLayout, batcher) {
  const sectors = Array.isArray(bpLayout?.outerPerimeterFences) ? bpLayout.outerPerimeterFences : [];
  let fenceCount = 0;
  for (const sector of sectors) {
    if (!Array.isArray(sector?.polylineXZ) || sector.polylineXZ.length < 2) continue;
    const h = Number(sector.heightMeters) || 2.4;
    const isOpaque = String(sector.fenceType || '').includes('opaque');
    batcher.addFencePolyline(sector.polylineXZ, h, isOpaque, 3.5);
    fenceCount++;
  }
  return fenceCount;
}

/* ============================================================================
 * Section 2: Internal Corridors, Mojo Barriers, Security Moats & Service Roads
 * ========================================================================== */

function buildInternalCorridorsAndBarriers(bpLayout, batcher, rootGroup, corridorsOverlayGroup, safeCtx, featureIds) {
  const items = Array.isArray(bpLayout?.internalCorridorsAndBarriers) ? bpLayout.internalCorridorsAndBarriers : [];
  let barrierCount = 0;

  const cableMat = new THREE.MeshStandardMaterial({ color: '#262b34', roughness: 0.85, metalness: 0.15 });
  const serviceRoadMat = new THREE.MeshStandardMaterial({
    color: '#d4d8df',
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const vipWalkwayMat = new THREE.MeshStandardMaterial({
    color: '#3a2d4c',
    roughness: 0.78,
    metalness: 0.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  for (const item of items) {
    if (!item || !item.kind) continue;
    const h = Number(item.heightMeters) || 1.25;
    barrierCount++;

    if (item.kind === 'mojo-crush-barrier') {
      batcher.addMojoPolyline(item.polylineXZ, h, 2.2);
    } else if (item.kind === 'stage-security-moat') {
      batcher.addMojoPolyline(item.polylineXZ, h, 2.1);
      const moatDepth = Number(item.moatDepthMeters) || 4.0;
      addOverlayRibbon(corridorsOverlayGroup, item.polylineXZ, Math.min(3.4, moatDepth * 0.75), '#ff453a', 0.29);
    } else if (item.kind === 'ticket-check-chute') {
      if (item.leftRailXZ) batcher.addFencePolyline(item.leftRailXZ, h, true, 2.6);
      if (item.rightRailXZ) batcher.addFencePolyline(item.rightRailXZ, h, true, 2.6);
      if (item.centerlineXZ) {
        const w = Number(item.widthMeters) || 7.5;
        addOverlayRibbon(corridorsOverlayGroup, item.centerlineXZ, w * 0.82, '#00ff00', 0.29);
      }
    } else if (item.kind === 'camera-emergency-corridor') {
      if (item.westRailXZ) batcher.addMojoPolyline(item.westRailXZ, h, 2.2);
      if (item.eastRailXZ) batcher.addMojoPolyline(item.eastRailXZ, h, 2.2);
      if (item.centerlineXZ) {
        const rampGeo = createRibbonGeometry(item.centerlineXZ, 1.4);
        if (rampGeo) {
          const ramp = new THREE.Mesh(rampGeo, cableMat);
          ramp.position.y = 0.25;
          rootGroup.add(ramp);
        }
        addOverlayRibbon(corridorsOverlayGroup, item.centerlineXZ, Number(item.widthMeters) || 5.0, '#ff453a', 0.29);
      }
    } else if (item.kind === 'vip-access-corridor') {
      const ring = toRing(item.polygonXZ);
      if (ring.length >= 4) {
        // Architectural lavender-slate walkway surface
        const floor = new THREE.Mesh(createPolygonGeometry(ring, 0), vipWalkwayMat);
        floor.position.y = 0.24;
        floor.receiveShadow = true;
        rootGroup.add(floor);

        // West outer privacy wall (pts[3] -> pts[0]) & south cap (pts[0] -> pts[1]); leave north VIP gate open
        batcher.addVipBarrierPolyline(
          [
            [ring[3].x, ring[3].z],
            [ring[0].x, ring[0].z],
            [ring[1].x, ring[1].z],
          ],
          h,
          3.2
        );
        addOverlayPolygon(corridorsOverlayGroup, item.polygonXZ, '#ffc94d', 0.29);
      }
      if (item.centerlineXZ) {
        batcher.addBollardsAlongPolyline(item.centerlineXZ, 11.0, 5.2);
        batcher.addBollardsAlongPolyline(item.centerlineXZ, 11.0, -5.2);
      }
    } else if (item.kind === 'fenced-pedestrian-corridor') {
      if (item.northFenceXZ) batcher.addFencePolyline(item.northFenceXZ, h, false, 3.5);
      if (item.southFenceXZ) batcher.addFencePolyline(item.southFenceXZ, h, false, 3.5);
      if (item.centerlineXZ) {
        batcher.addBollardsAlongPolyline(item.centerlineXZ, 16.0, 4.8);
        addOverlayRibbon(corridorsOverlayGroup, item.centerlineXZ, (Number(item.widthMeters) || 14.0) * 0.72, '#38bdf8', 0.29);
      }
    } else if (item.kind === 'entry-queue-corridor') {
      if (item.fastLanePolygonXZ) {
        addOverlayPolygon(corridorsOverlayGroup, item.fastLanePolygonXZ, '#a855f7', 0.29);
      }
      if (item.gaQueuePolygonXZ) {
        addOverlayPolygon(corridorsOverlayGroup, item.gaQueuePolygonXZ, '#38bdf8', 0.29);
      }
      if (item.gaTurnstileCircleCenterXZ && item.gaTurnstileCircleRadiusMeters) {
        addOverlayCircle(
          corridorsOverlayGroup,
          item.gaTurnstileCircleCenterXZ,
          item.gaTurnstileCircleRadiusMeters,
          '#38bdf8',
          0.29
        );
      }
      if (item.innerApproachCenterlineXZ) {
        addOverlayRibbon(corridorsOverlayGroup, item.innerApproachCenterlineXZ, 8.5, '#38bdf8', 0.29);
      }
    } else if (item.kind === 'opaque-security-fence') {
      const compRing = toRing(item.compoundPolygonXZ);
      if (compRing.length >= 4) {
        // Enclose East, South & West perimeter of Backstage Compound (index 1->2->3->0)
        const closedPoly = [
          [compRing[1].x, compRing[1].z],
          [compRing[2].x, compRing[2].z],
          [compRing[3].x, compRing[3].z],
          [compRing[0].x, compRing[0].z],
        ];
        batcher.addFencePolyline(closedPoly, h, true, 3.4);
        addOverlayPolygon(corridorsOverlayGroup, item.compoundPolygonXZ, '#ff453a', 0.29);
      }
      if (item.serviceRoadCenterlineXZ) {
        const roadGeo = createRibbonGeometry(item.serviceRoadCenterlineXZ, 8.2);
        if (roadGeo) {
          const roadMesh = new THREE.Mesh(roadGeo, serviceRoadMat);
          roadMesh.position.y = 0.23;
          roadMesh.receiveShadow = true;
          rootGroup.add(roadMesh);
        }
        batcher.addBollardsAlongPolyline(item.serviceRoadCenterlineXZ, 24.0, 4.4);
        addOverlayRibbon(corridorsOverlayGroup, item.serviceRoadCenterlineXZ, 7.6, '#ff453a', 0.29);
      }
    }
  }

  return barrierCount;
}

/* ============================================================================
 * Section 3: Branded Entrances, Fast Lanes, Screening Tents & Railway Crossing
 * ========================================================================== */

function buildTrussPortalArch(spanWidth, height, title, subtext, bgHex, accentHex, safeCtx) {
  const g = new THREE.Group();
  const darkSteel = new THREE.MeshStandardMaterial({ color: '#161922', roughness: 0.45, metalness: 0.65 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  safeCtx.nightMaterials.push({ mat: accentMat, baseIntensity: 1.15 });

  const half = spanWidth * 0.5;
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.95, height, 1.15), darkSteel);
    leg.position.set(side * half, height * 0.5, 0);
    leg.castShadow = true;
    g.add(leg);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, height * 0.92, 1.22), accentMat);
    stripe.position.set(side * half, height * 0.5, 0);
    g.add(stripe);
  }

  const signTex = safeCtx.makeSignTexture(title, subtext, bgHex, '#ffffff', accentHex);
  const bannerMat = signTex
    ? new THREE.MeshStandardMaterial({
        map: signTex,
        emissive: '#ffffff',
        emissiveMap: signTex,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      })
    : accentMat;
  if (signTex) safeCtx.nightMaterials.push({ mat: bannerMat, baseIntensity: 1.2 });

  const header = new THREE.Mesh(new THREE.BoxGeometry(spanWidth + 1.2, 2.2, 1.2), darkSteel);
  header.position.set(0, height + 0.9, 0);
  header.castShadow = true;
  g.add(header);

  const frontSign = new THREE.Mesh(new THREE.PlaneGeometry(spanWidth + 0.8, 1.95), bannerMat);
  frontSign.position.set(0, height + 0.9, 0.63);
  g.add(frontSign);

  const backSign = new THREE.Mesh(new THREE.PlaneGeometry(spanWidth + 0.8, 1.95), bannerMat);
  backSign.rotation.y = Math.PI;
  backSign.position.set(0, height + 0.9, -0.63);
  g.add(backSign);

  return g;
}

function buildScreeningTents(polygonXZ, canopyTintHex, safeCtx) {
  const ring = toRing(polygonXZ);
  if (ring.length < 3) return null;
  const b = polygonBoundsXZ(ring);
  const g = new THREE.Group();
  g.position.set(b.obbCenterX, 0, b.obbCenterZ);
  g.rotation.y = b.rotationY;

  const length = Math.max(14, b.length * 0.94);
  const width = Math.max(10, b.width * 0.92);
  const bayW = length * 0.48;
  const eaveH = 3.2;
  const peakH = 2.6;

  const poleMat = new THREE.MeshStandardMaterial({ color: '#d1d5db', roughness: 0.38, metalness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: canopyTintHex, roughness: 0.62, metalness: 0.06 });
  const fasciaMat = new THREE.MeshStandardMaterial({ color: '#1b1f29', roughness: 0.55 });
  const detectorMat = new THREE.MeshStandardMaterial({ color: '#2b3240', roughness: 0.5, metalness: 0.45 });

  // Twin side-by-side pitched tensile canopies
  for (const side of [-1, 1]) {
    const bx = side * (length * 0.25);

    // Corner steel support posts
    for (const px of [-bayW * 0.45, bayW * 0.45]) {
      for (const pz of [-width * 0.44, width * 0.44]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, eaveH, 6), poleMat);
        post.position.set(bx + px, eaveH * 0.5, pz);
        g.add(post);
      }
    }

    // Eave valence beam
    const valence = new THREE.Mesh(new THREE.BoxGeometry(bayW, 0.48, width * 0.92), fasciaMat);
    valence.position.set(bx, eaveH + 0.12, 0);
    valence.castShadow = true;
    g.add(valence);

    // Pitched 4-sided tensile roof pyramid
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(bayW, width) * 0.68, peakH, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(bayW / Math.max(bayW, width), 1, width / Math.max(bayW, width));
    roof.position.set(bx, eaveH + 0.35 + peakH * 0.5, 0);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Security walkthrough screening frames underneath
    for (let k = -1; k <= 1; k++) {
      const det = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.5), detectorMat);
      det.position.set(bx + k * (bayW * 0.26), 1.1, 0);
      g.add(det);
    }
  }

  return g;
}

function buildFastLaneChute(fastLane, featureId, rootGroup, batcher, safeCtx, featureIds) {
  if (!fastLane) return;
  const ring = toRing(fastLane.polygonXZ);
  const entry = getXZ(fastLane.entryXZ);
  const exit = getXZ(fastLane.exitXZ);
  const g = new THREE.Group();

  if (ring.length >= 3) {
    // Subtle dark-purple tarmac lane trim
    const carpetMat = new THREE.MeshStandardMaterial({
      color: '#2d1942',
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const carpet = new THREE.Mesh(createPolygonGeometry(ring, 0), carpetMat);
    carpet.position.y = 0.25;
    carpet.receiveShadow = true;
    g.add(carpet);

    // Perimeter queue rails along the two long sides
    if (ring.length >= 4) {
      batcher.addQueueRailPolyline(
        [
          [ring[0].x, ring[0].z],
          [ring[1].x, ring[1].z],
        ],
        1.2,
        2.6
      );
      batcher.addQueueRailPolyline(
        [
          [ring[2].x, ring[2].z],
          [ring[3].x, ring[3].z],
        ],
        1.2,
        2.6
      );
    }
  }

  if (entry && exit) {
    const dx = entry.x - exit.x;
    const dz = entry.z - exit.z;
    const rotY = Math.atan2(dx, dz); // local +Z faces approaching guests at entry
    const arch = buildTrussPortalArch(8.2, 5.2, 'ACCESS · FAST LANE', 'ACCES RAPID · 2026', '#140c20', '#a855f7', safeCtx);
    arch.position.set(entry.x, 0, entry.z);
    arch.rotation.y = rotY;
    g.add(arch);

    registerCenter(featureId, (entry.x + exit.x) * 0.5, 5.5, (entry.z + exit.z) * 0.5, 18, safeCtx, featureIds);
  }

  registerPickable(g, featureId, safeCtx, featureIds);
  rootGroup.add(g);
}

function buildEntryGates(bpLayout, batcher, rootGroup, corridorsOverlayGroup, safeCtx, featureIds) {
  const gates = Array.isArray(bpLayout?.entryGates) ? bpLayout.entryGates : [];
  let gateCount = 0;

  for (const gate of gates) {
    if (!gate || !gate.id) continue;
    gateCount++;

    if (gate.id === 'nw-gate-1') {
      const g = new THREE.Group();

      // 1. Railway pedestrian level crossing deck & striped safety gates
      const crossing = getXZ(gate.railLevelCrossingXZ);
      if (crossing) {
        const deckTex = makeStripedDeckTexture('#2b303a', '#e2b73b');
        const crossDeck = new THREE.Mesh(
          new THREE.BoxGeometry(11.5, 0.22, 16.0),
          new THREE.MeshStandardMaterial({ map: deckTex || null, color: '#cbd5e1', roughness: 0.78 })
        );
        crossDeck.position.set(crossing.x, 0.24, crossing.z);
        crossDeck.rotation.y = 0.36;
        crossDeck.receiveShadow = true;
        g.add(crossDeck);

        batcher.addQueueRailPolyline(
          [
            [crossing.x - 6, crossing.z - 5.5],
            [crossing.x + 6, crossing.z - 1.5],
          ],
          1.15,
          2.4
        );
        batcher.addQueueRailPolyline(
          [
            [crossing.x - 6, crossing.z + 4.5],
            [crossing.x + 6, crossing.z + 8.5],
          ],
          1.15,
          2.4
        );
      }

      // 2. Main NW Gate 1 arrival portal arch
      const pin = getXZ(gate.portalPinXZ);
      const tentsCenter = getXZ(gate.screeningTentsCenterXZ);
      if (pin) {
        const rotY = tentsCenter ? Math.atan2(pin.x - tentsCenter.x, pin.z - tentsCenter.z) : -1.18;
        const mainArch = buildTrussPortalArch(
          16.0,
          7.6,
          'BEACH, PLEASE!',
          'GATE 1 · NW MAIN ENTRANCE',
          '#0d1016',
          '#00FF00',
          safeCtx
        );
        mainArch.position.set(pin.x, 0, pin.z);
        mainArch.rotation.y = rotY;
        g.add(mainArch);
      }

      // 3. Purple-trimmed Fast Lane chute + portal arch (bp-nw-fast-lane)
      if (gate.fastLane) {
        buildFastLaneChute(gate.fastLane, 'bp-nw-fast-lane', rootGroup, batcher, safeCtx, featureIds);
      }

      // 4. GA serpentine steel queue lanes inside gaLanes.polygonXZ
      const gaRing = toRing(gate.gaLanes?.polygonXZ);
      if (gaRing.length >= 3) {
        const b = polygonBoundsXZ(gaRing);
        const lanes = Math.min(8, Math.max(3, Number(gate.gaLanes?.snakeQueueCount) || 6));
        const cosA = Math.cos(b.angle);
        const sinA = Math.sin(b.angle);
        for (let l = 0; l <= lanes; l++) {
          const v = -b.width * 0.44 + (l / lanes) * (b.width * 0.88);
          const uStart = -b.length * (l % 2 === 0 ? 0.44 : 0.36);
          const uEnd = b.length * (l % 2 === 0 ? 0.36 : 0.44);
          const p0 = [b.obbCenterX + uStart * cosA - v * sinA, b.obbCenterZ + uStart * sinA + v * cosA];
          const p1 = [b.obbCenterX + uEnd * cosA - v * sinA, b.obbCenterZ + uEnd * sinA + v * cosA];
          batcher.addQueueRailPolyline([p0, p1], 1.15, 2.8);
        }
      }

      // 5. Twin pitched tensile screening/check-in tents
      const tents = buildScreeningTents(gate.screeningTentsPolygonXZ, '#d98ab8', safeCtx);
      if (tents) g.add(tents);

      // 6. Support kiosks (MAI Command Post & ATM)
      const mai = getXZ(gate.supportNodes?.maiCommandPostXZ);
      if (mai) {
        const kiosk = new THREE.Mesh(
          new THREE.BoxGeometry(5.2, 3.0, 3.6),
          new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.55 })
        );
        kiosk.position.set(mai.x, 1.5, mai.z);
        kiosk.castShadow = true;
        g.add(kiosk);
      }

      registerPickable(g, 'bp-nw-gate-1', safeCtx, featureIds);
      if (tentsCenter) {
        registerCenter('bp-nw-gate-1', tentsCenter.x, 7, tentsCenter.z, 34, safeCtx, featureIds);
      }
      rootGroup.add(g);
    } else if (gate.id === 'se-gate-2') {
      const g = new THREE.Group();

      // 1. Arrival portal arch at portalPinXZ
      const pin = getXZ(gate.portalPinXZ);
      const tentsCenter = getXZ(gate.screeningTentsCenterXZ);
      if (pin) {
        const rotY = tentsCenter ? Math.atan2(pin.x - tentsCenter.x, pin.z - tentsCenter.z) : 0.32;
        const arch = buildTrussPortalArch(
          15.0,
          7.4,
          'BEACH, PLEASE!',
          'GATE 2 · COSTINEȘTI SEAFRONT',
          '#0d1016',
          '#E24CF8',
          safeCtx
        );
        arch.position.set(pin.x, 0, pin.z);
        arch.rotation.y = rotY;
        g.add(arch);
      }

      // 2. Fast Lane chute + portal arch (bp-se-fast-lane)
      if (gate.fastLane) {
        buildFastLaneChute(gate.fastLane, 'bp-se-fast-lane', rootGroup, batcher, safeCtx, featureIds);
      }

      // 3. Circular pink-accented GA turnstile plaza
      const circleCenter = getXZ(gate.gaLanes?.turnstileCircleCenterXZ);
      const circleRad = Number(gate.gaLanes?.turnstileCircleRadiusMeters) || 11.5;
      if (circleCenter) {
        const disc = new THREE.Mesh(
          new THREE.CylinderGeometry(circleRad, circleRad + 0.3, 0.24, 36),
          new THREE.MeshStandardMaterial({ color: '#472244', roughness: 0.78 })
        );
        disc.position.set(circleCenter.x, 0.18, circleCenter.z);
        disc.receiveShadow = true;
        g.add(disc);

        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(circleRad, 0.24, 8, 36),
          new THREE.MeshStandardMaterial({ color: '#e879c4', roughness: 0.45 })
        );
        rim.rotation.x = Math.PI / 2;
        rim.position.set(circleCenter.x, 0.34, circleCenter.z);
        g.add(rim);

        // Central check-in umbrella hub
        const hubPole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.35, 0.45, 4.4, 8),
          new THREE.MeshStandardMaterial({ color: '#1f2430', metalness: 0.65 })
        );
        hubPole.position.set(circleCenter.x, 2.2, circleCenter.z);
        g.add(hubPole);
        const hubCanopy = new THREE.Mesh(
          new THREE.ConeGeometry(4.2, 1.4, 12),
          new THREE.MeshStandardMaterial({ color: '#d98ab8', roughness: 0.55 })
        );
        hubCanopy.position.set(circleCenter.x, 4.8, circleCenter.z);
        hubCanopy.castShadow = true;
        g.add(hubCanopy);

        // 12 radial turnstile divider rails
        const tCount = Math.min(16, Math.max(6, Number(gate.gaLanes?.turnstileCount) || 12));
        for (let k = 0; k < tCount; k++) {
          const ang = (k / tCount) * Math.PI * 2;
          const p0 = [circleCenter.x + Math.cos(ang) * 3.8, circleCenter.z + Math.sin(ang) * 3.8];
          const p1 = [circleCenter.x + Math.cos(ang) * (circleRad - 0.8), circleCenter.z + Math.sin(ang) * (circleRad - 0.8)];
          batcher.addQueueRailPolyline([p0, p1], 1.1, 2.5);
        }
      }

      // 4. Twin pitched tensile screening tents
      const tents = buildScreeningTents(gate.screeningTentsPolygonXZ, '#d98ab8', safeCtx);
      if (tents) g.add(tents);

      registerPickable(g, 'bp-se-gate-2', safeCtx, featureIds);
      if (tentsCenter) {
        registerCenter('bp-se-gate-2', tentsCenter.x, 7, tentsCenter.z, 34, safeCtx, featureIds);
      }
      rootGroup.add(g);
    } else if (gate.id === 'gc-entrance-west' || gate.id === 'gc-entrance-east') {
      const center = getXZ(gate.centerXZ);
      const approach = getXZ(gate.approachXZ);
      if (!center) continue;
      const w = Number(gate.widthMeters) || 7.5;
      const rotY = approach ? Math.atan2(approach.x - center.x, approach.z - center.z) : Number(gate.rotationY) || 0;
      const isWest = gate.id === 'gc-entrance-west';
      const fid = isWest ? 'bp-gc-entrance-west' : 'bp-gc-entrance-east';

      const g = new THREE.Group();
      g.position.set(center.x, 0, center.z);
      g.rotation.y = rotY;

      const arch = buildTrussPortalArch(
        w + 1.0,
        5.4,
        'GOLDEN CIRCLE',
        isWest ? 'WEST WRISTBAND CHECK-IN' : 'EAST WRISTBAND CHECK-IN',
        '#0c130e',
        '#00FF00',
        safeCtx
      );
      g.add(arch);

      // 4 Wristband turnstile scanner pods under the gantry
      const podMat = new THREE.MeshStandardMaterial({ color: '#1c222b', roughness: 0.48, metalness: 0.55 });
      const ledPodMat = new THREE.MeshStandardMaterial({
        color: '#00FF00',
        emissive: '#00FF00',
        emissiveIntensity: 0.65,
      });
      safeCtx.nightMaterials.push({ mat: ledPodMat, baseIntensity: 1.3 });
      for (let k = -1.5; k <= 1.5; k += 1.0) {
        const px = k * (w * 0.24);
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 1.8), podMat);
        pod.position.set(px, 0.58, 0);
        g.add(pod);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.42), ledPodMat);
        cap.position.set(px, 1.2, 0.65);
        g.add(cap);
      }

      registerPickable(g, fid, safeCtx, featureIds);
      registerCenter(fid, center.x, 5.5, center.z, 14, safeCtx, featureIds);
      rootGroup.add(g);
    } else if (gate.id === 'vip-west-entrance') {
      const center = getXZ(gate.centerXZ);
      const approach = getXZ(gate.approachXZ);
      if (!center) continue;
      const w = Number(gate.widthMeters) || 10.0;
      const rotY = approach ? Math.atan2(approach.x - center.x, approach.z - center.z) : Number(gate.rotationY) || 1.2264;

      const g = new THREE.Group();
      g.position.set(center.x, 0, center.z);
      g.rotation.y = rotY;

      const arch = buildTrussPortalArch(
        w,
        6.2,
        'VIP · ULTRA VIP',
        'WEST CORRIDOR ENTRANCE',
        '#141826',
        '#ffc94d',
        safeCtx
      );
      g.add(arch);

      // Reception check-in hospitality desks + champagne-gold carpet pad
      const deskMat = new THREE.MeshStandardMaterial({ color: '#1a2030', roughness: 0.45 });
      const goldMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.35, metalness: 0.68 });
      const carpet = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.8, 0.1, 7.5),
        new THREE.MeshStandardMaterial({ color: '#3b254a', roughness: 0.85 })
      );
      carpet.position.set(0, 0.24, 0.8);
      g.add(carpet);

      for (const sx of [-2.4, 2.4]) {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.15, 1.1), deskMat);
        desk.position.set(sx, 0.65, 0);
        g.add(desk);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.14, 1.16), goldMat);
        trim.position.set(sx, 1.24, 0);
        g.add(trim);
      }

      if (approach) {
        addOverlayRibbon(corridorsOverlayGroup, [gate.approachXZ, gate.centerXZ], w * 0.72, '#ffc94d', 0.29);
      }

      registerPickable(g, 'bp-vip-entrance', safeCtx, featureIds);
      registerCenter('bp-vip-entrance', center.x, 6.5, center.z, 16, safeCtx, featureIds);
      rootGroup.add(g);
    }
  }

  return gateCount;
}

/* ============================================================================
 * Section 4: SW 104m 8-Bay Chevron Main Stage + Catwalk + B-Stage + FOH +
 *            4 Delay Towers + Backstage Trailers
 * ========================================================================== */

function buildMainStageComplex(bpLayout, rootGroup, safeCtx, featureIds) {
  const msc = bpLayout?.mainStageComplex;
  const center = getXZ(msc?.centerXZ);
  if (!msc || !center) return 0;

  const rotY = Number(msc.rotationY) || 2.7746;
  const dims = msc.dimensionsMeters || {};
  const coreWidth = Number(dims.coreChevronWidth) || 104.0;
  const deckDepth = Number(dims.deckDepth) || 22.0;

  const stageGroup = new THREE.Group();
  stageGroup.position.set(center.x, 0, center.z);
  stageGroup.rotation.y = rotY;

  const steelDark = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.48, metalness: 0.72 });
  const trussGrey = new THREE.MeshStandardMaterial({ color: '#454c59', roughness: 0.42, metalness: 0.78 });
  const outerWingMat = new THREE.MeshStandardMaterial({ color: '#21192f', roughness: 0.56, metalness: 0.48 });
  const stageDeckMat = new THREE.MeshStandardMaterial({ color: '#1a1d23', roughness: 0.68, metalness: 0.22 });
  const acidGreenMat = new THREE.MeshStandardMaterial({
    color: '#00FF00',
    emissive: '#00FF00',
    emissiveIntensity: 0.68,
    roughness: 0.28,
  });
  const magentaTrimMat = new THREE.MeshStandardMaterial({
    color: '#E24CF8',
    emissive: '#E24CF8',
    emissiveIntensity: 0.52,
    roughness: 0.32,
  });
  safeCtx.nightMaterials.push({ mat: acidGreenMat, baseIntensity: 1.25 });
  safeCtx.nightMaterials.push({ mat: magentaTrimMat, baseIntensity: 1.15 });

  // Animated panoramic UHD center screen
  const mainLED = safeCtx.makeAnimatedLED('BEACH, PLEASE!', 'MAIN STAGE · 2026', 'bp-main', 512, 256);
  safeCtx.animatedTextures.push(mainLED);
  const centerLedMat = new THREE.MeshStandardMaterial({
    map: mainLED.tex,
    emissive: '#ffffff',
    emissiveMap: mainLED.tex,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  safeCtx.nightMaterials.push({ mat: centerLedMat, baseIntensity: 1.38 });

  // Portrait animated equalizer LED wings (zero stretched text!)
  const wingLED = safeCtx.makeAnimatedLED('', '', 'bp-bars', 256, 512);
  safeCtx.animatedTextures.push(wingLED);
  const wingLedMat = new THREE.MeshStandardMaterial({
    map: wingLED.tex,
    emissive: '#ffffff',
    emissiveMap: wingLED.tex,
    emissiveIntensity: 0.88,
    roughness: 0.25,
  });
  safeCtx.nightMaterials.push({ mat: wingLedMat, baseIntensity: 1.32 });

  // 1. Main performance deck (104m x 22m) + stage front sub-bass array
  const deck = new THREE.Mesh(new THREE.BoxGeometry(coreWidth, 2.5, deckDepth), stageDeckMat);
  deck.position.set(0, 1.25, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  stageGroup.add(deck);

  const deckLip = new THREE.Mesh(new THREE.BoxGeometry(coreWidth, 0.22, 0.35), acidGreenMat);
  deckLip.position.set(0, 2.48, deckDepth * 0.5 + 0.02);
  stageGroup.add(deckLip);

  const subMat = new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.72 });
  for (let i = -7; i <= 7; i++) {
    if (i === 0) continue; // leave catwalk mouth clear
    const sub = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 1.3), subMat);
    sub.position.set(i * 5.8, 0.62, deckDepth * 0.5 + 0.85);
    stageGroup.add(sub);
  }

  // 2. Central stage house, roof canopy, panoramic UHD LED wall & layered chevron crest
  const centerHouse = new THREE.Mesh(new THREE.BoxGeometry(28, 22.5, 16), steelDark);
  centerHouse.position.set(0, 13.75, -2.5);
  centerHouse.castShadow = true;
  stageGroup.add(centerHouse);

  const centerRoof = new THREE.Mesh(new THREE.BoxGeometry(31, 2.4, 18.5), trussGrey);
  centerRoof.position.set(0, 26.2, -1.5);
  centerRoof.castShadow = true;
  stageGroup.add(centerRoof);

  const centerScreen = new THREE.Mesh(new THREE.PlaneGeometry(25, 16.0), centerLedMat);
  centerScreen.position.set(0, 12.8, 5.65);
  stageGroup.add(centerScreen);

  // Layered dark-steel + acid-green inverted chevron crest
  const crestFrame = new THREE.Mesh(new THREE.ConeGeometry(5.2, 6.0, 3), steelDark);
  crestFrame.rotation.x = Math.PI;
  crestFrame.rotation.y = Math.PI;
  crestFrame.position.set(0, 25.4, 6.0);
  stageGroup.add(crestFrame);

  const crestInner = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.0, 3), acidGreenMat);
  crestInner.rotation.x = Math.PI;
  crestInner.rotation.y = Math.PI;
  crestInner.position.set(0, 25.5, 6.36);
  stageGroup.add(crestInner);

  // 3. 8 Cantilevered V-Chevron architectural bays (4 West, 4 East)
  const baySpecs = [
    { x: 18.5, yH: 25.5, w: 13.0, d: 13.0, zOff: 2.2, ang: -0.28 },
    { x: 30.5, yH: 23.0, w: 12.0, d: 12.0, zOff: 0.5, ang: 0.28 },
    { x: 41.5, yH: 20.0, w: 11.0, d: 11.0, zOff: -1.2, ang: -0.26 },
    { x: 50.5, yH: 17.0, w: 9.8, d: 10.0, zOff: -3.0, ang: 0.26 },
  ];
  for (const side of [-1, 1]) {
    for (const bay of baySpecs) {
      const bx = side * bay.x;
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(bay.w * 0.72, bay.yH, bay.d * 0.68), steelDark);
      pylon.position.set(bx, bay.yH * 0.5 + 2.4, bay.zOff - 1.5);
      pylon.rotation.y = side * bay.ang;
      pylon.castShadow = true;
      stageGroup.add(pylon);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(bay.w, 3.2, bay.d), trussGrey);
      hood.position.set(bx, bay.yH + 1.8, bay.zOff + 1.2);
      hood.rotation.y = side * bay.ang;
      hood.castShadow = true;
      stageGroup.add(hood);

      const bayLed = new THREE.Mesh(new THREE.PlaneGeometry(bay.w * 0.72, bay.yH * 0.58), wingLedMat);
      bayLed.position.set(bx, bay.yH * 0.48 + 2.4, bay.zOff + bay.d * 0.36);
      bayLed.rotation.y = side * bay.ang;
      stageGroup.add(bayLed);

      const spire = new THREE.Mesh(new THREE.BoxGeometry(1.8, 4.2, 2.2), trussGrey);
      spire.position.set(bx, bay.yH + 5.2, bay.zOff);
      stageGroup.add(spire);
    }

    // Extended outer stepped dark-purple lighting/PA truss wings spanning out to 152m
    const outerWing1 = new THREE.Mesh(new THREE.BoxGeometry(12.0, 12.5, 9.0), outerWingMat);
    outerWing1.position.set(side * 60.5, 6.25, -4.5);
    outerWing1.rotation.y = side * -0.18;
    outerWing1.castShadow = true;
    stageGroup.add(outerWing1);

    const outerWing2 = new THREE.Mesh(new THREE.BoxGeometry(10.0, 8.8, 7.6), outerWingMat);
    outerWing2.position.set(side * 70.0, 4.4, -5.8);
    outerWing2.rotation.y = side * -0.22;
    outerWing2.castShadow = true;
    stageGroup.add(outerWing2);
  }

  // 4. Soft gradient Claypaky skybeams
  const { beamGroup, beams } = safeCtx.createBeamCones(6, 84, 27, ['#ffffff', '#94f794', '#e896ff', '#ffffff']);
  beamGroup.position.z = 2.0;
  stageGroup.add(beamGroup);
  safeCtx.beamGroups.push(beamGroup);
  safeCtx.updaters.push((dt, elapsed) => {
    for (const b of beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 0.92 + b.phase) * 0.36 * b.dir;
    }
  });

  // 5. Catwalk & Octagonal B-Stage placed directly from calibrated world coords
  const catBase = getXZ(msc.catwalk?.baseXZ);
  const catTip = getXZ(msc.catwalk?.tipXZ);
  if (catBase && catTip) {
    const catLen = Math.hypot(catTip.x - catBase.x, catTip.z - catBase.z) + 2.0;
    const catW = Number(msc.catwalk.widthMeters) || 4.2;
    const catH = Number(msc.catwalk.heightMeters) || 1.9;
    const catRotY = Math.atan2(catTip.x - catBase.x, catTip.z - catBase.z);

    const catGroup = new THREE.Group();
    catGroup.position.set((catBase.x + catTip.x) * 0.5, 0, (catBase.z + catTip.z) * 0.5);
    catGroup.rotation.y = catRotY;

    const catDeck = new THREE.Mesh(new THREE.BoxGeometry(catW, catH, catLen), stageDeckMat);
    catDeck.position.y = catH * 0.5;
    catDeck.castShadow = true;
    catDeck.receiveShadow = true;
    catGroup.add(catDeck);

    // Subtle center walkway inlay seam & sleek steel kickrails with crisp magenta edge stripes
    const runnerTrimMat = new THREE.MeshStandardMaterial({
      color: '#1b9e3e',
      emissive: '#147d31',
      emissiveIntensity: 0.22,
      roughness: 0.42,
    });
    safeCtx.nightMaterials.push({ mat: runnerTrimMat, baseIntensity: 0.56 });

    const catRunner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.04, catLen - 0.6), runnerTrimMat);
    catRunner.position.y = catH + 0.01;
    catGroup.add(catRunner);

    for (const side of [-1, 1]) {
      const kickRail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, catLen), steelDark);
      kickRail.position.set(side * (catW * 0.5 - 0.06), catH + 0.06, 0);
      catGroup.add(kickRail);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, catLen), magentaTrimMat);
      edge.position.set(side * (catW * 0.5 + 0.02), catH + 0.08, 0);
      catGroup.add(edge);
    }

    registerPickable(catGroup, 'bp-main-stage', safeCtx, featureIds);
    rootGroup.add(catGroup);
  }

  const bStageCenter = getXZ(msc.bStage?.centerXZ);
  if (bStageCenter) {
    const bRad = Number(msc.bStage.radiusMeters) || 5.8;
    const bH = Number(msc.bStage.heightMeters) || 2.0;
    const bGroup = new THREE.Group();
    bGroup.position.set(bStageCenter.x, 0, bStageCenter.z);
    bGroup.rotation.y = rotY;

    const octDeck = new THREE.Mesh(new THREE.CylinderGeometry(bRad - 0.15, bRad, bH, 8), stageDeckMat);
    octDeck.position.y = bH * 0.5;
    octDeck.castShadow = true;
    octDeck.receiveShadow = true;
    bGroup.add(octDeck);

    const bRimMat = new THREE.MeshStandardMaterial({
      color: '#1b9e3e',
      emissive: '#147d31',
      emissiveIntensity: 0.2,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    safeCtx.nightMaterials.push({ mat: bRimMat, baseIntensity: 0.56 });

    // Hollow outer vertical fascia band (zero solid top/bottom cap covering deck!)
    const octFascia = new THREE.Mesh(
      new THREE.CylinderGeometry(bRad - 0.04, bRad + 0.04, 0.26, 8, 1, true),
      bRimMat
    );
    octFascia.position.y = bH - 0.12;
    bGroup.add(octFascia);

    // Thin hollow octagonal perimeter top bezel ring aligned with octDeck vertices
    const octBezel = new THREE.Mesh(new THREE.RingGeometry(bRad - 0.42, bRad - 0.08, 8), bRimMat);
    octBezel.rotation.x = -Math.PI / 2;
    octBezel.position.y = bH + 0.015;
    bGroup.add(octBezel);

    registerPickable(bGroup, 'bp-main-stage', safeCtx, featureIds);
    rootGroup.add(bGroup);
  }

  registerPickable(stageGroup, 'bp-main-stage', safeCtx, featureIds);
  registerCenter('bp-main-stage', center.x, 22, center.z, 64, safeCtx, featureIds);
  rootGroup.add(stageGroup);

  // 6. 2-Story FOH Mixing & Broadcast Tower (bp-foh)
  const fohCenter = getXZ(msc.fohTower?.centerXZ);
  if (fohCenter) {
    const fw = Number(msc.fohTower.widthMeters) || 12.0;
    const fd = Number(msc.fohTower.depthMeters) || 7.0;
    const fh = Number(msc.fohTower.heightMeters) || 7.6;
    const fRot = Number(msc.fohTower.rotationY) || rotY;

    const fohGroup = new THREE.Group();
    fohGroup.position.set(fohCenter.x, 0, fohCenter.z);
    fohGroup.rotation.y = fRot;

    // Ground level technical bay
    const level1 = new THREE.Mesh(new THREE.BoxGeometry(fw, fh * 0.5, fd), steelDark);
    level1.position.y = fh * 0.25;
    level1.castShadow = true;
    level1.receiveShadow = true;
    fohGroup.add(level1);

    // 2nd story mixing & GrandMA3 lighting deck with recessed glass booth
    const level2Back = new THREE.Mesh(new THREE.BoxGeometry(fw, fh * 0.48, fd * 0.55), trussGrey);
    level2Back.position.set(0, fh * 0.74, fd * 0.2);
    level2Back.castShadow = true;
    fohGroup.add(level2Back);

    const consoleGlow = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      emissive: '#38bdf8',
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    safeCtx.nightMaterials.push({ mat: consoleGlow, baseIntensity: 1.15 });
    const boothFace = new THREE.Mesh(new THREE.BoxGeometry(fw - 1.4, fh * 0.34, 0.3), consoleGlow);
    boothFace.position.set(0, fh * 0.72, -fd * 0.35);
    fohGroup.add(boothFace);

    // Corner columns & cantilevered roof canopy
    for (const sx of [-fw * 0.47, fw * 0.47]) {
      for (const sz of [-fd * 0.45, fd * 0.45]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.35, fh + 0.4, 0.35), trussGrey);
        col.position.set(sx, fh * 0.5 + 0.2, sz);
        fohGroup.add(col);
      }
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(fw + 1.4, 0.55, fd + 1.4), steelDark);
    roof.position.y = fh + 0.35;
    roof.castShadow = true;
    fohGroup.add(roof);

    // Roof broadcast camera & comms mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.2, 6), trussGrey);
    mast.position.set(0, fh + 2.1, 0);
    fohGroup.add(mast);

    registerPickable(fohGroup, 'bp-foh', safeCtx, featureIds);
    registerCenter('bp-foh', fohCenter.x, fh + 1.5, fohCenter.z, 14, safeCtx, featureIds);
    rootGroup.add(fohGroup);
  }

  // 7. Four Symmetrical Audio/Lighting Delay Towers
  const delayTowers = Array.isArray(msc.delayTowers) ? msc.delayTowers : [];
  for (const dt of delayTowers) {
    const pos = getXZ(dt?.centerXZ);
    if (!pos) continue;
    const tw = Array.isArray(dt.footprintMeters) ? Number(dt.footprintMeters[0]) || 2.6 : 2.6;
    const td = Array.isArray(dt.footprintMeters) ? Number(dt.footprintMeters[1]) || 2.6 : 2.6;
    const th = Number(dt.heightMeters) || 16.0;
    const dRot = Number(dt.rotationY) || rotY;

    const tGroup = new THREE.Group();
    tGroup.position.set(pos.x, 0, pos.z);
    tGroup.rotation.y = dRot;

    // Ballast base plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.9, 1.1, td + 0.9), steelDark);
    plinth.position.y = 0.55;
    plinth.castShadow = true;
    tGroup.add(plinth);

    // 4-leg open lattice steel truss tower
    for (const sx of [-tw * 0.42, tw * 0.42]) {
      for (const sz of [-td * 0.42, td * 0.42]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, th, 0.22), trussGrey);
        leg.position.set(sx, th * 0.5 + 0.4, sz);
        leg.castShadow = true;
        tGroup.add(leg);
      }
    }
    for (let fy = 3.5; fy <= th; fy += 3.5) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.2, td), trussGrey);
      collar.position.y = fy;
      tGroup.add(collar);
    }

    // Top lighting crossbar + hung line-array speaker cluster facing audience (+Z)
    const bar = new THREE.Mesh(new THREE.BoxGeometry(tw + 2.6, 0.35, 0.4), steelDark);
    bar.position.set(0, th + 0.5, 0);
    tGroup.add(bar);

    const spkArray = new THREE.Mesh(new THREE.BoxGeometry(1.7, 3.8, 1.2), subMat);
    spkArray.position.set(0, th - 2.6, td * 0.55);
    spkArray.rotation.x = 0.1;
    tGroup.add(spkArray);

    registerPickable(tGroup, 'bp-foh', safeCtx, featureIds);
    rootGroup.add(tGroup);
  }

  // 8. Backstage Production Trailers & Artist Hospitality Compound (bp-backstage)
  const backstage = msc.backstageCompound;
  const trailers = Array.isArray(backstage?.trailers) ? backstage.trailers : [];
  if (trailers.length) {
    const bsGroup = new THREE.Group();
    const trailerWhite = new THREE.MeshStandardMaterial({ color: '#e2e6ec', roughness: 0.45, metalness: 0.18 });
    const trailerDark = new THREE.MeshStandardMaterial({ color: '#262b36', roughness: 0.65, metalness: 0.25 });
    const acMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.5 });

    // Subtle gravel compound pad
    const compRing = toRing(backstage.polygonXZ);
    if (compRing.length >= 3) {
      const pad = new THREE.Mesh(
        createPolygonGeometry(compRing, 0),
        new THREE.MeshStandardMaterial({ color: '#2b2f38', roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1 })
      );
      pad.position.y = 0.22;
      pad.receiveShadow = true;
      bsGroup.add(pad);
    }

    trailers.forEach((tr, idx) => {
      const p = getXZ(tr?.centerXZ);
      if (!p) return;
      const w = Number(tr.widthMeters) || 9.5;
      const d = Number(tr.depthMeters) || 4.2;
      const h = Number(tr.heightMeters) || 3.2;
      const tRot = Number(tr.rotationY) || rotY;

      const unit = new THREE.Group();
      unit.position.set(p.x, 0, p.z);
      unit.rotation.y = tRot;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), idx % 2 === 0 ? trailerWhite : trailerDark);
      body.position.y = h * 0.5 + 0.3;
      body.castShadow = true;
      body.receiveShadow = true;
      unit.add(body);

      // Rooftop HVAC unit
      const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 1.1), acMat);
      hvac.position.set(w * 0.22, h + 0.5, 0);
      unit.add(hvac);

      bsGroup.add(unit);
    });

    const bsCenter = getXZ(backstage.centerXZ) || getXZ(trailers[0].centerXZ);
    registerPickable(bsGroup, 'bp-backstage', safeCtx, featureIds);
    if (bsCenter) {
      registerCenter('bp-backstage', bsCenter.x, 8, bsCenter.z, 44, safeCtx, featureIds);
    }
    rootGroup.add(bsGroup);
  }

  return 1;
}

/* ============================================================================
 * Section 5: Golden Circle Pit & Checkered Architectural Approach Carpet
 * ========================================================================== */

function buildGoldenCircle(bpLayout, rootGroup, corridorsOverlayGroup, safeCtx, featureIds) {
  const gc = bpLayout?.goldenCircle;
  if (!gc) return;

  const g = new THREE.Group();

  // 1. Golden Circle pit subtle architectural ground delineation
  const pitRing = toRing(gc.polygonXZ);
  if (pitRing.length >= 3) {
    const pitGeo = createPolygonGeometry(pitRing, 0);
    const pitMat = new THREE.MeshStandardMaterial({
      color: '#1b2b1f',
      transparent: true,
      opacity: 0.24,
      roughness: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.position.y = 0.24;
    g.add(pitMesh);

    addOverlayPolygon(corridorsOverlayGroup, gc.polygonXZ, '#00ff00', 0.29);
  }

  // 2. Checkered architectural approach walkway (surf-151 -> Golden Circle gates / B-Stage)
  const carpetPts = toRing(gc.checkeredApproachCarpetXZ);
  if (carpetPts.length >= 4) {
    const carpetTex = makeCheckeredCarpetTexture();
    const quadGeo = createQuadGeometry(carpetPts, 1, 1);
    if (quadGeo) {
      const carpetMat = new THREE.MeshStandardMaterial({
        map: carpetTex || null,
        color: '#ffffff',
        roughness: 0.82,
        metalness: 0.04,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const carpetMesh = new THREE.Mesh(quadGeo, carpetMat);
      carpetMesh.position.y = 0.255;
      carpetMesh.receiveShadow = true;
      g.add(carpetMesh);
    }

    // Subtle limestone side border curbs along the two long walkway edges (0->3 and 1->2)
    const curbMat = new THREE.MeshStandardMaterial({ color: '#c4cad4', roughness: 0.72 });
    const sidePairs = [
      [carpetPts[0], carpetPts[3]],
      [carpetPts[1], carpetPts[2]],
    ];
    for (const [p, q] of sidePairs) {
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.42), curbMat);
      curb.position.set((p.x + q.x) * 0.5, 0.24, (p.z + q.z) * 0.5);
      curb.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x);
      g.add(curb);
    }
  }

  const gcCenter = getXZ(gc.centerXZ);
  registerPickable(g, 'bp-golden-circle', safeCtx, featureIds);
  if (gcCenter) {
    registerCenter('bp-golden-circle', gcCenter.x, 5, gcCenter.z, 38, safeCtx, featureIds);
  }
  rootGroup.add(g);
}

/* ============================================================================
 * Section 6: 3-Tier West VIP & Ultra VIP Grandstand + Glo Pavilion + Amenities
 * ========================================================================== */

function buildWestVipComplex(bpLayout, batcher, rootGroup, safeCtx, featureIds) {
  const vip = bpLayout?.westVipComplex;
  const deck = vip?.grandstandDeck;
  const deckCenter = getXZ(deck?.centerXZ || vip?.centerXZ);
  if (!vip || !deckCenter) return;

  const rotY = Number(vip.rotationY) || 1.2264;
  const length = Number(deck?.lengthMeters) || 92.0;
  const depth = Number(deck?.depthMeters) || 28.0;
  const tiers = Array.isArray(deck?.tiers) && deck.tiers.length
    ? deck.tiers
    : [
        { tier: 1, elevationMeters: 2.6, depthMeters: 28.0 },
        { tier: 2, elevationMeters: 4.5, depthMeters: 20.2 },
        { tier: 3, elevationMeters: 6.4, depthMeters: 12.4 },
      ];

  const g = new THREE.Group();
  g.position.set(deckCenter.x, 0, deckCenter.z);
  g.rotation.y = rotY;

  const navyMat = new THREE.MeshStandardMaterial({ color: '#141a29', roughness: 0.54, metalness: 0.28 });
  const floorMat = new THREE.MeshStandardMaterial({ color: '#1f232e', roughness: 0.72, metalness: 0.14 });
  const goldSlatMat = new THREE.MeshStandardMaterial({ color: '#c49642', roughness: 0.36, metalness: 0.62 });
  const glassRailMat = new THREE.MeshStandardMaterial({
    color: '#dbeafe',
    transparent: true,
    opacity: 0.32,
    roughness: 0.16,
    metalness: 0.2,
  });
  const warmAmberMat = new THREE.MeshStandardMaterial({
    color: '#ffe6b0',
    emissive: '#f5b85c',
    emissiveIntensity: 0.58,
    roughness: 0.26,
  });
  safeCtx.nightMaterials.push({ mat: warmAmberMat, baseIntensity: 1.2 });

  // 1. Champagne-gold architectural slat substructure facing ESE (+Z)
  const baseH = Number(tiers[0].elevationMeters) || 2.6;
  const baseWall = new THREE.Mesh(new THREE.BoxGeometry(length, baseH, depth), goldSlatMat);
  baseWall.position.set(0, baseH * 0.5, 0);
  baseWall.castShadow = true;
  baseWall.receiveShadow = true;
  g.add(baseWall);

  // 2. Three cascading elevated grandstand decks back-aligned to west railway side (-depth/2)
  let prevElev = 0;
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    const elev = Number(t.elevationMeters) || 2.6 + i * 1.9;
    const td = Math.min(depth, Number(t.depthMeters) || depth * (1 - i * 0.28));
    const slabH = Math.max(1.2, elev - prevElev);
    const tw = length - i * 1.2;
    const zCenter = -depth * 0.5 + td * 0.5;
    const frontZ = zCenter + td * 0.5;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(tw, slabH, td), navyMat);
    slab.position.set(0, elev - slabH * 0.5, zCenter);
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(tw - 0.4, 0.12, td - 0.3), floorMat);
    floor.position.set(0, elev + 0.05, zCenter);
    floor.receiveShadow = true;
    g.add(floor);

    // Warm amber step riser trim
    const trim = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.16, 0.2), warmAmberMat);
    trim.position.set(0, elev + 0.09, frontZ - 0.04);
    g.add(trim);

    // Glass & gold top balustrade
    const glass = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.96, 0.1), glassRailMat);
    glass.position.set(0, elev + 0.56, frontZ - 0.14);
    g.add(glass);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(tw, 0.08, 0.18), goldSlatMat);
    cap.position.set(0, elev + 1.06, frontZ - 0.14);
    g.add(cap);

    prevElev = elev;
  }

  // 3. Backlit VIP cocktail bars on upper Ultra VIP terrace
  const topElev = Number(tiers[tiers.length - 1].elevationMeters) || 6.4;
  for (const bx of [-length * 0.28, 0, length * 0.28]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.2, 2.2), warmAmberMat);
    bar.position.set(bx, topElev + 0.65, -depth * 0.36);
    g.add(bar);
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.14, 2.5), navyMat);
    barTop.position.set(bx, topElev + 1.3, -depth * 0.36);
    g.add(barTop);
  }

  // 4. Overhead tungsten catenary string lights spanning the VIP terrace
  const poleMat = new THREE.MeshStandardMaterial({ color: '#262b36', metalness: 0.72, roughness: 0.4 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#ffefc2',
    emissive: '#ffb84d',
    emissiveIntensity: 0.9,
  });
  safeCtx.nightMaterials.push({ mat: bulbMat, baseIntensity: 1.45 });

  for (const px of [-length * 0.44, -length * 0.15, length * 0.15, length * 0.44]) {
    const backPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 6.0, 6), poleMat);
    backPole.position.set(px, topElev + 3.0, -depth * 0.44);
    g.add(backPole);

    const frontPole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.8, 6), poleMat);
    frontPole.position.set(px, baseH + 2.9, depth * 0.44);
    g.add(frontPole);

    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(px, topElev + 5.9, -depth * 0.44),
      new THREE.Vector3(px, topElev + 3.2, 0),
      new THREE.Vector3(px, baseH + 5.7, depth * 0.44)
    );
    const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.04, 4, false), poleMat);
    g.add(wire);

    for (let k = 1; k <= 5; k++) {
      const pt = curve.getPoint(k / 6);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), bulbMat);
      bulb.position.copy(pt);
      g.add(bulb);
    }
  }

  // 5. Sleek circular Glo VIP Lounge Pavilion integrated on Tier 2/3 center-north deck
  const gloPav = new THREE.Group();
  gloPav.position.set(length * 0.06, topElev + 0.05, -depth * 0.24);
  const gloBody = new THREE.Mesh(
    new THREE.CylinderGeometry(4.4, 4.6, 3.1, 24),
    new THREE.MeshStandardMaterial({ color: '#111622', roughness: 0.35, metalness: 0.55 })
  );
  gloBody.position.y = 1.55;
  gloBody.castShadow = true;
  gloPav.add(gloBody);

  const gloRingMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#38bdf8',
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  safeCtx.nightMaterials.push({ mat: gloRingMat, baseIntensity: 1.35 });
  const gloRing = new THREE.Mesh(new THREE.TorusGeometry(4.52, 0.16, 8, 28), gloRingMat);
  gloRing.rotation.x = Math.PI / 2;
  gloRing.position.y = 3.15;
  gloPav.add(gloRing);

  const gloTex = makeGloBadgeTexture('glo');
  if (gloTex) {
    const gloCap = new THREE.Mesh(
      new THREE.CircleGeometry(4.1, 24),
      new THREE.MeshStandardMaterial({
        map: gloTex,
        emissive: '#ffffff',
        emissiveMap: gloTex,
        emissiveIntensity: 0.42,
        roughness: 0.3,
      })
    );
    gloCap.rotation.x = -Math.PI / 2;
    gloCap.position.y = 3.22;
    gloPav.add(gloCap);
  }
  g.add(gloPav);

  // 6. Instanced VIP lounge table & sofa seating rows across Tiers 1, 2 & 3 (converted to world space)
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  const toWorld = (lx, lz) => ({
    x: deckCenter.x + lx * cosR + lz * sinR,
    z: deckCenter.z - lx * sinR + lz * cosR,
  });

  for (let i = 0; i < 6; i++) {
    const lx = -length * 0.36 + (i / 5) * (length * 0.72);
    // Tier 1 front lounge tables
    const w1 = toWorld(lx, depth * 0.32);
    batcher.addVipLoungeSet(w1.x, baseH + 0.08, w1.z, rotY);
    // Tier 2 mid VIP table terrace
    const w2 = toWorld(lx, 0.4);
    batcher.addVipLoungeSet(w2.x, Number(tiers[1]?.elevationMeters) || 4.58, w2.z, rotY);
  }

  // Framing palms at north & south VIP deck ends
  for (const side of [-1, 1]) {
    for (const lz of [-depth * 0.38, depth * 0.38]) {
      const wp = toWorld(side * (length * 0.5 + 2.4), lz);
      batcher.addPalmTree(wp.x, wp.z, 6.8 + (side > 0 ? 0.6 : 0), side * 2 + lz);
    }
  }

  registerPickable(g, 'bp-vip-west', safeCtx, featureIds);
  registerCenter('bp-vip-west', deckCenter.x, 10, deckCenter.z, 48, safeCtx, featureIds);
  rootGroup.add(g);

  // 7. Dedicated VIP Amenities from westVipComplex.amenities (private WC, west check-in bar, east front bars)
  const amenities = vip.amenities || {};
  const amenGroup = new THREE.Group();

  const wcPos = getXZ(amenities.privateWcXZ);
  if (wcPos) {
    const wcBox = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.2, 4.4), navyMat);
    wcBox.position.set(wcPos.x, 1.6, wcPos.z);
    wcBox.rotation.y = rotY;
    wcBox.castShadow = true;
    amenGroup.add(wcBox);
    const wcTrim = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.3, 4.6), goldSlatMat);
    wcTrim.position.set(wcPos.x, 3.3, wcPos.z);
    wcTrim.rotation.y = rotY;
    amenGroup.add(wcTrim);
  }

  const westBarPos = getXZ(amenities.westCheckInBarXZ);
  if (westBarPos) {
    const wb = new THREE.Mesh(new THREE.BoxGeometry(8.5, 3.0, 4.0), new THREE.MeshStandardMaterial({ color: '#4a1d5a', roughness: 0.5 }));
    wb.position.set(westBarPos.x, 1.5, westBarPos.z);
    wb.rotation.y = rotY;
    wb.castShadow = true;
    amenGroup.add(wb);
  }

  const eastBars = Array.isArray(amenities.eastFrontBarsXZ) ? amenities.eastFrontBarsXZ : [];
  for (const eb of eastBars) {
    const p = getXZ(eb);
    if (!p) continue;
    const barUnit = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.8, 3.6), new THREE.MeshStandardMaterial({ color: '#3b1e54', roughness: 0.5 }));
    barUnit.position.set(p.x, 1.4, p.z);
    barUnit.rotation.y = rotY;
    barUnit.castShadow = true;
    amenGroup.add(barUnit);
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.25, 3.8), warmAmberMat);
    roofTrim.position.set(p.x, 2.9, p.z);
    roofTrim.rotation.y = rotY;
    amenGroup.add(roofTrim);
  }

  if (amenGroup.children.length) {
    registerPickable(amenGroup, 'bp-vip-west', safeCtx, featureIds);
    rootGroup.add(amenGroup);
  }
}

/* ============================================================================
 * Section 7: 100% Open-Front Nibiru Arena (nib-155) + Palms + Flanking UVIP/VIP+Glo + Stage 3
 * ========================================================================== */

function buildNibiruArenaOpenZone(bpLayout, batcher, rootGroup, safeCtx, featureIds) {
  const arena = bpLayout?.nibiruArenaOpenZone;
  if (!arena) return 0;

  // Strictly enforce ZERO north blocking wall & ZERO north overhead arch!
  const g = new THREE.Group();

  // 1. Subtle ground emblem swirl disc in the open beige courtyard
  const swirlPos = getXZ(arena.groundEmblemSwirlCenterXZ);
  if (swirlPos) {
    const swirlTex = makeSwirlEmblemTexture();
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(15.5, 48),
      new THREE.MeshStandardMaterial({
        map: swirlTex || null,
        color: '#ffffff',
        transparent: true,
        opacity: 0.72,
        roughness: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(swirlPos.x, 0.26, swirlPos.z);
    g.add(disc);
  }

  // 2. Palm clusters inside open plaza (2 clusters x 5 palms = 10 instanced palms)
  const clusters = Array.isArray(arena.palmClustersInsidePlaza) ? arena.palmClustersInsidePlaza : [];
  const planterMat = new THREE.MeshStandardMaterial({ color: '#c9c2b4', roughness: 0.85 });
  const soilMat = new THREE.MeshStandardMaterial({ color: '#46382b', roughness: 0.95 });

  clusters.forEach((cl, cIdx) => {
    const cPos = getXZ(cl?.centerXZ);
    if (!cPos) return;
    const count = Math.max(1, Number(cl.palmCount) || 5);
    const rad = Number(cl.radiusMeters) || 8.5;

    // Low circular limestone planter island
    const planter = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.56, rad * 0.62, 0.55, 24), planterMat);
    planter.position.set(cPos.x, 0.28, cPos.z);
    planter.receiveShadow = true;
    g.add(planter);

    const soil = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.5, rad * 0.5, 0.58, 24), soilMat);
    soil.position.set(cPos.x, 0.29, cPos.z);
    g.add(soil);

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + cIdx * 0.5;
      const dist = i === 0 ? 0.6 : rad * 0.34;
      const px = cPos.x + Math.cos(ang) * dist;
      const pz = cPos.z + Math.sin(ang) * dist;
      batcher.addPalmTree(px, pz, 6.8 + (i % 3) * 0.95, cIdx * 7 + i * 1.3);
    }
  });

  // 3. Flanking UVIP (nib-009), House of Glo (nib-011), VIP (nib-010) & East Arena WC Block
  const flanks = arena.flankingZones || {};
  const darkMat = new THREE.MeshStandardMaterial({ color: '#141720', roughness: 0.52, metalness: 0.38 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#cfa049', roughness: 0.35, metalness: 0.65 });
  const gloGlowMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#38bdf8',
    emissiveIntensity: 0.65,
  });
  safeCtx.nightMaterials.push({ mat: gloGlowMat, baseIntensity: 1.25 });

  // House of Glo circular hospitality pavilion at nib-011
  const gloPos = getXZ(flanks.westHouseOfGlo?.centerXZ);
  if (gloPos) {
    const gloGroup = new THREE.Group();
    gloGroup.position.set(gloPos.x, 0, gloPos.z);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.6, 4.2, 24), darkMat);
    drum.position.y = 2.1;
    drum.castShadow = true;
    gloGroup.add(drum);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.55, 0.18, 8, 32), gloGlowMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 4.25;
    gloGroup.add(ring);

    const gTex = makeGloBadgeTexture('G');
    if (gTex) {
      const top = new THREE.Mesh(
        new THREE.CircleGeometry(6.0, 24),
        new THREE.MeshStandardMaterial({ map: gTex, emissive: '#ffffff', emissiveMap: gTex, emissiveIntensity: 0.4 })
      );
      top.rotation.x = -Math.PI / 2;
      top.position.y = 4.32;
      gloGroup.add(top);
    }
    g.add(gloGroup);
  }

  // Flanking UVIP (west) & VIP (east) Glo lounge canopy accents
  for (const key of ['westUltraVip', 'eastVip']) {
    const zone = flanks[key];
    const p = getXZ(zone?.centerXZ);
    if (!p) continue;
    const lounge = new THREE.Group();
    lounge.position.set(p.x, 0, p.z);
    lounge.rotation.y = Number(arena.stage?.rotationY) || 2.7953;

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.35, 8.5), darkMat);
    canopy.position.set(0, 7.6, 0);
    lounge.add(canopy);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(16.2, 0.22, 8.7), key === 'westUltraVip' ? goldMat : gloGlowMat);
    fascia.position.set(0, 7.85, 0);
    lounge.add(fascia);
    g.add(lounge);
  }

  // East Arena WC Block
  const wcPos = getXZ(flanks.eastRestrooms?.centerXZ);
  if (wcPos) {
    const wc = new THREE.Mesh(new THREE.BoxGeometry(9.5, 3.2, 4.6), new THREE.MeshStandardMaterial({ color: '#d8e0e8', roughness: 0.58 }));
    wc.position.set(wcPos.x, 1.6, wcPos.z);
    wc.rotation.y = 1.2;
    wc.castShadow = true;
    g.add(wc);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(9.7, 0.28, 4.8), new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.48 }));
    cap.position.set(wcPos.x, 3.3, wcPos.z);
    cap.rotation.y = 1.2;
    g.add(cap);
  }

  // 4. Nibiru Arena Stage 3 BP 2026 Acid-Green & Black Concert Rig
  let builtStage = 0;
  const st = arena.stage;
  const stPos = getXZ(st?.centerXZ);
  if (stPos) {
    const stGroup = new THREE.Group();
    stGroup.position.set(stPos.x, 0, stPos.z);
    stGroup.rotation.y = Number(st.rotationY) || 2.7953;

    const primaryHex = st.bpSkinColors?.primaryHex || '#00FF00';
    const structHex = st.bpSkinColors?.structureHex || '#111318';
    const stDarkMat = new THREE.MeshStandardMaterial({ color: structHex, roughness: 0.52, metalness: 0.58 });
    const stTrussMat = new THREE.MeshStandardMaterial({ color: '#454c58', roughness: 0.42, metalness: 0.74 });
    const stAccentMat = new THREE.MeshStandardMaterial({
      color: primaryHex,
      emissive: primaryHex,
      emissiveIntensity: 0.68,
      roughness: 0.28,
    });
    safeCtx.nightMaterials.push({ mat: stAccentMat, baseIntensity: 1.28 });

    const deck = new THREE.Mesh(new THREE.BoxGeometry(54, 2.2, 20), stDarkMat);
    deck.position.set(0, 1.1, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    stGroup.add(deck);

    // Acid-green stage lip
    const lip = new THREE.Mesh(new THREE.BoxGeometry(54.2, 0.22, 0.32), stAccentMat);
    lip.position.set(0, 2.25, 10.05);
    stGroup.add(lip);

    // BP 2026 Stage 3 LED backdrop + iconic portal ring in matte-black & acid-green
    const stage3LED = safeCtx.makeAnimatedLED('NIBIRU ARENA', 'STAGE 3 · BEACH, PLEASE! 2026', 'bp-main', 512, 256);
    safeCtx.animatedTextures.push(stage3LED);
    const s3LedMat = new THREE.MeshStandardMaterial({
      map: stage3LED.tex,
      emissive: '#ffffff',
      emissiveMap: stage3LED.tex,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });
    safeCtx.nightMaterials.push({ mat: s3LedMat, baseIntensity: 1.35 });

    const ringY = 11.4;
    const rearZ = -5.5;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(7.6, 40), s3LedMat);
    disc.position.set(0, ringY, rearZ + 0.35);
    stGroup.add(disc);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(8.5, 0.55, 10, 44), stDarkMat);
    outerRing.position.set(0, ringY, rearZ);
    outerRing.castShadow = true;
    stGroup.add(outerRing);

    const greenRing = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.24, 8, 44), stAccentMat);
    greenRing.position.set(0, ringY, rearZ + 0.12);
    stGroup.add(greenRing);

    // Flanking stepped LED wings + twin truss PA towers
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(13.5, 11.2, 3.2), stDarkMat);
      wing.position.set(side * 19.5, 7.8, rearZ);
      wing.castShadow = true;
      stGroup.add(wing);

      const wingFace = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 9.6), s3LedMat);
      wingFace.position.set(side * 19.5, 7.8, rearZ + 1.66);
      stGroup.add(wingFace);

      const paTower = new THREE.Mesh(new THREE.BoxGeometry(2.2, 16.0, 2.2), stTrussMat);
      paTower.position.set(side * 11.8, 8.0, rearZ + 1.2);
      stGroup.add(paTower);
    }

    const { beamGroup, beams } = safeCtx.createBeamCones(4, 30, 16.5, ['#ffffff', '#00FF00', '#E24CF8', '#ffffff']);
    beamGroup.position.z = rearZ + 1.4;
    stGroup.add(beamGroup);
    safeCtx.beamGroups.push(beamGroup);
    safeCtx.updaters.push((dt, elapsed) => {
      for (const b of beams) {
        b.pivot.rotation.z = Math.sin(elapsed * 0.88 + b.phase) * 0.34 * b.dir;
      }
    });

    registerPickable(stGroup, 'bp-nibiru-arena-stage', safeCtx, featureIds);
    registerCenter('bp-nibiru-arena-stage', stPos.x, 14, stPos.z, 34, safeCtx, featureIds);
    rootGroup.add(stGroup);
    builtStage = 1;
  }

  rootGroup.add(g);
  return builtStage;
}

/* ============================================================================
 * Section 8: NE Essence Stage Cliffside Zone (bp-essence-stage / nib-350)
 * ========================================================================== */

function buildEssenceStage(bpLayout, rootGroup, safeCtx, featureIds) {
  const es = bpLayout?.essenceStage;
  const center = getXZ(es?.centerXZ);
  if (!es || !center) return 0;

  const rotY = Number(es.rotationY) || -0.9676;
  const dims = es.dimensionsMeters || {};
  const width = Math.min(44, Number(dims.width) || 42.0);
  const depth = Math.min(20, Number(dims.depth) || 18.0);
  const towerH = Number(dims.trussTowerHeight) || 21.0;

  const primaryHex = es.bpSkinColors?.primaryHex || '#00FF00';
  const accentHex = es.bpSkinColors?.accentHex || '#E24CF8';
  const structHex = es.bpSkinColors?.structureHex || '#12141a';

  const g = new THREE.Group();
  g.position.set(center.x, 0, center.z);
  g.rotation.y = rotY;

  const deckMat = new THREE.MeshStandardMaterial({ color: structHex, roughness: 0.62, metalness: 0.38 });
  const trussMat = new THREE.MeshStandardMaterial({ color: '#3b414d', roughness: 0.4, metalness: 0.78 });
  const greenTrim = new THREE.MeshStandardMaterial({
    color: primaryHex,
    emissive: primaryHex,
    emissiveIntensity: 0.65,
    roughness: 0.28,
  });
  safeCtx.nightMaterials.push({ mat: greenTrim, baseIntensity: 1.25 });

  // Performance deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 2.2, depth * 0.78), deckMat);
  deck.position.set(0, 1.1, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const lip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.2, 0.3), greenTrim);
  lip.position.set(0, 2.22, depth * 0.39 + 0.05);
  g.add(lip);

  // Animated Essence Stage LED cube faces
  const essLED = safeCtx.makeAnimatedLED('ESSENCE', 'STAGE · BEACH, PLEASE! 2026', 'bp-essence', 512, 256);
  safeCtx.animatedTextures.push(essLED);
  const ledMat = new THREE.MeshStandardMaterial({
    map: essLED.tex,
    emissive: '#ffffff',
    emissiveMap: essLED.tex,
    emissiveIntensity: 0.92,
    roughness: 0.24,
  });
  safeCtx.nightMaterials.push({ mat: ledMat, baseIntensity: 1.4 });

  // Stacked modular offset LED cubes
  const cubes = [
    [-7.2, 4.8, -2.4, 6.6, 4.4, 3.8],
    [0.0, 5.2, -3.0, 7.2, 5.0, 4.2],
    [7.2, 4.8, -2.4, 6.6, 4.4, 3.8],
    [-4.6, 9.9, -2.1, 6.2, 4.6, 3.8],
    [4.2, 10.3, -2.5, 6.6, 5.2, 4.0],
    [-0.4, 14.8, -2.2, 7.4, 4.4, 3.8],
  ];
  for (const [cx, cy, cz, cw, ch, cd] of cubes) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), deckMat);
    box.position.set(cx, cy, cz);
    box.castShadow = true;
    g.add(box);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.92, ch * 0.86), ledMat);
    face.position.set(cx, cy, cz + cd * 0.5 + 0.08);
    g.add(face);
  }

  // Twin tall open-lattice steel lighting towers (21m) + overhead truss bridge + line-array PA
  for (const side of [-1, 1]) {
    const tx = side * 15.8;
    for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, towerH, 0.22), trussMat);
      leg.position.set(tx + lx, towerH * 0.5, lz);
      leg.castShadow = true;
      g.add(leg);
    }
    for (const fy of [5, 10, 15, towerH - 0.5]) {
      const ring = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 2.5), trussMat);
      ring.position.set(tx, fy, 0);
      g.add(ring);
    }
    const spk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4.6, 1.2), deckMat);
    spk.position.set(tx - side * 1.6, towerH * 0.72, 1.4);
    g.add(spk);
  }

  const topBridge = new THREE.Mesh(new THREE.BoxGeometry(33.5, 1.1, 1.4), trussMat);
  topBridge.position.set(0, towerH - 0.8, 0);
  g.add(topBridge);

  const { beamGroup, beams } = safeCtx.createBeamCones(4, 26, towerH - 1.0, ['#ffffff', accentHex, primaryHex, '#ffffff']);
  g.add(beamGroup);
  safeCtx.beamGroups.push(beamGroup);
  safeCtx.updaters.push((dt, elapsed) => {
    for (const b of beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 1.05 + b.phase) * 0.38 * b.dir;
    }
  });

  registerPickable(g, 'bp-essence-stage', safeCtx, featureIds);
  registerCenter('bp-essence-stage', center.x, 15, center.z, 34, safeCtx, featureIds);
  rootGroup.add(g);
  return 1;
}

/* ============================================================================
 * Section 9: NW Dark-Purple Funfair, West Orange Activation Court & Cleared Park
 * ========================================================================== */

function buildFunfairAndWestActivations(bpLayout, batcher, rootGroup, safeCtx, featureIds) {
  const fwa = bpLayout?.funfairAndWestActivations;
  if (!fwa) return;

  // 1. West Orange Circular Activation Court (nib-140) beside Hospital (+)
  const wc = fwa.westCircularZone;
  const wcPos = getXZ(wc?.centerXZ);
  if (wcPos) {
    const rad = Number(wc.radiusMeters) || 13.5;
    const col = wc.illustratedColorHex || '#E06B4F';
    const g = new THREE.Group();
    g.position.set(wcPos.x, 0, wcPos.z);

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(rad, rad + 0.3, 0.28, 40),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 })
    );
    pad.position.y = 0.22;
    pad.receiveShadow = true;
    g.add(pad);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rad - 0.3, 0.22, 8, 40),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.38;
    g.add(outerRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(rad * 0.45, 0.14, 6, 32),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.38;
    g.add(innerRing);

    // Perimeter lighting bollards around circular court
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      batcher.addBollard(wcPos.x + Math.cos(a) * (rad + 0.9), wcPos.z + Math.sin(a) * (rad + 0.9), 1.15);
    }

    registerPickable(g, 'bp-west-circular-zone', safeCtx, featureIds);
    registerCenter('bp-west-circular-zone', wcPos.x, 4, wcPos.z, rad + 4, safeCtx, featureIds);
    rootGroup.add(g);
  }

  // Caravana cu Medici circular medical tent north of Hospital (+)
  const medTentPos = getXZ(fwa.hospitalComplex?.caravanaCuMediciTentXZ);
  if (medTentPos) {
    const medGroup = new THREE.Group();
    medGroup.position.set(medTentPos.x, 0, medTentPos.z);

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.4, 2.4, 16),
      new THREE.MeshStandardMaterial({ color: '#e87846', roughness: 0.65 })
    );
    base.position.y = 1.2;
    base.castShadow = true;
    medGroup.add(base);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.6, 2.0, 16),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 })
    );
    roof.position.y = 3.4;
    medGroup.add(roof);

    const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', emissive: '#ef4444', emissiveIntensity: 0.45 });
    safeCtx.nightMaterials.push({ mat: redMat, baseIntensity: 1.1 });
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 0.7), redMat);
    c1.position.y = 4.45;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 2.4), redMat);
    c2.position.y = 4.45;
    medGroup.add(c1, c2);
    rootGroup.add(medGroup);
  }

  // 2. NW Dark-Purple Checkered Funfair Compound (nib-157)
  const ff = fwa.nwFunfair;
  const ffCenter = getXZ(ff?.illustratedDeckCenterXZ || ff?.centerXZ);
  if (ff && ffCenter) {
    const g = new THREE.Group();

    const checkerTex = makeFunfairCheckerTexture();
    const deckPad = new THREE.Mesh(
      new THREE.BoxGeometry(62, 0.34, 42),
      new THREE.MeshStandardMaterial({
        map: checkerTex || null,
        color: '#ffffff',
        roughness: 0.78,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    deckPad.position.set(ffCenter.x, 0.22, ffCenter.z);
    deckPad.rotation.y = -0.26;
    deckPad.receiveShadow = true;
    g.add(deckPad);

    const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6e0', roughness: 0.34, metalness: 0.72 });
    const neonPinkMat = new THREE.MeshStandardMaterial({
      color: '#f472b6',
      emissive: '#e24cf8',
      emissiveIntensity: 0.62,
    });
    const neonGreenMat = new THREE.MeshStandardMaterial({
      color: '#4ade80',
      emissive: '#00FF00',
      emissiveIntensity: 0.58,
    });
    safeCtx.nightMaterials.push({ mat: neonPinkMat, baseIntensity: 1.25 });
    safeCtx.nightMaterials.push({ mat: neonGreenMat, baseIntensity: 1.25 });

    const rides = Array.isArray(ff.rides) ? ff.rides : [];
    rides.forEach((ride, idx) => {
      const rp = getXZ(ride?.centerXZ);
      if (!rp) return;
      const rRad = Number(ride.radiusMeters) || 9.5;

      if (idx === 0) {
        // Spoked Pink/White Panoramic Wheel / Carousel
        const wGroup = new THREE.Group();
        wGroup.position.set(rp.x, 0, rp.z);

        const base = new THREE.Mesh(new THREE.CylinderGeometry(rRad * 0.9, rRad * 0.95, 0.6, 24), new THREE.MeshStandardMaterial({ color: '#241438', roughness: 0.7 }));
        base.position.y = 0.4;
        wGroup.add(base);

        const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 4.2, 12), steelMat);
        hub.position.y = 2.4;
        wGroup.add(hub);

        const wheel = new THREE.Group();
        wheel.position.y = 4.6;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(rRad * 0.84, 0.32, 8, 32), neonPinkMat);
        rim.rotation.x = Math.PI / 2;
        wheel.add(rim);

        for (let s = 0; s < 12; s++) {
          const a = (s / 12) * Math.PI * 2;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(rRad * 1.68, 0.16, 0.16), steelMat);
          spoke.rotation.y = a;
          wheel.add(spoke);
        }
        wGroup.add(wheel);

        safeCtx.updaters.push((dt, elapsed) => {
          wheel.rotation.y = elapsed * 0.45;
        });
        g.add(wGroup);
      } else if (idx === 1) {
        // Green/Purple Circular Thrill Ride (Enterprise / Pendul)
        const eGroup = new THREE.Group();
        eGroup.position.set(rp.x, 0, rp.z);

        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.5, 5.4, 10), steelMat);
        ped.position.y = 2.7;
        eGroup.add(ped);

        const tilt = new THREE.Group();
        tilt.position.y = 6.2;
        const spin = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rRad * 0.76, 0.32, 8, 28), neonGreenMat);
        ring.rotation.x = Math.PI / 2;
        spin.add(ring);
        tilt.add(spin);
        eGroup.add(tilt);

        safeCtx.updaters.push((dt, elapsed) => {
          spin.rotation.y = elapsed * 1.6;
          tilt.rotation.x = 0.45 + 0.3 * Math.sin(elapsed * 0.5);
        });
        g.add(eGroup);
      } else if (idx === 2) {
        // North Arcade / Ride Pavilion
        const pav = new THREE.Mesh(
          new THREE.BoxGeometry(16, 4.6, 8.5),
          new THREE.MeshStandardMaterial({ color: '#24153b', roughness: 0.55 })
        );
        pav.position.set(rp.x, 2.4, rp.z);
        pav.rotation.y = -0.34;
        pav.castShadow = true;
        g.add(pav);

        const trim = new THREE.Mesh(new THREE.BoxGeometry(16.3, 0.35, 8.8), neonPinkMat);
        trim.position.set(rp.x, 4.8, rp.z);
        trim.rotation.y = -0.34;
        g.add(trim);
      } else if (idx === 3) {
        // Striped West Entry Bridge Ramp
        const rampTex = makeStripedDeckTexture('#1f1530', '#e24cf8');
        const ramp = new THREE.Mesh(
          new THREE.BoxGeometry(11.5, 0.36, 7.2),
          new THREE.MeshStandardMaterial({ map: rampTex || null, color: '#ffffff', roughness: 0.65 })
        );
        ramp.position.set(rp.x, 0.3, rp.z);
        ramp.rotation.y = -0.36;
        g.add(ramp);
      }
    });

    registerPickable(g, 'bp-nw-funfair', safeCtx, featureIds);
    registerCenter('bp-nw-funfair', ffCenter.x, 12, ffCenter.z, 34, safeCtx, featureIds);
    rootGroup.add(g);
  }

  // 3. Cleared NW Beer Garden Park Lawn + Glo Activation Pad + 2 Sculptural Lounge Pods
  const park = fwa.clearedBeerGardenPark;
  const parkCenter = getXZ(park?.centerXZ);
  if (park && parkCenter) {
    const g = new THREE.Group();

    // NW Glo circular activation pad on cleared Beer Garden lawn
    const gloPad = new THREE.Group();
    gloPad.position.set(parkCenter.x, 0, parkCenter.z);
    const padDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(6.8, 7.1, 0.28, 28),
      new THREE.MeshStandardMaterial({ color: '#131824', roughness: 0.55 })
    );
    padDisc.position.y = 0.2;
    gloPad.add(padDisc);

    const gloBadge = makeGloBadgeTexture('glo');
    if (gloBadge) {
      const cap = new THREE.Mesh(
        new THREE.CircleGeometry(6.1, 28),
        new THREE.MeshStandardMaterial({
          map: gloBadge,
          emissive: '#ffffff',
          emissiveMap: gloBadge,
          emissiveIntensity: 0.35,
          roughness: 0.45,
        })
      );
      cap.rotation.x = -Math.PI / 2;
      cap.position.y = 0.36;
      gloPad.add(cap);
    }
    g.add(gloPad);

    // 2 Sculptural pink/magenta organic lounge pods
    const podMat = new THREE.MeshStandardMaterial({ color: '#e26ab8', roughness: 0.55, metalness: 0.08 });
    const pods = Array.isArray(park.loungeSculpturesXZ) ? park.loungeSculpturesXZ : [];
    pods.forEach((pArr, idx) => {
      const p = getXZ(pArr);
      if (!p) return;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), podMat);
      dome.scale.set(1.25, 0.55, 0.92);
      dome.position.set(p.x, 1.1, p.z);
      dome.rotation.y = idx * 0.8;
      dome.castShadow = true;
      g.add(dome);
    });

    // Landscaped park palms framing the cleared lawn
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      batcher.addPalmTree(parkCenter.x + Math.cos(a) * 14.5, parkCenter.z + Math.sin(a) * 12.5, 6.4 + (i % 2) * 1.1, i * 2.1);
    }

    rootGroup.add(g);
  }
}

/* ============================================================================
 * Section 10: BOTH Verified 2026 Ziplines (Central 93.2m + NE Cliffside 140.4m)
 * ========================================================================== */

function buildZiplineTowerMesh(height, primaryColor, accentColor) {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.34, metalness: 0.78 });
  const deckMat = new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.45, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.38 });

  const foot = 4.6;
  for (const sx of [-foot * 0.42, foot * 0.42]) {
    for (const sz of [-foot * 0.42, foot * 0.42]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, height, 6), steelMat);
      leg.position.set(sx, height * 0.5, sz);
      leg.castShadow = true;
      g.add(leg);
    }
  }
  for (let fy = 4; fy < height; fy += 4.2) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(foot * 0.9, 0.16, foot * 0.9), steelMat);
    brace.position.y = fy;
    g.add(brace);
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(foot + 1.6, 0.85, foot + 1.6), deckMat);
  deck.position.y = height;
  deck.castShadow = true;
  g.add(deck);

  const band = new THREE.Mesh(new THREE.BoxGeometry(foot + 1.8, 0.32, foot + 1.8), accentMat);
  band.position.y = height + 0.56;
  g.add(band);

  return g;
}

function buildZiplines(bpLayout, rootGroup, safeCtx, featureIds) {
  const zips = Array.isArray(bpLayout?.ziplines) ? bpLayout.ziplines : [];
  let zipCount = 0;

  const cableMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.24 });
  const trussMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.78, roughness: 0.35 });

  for (const z of zips) {
    const launch = getXZ(z?.launchXZ);
    const landing = getXZ(z?.landingXZ);
    if (!launch || !landing) continue;
    zipCount++;

    const isNE = z.id === 'zipline-ne-cliffside';
    const launchH = Number(z.launchHeightMeters) || (isNE ? 20.0 : 18.0);
    const landingH = Number(z.landingHeightMeters) || 5.8;
    const primaryCol = isNE ? '#161b26' : '#0050AA';
    const accentCol = isNE ? '#00FF00' : '#f5dc00';
    const fid = isNE ? 'bp-zipline-ne' : 'bp-zipline-central';

    const g = new THREE.Group();
    const rotY = Math.atan2(landing.x - launch.x, landing.z - launch.z);

    // Launch Tower
    const launchTower = buildZiplineTowerMesh(launchH, primaryCol, accentCol);
    launchTower.position.set(launch.x, 0, launch.z);
    launchTower.rotation.y = rotY;
    g.add(launchTower);

    // Landing Tower
    const landingTower = buildZiplineTowerMesh(landingH, primaryCol, accentCol);
    landingTower.position.set(landing.x, 0, landing.z);
    landingTower.rotation.y = rotY;
    g.add(landingTower);

    const startPt = new THREE.Vector3(launch.x, launchH + 1.2, launch.z);
    const endPt = new THREE.Vector3(landing.x, landingH + 1.1, landing.z);

    // Optional intermediate A-frame lattice truss tower (verified on NE Cliffside Zipline!)
    const midTowerPos = getXZ(z.midTrussTowerXZ);
    let curve;
    if (midTowerPos) {
      const totalSpan = Math.hypot(landing.x - launch.x, landing.z - launch.z) || 1;
      const midDist = Math.hypot(midTowerPos.x - launch.x, midTowerPos.z - launch.z);
      const tMid = Math.min(0.8, Math.max(0.08, midDist / totalSpan));
      const saddleH = launchH * (1 - tMid) + landingH * tMid - 0.3;

      const aFrame = new THREE.Group();
      aFrame.position.set(midTowerPos.x, 0, midTowerPos.z);
      aFrame.rotation.y = rotY;

      const spread = 3.2;
      const legLen = Math.hypot(spread, saddleH);
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, legLen, 6), trussMat);
        leg.position.set(side * (spread * 0.5), saddleH * 0.5, 0);
        leg.rotation.z = side * Math.atan2(spread, saddleH);
        leg.castShadow = true;
        aFrame.add(leg);
      }
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.35, 0.55), trussMat);
      crossBeam.position.set(0, saddleH, 0);
      aFrame.add(crossBeam);

      const midBrace = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.22, 0.35), trussMat);
      midBrace.position.set(0, saddleH * 0.55, 0);
      aFrame.add(midBrace);
      g.add(aFrame);

      const saddlePt = new THREE.Vector3(midTowerPos.x, saddleH + 0.25, midTowerPos.z);
      const sagPt = saddlePt.clone().lerp(endPt, 0.5);
      sagPt.y -= 2.4;
      curve = new THREE.CatmullRomCurve3([startPt, saddlePt, sagPt, endPt]);
    } else {
      const mid = startPt.clone().lerp(endPt, 0.5);
      mid.y -= 2.8;
      curve = new THREE.QuadraticBezierCurve3(startPt, mid, endPt);
    }

    // Dual parallel steel cables
    const sideVec = new THREE.Vector3(Math.cos(rotY), 0, -Math.sin(rotY));
    for (const off of [-0.42, 0.42]) {
      const cPts = curve.getPoints(36).map((p) => p.clone().addScaledVector(sideVec, off));
      const offsetCurve = new THREE.CatmullRomCurve3(cPts);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(offsetCurve, 36, 0.08, 6, false), cableMat);
      g.add(cable);
    }

    // Animated glider trolley
    const trolley = new THREE.Group();
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.72), trussMat);
    trolley.add(carriage);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6), trussMat);
    stem.position.y = -0.58;
    trolley.add(stem);
    const harness = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.16, 0.3),
      new THREE.MeshStandardMaterial({ color: accentCol, emissive: accentCol, emissiveIntensity: 0.35 })
    );
    harness.position.y = -1.15;
    trolley.add(harness);
    trolley.rotation.y = rotY;
    g.add(trolley);

    const speed = isNE ? 0.34 : 0.46;
    const phase = isNE ? 1.4 : 0.0;
    safeCtx.updaters.push((dt, elapsed) => {
      const t = 0.05 + 0.9 * (0.5 + 0.5 * Math.sin(elapsed * speed + phase));
      const pos = curve.getPoint(t);
      trolley.position.set(pos.x, pos.y - 0.18, pos.z);
    });

    const midCenter = startPt.clone().lerp(endPt, 0.5);
    registerPickable(g, fid, safeCtx, featureIds);
    registerCenter(fid, midCenter.x, (launchH + landingH) * 0.5, midCenter.z, isNE ? 68 : 48, safeCtx, featureIds);
    rootGroup.add(g);
  }

  return zipCount;
}

/* ============================================================================
 * Public Export: buildBeachPlease2026Infrastructure
 * ========================================================================== */

/**
 * Construct every verified BEACH, PLEASE! 2026 precision 3D structure & toggleable
 * spatial corridor overlay directly from calibrated beach-please-2026-layout.json.
 *
 * @param {object} bpLayout Parsed map/data/beach-please-2026-layout.json
 * @param {object} geojson Surveyed GeoJSON (optional contextual reference)
 * @param {object} [ctx={}] Shared builder registries & helpers
 * @returns {{ group: THREE.Group, corridorsOverlayGroup: THREE.Group, featureIds: string[], stats: object }}
 */
export function buildBeachPlease2026Infrastructure(bpLayout, geojson, ctx = {}) {
  const group = new THREE.Group();
  group.name = 'BeachPlease2026InfrastructureGroup';

  const corridorsOverlayGroup = new THREE.Group();
  corridorsOverlayGroup.name = 'BeachPlease2026CorridorsOverlayGroup';

  const featureIdsSet = new Set();

  const safeCtx = {
    pickableMeshes: Array.isArray(ctx?.pickableMeshes) ? ctx.pickableMeshes : [],
    featureCenters: ctx?.featureCenters && typeof ctx.featureCenters === 'object' ? ctx.featureCenters : {},
    nightMaterials: Array.isArray(ctx?.nightMaterials) ? ctx.nightMaterials : [],
    beamGroups: Array.isArray(ctx?.beamGroups) ? ctx.beamGroups : [],
    updaters: Array.isArray(ctx?.updaters) ? ctx.updaters : [],
    animatedTextures: Array.isArray(ctx?.animatedTextures) ? ctx.animatedTextures : [],
    makeAnimatedLED: typeof ctx?.makeAnimatedLED === 'function' ? ctx.makeAnimatedLED : defaultMakeAnimatedLED,
    makeSignTexture: typeof ctx?.makeSignTexture === 'function' ? ctx.makeSignTexture : defaultMakeSignTexture,
    createBeamCones: typeof ctx?.createBeamCones === 'function' ? ctx.createBeamCones : defaultCreateBeamCones,
  };

  if (!bpLayout || typeof bpLayout !== 'object') {
    return {
      group,
      corridorsOverlayGroup,
      featureIds: [],
      stats: {
        fences: 0,
        barriers: 0,
        gates: 0,
        stages: 0,
        ziplines: 0,
        instancedMeshes: 0,
        featureCentersRegistered: 0,
      },
    };
  }

  // Optional GeoJSON lookup helper (keeps geo.js extractRings available for surface alignment checks)
  const surfById = {};
  if (geojson && Array.isArray(geojson.features)) {
    for (const f of geojson.features) {
      if (f?.properties?.kind === 'surface' && f?.properties?.id) {
        surfById[f.properties.id] = f;
      }
    }
  }
  if (surfById['surf-126'] && !bpLayout.westVipComplex?.grandstandDeck?.centerXZ) {
    const rings = extractRings(surfById['surf-126'].geometry);
    if (rings.length) {
      const b = polygonBoundsXZ(rings[0][0]);
      if (bpLayout.westVipComplex) {
        bpLayout.westVipComplex.centerXZ = [b.obbCenterX, b.obbCenterZ];
      }
    }
  }

  const batcher = new InfrastructureInstancedBatcher();

  const fenceCount = buildOuterPerimeterFences(bpLayout, batcher);
  const barrierCount = buildInternalCorridorsAndBarriers(
    bpLayout,
    batcher,
    group,
    corridorsOverlayGroup,
    safeCtx,
    featureIdsSet
  );
  const gateCount = buildEntryGates(bpLayout, batcher, group, corridorsOverlayGroup, safeCtx, featureIdsSet);

  let stageCount = 0;
  stageCount += buildMainStageComplex(bpLayout, group, safeCtx, featureIdsSet);
  buildGoldenCircle(bpLayout, group, corridorsOverlayGroup, safeCtx, featureIdsSet);
  buildWestVipComplex(bpLayout, batcher, group, safeCtx, featureIdsSet);
  stageCount += buildNibiruArenaOpenZone(bpLayout, batcher, group, safeCtx, featureIdsSet);
  stageCount += buildEssenceStage(bpLayout, group, safeCtx, featureIdsSet);
  buildFunfairAndWestActivations(bpLayout, batcher, group, safeCtx, featureIdsSet);
  const ziplineCount = buildZiplines(bpLayout, group, safeCtx, featureIdsSet);

  const instancedMeshCount = batcher.flush(group, safeCtx.nightMaterials);
  const featureIds = Array.from(featureIdsSet);

  return {
    group,
    corridorsOverlayGroup,
    featureIds,
    stats: {
      fences: fenceCount,
      barriers: barrierCount,
      gates: gateCount,
      stages: stageCount,
      ziplines: ziplineCount,
      instancedMeshes: instancedMeshCount,
      featureCentersRegistered: featureIds.filter((id) => Boolean(safeCtx.featureCenters[id])).length,
    },
  };
}

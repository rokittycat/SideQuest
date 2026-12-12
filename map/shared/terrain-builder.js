import * as THREE from 'three';
import {
  extractRings,
  createPolygonGeometry,
  polygonBoundsXZ,
  pointInPolygonXZ,
} from './geo.js';

function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  drawFn(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSurfaceTextures(isBP) {
  const seed = (n) => ((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1 + 1) % 1;

  // 1. Natural coastal lawn (subtle variation, crisp Apple Maps meadow)
  const grass = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = isBP ? '#365b38' : '#406b42';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 650; i++) {
      const x = seed(i) * s;
      const y = seed(i + 900) * s;
      const v = seed(i + 1800);
      ctx.fillStyle = v > 0.65 ? 'rgba(92,142,88,0.28)' : v > 0.3 ? 'rgba(46,84,48,0.25)' : 'rgba(72,118,74,0.25)';
      ctx.fillRect(x, y, 2, 3);
    }
  });

  // 2. Promenade limestone / travertine pavers (matching promenada-nibiru.jpg)
  const alee = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = isBP ? '#99958d' : '#cbc4b7';
    ctx.fillRect(0, 0, s, s);
    const step = 16;
    for (let y = 0; y < s; y += step) {
      for (let x = 0; x < s; x += step) {
        const tone = seed(x * 13 + y * 29);
        ctx.fillStyle =
          tone > 0.66
            ? isBP
              ? 'rgba(170,166,158,0.35)'
              : 'rgba(218,212,200,0.45)'
            : tone < 0.33
            ? isBP
              ? 'rgba(130,126,120,0.3)'
              : 'rgba(182,175,162,0.35)'
            : 'transparent';
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      }
    }
    ctx.strokeStyle = isBP ? 'rgba(72,70,66,0.35)' : 'rgba(140,134,122,0.32)';
    ctx.lineWidth = 1;
    for (let p = 0; p < s; p += step) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
  });

  // 3. Plaza stone tiles (piateta)
  const piateta = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = isBP ? '#8b8782' : '#beb7ac';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = isBP ? 'rgba(58,56,54,0.35)' : 'rgba(135,129,120,0.32)';
    ctx.lineWidth = 1;
    for (let p = 0; p < s; p += 32) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
  });

  // 4. Timber decking (terasa)
  const terasa = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = isBP ? '#6f543d' : '#8f6b4b';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? 'rgba(165,125,88,0.28)' : 'rgba(90,62,40,0.22)';
      ctx.fillRect(0, y, s, 7);
      ctx.fillStyle = 'rgba(48,32,20,0.35)';
      ctx.fillRect(0, y + 7, s, 1);
    }
  });

  // 5. Architectural concrete (beton)
  const beton = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = isBP ? '#7a7d84' : '#a7aab0';
    ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = 'rgba(70,74,82,0.22)';
    ctx.lineWidth = 1;
    for (let p = 0; p < s; p += 32) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, s);
      ctx.moveTo(0, p);
      ctx.lineTo(s, p);
      ctx.stroke();
    }
  });

  // 6. Black Sea beach sand (nisip)
  const nisip = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#e0cfa4';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 600; i++) {
      const x = seed(i + 50) * s;
      const y = seed(i + 650) * s;
      ctx.fillStyle = i % 2 ? 'rgba(242,228,190,0.45)' : 'rgba(186,164,116,0.38)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  });

  // 7. Railway ballast gravel (sine)
  const sine = makeCanvasTex(128, (ctx, s) => {
    ctx.fillStyle = '#736d65';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 220; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#5c5750' : i % 3 === 1 ? '#8a837a' : '#68625a';
      ctx.fillRect(seed(i + 30) * s, seed(i + 430) * s, 2.5, 2.5);
    }
  });

  return { grass, alee, piateta, terasa, beton, nisip, sine };
}

function makeHelipadTexture(accentHex = '#eab308') {
  return makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#3c414b';
    ctx.fillRect(0, 0, s, s);

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= s; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, s);
      ctx.moveTo(0, i);
      ctx.lineTo(s, i);
      ctx.stroke();
    }

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(256, 256, 194, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(256, 256, 160, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(170, 148, 34, 216);
    ctx.fillRect(308, 148, 34, 216);
    ctx.fillRect(170, 238, 172, 34);
  });
}

function makeParkingGridTexture() {
  return makeCanvasTex(
    256,
    (ctx) => {
      ctx.fillStyle = '#333842';
      ctx.fillRect(0, 0, 256, 256);

      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 128);
      ctx.lineTo(256, 128);
      ctx.stroke();

      for (let x = 0; x <= 256; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 14);
        ctx.lineTo(x, 108);
        ctx.moveTo(x, 148);
        ctx.lineTo(x, 242);
        ctx.stroke();
      }
    },
    14,
    14
  );
}

function makeSeaTexture(isBP) {
  return makeCanvasTex(
    512,
    (ctx) => {
      const grad = ctx.createLinearGradient(0, 0, 512, 512);
      if (isBP) {
        grad.addColorStop(0, '#072a42');
        grad.addColorStop(0.5, '#0d3e5e');
        grad.addColorStop(1, '#062236');
      } else {
        grad.addColorStop(0, '#0a3654');
        grad.addColorStop(0.5, '#114d73');
        grad.addColorStop(1, '#082c45');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // Multi-scale deep teal-navy Black Sea swells & subtle surface ripples
      for (let i = 0; i < 220; i++) {
        const x = ((i * 73) % 512);
        const y = ((i * 151) % 512);
        const w = 24 + ((i * 31) % 64);
        const h = 1.6 + (i % 3) * 0.7;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(6, 26, 42, 0.22)' : 'rgba(130, 198, 224, 0.055)';
        ctx.fillRect(x, y, w, h);
        if (x + w > 512) {
          ctx.fillRect(x - 512, y, w, h);
        }
      }
      for (let i = 0; i < 110; i++) {
        const x = ((i * 107 + 29) % 512);
        const y = ((i * 83 + 17) % 512);
        const w = 10 + ((i * 19) % 26);
        ctx.fillStyle = 'rgba(195, 232, 248, 0.045)';
        ctx.fillRect(x, y, w, 1.2);
      }
    },
    1,
    1
  );
}

function decodeBase64Int16(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
}

function buildRailwayDetails(surfFeature, group, nightMaterials) {
  const rings = extractRings(surfFeature.geometry);
  if (!rings.length) return;
  const pts = rings[0][0];
  const half = Math.floor((pts.length - 1) / 2);
  const centerPts = [];
  for (let i = 0; i < half; i++) {
    const a = pts[i];
    const b = pts[pts.length - 2 - i] || pts[pts.length - 1 - i];
    centerPts.push(new THREE.Vector3((a.x + b.x) * 0.5, 0.36, (a.z + b.z) * 0.5));
  }
  if (centerPts.length < 2) return;

  const curve = new THREE.CatmullRomCurve3(centerPts, false);
  const totalLen = curve.getLength();

  const sleeperMat = new THREE.MeshStandardMaterial({ color: '#4d3d30', roughness: 0.92 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#b4bcc8', roughness: 0.35, metalness: 0.8 });

  const sleeperSpacing = 2.6;
  const sleeperCount = Math.min(800, Math.floor(totalLen / sleeperSpacing));
  const sleeperGeo = new THREE.BoxGeometry(3.2, 0.14, 0.34);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();

  const leftPts = [];
  const rightPts = [];
  const gaugeHalf = 0.78;

  for (let i = 0; i < sleeperCount; i++) {
    const t = i / Math.max(1, sleeperCount - 1);
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const angle = Math.atan2(tangent.x, tangent.z);

    dummy.position.set(p.x, 0.32, p.z);
    dummy.rotation.set(0, angle, 0);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);

    if (i % 6 === 0 || i === sleeperCount - 1) {
      const rightX = tangent.z;
      const rightZ = -tangent.x;
      leftPts.push(new THREE.Vector3(p.x - rightX * gaugeHalf, 0.44, p.z - rightZ * gaugeHalf));
      rightPts.push(new THREE.Vector3(p.x + rightX * gaugeHalf, 0.44, p.z + rightZ * gaugeHalf));
    }
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);

  const railGeoL = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftPts), 140, 0.08, 5, false);
  const railGeoR = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightPts), 140, 0.08, 5, false);
  group.add(new THREE.Mesh(railGeoL, railMat));
  group.add(new THREE.Mesh(railGeoR, railMat));

  // Gara Costinesti station & commuter train
  const stationT = 0.54;
  const sp = curve.getPointAt(stationT);
  const st = curve.getTangentAt(stationT).normalize();
  const sAngle = Math.atan2(st.x, st.z);

  const stationGroup = new THREE.Group();
  stationGroup.position.set(sp.x, 0, sp.z);
  stationGroup.rotation.y = sAngle;

  const plat = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 0.85, 56),
    new THREE.MeshStandardMaterial({ color: '#9ca1aa', roughness: 0.86 })
  );
  plat.position.set(4.6, 0.42, 0);
  plat.receiveShadow = true;
  stationGroup.add(plat);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 0.22, 22),
    new THREE.MeshStandardMaterial({ color: '#2b3952', roughness: 0.5, metalness: 0.35 })
  );
  canopy.position.set(4.9, 3.5, 0);
  canopy.castShadow = true;
  stationGroup.add(canopy);

  for (const dz of [-8, 0, 8]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 3.1, 8), railMat);
    pillar.position.set(4.9, 1.95, dz);
    stationGroup.add(pillar);
  }

  const bodyMat = new THREE.MeshStandardMaterial({ color: '#e5e9f0', roughness: 0.4, metalness: 0.25 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#1d5ca8', roughness: 0.45 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#ffe5a3',
    emissive: '#ffd06b',
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: winMat, baseIntensity: 1.0 });

  for (let c = -1; c <= 1; c++) {
    const car = new THREE.Group();
    car.position.set(0, 2.0, c * 17.0);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.0, 15.8), bodyMat);
    hull.castShadow = true;
    car.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.48, 15.84), stripeMat);
    stripe.position.y = -0.42;
    car.add(stripe);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.94, 0.86, 14.0), winMat);
    winBand.position.y = 0.42;
    car.add(winBand);
    stationGroup.add(car);
  }

  group.add(stationGroup);
}

/**
 * Build real Epava Evanghelia shipwreck directly from the official OMNIS/OSM hull polygon
 * (cx ≈ 549.3, cz ≈ 456.7, ~136m weathered coastal wreck).
 */
function buildEpavaEvanghelia(hullPts, group, pickableMeshes, featureCenters) {
  let pts = hullPts;
  if (!pts || pts.length < 3) {
    // Exact fallback coordinates from official nibiru-surroundings.json
    pts = [
      { x: 493.2, z: 392.4 },
      { x: 496.0, z: 408.2 },
      { x: 558.2, z: 481.8 },
      { x: 585.0, z: 492.4 },
      { x: 604.2, z: 511.6 },
      { x: 589.6, z: 468.8 },
      { x: 526.0, z: 401.0 },
    ];
  }

  // Compute major axis from furthest vertex pair
  let idxA = 0;
  let idxB = 1;
  let bestDistSq = -1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const dx = pts[j].x - pts[i].x;
      const dz = pts[j].z - pts[i].z;
      const d2 = dx * dx + dz * dz;
      if (d2 > bestDistSq) {
        bestDistSq = d2;
        idxA = i;
        idxB = j;
      }
    }
  }

  let cx = 0;
  let cz = 0;
  for (const p of pts) {
    cx += p.x;
    cz += p.z;
  }
  cx /= pts.length;
  cz /= pts.length;

  const angle = Math.atan2(pts[idxB].z - pts[idxA].z, pts[idxB].x - pts[idxA].x);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);

  let minU = Infinity;
  let maxU = -Infinity;
  let maxV = 0;
  const localPts = pts.map((p) => {
    const dx = p.x - cx;
    const dz = p.z - cz;
    const u = dx * cosA + dz * sinA;
    const v = -dx * sinA + dz * cosA;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (Math.abs(v) > maxV) maxV = Math.abs(v);
    return { u, v };
  });

  const hullLen = Math.max(80, maxU - minU);
  const hullW = Math.max(12, maxV * 2);
  const midU = (minU + maxU) * 0.5;

  const wreck = new THREE.Group();
  wreck.name = 'EpavaEvanghelia';
  wreck.position.set(cx, 0, cz);
  wreck.rotation.y = -angle;

  const listGroup = new THREE.Group();
  listGroup.rotation.x = 0.08; // authentic coastal shipwreck list
  wreck.add(listGroup);

  const rustDark = new THREE.MeshStandardMaterial({ color: '#59301e', roughness: 0.92, metalness: 0.34 });
  const rustMid = new THREE.MeshStandardMaterial({ color: '#7e4427', roughness: 0.88, metalness: 0.28 });
  const weatherSteel = new THREE.MeshStandardMaterial({ color: '#9c9388', roughness: 0.78, metalness: 0.22 });
  const darkIron = new THREE.MeshStandardMaterial({ color: '#262320', roughness: 0.85, metalness: 0.5 });

  // Tapered flared hull built directly from local polygon footprint
  const hullH = 6.6;
  const bottomScale = 1.02;
  const deckScale = 0.84;
  const shapeBottom = localPts.map((p) => [p.u * bottomScale, p.v * bottomScale]);
  const shapeTop = localPts.map((p) => [p.u * deckScale, p.v * deckScale]);

  const hullPos = [];
  const hullNrm = [];
  for (let i = 0; i < localPts.length; i++) {
    const j = (i + 1) % localPts.length;
    const b0 = shapeBottom[i];
    const b1 = shapeBottom[j];
    const t0 = shapeTop[i];
    const t1 = shapeTop[j];

    const dx = b1[0] - b0[0];
    const dz = b1[1] - b0[1];
    const l = Math.hypot(dx, dz) || 1;
    const nx = dz / l;
    const nz = -dx / l;

    hullPos.push(
      b0[0], -0.4, b0[1],
      b1[0], -0.4, b1[1],
      t1[0], hullH, t1[1],
      b0[0], -0.4, b0[1],
      t1[0], hullH, t1[1],
      t0[0], hullH, t0[1]
    );
    for (let k = 0; k < 6; k++) hullNrm.push(nx, 0.12, nz);
  }
  const hullGeo = new THREE.BufferGeometry();
  hullGeo.setAttribute('position', new THREE.Float32BufferAttribute(hullPos, 3));
  hullGeo.setAttribute('normal', new THREE.Float32BufferAttribute(hullNrm, 3));
  const sideMesh = new THREE.Mesh(
    hullGeo,
    new THREE.MeshStandardMaterial({ color: '#6b3821', roughness: 0.9, metalness: 0.3, side: THREE.DoubleSide })
  );
  sideMesh.castShadow = true;
  listGroup.add(sideMesh);

  // Dark weathered main deck
  const deckShape = new THREE.Shape();
  shapeTop.forEach((p, idx) => {
    if (idx === 0) deckShape.moveTo(p[0], -p[1]);
    else deckShape.lineTo(p[0], -p[1]);
  });
  deckShape.closePath();
  const deckGeo = new THREE.ShapeGeometry(deckShape);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMesh = new THREE.Mesh(deckGeo, darkIron);
  deckMesh.position.y = hullH;
  listGroup.add(deckMesh);

  // Midship rusted bridge superstructure + smokestack funnel
  const bridgeU = midU + hullLen * 0.04;
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(hullLen * 0.16, 3.4, hullW * 0.72), weatherSteel);
  bridge.position.set(bridgeU, hullH + 1.6, 0);
  bridge.castShadow = true;
  listGroup.add(bridge);

  const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(hullLen * 0.12, 2.8, hullW * 0.56), weatherSteel);
  upperDeck.position.set(bridgeU + hullLen * 0.01, hullH + 4.5, 0);
  upperDeck.castShadow = true;
  listGroup.add(upperDeck);

  const wheelhouse = new THREE.Mesh(new THREE.BoxGeometry(hullLen * 0.08, 2.2, hullW * 0.42), rustMid);
  wheelhouse.position.set(bridgeU + hullLen * 0.015, hullH + 6.9, 0);
  listGroup.add(wheelhouse);

  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 5.2, 12), rustDark);
  funnel.position.set(bridgeU - hullLen * 0.03, hullH + 7.8, 0);
  funnel.rotation.z = 0.14;
  listGroup.add(funnel);

  const funnelCap = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.9, 12), darkIron);
  funnelCap.position.set(bridgeU - hullLen * 0.034, hullH + 10.3, 0);
  funnelCap.rotation.z = 0.14;
  listGroup.add(funnelCap);

  // Cargo hatches & twin broken masts
  for (const frac of [0.16, 0.28, -0.22]) {
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(hullLen * 0.09, 0.9, hullW * 0.48), rustMid);
    hatch.position.set(midU + hullLen * frac, hullH + 0.45, 0);
    listGroup.add(hatch);
  }
  for (const [mFrac, mH, lean] of [[0.22, 13.5, 0.08], [-0.14, 10.5, -0.16]]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, mH, 8), rustDark);
    mast.position.set(midU + hullLen * mFrac, hullH + mH * 0.48, 0);
    mast.rotation.z = lean;
    listGroup.add(mast);
  }

  // Animated coastal wave foam collar around shipwreck
  const foamMat = new THREE.MeshBasicMaterial({
    color: '#e6f5ff',
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(hullLen * 0.48, hullLen * 0.56, 36), foamMat);
  foamRing.rotation.x = -Math.PI / 2;
  foamRing.scale.set(1.0, (hullW * 1.45) / hullLen, 1);
  foamRing.position.set(midU, 0.1, 0);
  wreck.add(foamRing);

  wreck.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = 'epava-evanghelia';
      pickableMeshes.push(child);
    }
  });

  featureCenters['epava-evanghelia'] = { x: cx, y: 11, z: cz, radius: 52 };
  group.add(wreck);

  return { foamRing, foamScaleZ: (hullW * 1.45) / hullLen };
}

function buildHeliport(group, pickableMeshes, featureCenters, nightMaterials, themeConfig) {
  const hx = -450;
  const hz = -350;
  const heli = new THREE.Group();
  heli.name = 'Heliport';
  heli.position.set(hx, 0, hz);

  const accentHex = themeConfig.edition === 'beach-please' ? '#00FF00' : '#eab308';
  const padTex = makeHelipadTexture(accentHex);
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(20, 20.8, 0.4, 32),
    new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.86 })
  );
  pad.position.y = 0.22;
  pad.receiveShadow = true;
  heli.add(pad);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#fbbf24',
    emissive: '#f59e0b',
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  nightMaterials.push({ mat: beaconMat, baseIntensity: 1.45 });

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), beaconMat);
    b.position.set(Math.cos(a) * 19.4, 0.62, Math.sin(a) * 19.4);
    heli.add(b);
  }

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.15, 6.2, 8),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.65, roughness: 0.35 })
  );
  pole.position.set(-22, 3.1, -10);
  heli.add(pole);

  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 2.6, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: '#ea580c', side: THREE.DoubleSide })
  );
  sock.rotation.z = -Math.PI / 2;
  sock.position.set(-20.5, 5.9, -10);
  heli.add(sock);

  heli.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = 'heliport';
      pickableMeshes.push(child);
    }
  });

  featureCenters['heliport'] = { x: hx, y: 4, z: hz, radius: 22 };
  group.add(heli);

  return { beaconMat, sock };
}

function buildCampingZone(feature, group, pickableMeshes, featureCenters, nightMaterials, themeConfig) {
  const rings = extractRings(feature.geometry);
  if (!rings.length) return;
  const ring = rings[0][0];
  const bounds = polygonBoundsXZ(ring);

  const padGeo = createPolygonGeometry(ring, 0);
  const padMat = new THREE.MeshStandardMaterial({
    color: themeConfig.edition === 'beach-please' ? '#365839' : '#3d6641',
    roughness: 0.94,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.y = 0.14;
  padMesh.receiveShadow = true;
  padMesh.userData.featureId = 'nib-351';
  pickableMeshes.push(padMesh);
  group.add(padMesh);

  const tentPositions = [];
  const domePositions = [];
  const cosA = Math.cos(bounds.angle);
  const sinA = Math.sin(bounds.angle);

  for (let u = -bounds.length * 0.45; u <= bounds.length * 0.45; u += 13.5) {
    for (let v = -bounds.width * 0.42; v <= bounds.width * 0.42; v += 14.5) {
      if (Math.abs(v) < 8 || Math.abs(u % 65) < 9) continue;
      const wx = bounds.obbCenterX + u * cosA - v * sinA;
      const wz = bounds.obbCenterZ + u * sinA + v * cosA;
      if (!pointInPolygonXZ(wx, wz, ring)) continue;

      if (u > bounds.length * 0.14) domePositions.push({ x: wx, z: wz });
      else tentPositions.push({ x: wx, z: wz });
    }
  }

  if (tentPositions.length) {
    const tentGeo = new THREE.ConeGeometry(2.2, 2.1, 4);
    tentGeo.rotateY(Math.PI / 4);
    const tentMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.04 });
    const tents = new THREE.InstancedMesh(tentGeo, tentMat, tentPositions.length);
    tents.castShadow = true;
    tents.receiveShadow = true;
    tents.userData.featureId = 'nib-351';

    const tentColors =
      themeConfig.edition === 'beach-please'
        ? ['#d6d3cb', '#2b303a', '#4a5d4e', '#c9a66b', '#5d736f']
        : ['#e8dfd3', '#d9a7b8', '#b8aed8', '#b5cedc', '#cbd5c0'];
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();

    tentPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 1.18, p.z);
      dummy.rotation.set(0, bounds.rotationY + (idx % 2) * 0.12, 0);
      const s = 0.86 + (idx % 4) * 0.1;
      dummy.scale.set(s, s, s * 1.2);
      dummy.updateMatrix();
      tents.setMatrixAt(idx, dummy.matrix);
      c.set(tentColors[idx % tentColors.length]);
      tents.setColorAt(idx, c);
    });
    tents.instanceMatrix.needsUpdate = true;
    if (tents.instanceColor) tents.instanceColor.needsUpdate = true;
    pickableMeshes.push(tents);
    group.add(tents);
  }

  if (domePositions.length) {
    const domeGeo = new THREE.SphereGeometry(3.1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#ece8df',
      emissive: '#ffdfaa',
      emissiveIntensity: 0.2,
      roughness: 0.62,
    });
    nightMaterials.push({ mat: domeMat, baseIntensity: 0.45 });

    const domes = new THREE.InstancedMesh(domeGeo, domeMat, domePositions.length);
    domes.castShadow = true;
    domes.userData.featureId = 'nib-351';
    const dummy = new THREE.Object3D();
    domePositions.forEach((p, idx) => {
      dummy.position.set(p.x, 0.16, p.z);
      dummy.rotation.set(0, idx * 0.5, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      domes.setMatrixAt(idx, dummy.matrix);
    });
    domes.instanceMatrix.needsUpdate = true;
    pickableMeshes.push(domes);
    group.add(domes);
  }

  const lampGeo = new THREE.SphereGeometry(0.45, 8, 6);
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#ffefc2',
    emissive: '#ffbe55',
    emissiveIntensity: 0.9,
  });
  nightMaterials.push({ mat: lampMat, baseIntensity: 1.2 });

  const lampPts = [];
  for (let u = -bounds.length * 0.42; u <= bounds.length * 0.42; u += 28) {
    const wx = bounds.obbCenterX + u * cosA;
    const wz = bounds.obbCenterZ + u * sinA;
    if (pointInPolygonXZ(wx, wz, ring)) lampPts.push({ x: wx, z: wz });
  }
  if (lampPts.length) {
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampPts.length);
    const dummy = new THREE.Object3D();
    lampPts.forEach((p, idx) => {
      dummy.position.set(p.x, 4.2, p.z);
      dummy.updateMatrix();
      lamps.setMatrixAt(idx, dummy.matrix);
    });
    lamps.instanceMatrix.needsUpdate = true;
    group.add(lamps);
  }

  featureCenters['nib-351'] = { x: bounds.cx, y: 6, z: bounds.cz, radius: 90 };
}

function buildParkingOrBusZone(feature, kind, group, pickableMeshes, featureCenters, nightMaterials, parkingTex, themeConfig) {
  const rings = extractRings(feature.geometry);
  if (!rings.length) return;
  const ring = rings[0][0];
  const bounds = polygonBoundsXZ(ring);
  const fid = feature.properties.id;

  const lotGeo = createPolygonGeometry(ring, 0);
  const lotMat = new THREE.MeshStandardMaterial({
    map: parkingTex,
    color: '#888e99',
    roughness: 0.9,
  });
  const lotMesh = new THREE.Mesh(lotGeo, lotMat);
  lotMesh.position.y = 0.16;
  lotMesh.receiveShadow = true;
  lotMesh.userData.featureId = fid;
  pickableMeshes.push(lotMesh);
  group.add(lotMesh);

  const cosA = Math.cos(bounds.angle);
  const sinA = Math.sin(bounds.angle);

  if (kind === 'bus') {
    const busPts = [];
    for (let u = -bounds.length * 0.36; u <= bounds.length * 0.36; u += 20) {
      for (let v = -bounds.width * 0.3; v <= bounds.width * 0.3; v += 24) {
        const wx = bounds.obbCenterX + u * cosA - v * sinA;
        const wz = bounds.obbCenterZ + u * sinA + v * cosA;
        if (pointInPolygonXZ(wx, wz, ring)) busPts.push({ x: wx, z: wz });
      }
    }
    const busGeo = new THREE.BoxGeometry(11.5, 3.2, 2.7);
    const busMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25 });
    const buses = new THREE.InstancedMesh(busGeo, busMat, Math.min(28, busPts.length));
    buses.castShadow = true;
    buses.userData.featureId = fid;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palette = ['#e5e7eb', '#262930', '#cbd5e1', '#3b4252'];
    for (let i = 0; i < Math.min(28, busPts.length); i++) {
      dummy.position.set(busPts[i].x, 1.8, busPts[i].z);
      dummy.rotation.set(0, bounds.rotationY, 0);
      dummy.updateMatrix();
      buses.setMatrixAt(i, dummy.matrix);
      col.set(palette[i % palette.length]);
      buses.setColorAt(i, col);
    }
    buses.instanceMatrix.needsUpdate = true;
    if (buses.instanceColor) buses.instanceColor.needsUpdate = true;
    pickableMeshes.push(buses);
    group.add(buses);

    const shelter = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.38, 7),
      new THREE.MeshStandardMaterial({ color: '#272b33', roughness: 0.5, metalness: 0.35 })
    );
    shelter.position.set(bounds.cx, 4.3, bounds.cz);
    shelter.rotation.y = bounds.rotationY;
    shelter.userData.featureId = fid;
    pickableMeshes.push(shelter);
    group.add(shelter);
  } else {
    const carPts = [];
    for (let u = -bounds.length * 0.44; u <= bounds.length * 0.44; u += 10.5) {
      for (let v = -bounds.width * 0.44; v <= bounds.width * 0.44; v += 14.0) {
        if (Math.abs(u % 42) < 6) continue;
        const wx = bounds.obbCenterX + u * cosA - v * sinA;
        const wz = bounds.obbCenterZ + u * sinA + v * cosA;
        if (pointInPolygonXZ(wx, wz, ring) && Math.abs(Math.round(u + v)) % 5 !== 0) {
          carPts.push({ x: wx, z: wz });
        }
      }
    }
    const maxCars = Math.min(260, carPts.length);
    if (maxCars > 0) {
      const carGeo = new THREE.BoxGeometry(4.3, 1.42, 2.0);
      const carMat = new THREE.MeshStandardMaterial({ roughness: 0.46, metalness: 0.4 });
      const cars = new THREE.InstancedMesh(carGeo, carMat, maxCars);
      cars.userData.featureId = fid;
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const palette = ['#e2e8f0', '#94a3b8', '#475569', '#1e293b', '#991b1b', '#1e40af', '#cbd5e1'];
      for (let i = 0; i < maxCars; i++) {
        dummy.position.set(carPts[i].x, 0.9, carPts[i].z);
        dummy.rotation.set(0, bounds.rotationY + Math.PI / 2, 0);
        dummy.updateMatrix();
        cars.setMatrixAt(i, dummy.matrix);
        col.set(palette[i % palette.length]);
        cars.setColorAt(i, col);
      }
      cars.instanceMatrix.needsUpdate = true;
      if (cars.instanceColor) cars.instanceColor.needsUpdate = true;
      pickableMeshes.push(cars);
      group.add(cars);
    }
  }

  featureCenters[fid] = { x: bounds.cx, y: 5, z: bounds.cz, radius: 75 };
}

/**
 * Decode & batch all 3,255 Costinesti surroundings features (Black Sea coastline,
 * Lacul Costinesti, local beach sand, roads, and neighboring Costinesti architecture),
 * plus extract the real Epava Evanghelia polygon at (549.3, 456.7).
 */
function buildSurroundings(pc, group, isBP, nightMaterials) {
  if (!pc || !pc.n || !pc.ob || !pc.xy) {
    return { epavaPts: null, seaCoastPts: [], seaMat: null, seaTex: null };
  }

  const q = pc.q || 5;
  const ob = decodeBase64Int16(pc.ob);
  const xy = decodeBase64Int16(pc.xy);

  // Official vertex adjustments from NIBIRU bundle
  const patchVertex = (ox0, oy0, ox1, oy1) => {
    const sx0 = Math.round(ox0 * q);
    const sy0 = Math.round(oy0 * q);
    const sx1 = Math.round(ox1 * q);
    const sy1 = Math.round(oy1 * q);
    for (let i = 0; i + 1 < xy.length; i += 2) {
      if (xy[i] === sx0 && xy[i + 1] === sy0) {
        xy[i] = sx1;
        xy[i + 1] = sy1;
      }
    }
  };
  patchVertex(-324.8, 124.2, -278.6, 227.3);
  patchVertex(-528, -286.6, -457.8, -319);

  const flatPos = [];
  const flatCol = [];
  const waterPos = [];
  const waterUv = [];
  const bldWallPos = [];
  const bldWallNrm = [];
  const bldWallCol = [];
  const bldRoofPos = [];
  const bldRoofCol = [];

  const pushTri = (posArr, nrmArr, colArr, p0, p1, p2, nx, ny, nz, col) => {
    posArr.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    if (nrmArr) nrmArr.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (colArr) colArr.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
  };

  const sandCol = new THREE.Color('#dfc99b');
  const earthColA = new THREE.Color(isBP ? '#293a2b' : '#354f37');
  const earthColB = new THREE.Color(isBP ? '#243326' : '#2f4631');
  const roadEdgeCol = new THREE.Color('#2a2e35');
  const roadCol = new THREE.Color('#393e47');
  const pathCol = new THREE.Color('#9e988c');

  const wallPalette = ['#dcd7ce', '#d2cdc3', '#e2ddd4', '#cac5bc'].map((h) => new THREE.Color(h));
  const roofPalette = ['#6e7684', '#7e766e', '#5d6675', '#876b5e'].map((h) => new THREE.Color(h));

  let epavaPts = null;
  let seaCoastPts = [];
  let cursor = 0;

  for (let i = 0; i < pc.n; i++) {
    const packed = ob[i * 3];
    const kind = packed >> 6;
    const palIdx = packed & 63;
    const elev = ob[i * 3 + 1] / q;
    const cnt = ob[i * 3 + 2];

    const pts = new Array(cnt);
    let cx = 0;
    let cz = 0;
    for (let k = 0; k < cnt; k++) {
      const idx = (cursor + k) * 2;
      const x = xy[idx] / q;
      const z = -xy[idx + 1] / q; // OMNIS oy -> Three.js -z
      pts[k] = { x, z };
      cx += x;
      cz += z;
    }
    cursor += cnt;
    if (cnt < 2) continue;
    cx /= cnt;
    cz /= cnt;

    if (kind === 3) continue;

    // Real Epava Evanghelia polygon (OMNIS cx ≈ 549, cy ≈ -457 => Three.js cx ≈ 549, cz ≈ 457)
    if (kind === 1 && cnt >= 8 && Math.hypot(cx - 549, cz - 457) < 35) {
      epavaPts = pts;
      continue;
    }

    if (kind === 0 && (palIdx === 0 || palIdx === 10)) {
      // Water polygon (index 0 = Black Sea, col 10 = Lacul Costinesti)
      if (i === 0) {
        seaCoastPts = pts.filter((p) => p.z > -720 && p.z < 750 && p.x < 920);
      }
      const vec2 = pts.map((p) => new THREE.Vector2(p.x, p.z));
      const tris = THREE.ShapeUtils.triangulateShape(vec2, []);
      for (const [a, b, c] of tris) {
        const pa = pts[a];
        const pb = pts[b];
        const pc2 = pts[c];
        // Enforce +Y upward winding in XZ
        const crossY = (pb.z - pa.z) * (pc2.x - pa.x) - (pb.x - pa.x) * (pc2.z - pa.z);
        const [p1, p2] = crossY >= 0 ? [pb, pc2] : [pc2, pb];
        waterPos.push(pa.x, 0.0, pa.z, p1.x, 0.0, p1.z, p2.x, 0.0, p2.z);
        waterUv.push(pa.x / 220, pa.z / 220, p1.x / 220, p1.z / 220, p2.x / 220, p2.z / 220);
      }
      continue;
    }

    if (kind === 2 || kind === 4) {
      // Context road strip / path strip
      const halfW = Math.max(0.6, elev * 0.5);
      const y = kind === 4 ? -0.025 : -0.01;
      const col = kind === 4 ? roadEdgeCol : elev <= 2.6 ? pathCol : roadCol;

      const offX = new Float32Array(cnt);
      const offZ = new Float32Array(cnt);
      for (let k = 0; k < cnt; k++) {
        let tx0 = 0;
        let tz0 = 0;
        let tx1 = 0;
        let tz1 = 0;
        if (k > 0) {
          tx0 = pts[k].x - pts[k - 1].x;
          tz0 = pts[k].z - pts[k - 1].z;
          const l0 = Math.hypot(tx0, tz0) || 1;
          tx0 /= l0;
          tz0 /= l0;
        }
        if (k < cnt - 1) {
          tx1 = pts[k + 1].x - pts[k].x;
          tz1 = pts[k + 1].z - pts[k].z;
          const l1 = Math.hypot(tx1, tz1) || 1;
          tx1 /= l1;
          tz1 /= l1;
        }
        let tx = tx0 + tx1;
        let tz = tz0 + tz1;
        const len = Math.hypot(tx, tz);
        if (len < 1e-5) {
          tx = tx0 || tx1;
          tz = tz0 || tz1;
        } else {
          tx /= len;
          tz /= len;
        }
        const px = -tz;
        const pz = tx;
        const seg = k < cnt - 1 ? [-tz1, tx1] : [-tz0, tx0];
        const miter = Math.max(0.35, Math.abs(px * seg[0] + pz * seg[1]));
        offX[k] = (px / miter) * halfW;
        offZ[k] = (pz / miter) * halfW;
      }

      for (let k = 0; k < cnt - 1; k++) {
        const aL = [pts[k].x + offX[k], y, pts[k].z + offZ[k]];
        const aR = [pts[k].x - offX[k], y, pts[k].z - offZ[k]];
        const bL = [pts[k + 1].x + offX[k + 1], y, pts[k + 1].z + offZ[k + 1]];
        const bR = [pts[k + 1].x - offX[k + 1], y, pts[k + 1].z - offZ[k + 1]];
        pushTri(flatPos, null, flatCol, aL, aR, bR, 0, 1, 0, col);
        pushTri(flatPos, null, flatCol, aL, bR, bL, 0, 1, 0, col);
      }
      continue;
    }

    if (kind === 0) {
      // Non-water land / beach polygon
      const isSand = palIdx === 1;
      const y = isSand ? -0.035 : -0.075;
      const col = isSand ? sandCol : palIdx % 2 === 0 ? earthColA : earthColB;
      const vec2 = pts.map((p) => new THREE.Vector2(p.x, p.z));
      const tris = THREE.ShapeUtils.triangulateShape(vec2, []);
      for (const [a, b, c] of tris) {
        pushTri(
          flatPos,
          null,
          flatCol,
          [pts[a].x, y, pts[a].z],
          [pts[b].x, y, pts[b].z],
          [pts[c].x, y, pts[c].z],
          0,
          1,
          0,
          col
        );
      }
      continue;
    }

    if (kind === 1) {
      // Skip legacy OSM footprints sitting directly inside the newly built 21ha resort site
      if (cx > -325 && cx < 235 && cz > -225 && cz < 210) continue;

      const topY = -0.15 + Math.max(3.5, elev);
      const wallCol = wallPalette[palIdx % wallPalette.length];
      const roofCol = roofPalette[(palIdx + i) % roofPalette.length];

      // Compute signed area in XZ so wall normals always point outward
      let signedArea = 0;
      for (let k = 0; k < cnt; k++) {
        const p = pts[k];
        const q2 = pts[(k + 1) % cnt];
        signedArea += p.x * q2.z - q2.x * p.z;
      }
      const normSign = signedArea >= 0 ? -1 : 1;

      for (let k = 0; k < cnt; k++) {
        const p = pts[k];
        const q2 = pts[(k + 1) % cnt];
        const dx = q2.x - p.x;
        const dz = q2.z - p.z;
        const l = Math.hypot(dx, dz) || 1;
        const nx = (normSign * dz) / l;
        const nz = (-normSign * dx) / l;

        pushTri(bldWallPos, bldWallNrm, bldWallCol, [p.x, -0.15, p.z], [q2.x, -0.15, q2.z], [q2.x, topY, q2.z], nx, 0, nz, wallCol);
        pushTri(bldWallPos, bldWallNrm, bldWallCol, [p.x, -0.15, p.z], [q2.x, topY, q2.z], [p.x, topY, p.z], nx, 0, nz, wallCol);
      }

      const vec2 = pts.map((p) => new THREE.Vector2(p.x, p.z));
      const tris = THREE.ShapeUtils.triangulateShape(vec2, []);
      for (const [a, b, c] of tris) {
        const pa = pts[a];
        const pb = pts[b];
        const pc2 = pts[c];
        const crossY = (pb.z - pa.z) * (pc2.x - pa.x) - (pb.x - pa.x) * (pc2.z - pa.z);
        const [p1, p2] = crossY >= 0 ? [pb, pc2] : [pc2, pb];
        pushTri(
          bldRoofPos,
          null,
          bldRoofCol,
          [pa.x, topY, pa.z],
          [p1.x, topY, p1.z],
          [p2.x, topY, p2.z],
          0,
          1,
          0,
          roofCol
        );
      }
    }
  }

  // Batched context surfaces (roads, beach, meadows)
  if (flatPos.length) {
    const flatGeo = new THREE.BufferGeometry();
    flatGeo.setAttribute('position', new THREE.Float32BufferAttribute(flatPos, 3));
    flatGeo.setAttribute('color', new THREE.Float32BufferAttribute(flatCol, 3));
    flatGeo.computeVertexNormals();
    const flatMesh = new THREE.Mesh(
      flatGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.02,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 4,
      })
    );
    flatMesh.receiveShadow = true;
    group.add(flatMesh);
  }

  // Batched Costinesti context buildings (walls + roofs)
  if (bldWallPos.length) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(bldWallPos, 3));
    wGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bldWallNrm, 3));
    wGeo.setAttribute('color', new THREE.Float32BufferAttribute(bldWallCol, 3));
    const wMesh = new THREE.Mesh(
      wGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.86,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    wMesh.receiveShadow = true;
    group.add(wMesh);
  }

  if (bldRoofPos.length) {
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.Float32BufferAttribute(bldRoofPos, 3));
    rGeo.setAttribute('color', new THREE.Float32BufferAttribute(bldRoofCol, 3));
    rGeo.computeVertexNormals();
    const rMesh = new THREE.Mesh(
      rGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    rMesh.receiveShadow = true;
    group.add(rMesh);
  }

  // Real Black Sea & Lacul Costinesti water geometry (tuned roughness/metalness to prevent golden-hour glare blowout)
  const seaTex = makeSeaTexture(isBP);
  const seaMat = new THREE.MeshStandardMaterial({
    map: seaTex,
    color: isBP ? '#0f4666' : '#135478',
    roughness: 0.36,
    metalness: 0.12,
    emissive: '#061c2e',
    emissiveIntensity: 0.14,
    side: THREE.DoubleSide,
  });
  nightMaterials.push({ mat: seaMat, baseIntensity: 0.34 });

  if (waterPos.length) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPos, 3));
    wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(waterUv, 2));
    wGeo.computeVertexNormals();
    const waterMesh = new THREE.Mesh(wGeo, seaMat);
    waterMesh.position.y = 0.02;
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
  }

  return { epavaPts, seaCoastPts, seaMat, seaTex };
}

/**
 * Build complete coastal terrain: official 3,255-object Costinesti surroundings,
 * real Black Sea shoreline, 159 textured GeoJSON surfaces, real Epava Evanghelia,
 * Railway & Station, Heliport, Camping, Parking 1 & 2, and Bus Stop.
 *
 * @param {object} geojson
 * @param {object} [themeConfig={}]
 * @param {object} [surroundings=null]
 */
export function buildTerrain(geojson, themeConfig = {}, surroundings = null) {
  const group = new THREE.Group();
  group.name = 'TerrainGroup';

  const pickableMeshes = [];
  const featureCenters = {};
  const nightMaterials = [];
  const isBP = themeConfig.edition === 'beach-please';

  // 1. Base coastal earth plane beneath all context polygons
  const basePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(7800, 7800),
    new THREE.MeshStandardMaterial({
      color: isBP ? '#233125' : '#2f4531',
      roughness: 0.98,
      metalness: 0.0,
    })
  );
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.y = -0.18;
  basePlane.receiveShadow = true;
  group.add(basePlane);

  // 2. Official 3,255-object Costinesti surroundings + Black Sea + real coastline
  const surResult = buildSurroundings(surroundings, group, isBP, nightMaterials);

  // Subtle shoreline surf line + coastal sand shoulder along the real Black Sea coastline
  let surfLineMat = null;
  if (surResult.seaCoastPts.length >= 2) {
    const pts3 = surResult.seaCoastPts.map((p) => new THREE.Vector3(p.x, 0.07, p.z));
    const curve = new THREE.CatmullRomCurve3(pts3);
    surfLineMat = new THREE.MeshBasicMaterial({
      color: '#e8f6ff',
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const surfRibbon = new THREE.Mesh(new THREE.TubeGeometry(curve, 140, 1.8, 5, false), surfLineMat);
    surfRibbon.scale.set(1, 0.12, 1);
    group.add(surfRibbon);

    // Continuous sandy shoreline strip hugging landward (-X) behind surf ribbon
    const sandSamples = curve.getPoints(100);
    const sandPos = [];
    for (let i = 0; i < sandSamples.length - 1; i++) {
      const a = sandSamples[i];
      const b = sandSamples[i + 1];
      const tx = b.x - a.x;
      const tz = b.z - a.z;
      const len = Math.hypot(tx, tz) || 1;
      let nx = -tz / len;
      let nz = tx / len;
      if (nx > 0) {
        nx = -nx;
        nz = -nz;
      }
      const inA = [a.x + nx * 13, -0.025, a.z + nz * 13];
      const outA = [a.x - nx * 2, -0.025, a.z - nz * 2];
      const inB = [b.x + nx * 13, -0.025, b.z + nz * 13];
      const outB = [b.x - nx * 2, -0.025, b.z - nz * 2];
      sandPos.push(inA[0], inA[1], inA[2], outA[0], outA[1], outA[2], outB[0], outB[1], outB[2]);
      sandPos.push(inA[0], inA[1], inA[2], outB[0], outB[1], outB[2], inB[0], inB[1], inB[2]);
    }
    if (sandPos.length) {
      const sandGeo = new THREE.BufferGeometry();
      sandGeo.setAttribute('position', new THREE.Float32BufferAttribute(sandPos, 3));
      sandGeo.computeVertexNormals();
      const sandMesh = new THREE.Mesh(
        sandGeo,
        new THREE.MeshStandardMaterial({
          color: '#d8c394',
          roughness: 0.94,
          metalness: 0.0,
          side: THREE.DoubleSide,
        })
      );
      sandMesh.receiveShadow = true;
      group.add(sandMesh);
    }
  }

  // 3. All 159 official GeoJSON surfaces with real procedural textures & edge alignment
  const surfTextures = makeSurfaceTextures(isBP);
  const surfaceConfig = {
    'iarbă': { y: 0.06, tex: surfTextures.grass, scale: 8, orient: false, roughness: 0.94 },
    'nisip': { y: 0.095, tex: surfTextures.nisip, scale: 7, orient: false, roughness: 0.92 },
    'beton': { y: 0.13, tex: surfTextures.beton, scale: 9, orient: false, roughness: 0.88 },
    'piațetă': { y: 0.175, tex: surfTextures.piateta, scale: 11, orient: true, roughness: 0.82 },
    'alee': { y: 0.215, tex: surfTextures.alee, scale: 9.5, orient: true, roughness: 0.82 },
    'terasă': { y: 0.255, tex: surfTextures.terasa, scale: 5.5, orient: true, roughness: 0.78 },
    'sine': { y: 0.23, tex: surfTextures.sine, scale: 7, orient: false, roughness: 0.95 },
  };

  const surfaceMaterials = {};
  for (const [k, cfg] of Object.entries(surfaceConfig)) {
    surfaceMaterials[k] = new THREE.MeshStandardMaterial({
      map: cfg.tex,
      roughness: cfg.roughness,
      metalness: 0.02,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  let surfIdx = 0;
  for (const f of geojson.features || []) {
    const props = f.properties || {};
    if (props.kind !== 'surface') continue;
    const rings = extractRings(f.geometry);
    const sid = props.id || '';
    const isArenaGrassCircle = sid === 'surf-301' || sid === 'surf-302';
    // In Beach, Please! 2026, surf-074 (cleared Beer Garden slab) becomes landscaped park lawn
    const stype = isBP && sid === 'surf-074' ? 'iarbă' : props.type || 'beton';
    const cfg = surfaceConfig[stype] || surfaceConfig.beton;
    const mat = surfaceMaterials[stype] || surfaceMaterials.beton;

    for (const poly of rings) {
      const geom = createPolygonGeometry(poly[0], 0, poly.slice(1));
      // Project world-space UVs (optionally aligned to longest edge for pavers/decking)
      const pos = geom.attributes.position;
      const uv = geom.attributes.uv;
      if (pos && uv) {
        let cosA = 1;
        let sinA = 0;
        if (cfg.orient) {
          const b = polygonBoundsXZ(poly[0]);
          cosA = Math.cos(-b.angle);
          sinA = Math.sin(-b.angle);
        }
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const pz = pos.getZ(i);
          const u = (px * cosA - pz * sinA) / cfg.scale;
          const v = (px * sinA + pz * cosA) / cfg.scale;
          uv.setXY(i, u, v);
        }
        uv.needsUpdate = true;
      }

      const mesh = new THREE.Mesh(geom, mat);
      // Elevate arena floor grass circles (surf-301/surf-302) cleanly above alee (0.215..0.231) without z-fighting
      mesh.position.y = isArenaGrassCircle ? 0.242 : cfg.y + (surfIdx % 9) * 0.002;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    if (stype === 'sine') {
      buildRailwayDetails(f, group, nightMaterials);
    }
    surfIdx += 1;
  }

  // 4. Real Epava Evanghelia (at OMNIS (549, -457) = Three.js (549, 457)) & Heliport
  const wreckAnim = buildEpavaEvanghelia(surResult.epavaPts, group, pickableMeshes, featureCenters);
  const heliAnim = buildHeliport(group, pickableMeshes, featureCenters, nightMaterials, themeConfig);

  // 5. Official Camping (nib-351), Bus Stop (nib-401), Parking 1 (nib-402), Parking 2 (nib-403)
  const parkingTex = makeParkingGridTexture();
  for (const f of geojson.features || []) {
    const id = f.properties?.id;
    if (id === 'nib-351') {
      buildCampingZone(f, group, pickableMeshes, featureCenters, nightMaterials, themeConfig);
    } else if (id === 'nib-401') {
      buildParkingOrBusZone(f, 'bus', group, pickableMeshes, featureCenters, nightMaterials, parkingTex, themeConfig);
    } else if (id === 'nib-402' || id === 'nib-403') {
      buildParkingOrBusZone(f, 'parking', group, pickableMeshes, featureCenters, nightMaterials, parkingTex, themeConfig);
    }
  }

  function update(dt, elapsed) {
    if (surResult.seaTex) {
      surResult.seaTex.offset.x = (elapsed * 0.012) % 1;
      surResult.seaTex.offset.y = (elapsed * 0.007) % 1;
    }

    if (surfLineMat) {
      surfLineMat.opacity = 0.24 + 0.16 * (0.5 + 0.5 * Math.sin(elapsed * 1.5));
    }

    if (wreckAnim?.foamRing) {
      const s = 1 + 0.05 * Math.sin(elapsed * 1.7);
      wreckAnim.foamRing.scale.set(s, wreckAnim.foamScaleZ * s, 1);
    }

    if (heliAnim) {
      const blink = Math.sin(elapsed * 4.2) > 0 ? 1.8 : 0.3;
      heliAnim.beaconMat.emissiveIntensity = blink;
      heliAnim.sock.rotation.y = Math.sin(elapsed * 2.8) * 0.22;
    }
  }

  return {
    group,
    pickableMeshes,
    featureCenters,
    nightMaterials,
    update,
  };
}

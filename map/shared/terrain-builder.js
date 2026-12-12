import * as THREE from 'three';
import {
  extractRings,
  createPolygonGeometry,
  polygonBoundsXZ,
  pointInPolygonXZ,
} from './geo.js';

/**
 * Exact diagonal Costinesti shoreline helper:
 * Keeps Camping (nib-351, east edge x=379 at z=-279) and all beach surfaces safely onshore,
 * while putting Epava Evanghelia (355, 195) ~140m offshore in the Black Sea.
 */
function shorelineX(z) {
  return 295 - 0.42 * z;
}

function makeRoadTexture(dashedColor = '#f4f4f0', asphaltColor = '#2b2f38') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = asphaltColor;
  ctx.fillRect(0, 0, 128, 256);

  // Subtle shoulder lines
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(8, 0, 4, 256);
  ctx.fillRect(116, 0, 4, 256);

  // Center dashed line
  ctx.fillStyle = dashedColor;
  ctx.fillRect(61, 18, 6, 92);
  ctx.fillRect(61, 146, 6, 92);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHelipadTexture(accentHex = '#ffb703') {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete tile grid
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Outer warning circle
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(256, 256, 196, 0, Math.PI * 2);
  ctx.stroke();

  // Inner white ring
  ctx.strokeStyle = '#f5f7fa';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(256, 256, 160, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp H symbol
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(166, 146, 36, 220);
  ctx.fillRect(310, 146, 36, 220);
  ctx.fillRect(166, 238, 180, 36);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeParkingGridTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2d313a';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 3;
  // Driving aisle & bay lines
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  for (let x = 0; x <= 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 108);
    ctx.moveTo(x, 148);
    ctx.lineTo(x, 244);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSeaTexture(isBP) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  if (isBP) {
    grad.addColorStop(0, '#072235');
    grad.addColorStop(0.5, '#0b3650');
    grad.addColorStop(1, '#051a2a');
  } else {
    grad.addColorStop(0, '#0a3a5c');
    grad.addColorStop(0.5, '#0f567d');
    grad.addColorStop(1, '#082c4a');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle shimmering wave streaks
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 18 + Math.random() * 64;
    ctx.fillStyle = `rgba(188, 231, 255, ${0.04 + Math.random() * 0.09})`;
    ctx.fillRect(x, y, w, 2.2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(10, 12);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildRailwayDetails(surfFeature, group, nightMaterials) {
  const rings = extractRings(surfFeature.geometry);
  if (!rings.length) return;
  const pts = rings[0][0];
  // surf-167 has 20 unique vertices: 0..9 east edge (N->S), 10..19 west edge (S->N)
  const half = Math.floor((pts.length - 1) / 2);
  const centerPts = [];
  for (let i = 0; i < half; i++) {
    const a = pts[i];
    const b = pts[pts.length - 2 - i] || pts[pts.length - 1 - i];
    centerPts.push(new THREE.Vector3((a.x + b.x) * 0.5, 0.38, (a.z + b.z) * 0.5));
  }
  if (centerPts.length < 2) return;

  const curve = new THREE.CatmullRomCurve3(centerPts, false);
  const totalLen = curve.getLength();

  // Raised gravel ballast bed
  const ballastMat = new THREE.MeshStandardMaterial({
    color: '#5a5650',
    roughness: 0.96,
    metalness: 0.02,
  });
  const sleeperMat = new THREE.MeshStandardMaterial({
    color: '#46372c',
    roughness: 0.9,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: '#aeb6c4',
    roughness: 0.32,
    metalness: 0.85,
  });

  // Instanced sleepers along the full railway track
  const sleeperSpacing = 2.6;
  const sleeperCount = Math.min(800, Math.floor(totalLen / sleeperSpacing));
  const sleeperGeo = new THREE.BoxGeometry(3.2, 0.14, 0.36);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperCount);
  const dummy = new THREE.Object3D();

  // Twin rails using TubeGeometry along offset curves
  const leftPts = [];
  const rightPts = [];
  const gaugeHalf = 0.78;

  for (let i = 0; i < sleeperCount; i++) {
    const t = i / Math.max(1, sleeperCount - 1);
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const angle = Math.atan2(tangent.x, tangent.z);

    dummy.position.set(p.x, 0.34, p.z);
    dummy.rotation.set(0, angle, 0);
    dummy.updateMatrix();
    sleepers.setMatrixAt(i, dummy.matrix);

    if (i % 6 === 0 || i === sleeperCount - 1) {
      const rightX = tangent.z;
      const rightZ = -tangent.x;
      leftPts.push(new THREE.Vector3(p.x - rightX * gaugeHalf, 0.48, p.z - rightZ * gaugeHalf));
      rightPts.push(new THREE.Vector3(p.x + rightX * gaugeHalf, 0.48, p.z + rightZ * gaugeHalf));
    }
  }
  sleepers.instanceMatrix.needsUpdate = true;
  group.add(sleepers);

  const railGeoL = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(leftPts), 140, 0.09, 5, false);
  const railGeoR = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rightPts), 140, 0.09, 5, false);
  group.add(new THREE.Mesh(railGeoL, railMat));
  group.add(new THREE.Mesh(railGeoR, railMat));

  // Stylized Romanian commuter train & Gara Costinesti platform around t=0.52 (near main site west edge)
  const stationT = 0.54;
  const sp = curve.getPointAt(stationT);
  const st = curve.getTangentAt(stationT).normalize();
  const sAngle = Math.atan2(st.x, st.z);

  const stationGroup = new THREE.Group();
  stationGroup.position.set(sp.x, 0, sp.z);
  stationGroup.rotation.y = sAngle;

  // Platform concrete deck on East side of track
  const plat = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.9, 58),
    new THREE.MeshStandardMaterial({ color: '#8f949d', roughness: 0.85 })
  );
  plat.position.set(4.8, 0.45, 0);
  plat.receiveShadow = true;
  stationGroup.add(plat);

  // Platform canopy shelter
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.25, 22),
    new THREE.MeshStandardMaterial({ color: '#2b3952', roughness: 0.5, metalness: 0.4 })
  );
  canopy.position.set(5.2, 3.6, 0);
  canopy.castShadow = true;
  stationGroup.add(canopy);

  for (const dz of [-8, 0, 8]) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 3.2, 8),
      railMat
    );
    pillar.position.set(5.2, 2.0, dz);
    stationGroup.add(pillar);
  }

  // Stylized 3-car commuter train parked/gliding on the track
  const trainGroup = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#e8edf5', roughness: 0.35, metalness: 0.3 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#0066cc', roughness: 0.4 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#ffe599',
    emissive: '#ffd166',
    emissiveIntensity: 0.8,
    roughness: 0.2,
  });
  nightMaterials.push({ mat: winMat, baseIntensity: 1.25 });

  for (let c = -1; c <= 1; c++) {
    const car = new THREE.Group();
    car.position.set(0, 2.1, c * 17.2);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.1, 16.0), bodyMat);
    hull.castShadow = true;
    car.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.55, 16.04), stripeMat);
    stripe.position.y = -0.45;
    car.add(stripe);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(3.06, 0.9, 14.2), winMat);
    winBand.position.y = 0.45;
    car.add(winBand);
    trainGroup.add(car);
  }
  stationGroup.add(trainGroup);

  // Subtle embankment trim
  const emb = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.26, 70), ballastMat);
  emb.position.set(0, 0.13, 0);
  stationGroup.add(emb);

  group.add(stationGroup);
}

function buildEpavaEvanghelia(group, pickableMeshes, featureCenters) {
  const ex = 355;
  const ez = 195;
  const wreck = new THREE.Group();
  wreck.name = 'EpavaEvanghelia';
  wreck.position.set(ex, 0, ez);
  wreck.rotation.y = -0.45;

  const rustDark = new THREE.MeshStandardMaterial({
    color: '#5c2e1c',
    roughness: 0.92,
    metalness: 0.38,
  });
  const rustLight = new THREE.MeshStandardMaterial({
    color: '#8a4626',
    roughness: 0.88,
    metalness: 0.32,
  });
  const hullGroup = new THREE.Group();
  // Dramatic shipwreck list & pitch
  hullGroup.rotation.z = 0.24;
  hullGroup.rotation.x = -0.07;

  // Main rusted steel hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(11.5, 7.2, 46), rustDark);
  hull.position.set(0, 2.2, 0);
  hull.castShadow = true;
  hullGroup.add(hull);

  // Pointed tilted bow prow
  const bow = new THREE.Mesh(new THREE.ConeGeometry(6.8, 15, 4), rustLight);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(0.82, 1.0, 0.65);
  bow.position.set(0, 3.0, 29.5);
  hullGroup.add(bow);

  // Stern counter
  const stern = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 4.8, 6.8, 10), rustDark);
  stern.position.set(0, 2.0, -23.5);
  hullGroup.add(stern);

  // Broken bridge superstructure deckhouse
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(9.6, 5.2, 12.5), rustLight);
  bridge.position.set(0, 8.0, -3.5);
  bridge.castShadow = true;
  hullGroup.add(bridge);

  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 5.6, 12), rustDark);
  funnel.position.set(0, 12.2, -5.8);
  funnel.rotation.x = -0.18;
  hullGroup.add(funnel);

  // Broken mast stub & derrick boom
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 13.5, 8), rustDark);
  mast.position.set(0, 11.4, 11.5);
  mast.rotation.z = 0.14;
  hullGroup.add(mast);

  wreck.add(hullGroup);

  // Animated white wave foam collar around shipwreck
  const foamMat = new THREE.MeshBasicMaterial({
    color: '#e8f7ff',
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(18, 28, 28), foamMat);
  foamRing.rotation.x = -Math.PI / 2;
  foamRing.scale.set(0.62, 1.45, 1);
  foamRing.position.y = 0.08;
  wreck.add(foamRing);

  wreck.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = 'epava-evanghelia';
      pickableMeshes.push(child);
    }
  });

  featureCenters['epava-evanghelia'] = { x: ex, y: 8, z: ez, radius: 26 };
  group.add(wreck);

  return foamRing;
}

function buildHeliport(group, pickableMeshes, featureCenters, nightMaterials, themeConfig) {
  const hx = -450;
  const hz = -350;
  const heli = new THREE.Group();
  heli.name = 'Heliport';
  heli.position.set(hx, 0, hz);

  const accentHex = themeConfig.edition === 'beach-please' ? '#00FF00' : '#ffb703';
  const padTex = makeHelipadTexture(accentHex);
  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(20, 21, 0.45, 32),
    new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85 })
  );
  pad.position.y = 0.23;
  pad.receiveShadow = true;
  heli.add(pad);

  // Blinking amber perimeter beacons
  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#ffb703',
    emissive: '#ff9500',
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  nightMaterials.push({ mat: beaconMat, baseIntensity: 1.8 });

  const beacons = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 8), beaconMat);
    b.position.set(Math.cos(a) * 19.6, 0.72, Math.sin(a) * 19.6);
    heli.add(b);
    beacons.push(b);
  }

  // Windsock pole
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.16, 6.5, 8),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 })
  );
  pole.position.set(-22, 3.25, -10);
  heli.add(pole);

  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 2.8, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: '#ff5522', side: THREE.DoubleSide })
  );
  sock.rotation.z = -Math.PI / 2;
  sock.position.set(-20.4, 6.1, -10);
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

  // Subtle camping lawn pad
  const padGeo = createPolygonGeometry(ring, 0);
  const padMat = new THREE.MeshStandardMaterial({
    color: themeConfig.palette?.campingGrass || '#2d5c3a',
    roughness: 0.94,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.y = 0.14;
  padMesh.receiveShadow = true;
  padMesh.userData.featureId = 'nib-351';
  pickableMeshes.push(padMesh);
  group.add(padMesh);

  // Generate organized rows of tents & glamping domes inside the real camping polygon
  const tentPositions = [];
  const domePositions = [];
  const cosA = Math.cos(bounds.angle);
  const sinA = Math.sin(bounds.angle);

  for (let u = -bounds.length * 0.45; u <= bounds.length * 0.45; u += 13.5) {
    for (let v = -bounds.width * 0.42; v <= bounds.width * 0.42; v += 14.5) {
      // Leave central aisle corridors
      if (Math.abs(v) < 8 || Math.abs(u % 65) < 9) continue;
      const wx = bounds.obbCenterX + u * cosA - v * sinA;
      const wz = bounds.obbCenterZ + u * sinA + v * cosA;
      if (!pointInPolygonXZ(wx, wz, ring)) continue;

      if (u > bounds.length * 0.14) {
        domePositions.push({ x: wx, z: wz });
      } else {
        tentPositions.push({ x: wx, z: wz });
      }
    }
  }

  // Instanced colorful A-frame festival tents
  if (tentPositions.length) {
    const tentGeo = new THREE.ConeGeometry(2.3, 2.2, 4);
    tentGeo.rotateY(Math.PI / 4);
    const tentMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05 });
    const tents = new THREE.InstancedMesh(tentGeo, tentMat, tentPositions.length);
    tents.castShadow = true;
    tents.receiveShadow = true;
    tents.userData.featureId = 'nib-351';

    const tentColors =
      themeConfig.edition === 'beach-please'
        ? ['#00dd44', '#e24cf8', '#ffc94d', '#22d3ee', '#ff6b4a', '#e2e8f0']
        : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#fcd34d', '#5eead4', '#f8fafc'];
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();

    tentPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 1.24, p.z);
      dummy.rotation.set(0, bounds.rotationY + (idx % 2) * 0.15, 0);
      const s = 0.85 + (idx % 4) * 0.12;
      dummy.scale.set(s, s, s * 1.25);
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

  // Instanced white glamping geodesic domes in eastern sea-breeze section
  if (domePositions.length) {
    const domeGeo = new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const domeMat = new THREE.MeshStandardMaterial({
      color: '#f3efe6',
      emissive: '#ffd8a8',
      emissiveIntensity: 0.3,
      roughness: 0.55,
    });
    nightMaterials.push({ mat: domeMat, baseIntensity: 0.65 });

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

  // Warm string-light lamps along central camp spine
  const lampGeo = new THREE.SphereGeometry(0.55, 8, 6);
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fff1c1',
    emissive: '#ffbe55',
    emissiveIntensity: 1.4,
  });
  nightMaterials.push({ mat: lampMat, baseIntensity: 1.6 });

  const lampPts = [];
  for (let u = -bounds.length * 0.42; u <= bounds.length * 0.42; u += 26) {
    const wx = bounds.obbCenterX + u * cosA;
    const wz = bounds.obbCenterZ + u * sinA;
    if (pointInPolygonXZ(wx, wz, ring)) lampPts.push({ x: wx, z: wz });
  }
  if (lampPts.length) {
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampPts.length);
    const dummy = new THREE.Object3D();
    lampPts.forEach((p, idx) => {
      dummy.position.set(p.x, 4.4, p.z);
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
    color: '#6b7280',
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
    // Shuttle buses & covered boarding bays
    const busPts = [];
    for (let u = -bounds.length * 0.36; u <= bounds.length * 0.36; u += 20) {
      for (let v = -bounds.width * 0.3; v <= bounds.width * 0.3; v += 24) {
        const wx = bounds.obbCenterX + u * cosA - v * sinA;
        const wz = bounds.obbCenterZ + u * sinA + v * cosA;
        if (pointInPolygonXZ(wx, wz, ring)) busPts.push({ x: wx, z: wz });
      }
    }
    const busGeo = new THREE.BoxGeometry(11.5, 3.2, 2.7);
    const busMat = new THREE.MeshStandardMaterial({
      color: themeConfig.edition === 'beach-please' ? '#18181b' : '#eef4ff',
      roughness: 0.4,
      metalness: 0.3,
    });
    const buses = new THREE.InstancedMesh(busGeo, busMat, Math.min(28, busPts.length));
    buses.castShadow = true;
    buses.userData.featureId = fid;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palette =
      themeConfig.edition === 'beach-please'
        ? ['#00cc33', '#222228', '#e24cf8', '#f5f5f5']
        : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#f8fafc'];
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

    // Illuminated bus stop shelter canopy
    const shelter = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.4, 7),
      new THREE.MeshStandardMaterial({
        color: '#1e293b',
        emissive: themeConfig.edition === 'beach-please' ? '#00FF00' : '#bce7ff',
        emissiveIntensity: 0.5,
      })
    );
    nightMaterials.push({ mat: shelter.material, baseIntensity: 0.9 });
    shelter.position.set(bounds.cx, 4.4, bounds.cz);
    shelter.rotation.y = bounds.rotationY;
    shelter.userData.featureId = fid;
    pickableMeshes.push(shelter);
    group.add(shelter);
  } else {
    // Parking 1 & 2 instanced stylized parked cars
    const carPts = [];
    for (let u = -bounds.length * 0.44; u <= bounds.length * 0.44; u += 10.5) {
      for (let v = -bounds.width * 0.44; v <= bounds.width * 0.44; v += 14.0) {
        if (Math.abs(u % 42) < 6) continue; // aisle
        const wx = bounds.obbCenterX + u * cosA - v * sinA;
        const wz = bounds.obbCenterZ + u * sinA + v * cosA;
        if (pointInPolygonXZ(wx, wz, ring) && ((Math.abs(Math.round(u + v)) % 5) !== 0)) {
          carPts.push({ x: wx, z: wz });
        }
      }
    }
    const maxCars = Math.min(260, carPts.length);
    if (maxCars > 0) {
      const carGeo = new THREE.BoxGeometry(4.3, 1.45, 2.0);
      const carMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.45 });
      const cars = new THREE.InstancedMesh(carGeo, carMat, maxCars);
      cars.userData.featureId = fid;
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const palette = ['#e2e8f0', '#94a3b8', '#334155', '#1e293b', '#dc2626', '#2563eb', '#f59e0b', '#cbd5e1'];
      for (let i = 0; i < maxCars; i++) {
        dummy.position.set(carPts[i].x, 0.92, carPts[i].z);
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
 * Build complete coastal terrain, all 159 GeoJSON surfaces, Black Sea, Epava Evanghelia,
 * roads, railway, Heliport, Camping, Parking 1 & 2, and Bus Stop.
 *
 * @param {object} geojson
 * @param {object} [themeConfig={}]
 */
export function buildTerrain(geojson, themeConfig = {}) {
  const group = new THREE.Group();
  group.name = 'TerrainGroup';

  const pickableMeshes = [];
  const featureCenters = {};
  const nightMaterials = [];
  const pal = themeConfig.palette || {};
  const isBP = themeConfig.edition === 'beach-please';

  // 1. Base coastal land apron (west of shoreline, extends far N/S/W)
  const landShape = new THREE.Shape();
  const zNorth = -1400;
  const zSouth = 1200;
  const xWest = -1450;
  // Shape uses (x, -z) before rotateX(-PI/2)
  landShape.moveTo(xWest, -zNorth);
  landShape.lineTo(shorelineX(zNorth) + 18, -zNorth);
  landShape.lineTo(shorelineX(zSouth) + 18, -zSouth);
  landShape.lineTo(xWest, -zSouth);
  landShape.closePath();

  const landGeo = new THREE.ShapeGeometry(landShape);
  landGeo.rotateX(-Math.PI / 2);
  const landMat = new THREE.MeshStandardMaterial({
    color: pal.terrainBase || (isBP ? '#1d241c' : '#2a3d2b'),
    roughness: 0.96,
    metalness: 0.02,
  });
  const landMesh = new THREE.Mesh(landGeo, landMat);
  landMesh.position.y = -0.05;
  landMesh.receiveShadow = true;
  group.add(landMesh);

  // 2. Extended coastal sandy beach strip hugging the diagonal Black Sea shoreline
  const beachShape = new THREE.Shape();
  const beachW = 54;
  beachShape.moveTo(shorelineX(zNorth) - beachW, -zNorth);
  beachShape.lineTo(shorelineX(zNorth) + 22, -zNorth);
  beachShape.lineTo(shorelineX(zSouth) + 22, -zSouth);
  beachShape.lineTo(shorelineX(zSouth) - beachW, -zSouth);
  beachShape.closePath();
  const beachGeo = new THREE.ShapeGeometry(beachShape);
  beachGeo.rotateX(-Math.PI / 2);
  const beachMesh = new THREE.Mesh(
    beachGeo,
    new THREE.MeshStandardMaterial({
      color: pal.sand || '#dfc28a',
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  beachMesh.position.y = 0.03;
  beachMesh.receiveShadow = true;
  group.add(beachMesh);

  // 3. Marea Neagra (Black Sea) — animated shimmering coastal ocean mesh + surf foam strip
  const seaTex = makeSeaTexture(isBP);
  const seaW = 1750;
  const seaL = 2700;
  const seaGeo = new THREE.PlaneGeometry(seaW, seaL, 44, 56);
  seaGeo.rotateX(-Math.PI / 2);

  // Align sea plane with the diagonal Costinesti coastline angle
  const coastAngle = Math.atan2(-0.42, 1); // dx/dz = -0.42
  const seaMat = new THREE.MeshStandardMaterial({
    map: seaTex,
    color: pal.sea || (isBP ? '#0a334e' : '#0f5e8a'),
    roughness: 0.18,
    metalness: 0.55,
    emissive: isBP ? '#061d2e' : '#09243d',
    emissiveIntensity: 0.35,
  });
  nightMaterials.push({ mat: seaMat, baseIntensity: 0.72 });

  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  // Center of coastline at z=-100 is x = shorelineX(-100) ≈ 337; shift sea east by seaW/2
  const coastMidZ = -100;
  const coastMidX = shorelineX(coastMidZ);
  const cosC = Math.cos(-coastAngle);
  const sinC = Math.sin(-coastAngle);
  seaMesh.rotation.y = coastAngle;
  seaMesh.position.set(
    coastMidX + cosC * (seaW * 0.5 - 6),
    -0.02,
    coastMidZ + sinC * (seaW * 0.5 - 6)
  );
  seaMesh.receiveShadow = true;
  group.add(seaMesh);

  const seaPosAttr = seaGeo.attributes.position;
  const seaBaseY = new Float32Array(seaPosAttr.count);
  for (let i = 0; i < seaPosAttr.count; i++) {
    seaBaseY[i] = seaPosAttr.getY(i);
  }

  // Animated white surf foam ribbon right along the water's edge
  const foamGeo = new THREE.PlaneGeometry(16, seaL, 2, 24);
  foamGeo.rotateX(-Math.PI / 2);
  const foamMat = new THREE.MeshBasicMaterial({
    color: '#eef9ff',
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const surfFoam = new THREE.Mesh(foamGeo, foamMat);
  surfFoam.rotation.y = coastAngle;
  surfFoam.position.set(coastMidX + 4, 0.06, coastMidZ);
  group.add(surfFoam);

  // 4. All 159 official GeoJSON surfaces with clean non-z-fighting vertical stacking
  const surfaceConfig = {
    'iarbă': { y: 0.06, color: pal.grass || (isBP ? '#264428' : '#35663b'), roughness: 0.95 },
    'nisip': { y: 0.095, color: pal.sand || '#e2c58d', roughness: 0.92 },
    'beton': { y: 0.135, color: pal.concrete || (isBP ? '#3a3d45' : '#6c727f'), roughness: 0.88 },
    'piațetă': { y: 0.18, color: pal.plaza || (isBP ? '#444650' : '#858a99'), roughness: 0.84 },
    'alee': { y: 0.225, color: pal.walkway || (isBP ? '#4f525d' : '#a09ea8'), roughness: 0.85 },
    'terasă': { y: 0.27, color: pal.terrace || (isBP ? '#5c4b3c' : '#9c7d60'), roughness: 0.82 },
    'sine': { y: 0.24, color: '#4c4945', roughness: 0.96 },
  };

  const surfaceMaterials = {};
  for (const [k, cfg] of Object.entries(surfaceConfig)) {
    surfaceMaterials[k] = new THREE.MeshStandardMaterial({
      color: cfg.color,
      roughness: cfg.roughness,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  }

  let surfIdx = 0;
  for (const f of geojson.features || []) {
    const props = f.properties || {};
    if (props.kind !== 'surface') continue;
    const rings = extractRings(f.geometry);
    const stype = props.type || 'beton';
    const cfg = surfaceConfig[stype] || surfaceConfig.beton;
    const mat = surfaceMaterials[stype] || surfaceMaterials.beton;

    for (const poly of rings) {
      const geom = createPolygonGeometry(poly[0], 0, poly.slice(1));
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.y = cfg.y + (surfIdx % 9) * 0.0022;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    if (stype === 'sine') {
      buildRailwayDetails(f, group, nightMaterials);
    }
    surfIdx += 1;
  }

  // 5. Authentic regional roads: Str. Emil Costinescu (East seafront), Str. Henri Coanda (South), DN 39 (West)
  const roadTex = makeRoadTexture('#f5f5f0', isBP ? '#1e2026' : '#2d323d');

  // 5a. Str. Emil Costinescu (runs parallel to coastline along east promenade, x ≈ shorelineX(z) - 34)
  const promLen = 1750;
  const promTex = roadTex.clone();
  promTex.needsUpdate = true;
  promTex.repeat.set(1, 55);
  const promGeo = new THREE.PlaneGeometry(11.5, promLen);
  promGeo.rotateX(-Math.PI / 2);
  const promRoad = new THREE.Mesh(
    promGeo,
    new THREE.MeshStandardMaterial({ map: promTex, roughness: 0.86 })
  );
  promRoad.rotation.y = coastAngle;
  promRoad.position.set(shorelineX(-100) - 38, 0.17, -100);
  promRoad.receiveShadow = true;
  group.add(promRoad);

  // Streetlights along Str. Emil Costinescu
  const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.7, roughness: 0.35 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fff6d6',
    emissive: isBP ? '#00FF00' : '#ffa0d1',
    emissiveIntensity: 1.4,
  });
  nightMaterials.push({ mat: bulbMat, baseIntensity: 1.7 });

  const lampCount = 34;
  const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.18, 7.5, 6), poleMat, lampCount);
  const bulbInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), bulbMat, lampCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < lampCount; i++) {
    const z = -620 + i * 32;
    const x = shorelineX(z) - 31;
    dummy.position.set(x, 3.75, z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 7.7, z);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);
  }
  poleInst.instanceMatrix.needsUpdate = true;
  bulbInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst, bulbInst);

  // 5b. Str. Henri Coanda (southern resort approach road leading past Poarta Acces 2)
  const southTex = roadTex.clone();
  southTex.needsUpdate = true;
  southTex.repeat.set(1, 32);
  const southRoad = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 920),
    new THREE.MeshStandardMaterial({ map: southTex, roughness: 0.86 })
  );
  southRoad.rotation.x = -Math.PI / 2;
  southRoad.rotation.z = Math.PI / 2 - 0.16;
  southRoad.position.set(-140, 0.16, 268);
  southRoad.receiveShadow = true;
  group.add(southRoad);

  // 5c. DN 39 (Western National Highway west of the railway & parking lots)
  const dnTex = roadTex.clone();
  dnTex.needsUpdate = true;
  dnTex.repeat.set(2, 70);
  const dnGeo = new THREE.PlaneGeometry(18, 2200);
  dnGeo.rotateX(-Math.PI / 2);
  const dn39 = new THREE.Mesh(
    dnGeo,
    new THREE.MeshStandardMaterial({ map: dnTex, roughness: 0.85 })
  );
  dn39.rotation.y = coastAngle - 0.04;
  dn39.position.set(-845, 0.15, -140);
  dn39.receiveShadow = true;
  group.add(dn39);

  // 6. Epava Evanghelia (offshore SE) & Heliport (west of railway)
  const wreckFoam = buildEpavaEvanghelia(group, pickableMeshes, featureCenters);
  const heliAnim = buildHeliport(group, pickableMeshes, featureCenters, nightMaterials, themeConfig);

  // 7. Official Camping (nib-351), Bus Stop (nib-401), Parking 1 (nib-402), Parking 2 (nib-403)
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

  /**
   * Animate sea ripples, shoreline surf foam, shipwreck wake, and heliport beacons.
   */
  function update(dt, elapsed) {
    // Sea texture gentle drift + subtle vertex waves
    seaTex.offset.x = (elapsed * 0.014) % 1;
    seaTex.offset.y = (elapsed * 0.008) % 1;

    for (let i = 0; i < seaPosAttr.count; i++) {
      const vx = seaPosAttr.getX(i);
      const vz = seaPosAttr.getZ(i);
      const wave =
        Math.sin(vx * 0.035 + elapsed * 1.45) * 0.32 +
        Math.cos(vz * 0.025 - elapsed * 1.05) * 0.24;
      seaPosAttr.setY(i, seaBaseY[i] + wave);
    }
    seaPosAttr.needsUpdate = true;

    // Shoreline surf wash breath
    surfFoam.position.x = coastMidX + 4 + Math.sin(elapsed * 1.6) * 2.8;
    foamMat.opacity = 0.36 + 0.2 * (0.5 + 0.5 * Math.sin(elapsed * 1.6));

    // Wreck foam pulse
    if (wreckFoam) {
      const s = 1 + 0.06 * Math.sin(elapsed * 1.9);
      wreckFoam.scale.set(0.62 * s, 1.45 * s, 1);
    }

    // Heliport perimeter beacon blink & windsock flutter
    if (heliAnim) {
      const blink = Math.sin(elapsed * 4.5) > 0 ? 2.2 : 0.35;
      heliAnim.beaconMat.emissiveIntensity = blink;
      heliAnim.sock.rotation.y = Math.sin(elapsed * 3.1) * 0.22;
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

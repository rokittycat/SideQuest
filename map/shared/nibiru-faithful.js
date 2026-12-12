import * as THREE from 'three';
import {
  lonLatToXZ,
  extractRings,
  createPolygonGeometry,
  polygonBoundsXZ,
  pointInPolygonXZ,
} from './geo.js';

/**
 * Faithful NIBIRU 2026 Three.js Geometry & Metadata Module
 *
 * Implements exact 3D architecture, crowd barriers, instanced furniture, entry gates,
 * Energy Games roller rink, Altos timber pergola, sports court enclosures, Tiroliana
 * catenary rocket glider, and building style metadata matching
 * `origin/main:nibiru-data/raw/map-bundle.js` (extracted in
 * `map/data/nibiru-bundle-extracted.json`).
 *
 * Coordinate System Convention (Three.js Right-Handed Y-Up):
 *   +X = East, +Y = Up, +Z = South (z = -omnisY)
 *   rotation.y = omnisAngRad = -atan2(dz, dx)
 */

// ---------------------------------------------------------------------------
// Internal Safe Context & Utility Helpers
// ---------------------------------------------------------------------------

const DEFAULT_HIDE_IN_NIBIRU_IDS = new Set([
  // Perimeters: NEVER extruded as solid walls (only west glass rail sn / flat slab)
  'nib-155',
  'nib-162',
  // Kent Lounge: rendered via dedicated faithful canopy builder in buildNibiruFaithfulExtras
  'nib-404',
  // Non-solid placeholder zones
  'nib-351',
  'nib-401',
  'nib-402',
  'nib-403',
  // Technical blocks filtered out of lZ by !/^Tehnic/
  'nib-174',
  'nib-175',
  'nib-223',
  'nib-250',
  'nib-253',
  'nib-257',
  'nib-262',
  'nib-266',
  'nib-268',
  'nib-281',
  'nib-292',
  // Legacy absent IDs in lZ exclusion string
  'nib-018',
  'nib-190',
]);

const DEFAULT_TIROLIANA_NORTH = new THREE.Vector3(147.654, 30.0, -71.634);
const DEFAULT_TIROLIANA_SOUTH = new THREE.Vector3(160.778, 30.0, 19.681);

function safeRegisterNight(ctx, mat, baseIntensity = 1.2) {
  if (ctx && Array.isArray(ctx.nightMaterials) && mat) {
    ctx.nightMaterials.push({ mat, baseIntensity });
  }
}

function safeRegisterUpdater(ctx, fn) {
  if (ctx && Array.isArray(ctx.updaters) && typeof fn === 'function') {
    ctx.updaters.push(fn);
  }
}

function safeRegisterPickable(obj, featureId, ctx) {
  if (!obj || !featureId) return;
  const target = ctx && Array.isArray(ctx.pickableMeshes) ? ctx.pickableMeshes : null;
  obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = featureId;
      if (target) target.push(child);
    }
  });
}

function safeSetFeatureCenter(ctx, fid, center, overwrite = false) {
  if (!ctx || !ctx.featureCenters || !fid) return;
  if (overwrite || !ctx.featureCenters[fid]) {
    ctx.featureCenters[fid] = center;
  }
}

function toVec3(input, fallback) {
  if (!input) return fallback.clone();
  if (input.isVector3) return input.clone();
  if (Array.isArray(input) && input.length >= 3) {
    return new THREE.Vector3(Number(input[0]) || 0, Number(input[1]) || 0, Number(input[2]) || 0);
  }
  if (typeof input === 'object' && 'x' in input) {
    return new THREE.Vector3(Number(input.x) || 0, Number(input.y) || 0, Number(input.z) || 0);
  }
  return fallback.clone();
}

/**
 * Extract an array of Three.js { x, z } points from an extracted bundle polyline entry.
 * Prefers pre-converted `threeXZ_yUp`, falling back to `lonLat` via `lonLatToXZ` or
 * `bundleXY_zUp` via `{ x: ox, z: -oy }`.
 */
function extractPolylineXZ(polyObj) {
  if (!polyObj) return [];
  if (Array.isArray(polyObj.threeXZ_yUp) && polyObj.threeXZ_yUp.length) {
    return polyObj.threeXZ_yUp.map((p) => ({ x: p[0], z: p[1] }));
  }
  if (Array.isArray(polyObj.lonLat) && polyObj.lonLat.length) {
    return polyObj.lonLat.map((p) => lonLatToXZ(p[0], p[1]));
  }
  if (Array.isArray(polyObj.bundleXY_zUp) && polyObj.bundleXY_zUp.length) {
    return polyObj.bundleXY_zUp.map((p) => ({ x: p[0], z: -p[1] }));
  }
  return [];
}

function findFeatureById(geojson, id) {
  if (!geojson || !Array.isArray(geojson.features)) return null;
  for (let i = 0; i < geojson.features.length; i++) {
    const f = geojson.features[i];
    if (f?.properties?.id === id) return f;
  }
  return null;
}

function boundsFromFeatureOrOb(feature, ob) {
  if (feature?.geometry) {
    const rings = extractRings(feature.geometry);
    if (rings.length && rings[0].length && rings[0][0].length >= 3) {
      const ring = rings[0][0];
      return { ring, bounds: polygonBoundsXZ(ring) };
    }
  }
  if (ob) {
    const cx = typeof ob.threeX === 'number' ? ob.threeX : Number(ob.cx) || 0;
    const cz = typeof ob.threeZ === 'number' ? ob.threeZ : -(Number(ob.cy) || 0);
    const rotY = Number(ob.angRad) || 0;
    const len = Number(ob.lenLong) || 12;
    const wid = Number(ob.lenShort) || 6;
    return {
      ring: null,
      bounds: {
        cx,
        cz,
        obbCenterX: cx,
        obbCenterZ: cz,
        length: len,
        width: wid,
        aabbWidth: len,
        aabbDepth: wid,
        rotationY: rotY,
        angle: -rotY,
        area: len * wid,
      },
    };
  }
  return { ring: null, bounds: null };
}

function makeCanvasSignTexture(title, subtitle, bg, fg, accent) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g2d = c.getContext('2d');
  if (!g2d) return null;

  g2d.fillStyle = bg;
  g2d.fillRect(0, 0, 512, 128);

  g2d.strokeStyle = accent;
  g2d.lineWidth = 4;
  g2d.strokeRect(6, 6, 500, 116);

  g2d.fillStyle = fg;
  g2d.font = '800 48px system-ui, -apple-system, sans-serif';
  g2d.textAlign = 'center';
  g2d.textBaseline = 'middle';
  g2d.fillText(title, 256, subtitle ? 48 : 64, 470);

  if (subtitle) {
    g2d.fillStyle = accent;
    g2d.font = '700 20px system-ui, -apple-system, sans-serif';
    g2d.fillText(subtitle, 256, 94, 470);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCarnivalStripeTexture(colors) {
  if (typeof document === 'undefined') return null;
  const palette =
    Array.isArray(colors) && colors.length
      ? colors
      : ['#d8347c', '#f2a020', '#3fa8d8', '#e8d020'];
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g2d = c.getContext('2d');
  if (!g2d) return null;

  const stripes = 16;
  const sw = c.width / stripes;
  for (let i = 0; i < stripes; i++) {
    g2d.fillStyle = palette[i % palette.length];
    g2d.fillRect(i * sw, 0, sw + 1, c.height);
  }
  g2d.fillStyle = '#f2c31d';
  g2d.fillRect(0, 0, c.width, 8);
  g2d.fillRect(0, c.height - 8, c.width, 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

// ---------------------------------------------------------------------------
// Sub-builders for buildNibiruFaithfulExtras
// ---------------------------------------------------------------------------

/**
 * sn_arenaWestGlassRail (23 pts, NIBIRU only):
 * Translucent glass/mesh crowd rail along the west curve of nib-155 Nibiru Arena.
 * Zero solid walls. Uses InstancedMesh for posts, rails, and glass panels.
 */
function buildArenaWestGlassRail(snData, ctx) {
  const pts = extractPolylineXZ(snData);
  if (pts.length < 2) return null;

  const spacing = Number(snData.segmentSpacingM) || 3.0;
  const postW = snData.postGeometry?.box?.[0] || 0.12;
  const postH = snData.postGeometry?.box?.[2] || 2.1;
  const postY = snData.postGeometry?.centerHeightM || 1.05;
  const postColor = snData.postGeometry?.color || '#2b3038';
  const railHeights = Array.isArray(snData.railHeightsM) ? snData.railHeightsM : [0.7, 1.6];
  const railThick = snData.railGeometry?.thicknessM || 0.07;
  const panelThick = snData.panelGeometry?.thicknessM || 0.03;
  const panelH = snData.panelGeometry?.heightM || 1.806;
  const panelY = snData.panelGeometry?.centerHeightM || 1.008;
  const panelColor = snData.panelGeometry?.color || '#9aa7b3';
  const panelOpacity = typeof snData.panelGeometry?.opacity === 'number' ? snData.panelGeometry.opacity : 0.22;

  const subSegs = [];
  const postPts = [];

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) continue;

    const steps = Math.max(1, Math.round(dist / spacing));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const p0 = { x: a.x + dx * t0, z: a.z + dz * t0 };
      const p1 = { x: a.x + dx * t1, z: a.z + dz * t1 };
      if (subSegs.length === 0) postPts.push(p0);
      postPts.push(p1);
      subSegs.push({
        mx: (p0.x + p1.x) * 0.5,
        mz: (p0.z + p1.z) * 0.5,
        len: Math.hypot(p1.x - p0.x, p1.z - p0.z),
        rotY: -Math.atan2(p1.z - p0.z, p1.x - p0.x),
      });
    }
  }

  if (!subSegs.length) return null;

  const railGroup = new THREE.Group();
  railGroup.name = 'sn_arenaWestGlassRail';

  const steelMat = new THREE.MeshStandardMaterial({
    color: postColor,
    roughness: 0.38,
    metalness: 0.68,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: panelColor,
    transparent: true,
    opacity: panelOpacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.2,
    metalness: 0.15,
  });

  const dummy = new THREE.Object3D();

  // Instanced brushed-steel vertical posts
  const postMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(postW, postH, postW),
    steelMat,
    postPts.length
  );
  postMesh.castShadow = true;
  for (let i = 0; i < postPts.length; i++) {
    dummy.position.set(postPts[i].x, postY, postPts[i].z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);
  }
  postMesh.instanceMatrix.needsUpdate = true;
  railGroup.add(postMesh);

  // Instanced horizontal rails (0.7m & 1.6m)
  const railMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, railThick, railThick),
    steelMat,
    subSegs.length * railHeights.length
  );
  let rIdx = 0;
  for (let i = 0; i < subSegs.length; i++) {
    const seg = subSegs[i];
    for (let h = 0; h < railHeights.length; h++) {
      dummy.position.set(seg.mx, railHeights[h], seg.mz);
      dummy.rotation.set(0, seg.rotY, 0);
      dummy.scale.set(seg.len, 1, 1);
      dummy.updateMatrix();
      railMesh.setMatrixAt(rIdx++, dummy.matrix);
    }
  }
  railMesh.instanceMatrix.needsUpdate = true;
  railGroup.add(railMesh);

  // Instanced translucent glass/mesh infill panels
  const panelMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, panelH, panelThick),
    glassMat,
    subSegs.length
  );
  for (let i = 0; i < subSegs.length; i++) {
    const seg = subSegs[i];
    dummy.position.set(seg.mx, panelY, seg.mz);
    dummy.rotation.set(0, seg.rotY, 0);
    dummy.scale.set(seg.len, 1, 1);
    dummy.updateMatrix();
    panelMesh.setMatrixAt(i, dummy.matrix);
  }
  panelMesh.instanceMatrix.needsUpdate = true;
  railGroup.add(panelMesh);

  safeRegisterPickable(railGroup, 'nib-155', ctx);
  return railGroup;
}

/**
 * l5_beerGardenPicnicTables (36 pts, NIBIRU only):
 * Flat translucent nib-162 base slab (zero solid walls!) + 131 instanced wooden
 * picnic tables with dual benches aligned to nib-318 (2 InstancedMesh draw calls
 * for all tables + benches + legs, strictly <= 4 meshes total!) + perimeter planters
 * and 6.4m light poles.
 */
function buildBeerGardenFaithful(l5Data, bundleData, geojson, ctx) {
  const poly = extractPolylineXZ(l5Data);
  if (poly.length < 3) return null;

  const group = new THREE.Group();
  group.name = 'l5_beerGardenPicnicTables';

  // Flat translucent dark base slab for nib-162 (ZERO solid outer walls!)
  const f162 = findFeatureById(geojson, 'nib-162');
  const slabSpec = bundleData?.fences?.nib162_beerGardenPerimeter?.baseSlab;
  if (f162?.geometry) {
    const rings = extractRings(f162.geometry);
    if (rings.length && rings[0].length && rings[0][0].length >= 3) {
      const slabRing = rings[0][0];
      const slabGeo = createPolygonGeometry(slabRing, slabSpec?.z || 0.12);
      const slabMat = new THREE.MeshStandardMaterial({
        color: slabSpec?.color || '#3c414c',
        transparent: true,
        opacity: typeof slabSpec?.opacity === 'number' ? slabSpec.opacity : 0.85,
        roughness: 0.88,
        metalness: 0.05,
      });
      const slabMesh = new THREE.Mesh(slabGeo, slabMat);
      slabMesh.receiveShadow = true;
      group.add(slabMesh);

      const b162 = polygonBoundsXZ(slabRing);
      safeSetFeatureCenter(ctx, 'nib-162', { x: b162.cx, y: 4, z: b162.cz, radius: 34 });
    }
  }

  // Alignment angle from nib-318 (Pendul) or bundle alignmentAngleRad
  let rotY = typeof l5Data.alignmentAngleRad === 'number' ? l5Data.alignmentAngleRad : 2.808294;
  const f318 = findFeatureById(geojson, 'nib-318');
  if (f318?.geometry) {
    const r318 = extractRings(f318.geometry);
    if (r318.length && r318[0][0]?.length >= 3) {
      rotY = polygonBoundsXZ(r318[0][0]).rotationY;
    }
  }

  // Local +X in world XZ under rotation.y = rotY is (cos(rotY), -sin(rotY))
  const ux = Math.cos(rotY);
  const uz = -Math.sin(rotY);
  const vx = Math.sin(rotY);
  const vz = Math.cos(rotY);

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  let sumX = 0;
  let sumZ = 0;

  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    sumX += p.x;
    sumZ += p.z;
    const u = p.x * ux + p.z * uz;
    const v = p.x * vx + p.z * vz;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const centroidX = sumX / poly.length;
  const centroidZ = sumZ / poly.length;

  const stepU = Number(l5Data.gridStepAlongM) || 3.2;
  const stepV = Number(l5Data.gridStepAcrossM) || 2.6;
  const inset = Number(l5Data.endpointInsetCheckM) || 1.1;
  const maxTables = Number(l5Data.maxTables) || 260;

  const tablePositions = [];
  for (let u = minU + stepU * 0.5; u <= maxU - stepU * 0.5 && tablePositions.length < maxTables; u += stepU) {
    for (let v = minV + stepV * 0.5; v <= maxV - stepV * 0.5 && tablePositions.length < maxTables; v += stepV) {
      const cx = u * ux + v * vx;
      const cz = u * uz + v * vz;
      const p1x = cx - ux * inset;
      const p1z = cz - uz * inset;
      const p2x = cx + ux * inset;
      const p2z = cz + uz * inset;
      if (
        pointInPolygonXZ(cx, cz, poly) &&
        pointInPolygonXZ(p1x, p1z, poly) &&
        pointInPolygonXZ(p2x, p2z, poly)
      ) {
        tablePositions.push({ x: cx, z: cz });
      }
    }
  }

  // Build ALL picnic tables + dual benches using ONLY 2 THREE.InstancedMesh draw calls!
  if (tablePositions.length > 0) {
    const td = l5Data.tableDimensions || {};
    const baseY = typeof td.baseElevationZ === 'number' ? td.baseElevationZ : 0.1;
    const topColor = td.tableTop?.color || '#b9854a';
    const legColor = td.tableLegs?.color || '#9a6c38';

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.82, metalness: 0.04 });
    const legMat = new THREE.MeshStandardMaterial({ color: legColor, roughness: 0.86, metalness: 0.04 });

    // Top-surface parts per table (3): table top + 2 bench seats
    const topParts = [
      { x: 0, y: baseY + 0.76, z: 0, sx: 2.2, sy: 0.06, sz: 0.8 },
      { x: 0, y: baseY + 0.47, z: -0.58, sx: 2.2, sy: 0.05, sz: 0.26 },
      { x: 0, y: baseY + 0.47, z: 0.58, sx: 2.2, sy: 0.05, sz: 0.26 },
    ];
    // Support leg parts per table (6): 2 table legs + 4 bench legs
    const legParts = [
      { x: -0.85, y: baseY + 0.37, z: 0, sx: 0.08, sy: 0.74, sz: 0.76 },
      { x: 0.85, y: baseY + 0.37, z: 0, sx: 0.08, sy: 0.74, sz: 0.76 },
      { x: -0.85, y: baseY + 0.225, z: -0.58, sx: 0.07, sy: 0.45, sz: 0.26 },
      { x: 0.85, y: baseY + 0.225, z: -0.58, sx: 0.07, sy: 0.45, sz: 0.26 },
      { x: -0.85, y: baseY + 0.225, z: 0.58, sx: 0.07, sy: 0.45, sz: 0.26 },
      { x: 0.85, y: baseY + 0.225, z: 0.58, sx: 0.07, sy: 0.45, sz: 0.26 },
    ];

    const topInstanced = new THREE.InstancedMesh(unitBox, topMat, tablePositions.length * topParts.length);
    topInstanced.castShadow = true;
    topInstanced.receiveShadow = true;

    const legInstanced = new THREE.InstancedMesh(unitBox, legMat, tablePositions.length * legParts.length);
    legInstanced.castShadow = true;

    const tableMat = new THREE.Matrix4();
    const partMat = new THREE.Matrix4();
    const worldMat = new THREE.Matrix4();
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const oneScale = new THREE.Vector3(1, 1, 1);
    const idQuat = new THREE.Quaternion();
    const posV = new THREE.Vector3();
    const partPos = new THREE.Vector3();
    const partScale = new THREE.Vector3();

    let tIdx = 0;
    let lIdx = 0;
    for (let i = 0; i < tablePositions.length; i++) {
      posV.set(tablePositions[i].x, 0, tablePositions[i].z);
      tableMat.compose(posV, quat, oneScale);

      for (let k = 0; k < topParts.length; k++) {
        const pt = topParts[k];
        partPos.set(pt.x, pt.y, pt.z);
        partScale.set(pt.sx, pt.sy, pt.sz);
        partMat.compose(partPos, idQuat, partScale);
        worldMat.multiplyMatrices(tableMat, partMat);
        topInstanced.setMatrixAt(tIdx++, worldMat);
      }
      for (let k = 0; k < legParts.length; k++) {
        const pt = legParts[k];
        partPos.set(pt.x, pt.y, pt.z);
        partScale.set(pt.sx, pt.sy, pt.sz);
        partMat.compose(partPos, idQuat, partScale);
        worldMat.multiplyMatrices(tableMat, partMat);
        legInstanced.setMatrixAt(lIdx++, worldMat);
      }
    }

    topInstanced.instanceMatrix.needsUpdate = true;
    legInstanced.instanceMatrix.needsUpdate = true;
    topInstanced.userData.picnicTableCount = tablePositions.length;
    group.add(topInstanced, legInstanced);
  }

  // Perimeter planters every 3rd vertex (instanced) + 6.4m light poles every 9th vertex (instanced)
  const planterSpec = l5Data.perimeterPlanters || {};
  const planterStep = Number(planterSpec.everyNthVertex) || 3;
  const planterInset = Number(planterSpec.insetM) || 1.5;
  const planterCoords = [];
  for (let i = 0; i < poly.length; i += planterStep) {
    const p = poly[i];
    const dx = centroidX - p.x;
    const dz = centroidZ - p.z;
    const d = Math.hypot(dx, dz) || 1;
    planterCoords.push({ x: p.x + (dx / d) * planterInset, z: p.z + (dz / d) * planterInset });
  }

  const dummy = new THREE.Object3D();
  if (planterCoords.length > 0) {
    const pBoxMat = new THREE.MeshStandardMaterial({ color: planterSpec.boxColor || '#bdbfc2', roughness: 0.78 });
    const pTrunkMat = new THREE.MeshStandardMaterial({ color: planterSpec.trunkColor || '#7a6a52', roughness: 0.9 });
    const pLeafMat = new THREE.MeshStandardMaterial({ color: '#5b8a4d', roughness: 0.85 });

    const pBox = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.75, 1.15), pBoxMat, planterCoords.length);
    const pTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.11, 1.5, 6), pTrunkMat, planterCoords.length);
    const pCanopy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.95, 1), pLeafMat, planterCoords.length);
    pBox.castShadow = true;
    pCanopy.castShadow = true;

    const cColors = [new THREE.Color('#4f7f46'), new THREE.Color('#6f9a55')];
    for (let i = 0; i < planterCoords.length; i++) {
      const c = planterCoords[i];
      dummy.position.set(c.x, 0.48, c.z);
      dummy.rotation.set(0, i * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pBox.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, 1.45, c.z);
      dummy.updateMatrix();
      pTrunk.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, 2.55, c.z);
      dummy.scale.set(1, 0.82, 1);
      dummy.updateMatrix();
      pCanopy.setMatrixAt(i, dummy.matrix);
      pCanopy.setColorAt(i, cColors[i % cColors.length]);
    }
    pBox.instanceMatrix.needsUpdate = true;
    pTrunk.instanceMatrix.needsUpdate = true;
    pCanopy.instanceMatrix.needsUpdate = true;
    if (pCanopy.instanceColor) pCanopy.instanceColor.needsUpdate = true;
    group.add(pBox, pTrunk, pCanopy);
  }

  const poleSpec = l5Data.perimeterLightPoles || {};
  const poleStep = Number(poleSpec.everyNthVertex) || 9;
  const poleRatio = typeof poleSpec.insetRatio === 'number' ? poleSpec.insetRatio : 0.1;
  const poleH = Number(poleSpec.heightM) || 6.4;
  const poleCoords = [];
  for (let i = 0; i < poly.length; i += poleStep) {
    const p = poly[i];
    poleCoords.push({
      x: p.x + (centroidX - p.x) * poleRatio,
      z: p.z + (centroidZ - p.z) * poleRatio,
    });
  }

  if (poleCoords.length > 0) {
    const poleMat = new THREE.MeshStandardMaterial({
      color: poleSpec.color || '#c3c6ca',
      roughness: 0.38,
      metalness: 0.65,
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff2cc',
      emissive: '#ffc466',
      emissiveIntensity: 0.85,
    });
    safeRegisterNight(ctx, bulbMat, 1.45);

    const poleMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(poleSpec.radiusTop || 0.08, poleSpec.radiusBottom || 0.1, poleH, 6),
      poleMat,
      poleCoords.length
    );
    const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 8, 6), bulbMat, poleCoords.length);
    for (let i = 0; i < poleCoords.length; i++) {
      const c = poleCoords[i];
      dummy.position.set(c.x, poleH * 0.5, c.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(c.x, poleH + 0.12, c.z);
      dummy.updateMatrix();
      bulbMesh.setMatrixAt(i, dummy.matrix);
    }
    poleMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    group.add(poleMesh, bulbMesh);
  }

  safeRegisterPickable(group, 'nib-162', ctx);
  group.userData.picnicTableCount = tablePositions.length;
  return group;
}

/**
 * l8_promenadeCafeTables (30 pts):
 * Instanced round outdoor bistro cafe tables (0xf1efe8 tops on pedestal) with
 * 3 angled wooden/slate chairs (42 sets inside l8) using THREE.InstancedMesh.
 */
function buildPromenadeCafeTables(l8Data) {
  const poly = extractPolylineXZ(l8Data);
  if (poly.length < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  const stepX = Number(l8Data.gridStepX) || 3.4;
  const stepZ = Number(l8Data.gridStepY) || 3.4;
  const maxSets = Number(l8Data.maxSets) || 120;
  const baseY = typeof l8Data.baseElevationZ === 'number' ? l8Data.baseElevationZ : 0.05;

  const pad = 0.8;
  const sets = [];
  for (let z = minZ + pad; z <= maxZ - pad && sets.length < maxSets; z += stepZ) {
    for (let x = minX + pad; x <= maxX - pad && sets.length < maxSets; x += stepX) {
      const oy = -z;
      const jitter = (Math.abs(7.0 * oy) % 1.0) * 0.5;
      const px = x + jitter;
      if (pointInPolygonXZ(px, z, poly)) {
        sets.push({ x: px, z });
      }
    }
  }

  if (!sets.length) return null;

  const group = new THREE.Group();
  group.name = 'l8_promenadeCafeTables';

  const td = l8Data.tableDimensions || {};
  const ch = l8Data.chairs || {};
  const chairsPerTable = Number(ch.countPerTable) || 3;
  const chairRad = Number(ch.radialOffsetM) || 0.78;
  const angleStart = typeof ch.angleStartRad === 'number' ? ch.angleStartRad : 0.5;

  const pedMat = new THREE.MeshStandardMaterial({
    color: td.baseCylinder?.color || '#2b2f36',
    roughness: 0.45,
    metalness: 0.6,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: td.topCylinder?.color || '#f1efe8',
    roughness: 0.4,
    metalness: 0.05,
  });
  const chairWoodMat = new THREE.MeshStandardMaterial({
    color: ch.seatAndBackColor || '#8a5a2b',
    roughness: 0.78,
  });
  const chairLegMat = new THREE.MeshStandardMaterial({
    color: ch.legColor || '#6d4621',
    roughness: 0.82,
  });

  const baseInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.32, 0.05, 10), pedMat, sets.length);
  const stemInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 8), pedMat, sets.length);
  const topInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 14), topMat, sets.length);
  topInst.castShadow = true;
  topInst.receiveShadow = true;

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  // 2 parts per chair (seat + backrest)
  const chairBodyInst = new THREE.InstancedMesh(unitBox, chairWoodMat, sets.length * chairsPerTable * 2);
  chairBodyInst.castShadow = true;
  const chairLegInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.05, 0.45, 0.05),
    chairLegMat,
    sets.length * chairsPerTable
  );

  const dummy = new THREE.Object3D();
  let cbIdx = 0;
  let clIdx = 0;

  for (let i = 0; i < sets.length; i++) {
    const s = sets[i];

    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);

    dummy.position.set(s.x, baseY + 0.025, s.z);
    dummy.updateMatrix();
    baseInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(s.x, baseY + 0.36, s.z);
    dummy.updateMatrix();
    stemInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(s.x, baseY + 0.72, s.z);
    dummy.updateMatrix();
    topInst.setMatrixAt(i, dummy.matrix);

    for (let k = 0; k < chairsPerTable; k++) {
      const ang = angleStart + (k * Math.PI * 2) / chairsPerTable;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const cx = s.x + cosA * chairRad;
      const cz = s.z + sinA * chairRad;
      // Local +X points radially outward along (cosA, sinA) -> rotation.y = -ang
      const rotY = -ang;

      // Seat
      dummy.position.set(cx, baseY + 0.45, cz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(0.38, 0.05, 0.38);
      dummy.updateMatrix();
      chairBodyInst.setMatrixAt(cbIdx++, dummy.matrix);

      // Backrest offset radially outward by +0.18m
      dummy.position.set(cx + cosA * 0.18, baseY + 0.66, cz + sinA * 0.18);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(0.05, 0.42, 0.38);
      dummy.updateMatrix();
      chairBodyInst.setMatrixAt(cbIdx++, dummy.matrix);

      // Chair central leg
      dummy.position.set(cx, baseY + 0.225, cz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chairLegInst.setMatrixAt(clIdx++, dummy.matrix);
    }
  }

  baseInst.instanceMatrix.needsUpdate = true;
  stemInst.instanceMatrix.needsUpdate = true;
  topInst.instanceMatrix.needsUpdate = true;
  chairBodyInst.instanceMatrix.needsUpdate = true;
  chairLegInst.instanceMatrix.needsUpdate = true;

  group.add(baseInst, stemInst, topInst, chairBodyInst, chairLegInst);
  group.userData.cafeSetCount = sets.length;
  return group;
}

/**
 * se_kentRingActiveNib404 / l7_kentRingFallback (34 pts):
 * Covered Kent Lounge architectural canopy (7.4m height, perimeter roof fascia trim,
 * semi-translucent tinted canopy roof opacity 0.5, structural columns every 3rd vertex,
 * back mural wall with pink disc, interior bar, dual illuminated corner pylons at H/V
 * extrema, plus instanced interior palm trees).
 */
function buildKentLoungeCanopy(seData, l7Data, geojson, ctx) {
  let ring = [];
  const f404 = findFeatureById(geojson, 'nib-404');
  if (f404?.geometry) {
    const rings = extractRings(f404.geometry);
    if (rings.length && rings[0][0]?.length >= 3) {
      ring = rings[0][0];
    }
  }
  if (!ring.length) ring = extractPolylineXZ(seData);
  if (!ring.length) ring = extractPolylineXZ(l7Data);
  if (ring.length < 3) return null;

  // Strip duplicate closing vertex if present
  const pts = ring.slice();
  if (pts.length > 3 && Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].z - pts[0].z) < 1e-4) {
    pts.pop();
  }

  const spec = seData || l7Data || {};
  const canopyH = Number(spec.canopyHeightM) || 7.4;
  const floorH = Number(spec.floorSlabZ) || 0.14;
  const bounds = polygonBoundsXZ(pts);

  const group = new THREE.Group();
  group.name = 'se_kentRingActiveNib404';

  // 1. Dark architectural floor slab (y = 0.14m)
  const floorMat = new THREE.MeshStandardMaterial({
    color: spec.floorSlabColor || '#23262b',
    roughness: 0.72,
    metalness: 0.12,
  });
  const floorSlab = new THREE.Mesh(createPolygonGeometry(pts, floorH), floorMat);
  floorSlab.receiveShadow = true;
  group.add(floorSlab);

  // 2. Semi-translucent tinted canopy roof at y = 7.4m (opacity 0.50)
  const canopyMat = new THREE.MeshStandardMaterial({
    color: spec.canopyColor || '#2c3138',
    transparent: true,
    opacity: typeof spec.canopyOpacity === 'number' ? spec.canopyOpacity : 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.28,
    metalness: 0.25,
  });
  const canopyMesh = new THREE.Mesh(createPolygonGeometry(pts, 0.1), canopyMat);
  canopyMesh.position.y = canopyH;
  canopyMesh.castShadow = true;
  group.add(canopyMesh);

  // 3. Perimeter roof fascia rim beam (0.22m x 0.30m) along all edges + structural columns every 3rd vertex
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: '#4a515c',
    roughness: 0.38,
    metalness: 0.62,
  });
  const colMat = new THREE.MeshStandardMaterial({
    color: spec.perimeterColumnColor || '#8f979e',
    roughness: 0.35,
    metalness: 0.7,
  });

  const dummy = new THREE.Object3D();
  const fasciaInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.3, 0.22), fasciaMat, pts.length);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.max(0.05, Math.hypot(dx, dz));
    dummy.position.set((a.x + b.x) * 0.5, canopyH + 0.05, (a.z + b.z) * 0.5);
    dummy.rotation.set(0, -Math.atan2(dz, dx), 0);
    dummy.scale.set(len + 0.06, 1, 1);
    dummy.updateMatrix();
    fasciaInst.setMatrixAt(i, dummy.matrix);
  }
  fasciaInst.instanceMatrix.needsUpdate = true;
  group.add(fasciaInst);

  const colStep = Number(spec.perimeterColumnStep) || 3;
  const colPts = [];
  for (let i = 0; i < pts.length; i += colStep) {
    colPts.push(pts[i]);
  }
  const colW = spec.perimeterColumnSize?.[0] || 0.26;
  const colInst = new THREE.InstancedMesh(new THREE.BoxGeometry(colW, canopyH, colW), colMat, colPts.length);
  colInst.castShadow = true;
  for (let i = 0; i < colPts.length; i++) {
    dummy.position.set(colPts[i].x, canopyH * 0.5, colPts[i].z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colInst.setMatrixAt(i, dummy.matrix);
  }
  colInst.instanceMatrix.needsUpdate = true;
  group.add(colInst);

  // 4. Back mural wall (10m tall along east chord) with glowing pink disc (r = 2.2m at y = 6.2m)
  const wallH = Number(spec.muralBackWallHeightM) || 10.0;
  let pMaxX = pts[0];
  let pMaxZ = pts[0];
  let pMinX = pts[0];
  let pMinZ = pts[0];
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].x > pMaxX.x) pMaxX = pts[i];
    if (pts[i].x < pMinX.x) pMinX = pts[i];
    if (pts[i].z > pMaxZ.z) pMaxZ = pts[i];
    if (pts[i].z < pMinZ.z) pMinZ = pts[i];
  }

  // East back chord from north-east apex (pMaxX) toward south apex (pMaxZ)
  const wallDx = pMaxZ.x - pMaxX.x;
  const wallDz = pMaxZ.z - pMaxX.z;
  const wallLen = Math.min(22, Math.max(10, Math.hypot(wallDx, wallDz) * 0.85));
  const wallRotY = -Math.atan2(wallDz, wallDx);
  const wallMidX = (pMaxX.x + pMaxZ.x) * 0.5;
  const wallMidZ = (pMaxX.z + pMaxZ.z) * 0.5;

  const muralGroup = new THREE.Group();
  muralGroup.position.set(wallMidX, 0, wallMidZ);
  muralGroup.rotation.y = wallRotY;

  const muralMat = new THREE.MeshStandardMaterial({ color: '#1f232c', roughness: 0.65, metalness: 0.15 });
  const muralWall = new THREE.Mesh(new THREE.BoxGeometry(wallLen, wallH, 0.35), muralMat);
  muralWall.position.y = wallH * 0.5;
  muralWall.castShadow = true;
  muralGroup.add(muralWall);

  const pinkMat = new THREE.MeshStandardMaterial({
    color: spec.pinkDiscColor || '#e0359a',
    emissive: spec.pinkDiscColor || '#e0359a',
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  safeRegisterNight(ctx, pinkMat, 1.35);
  const pinkDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(spec.pinkDiscRadiusM || 2.2, spec.pinkDiscRadiusM || 2.2, 0.42, 24),
    pinkMat
  );
  pinkDisc.rotation.x = Math.PI / 2;
  pinkDisc.position.set(0, spec.pinkDiscHeightZ || 6.2, 0);
  muralGroup.add(pinkDisc);
  group.add(muralGroup);

  // 5. Dual illuminated corner pylons at H/V extrema (north minZ & south maxZ vertices)
  const pylonSpec = spec.entrancePylons || {};
  const pyW = pylonSpec.size?.[0] || 0.9;
  const pyH = pylonSpec.size?.[2] || 5.2;
  const capW = pylonSpec.capSize?.[0] || 1.0;
  const capH = pylonSpec.capSize?.[2] || 0.5;

  const pylonBodyMat = new THREE.MeshStandardMaterial({
    color: pylonSpec.color || '#f2f4f6',
    roughness: 0.38,
    metalness: 0.15,
  });
  const pylonCapMat = new THREE.MeshStandardMaterial({
    color: pylonSpec.capColor || '#2f6fd0',
    emissive: pylonSpec.capColor || '#2f6fd0',
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });
  safeRegisterNight(ctx, pylonCapMat, 1.45);

  const extremaAnchors = [pMinZ, pMaxZ];
  for (let i = 0; i < extremaAnchors.length; i++) {
    const a = extremaAnchors[i];
    const pBody = new THREE.Mesh(new THREE.BoxGeometry(pyW, pyH, pyW), pylonBodyMat);
    pBody.position.set(a.x, pyH * 0.5, a.z);
    pBody.castShadow = true;
    group.add(pBody);

    const pCap = new THREE.Mesh(new THREE.BoxGeometry(capW, capH, capW), pylonCapMat);
    pCap.position.set(a.x, pyH + capH * 0.5, a.z);
    group.add(pCap);
  }

  // 6. Interior lounge bar with cyan neon strip
  const barGroup = new THREE.Group();
  barGroup.position.set(bounds.cx, floorH, bounds.cz);
  barGroup.rotation.y = bounds.rotationY;
  const barBody = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.12, 1.0),
    new THREE.MeshStandardMaterial({ color: '#1b1f26', roughness: 0.55 })
  );
  barBody.position.y = 0.56;
  barGroup.add(barBody);

  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: '#35d0ff',
    emissive: '#35d0ff',
    emissiveIntensity: 0.85,
  });
  safeRegisterNight(ctx, cyanNeonMat, 1.45);
  const cyanStrip = new THREE.Mesh(new THREE.BoxGeometry(4.26, 0.1, 1.06), cyanNeonMat);
  cyanStrip.position.y = 1.02;
  barGroup.add(cyanStrip);
  group.add(barGroup);

  // 7. Interior palm trees inside canopy (instanced trunks + 6 fronds per palm)
  const relPalms =
    Array.isArray(spec.interiorPalmRelativeCoords) && spec.interiorPalmRelativeCoords.length
      ? spec.interiorPalmRelativeCoords
      : [
          [0.2, 0.7],
          [0.35, -0.75],
          [0.5, 0.55],
          [0.62, -0.5],
          [0.72, 0.25],
          [0.78, -0.15],
          [0.3, 0.2],
          [0.55, -0.15],
          [0.68, 0.6],
        ];

  const palmPositions = [];
  const spanX = Math.max(2, bounds.maxX - bounds.minX);
  const spanZ = Math.max(2, bounds.maxZ - bounds.minZ);
  for (let i = 0; i < relPalms.length; i++) {
    const [rx, rz] = relPalms[i];
    // Map relative coords into interior footprint, falling back safely toward centroid
    let px = bounds.minX + rx * spanX;
    let pz = bounds.cz + rz * (spanZ * 0.42);
    if (!pointInPolygonXZ(px, pz, pts)) {
      px = bounds.cx + (px - bounds.cx) * 0.5;
      pz = bounds.cz + (pz - bounds.cz) * 0.5;
    }
    if (pointInPolygonXZ(px, pz, pts)) {
      palmPositions.push({ x: px, z: pz, h: 2.2 + ((i * 0.37) % 0.85) });
    }
  }

  if (palmPositions.length > 0) {
    const frondsPerPalm = 6;
    const pTrunkMat = new THREE.MeshStandardMaterial({ color: '#7a5a3a', roughness: 0.9 });
    const pFrondMat = new THREE.MeshStandardMaterial({
      color: '#3e8a48',
      roughness: 0.78,
      side: THREE.DoubleSide,
    });

    const pTrunkInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.14, 1, 6),
      pTrunkMat,
      palmPositions.length
    );
    const pFrondInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.15, 0.04, 0.26),
      pFrondMat,
      palmPositions.length * frondsPerPalm
    );

    let fIdx = 0;
    for (let i = 0; i < palmPositions.length; i++) {
      const p = palmPositions[i];
      dummy.position.set(p.x, floorH + p.h * 0.5, p.z);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(i, dummy.matrix);

      for (let k = 0; k < frondsPerPalm; k++) {
        const a = (k / frondsPerPalm) * Math.PI * 2 + i * 0.4;
        dummy.position.set(
          p.x + Math.cos(a) * 0.5,
          floorH + p.h + 0.06,
          p.z + Math.sin(a) * 0.5
        );
        dummy.rotation.set(0, -a, -0.35);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pFrondInst.setMatrixAt(fIdx++, dummy.matrix);
      }
    }
    pTrunkInst.instanceMatrix.needsUpdate = true;
    pFrondInst.instanceMatrix.needsUpdate = true;
    group.add(pTrunkInst, pFrondInst);
  }

  safeRegisterPickable(group, 'nib-404', ctx);
  safeSetFeatureCenter(ctx, 'nib-404', { x: bounds.cx, y: 6, z: bounds.cz, radius: 18 });
  return group;
}

/**
 * nib-157 Parc de distractii — Faithful VMax Bumper Cars Pavilion:
 * Raised 0.85m deck, dark 0.92m arena track, 10 instanced bumper cars (2x5 grid),
 * 6 columns, blue canopy roof at y = 5.1m with gold trim, angled 2.3m carnival-striped
 * fascia, and dual-sided VMax illuminated signboards.
 */
function buildBumperCarsPavilion(builderSpec, geojson, ctx) {
  const f157 = findFeatureById(geojson, 'nib-157');
  const { bounds } = boundsFromFeatureOrOb(f157, builderSpec?.ob);
  if (!bounds) return null;

  const g = new THREE.Group();
  g.name = 'nib-157_bumperCars';
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const L = Math.max(18, bounds.length || 26.26);
  const W = Math.max(10, bounds.width || 12.82);

  // Platform deck (0.85m) + dark track floor (0.92m)
  const platMat = new THREE.MeshStandardMaterial({
    color: builderSpec?.platform?.color || '#c9ccd2',
    roughness: 0.65,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    color: builderSpec?.platform?.arenaFloorColor || '#26282c',
    roughness: 0.5,
    metalness: 0.25,
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(L, 0.85, W), platMat);
  deck.position.y = 0.425;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const arena = new THREE.Mesh(new THREE.BoxGeometry(L - 1.2, 0.14, W - 1.2), trackMat);
  arena.position.y = 0.92;
  arena.receiveShadow = true;
  g.add(arena);

  // 10 instanced bumper cars (2x5 grid)
  const carCount = 10;
  const bumperMat = new THREE.MeshStandardMaterial({
    color: builderSpec?.bumperCars?.bumperColor || '#17181c',
    roughness: 0.85,
  });
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.32,
    metalness: 0.25,
  });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#cfd4dc', metalness: 0.8, roughness: 0.25 });

  const bumperGeo = new THREE.TorusGeometry(builderSpec?.bumperCars?.bumperTorusR || 0.62, 0.15, 8, 16);
  bumperGeo.rotateX(Math.PI / 2);
  const bumperInst = new THREE.InstancedMesh(bumperGeo, bumperMat, carCount);
  const bodyInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.46, 0.56, 0.44, 12), bodyMat, carCount);
  const antInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 3.8, 5), poleMat, carCount);

  const carPalette = ['#d8347c', '#2a4a8a', '#f2a020', '#3fa8d8', '#e8d020'].map((c) => new THREE.Color(c));
  const dummy = new THREE.Object3D();
  let cIdx = 0;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = (col - 2) * (L * 0.165);
      const cz = (row - 0.5) * (W * 0.42);
      const yaw = (cIdx * 1.15) % (Math.PI * 2);

      dummy.position.set(cx, 1.14, cz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1.25, 1, 0.9);
      dummy.updateMatrix();
      bumperInst.setMatrixAt(cIdx, dummy.matrix);

      dummy.position.set(cx, 1.32, cz);
      dummy.scale.set(1.15, 1, 0.85);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(cIdx, dummy.matrix);
      bodyInst.setColorAt(cIdx, carPalette[cIdx % carPalette.length]);

      dummy.position.set(cx - Math.cos(yaw) * 0.45, 3.05, cz - Math.sin(yaw) * 0.45);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      antInst.setMatrixAt(cIdx, dummy.matrix);
      cIdx++;
    }
  }
  bumperInst.instanceMatrix.needsUpdate = true;
  bodyInst.instanceMatrix.needsUpdate = true;
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
  antInst.instanceMatrix.needsUpdate = true;
  g.add(bumperInst, bodyInst, antInst);

  // 6 Steel columns supporting canopy roof at y = 5.1m
  const colH = Number(builderSpec?.canopy?.columnHeightM) || 4.4;
  const colMat = new THREE.MeshStandardMaterial({ color: '#9aa0a8', metalness: 0.72, roughness: 0.35 });
  const colX = [-L * 0.45, 0, L * 0.45];
  const colZ = [-W * 0.44, W * 0.44];
  for (let ix = 0; ix < colX.length; ix++) {
    for (let iz = 0; iz < colZ.length; iz++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, colH, 0.28), colMat);
      col.position.set(colX[ix], 0.85 + colH * 0.5, colZ[iz]);
      col.castShadow = true;
      g.add(col);
    }
  }

  const roofY = Number(builderSpec?.canopy?.roofZ) || 5.1;
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(L + 0.6, 0.28, W + 0.6),
    new THREE.MeshStandardMaterial({ color: builderSpec?.canopy?.roofColor || '#2a4a8a', roughness: 0.48 })
  );
  roof.position.y = roofY;
  roof.castShadow = true;
  g.add(roof);

  // Gold edge trim around canopy
  const goldMat = new THREE.MeshStandardMaterial({
    color: builderSpec?.canopy?.goldEdgeTrimColor || '#f2c31d',
    roughness: 0.35,
    metalness: 0.6,
  });
  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(L + 0.75, 0.16, 0.16), goldMat);
  trimFront.position.set(0, roofY + 0.18, (W + 0.6) * 0.5);
  const trimBack = trimFront.clone();
  trimBack.position.z = -(W + 0.6) * 0.5;
  g.add(trimFront, trimBack);

  // Angled 2.3m carnival-striped fascia
  const fasciaTex = makeCarnivalStripeTexture(builderSpec?.angledFascia?.carnivalStripes);
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: fasciaTex ? '#ffffff' : '#d8347c',
    map: fasciaTex || undefined,
    roughness: 0.42,
  });
  const fasciaH = Number(builderSpec?.angledFascia?.heightM) || 2.3;
  const fasciaY = Number(builderSpec?.angledFascia?.z) || 6.3;
  const tilt = Number(builderSpec?.angledFascia?.tiltRad) || 0.16;

  for (const side of [-1, 1]) {
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(L + 0.4, fasciaH, 0.16), fasciaMat);
    fascia.position.set(0, fasciaY, side * (W * 0.5 + 0.12));
    fascia.rotation.x = side * tilt;
    g.add(fascia);
  }

  // Dual-sided illuminated VMax signboards (6.2 x 1.55m at y = 6.28m)
  const vmaxTex = makeCanvasSignTexture('VMax', 'BUMPER CARS · AMUSEMENT', '#12121c', '#f2c31d', '#2fd8c8');
  const vmaxMat = new THREE.MeshStandardMaterial({
    color: vmaxTex ? '#ffffff' : '#12121c',
    map: vmaxTex || undefined,
    emissive: '#ffffff',
    emissiveMap: vmaxTex || undefined,
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  safeRegisterNight(ctx, vmaxMat, 1.3);

  const signW = builderSpec?.vmaxSign?.size?.[0] || 6.2;
  const signH = builderSpec?.vmaxSign?.size?.[1] || 1.55;
  const signY = Number(builderSpec?.vmaxSign?.z) || 6.28;
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(signW, signH, 0.22), vmaxMat);
    sign.position.set(0, signY, side * (W * 0.5 + 0.36));
    g.add(sign);
  }

  safeRegisterPickable(g, 'nib-157', ctx);
  safeSetFeatureCenter(ctx, 'nib-157', { x: bounds.obbCenterX, y: 6, z: bounds.obbCenterZ, radius: 20 });
  return g;
}

/**
 * nib-298 Vending Kiosks:
 * Row of 9 branded vending kiosks (0.8 x 1.95 x 0.55m), upper red canopy (0.42m),
 * magenta/lime/red front artwork panels, and angled metal base ramp.
 */
function buildVendingKiosks(vendingSpec, geojson, ctx) {
  const f298 = findFeatureById(geojson, 'nib-298');
  const { bounds } = boundsFromFeatureOrOb(f298, vendingSpec?.ob);
  if (!bounds) return null;

  const g = new THREE.Group();
  g.name = 'nib-298_vendingMachines';
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const count = Number(vendingSpec?.unitCount) || 9;
  const uw = vendingSpec?.unitSize?.[0] || 0.8;
  const ud = vendingSpec?.unitSize?.[1] || 0.55;
  const uh = vendingSpec?.unitSize?.[2] || 1.95;
  const canopyH = Number(vendingSpec?.canopySignHeightM) || 0.42;
  const span = Math.min(bounds.length || 12.4, count * (uw + 0.24));
  const step = span / Math.max(1, count);

  // Base platform + angled front metal ramp
  const baseMat = new THREE.MeshStandardMaterial({ color: '#454b54', roughness: 0.6, metalness: 0.45 });
  const baseDeck = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.14, ud + 0.9), baseMat);
  baseDeck.position.y = 0.07;
  g.add(baseDeck);

  // Instanced vending machine housings + colored front face panels
  const housingMat = new THREE.MeshStandardMaterial({ color: '#22262e', roughness: 0.45, metalness: 0.35 });
  const frontMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.25,
    roughness: 0.25,
  });
  safeRegisterNight(ctx, frontMat, 0.9);

  const housingInst = new THREE.InstancedMesh(new THREE.BoxGeometry(uw, uh, ud), housingMat, count);
  housingInst.castShadow = true;
  const frontInst = new THREE.InstancedMesh(new THREE.BoxGeometry(uw * 0.84, uh * 0.72, 0.06), frontMat, count);

  const brandCols = [new THREE.Color('#e0359a'), new THREE.Color('#84cc16'), new THREE.Color('#dc2626')];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const x = -span * 0.5 + step * (i + 0.5);
    dummy.position.set(x, 0.14 + uh * 0.5, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    housingInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(x, 0.14 + uh * 0.54, ud * 0.5 + 0.02);
    dummy.updateMatrix();
    frontInst.setMatrixAt(i, dummy.matrix);
    frontInst.setColorAt(i, brandCols[i % brandCols.length]);
  }
  housingInst.instanceMatrix.needsUpdate = true;
  frontInst.instanceMatrix.needsUpdate = true;
  if (frontInst.instanceColor) frontInst.instanceColor.needsUpdate = true;
  g.add(housingInst, frontInst);

  // Upper red canopy sign strip
  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#d2242a',
    emissive: '#a0181d',
    emissiveIntensity: 0.35,
    roughness: 0.38,
  });
  safeRegisterNight(ctx, canopyMat, 0.95);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, canopyH, ud + 0.45), canopyMat);
  canopy.position.set(0, 0.14 + uh + canopyH * 0.5, 0.1);
  canopy.castShadow = true;
  g.add(canopy);

  safeRegisterPickable(g, 'nib-298', ctx);
  safeSetFeatureCenter(ctx, 'nib-298', { x: bounds.obbCenterX, y: 3, z: bounds.obbCenterZ, radius: 10 });
  return g;
}

/**
 * Circular landscaped lawn discs inside nib-155 Nibiru Arena courtyard
 * (surf-301, surf-302 from bundleData.surfaces.arenaFloorGrassCircles).
 */
function buildArenaFloorGrassCircles(bundleData, geojson, featureIds) {
  const circleIds = bundleData?.surfaces?.arenaFloorGrassCircles;
  if (!Array.isArray(circleIds) || !circleIds.length) return null;

  const group = new THREE.Group();
  group.name = 'arenaFloorGrassCircles';

  const turfMat = new THREE.MeshStandardMaterial({
    color: '#5f9e60',
    roughness: 0.92,
    metalness: 0.0,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: '#d4d6dc',
    roughness: 0.72,
    metalness: 0.05,
  });

  let built = 0;
  for (let i = 0; i < circleIds.length; i++) {
    const sid = circleIds[i];
    const feat = findFeatureById(geojson, sid);
    if (!feat?.geometry) continue;
    const rings = extractRings(feat.geometry);
    if (!rings.length || !rings[0][0] || rings[0][0].length < 3) continue;

    const ring = rings[0][0];
    const b = polygonBoundsXZ(ring);
    const turf = new THREE.Mesh(createPolygonGeometry(ring, 0.1), turfMat);
    turf.position.y = 0.04;
    turf.receiveShadow = true;
    group.add(turf);

    // Sleek circular concrete planter border ring around each lawn disc
    const approxR = Math.max(2, (b.aabbWidth + b.aabbDepth) * 0.25);
    const curb = new THREE.Mesh(new THREE.TorusGeometry(approxR, 0.14, 8, 40), curbMat);
    curb.rotation.x = Math.PI / 2;
    curb.position.set(b.cx, 0.12, b.cz);
    curb.receiveShadow = true;
    group.add(curb);

    featureIds.push(sid);
    built++;
  }

  return built > 0 ? group : null;
}

// ---------------------------------------------------------------------------
// Export 1: buildNibiruFaithfulExtras
// ---------------------------------------------------------------------------

/**
 * Build faithful NIBIRU 2026 scene extras directly from extracted bundle data.
 *
 * @param {object} bundleData Parsed `nibiru-bundle-extracted.json`
 * @param {object} geojson Parsed `nibiru-official-geojson.json`
 * @param {boolean} isBP True for Beach, Please! edition, false for NIBIRU 2026
 * @param {object} [ctx] Optional context `{ pickableMeshes, featureCenters, nightMaterials, updaters }`
 * @returns {{ group: THREE.Group, featureIds: string[] }}
 */
export function buildNibiruFaithfulExtras(bundleData, geojson, isBP = false, ctx = {}) {
  const group = new THREE.Group();
  group.name = 'NibiruFaithfulExtras';
  const featureIds = [];

  const polylines = bundleData?.polylines || {};
  const builders = bundleData?.builders || {};

  // 1. sn_arenaWestGlassRail (23 pts) — NIBIRU only! Zero solid perimeter walls!
  if (!isBP && polylines.sn_arenaWestGlassRail) {
    const railGroup = buildArenaWestGlassRail(polylines.sn_arenaWestGlassRail, ctx);
    if (railGroup) {
      group.add(railGroup);
      featureIds.push('nib-155');
    }
  }

  // 2. l5_beerGardenPicnicTables (36 pts) — NIBIRU only (skipped when isBP === true)!
  if (!isBP && polylines.l5_beerGardenPicnicTables) {
    const bgGroup = buildBeerGardenFaithful(polylines.l5_beerGardenPicnicTables, bundleData, geojson, ctx);
    if (bgGroup) {
      group.add(bgGroup);
      featureIds.push('nib-162');
    }
  }

  // 3. l8_promenadeCafeTables (30 pts) — 42 instanced round bistro tables + 3 angled chairs
  if (polylines.l8_promenadeCafeTables) {
    const cafeGroup = buildPromenadeCafeTables(polylines.l8_promenadeCafeTables);
    if (cafeGroup) {
      group.add(cafeGroup);
      featureIds.push('l8-promenade-cafe');
    }
  }

  // 4. se_kentRingActiveNib404 / l7_kentRingFallback (34 pts) — Kent Lounge architectural canopy
  if (polylines.se_kentRingActiveNib404 || polylines.l7_kentRingFallback) {
    const kentGroup = buildKentLoungeCanopy(
      polylines.se_kentRingActiveNib404,
      polylines.l7_kentRingFallback,
      geojson,
      ctx
    );
    if (kentGroup) {
      group.add(kentGroup);
      featureIds.push('nib-404');
    }
  }

  // 5. nib-157 Parc de distractii (VMax bumper cars) — NIBIRU only (replaced by bp-nw-funfair in BP)
  if (!isBP) {
    const bumperGroup = buildBumperCarsPavilion(builders['nib-157_parcDeDistractiiBumperCars'], geojson, ctx);
    if (bumperGroup) {
      group.add(bumperGroup);
      featureIds.push('nib-157');
    }
  }

  // 6. nib-298 Vending Kiosks
  const vendingGroup = buildVendingKiosks(builders['nib-298_vendingMachines'], geojson, ctx);
  if (vendingGroup) {
    group.add(vendingGroup);
    featureIds.push('nib-298');
  }

  // 7. Arena Floor Grass Circles (surf-301, surf-302 inside nib-155)
  const grassCircles = buildArenaFloorGrassCircles(bundleData, geojson, featureIds);
  if (grassCircles) {
    group.add(grassCircles);
  }

  return { group, featureIds };
}

// ---------------------------------------------------------------------------
// Export 2: buildFaithfulGate
// ---------------------------------------------------------------------------

/**
 * Build faithful official entry gate architecture for:
 * - `nib-008` (Poarta Acces 2): Twin pitched white gable entrance canopies flanking check-in piers
 * - `nib-156` (Poarta Acces 1): Sweeping 11-segment arched rib canopy gate over multi-lane piers
 *
 * @param {string} fid 'nib-008' or 'nib-156'
 * @param {object} bounds OBB bounds from `polygonBoundsXZ`
 * @param {boolean} isBP Edition flag (NIBIRU #ffa0d1/champagne vs BP #00FF00/#a855f7)
 * @param {object} [ctx]
 * @returns {THREE.Group}
 */
export function buildFaithfulGate(fid, bounds, isBP = false, ctx = {}) {
  const g = new THREE.Group();
  g.name = `FaithfulGate_${fid}`;
  if (!bounds) return g;

  g.position.set(bounds.obbCenterX ?? bounds.cx ?? 0, 0, bounds.obbCenterZ ?? bounds.cz ?? 0);
  g.rotation.y = bounds.rotationY || 0;

  const primaryAccent = isBP ? '#00FF00' : '#ffa0d1';
  const secondaryAccent = isBP ? '#a855f7' : '#e6c57a'; // BP purple vs NIBIRU champagne

  if (fid === 'nib-008') {
    // POARTA ACCES 2 — Twin pitched gable white/light-steel canopies (12.1m spans)
    const canopySpan = 12.1;
    const halfSpan = 6.25;
    const rise = 1.7;
    const slopeAngle = Math.atan2(rise, halfSpan); // ~0.2656 rad
    const rafterLen = Math.hypot(halfSpan, rise);
    const depth = Math.max(6.4, Math.min(9.0, bounds.width || 8.68));
    const halfD = depth * 0.5;
    const colH = 4.2;
    const eaveY = 4.34;
    const ridgeY = 5.97;

    const steelMat = new THREE.MeshStandardMaterial({ color: '#8a8f96', roughness: 0.36, metalness: 0.72 });
    const whiteRoofMat = new THREE.MeshStandardMaterial({ color: '#f2f3f5', roughness: 0.42, metalness: 0.1 });
    const darkPierMat = new THREE.MeshStandardMaterial({ color: '#22262f', roughness: 0.55, metalness: 0.35 });
    const panelAccentMat = new THREE.MeshStandardMaterial({
      color: isBP ? '#a855f7' : '#c21f6e',
      emissive: isBP ? '#7e22ce' : '#9d174d',
      emissiveIntensity: 0.4,
      roughness: 0.35,
    });
    safeRegisterNight(ctx, panelAccentMat, 1.05);

    const canopyOffsets = [-6.6, 6.6];
    for (let c = 0; c < canopyOffsets.length; c++) {
      const cx = canopyOffsets[c];
      const cg = new THREE.Group();
      cg.position.x = cx;

      // 6 Steel columns per canopy (x = -5.9, 0, +5.9; z = front & back)
      for (const lx of [-5.9, 0, 5.9]) {
        for (const lz of [-(halfD - 0.55), halfD - 0.55]) {
          const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, colH, 0.28), steelMat);
          col.position.set(lx, colH * 0.5, lz);
          col.castShadow = true;
          cg.add(col);
        }
      }

      // White eave beams (12.1m span)
      for (const lz of [-(halfD - 0.55), halfD - 0.55]) {
        const eave = new THREE.Mesh(new THREE.BoxGeometry(canopySpan, 0.28, 0.22), whiteRoofMat);
        eave.position.set(0, eaveY, lz);
        cg.add(eave);
      }

      // Twin pitched gable roof slopes meeting at ridgeY = 5.97m
      for (const side of [-1, 1]) {
        const roofPlane = new THREE.Mesh(new THREE.BoxGeometry(rafterLen, 0.16, depth), whiteRoofMat);
        roofPlane.position.set(side * (halfSpan * 0.5), eaveY + rise * 0.5, 0);
        roofPlane.rotation.z = -side * slopeAngle;
        roofPlane.castShadow = true;
        cg.add(roofPlane);
      }

      // Ridge cap beam
      const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, depth + 0.1), whiteRoofMat);
      ridgeBeam.position.set(0, ridgeY, 0);
      cg.add(ridgeBeam);

      // 4 Turnstile / check-in lanes per canopy
      for (let lane = 0; lane < 5; lane++) {
        const lx = -4.8 + lane * 2.4;
        const turnstile = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.05, 2.8), darkPierMat);
        turnstile.position.set(lx, 0.525, 0);
        cg.add(turnstile);
      }

      g.add(cg);
    }

    // Central check-in piers + 3 check-in accent panels (1.9 x 1.6 x 0.10m)
    const centerPier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.3, depth * 0.72), darkPierMat);
    centerPier.position.set(0, 2.15, 0);
    centerPier.castShadow = true;
    g.add(centerPier);

    for (const px of [-2.2, 0, 2.2]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.6, 0.1), panelAccentMat);
      panel.position.set(px, 2.6, halfD * 0.52);
      g.add(panel);
    }

    // Clean overhead illuminated fascia sign spanning between canopies
    const signTex = makeCanvasSignTexture(
      isBP ? 'BEACH, PLEASE!' : 'NIBIRU',
      'POARTA ACCES 2 · CHECK-IN',
      isBP ? '#0a0c10' : '#141222',
      '#ffffff',
      primaryAccent
    );
    const signMat = new THREE.MeshStandardMaterial({
      color: signTex ? '#ffffff' : '#141222',
      map: signTex || undefined,
      emissive: '#ffffff',
      emissiveMap: signTex || undefined,
      emissiveIntensity: 0.72,
      roughness: 0.28,
    });
    safeRegisterNight(ctx, signMat, 1.3);

    const fasciaSign = new THREE.Mesh(new THREE.BoxGeometry(14.0, 1.85, 0.36), signMat);
    fasciaSign.position.set(0, 5.25, halfD + 0.12);
    g.add(fasciaSign);

    const accentTrim = new THREE.Mesh(
      new THREE.BoxGeometry(25.4, 0.14, 0.18),
      new THREE.MeshStandardMaterial({
        color: secondaryAccent,
        emissive: secondaryAccent,
        emissiveIntensity: 0.5,
        roughness: 0.3,
      })
    );
    safeRegisterNight(ctx, accentTrim.material, 1.15);
    accentTrim.position.set(0, eaveY - 0.14, halfD);
    g.add(accentTrim);

    safeSetFeatureCenter(ctx, fid, { x: g.position.x, y: 6, z: g.position.z, radius: 18 }, true);
  } else {
    // POARTA ACCES 1 (nib-156) — Sweeping 11-segment arched rib canopy gate over multi-lane piers
    const span = Math.max(20, bounds.length || 25.2);
    const depth = Math.max(3.6, bounds.width || 4.23);
    const rInner = 7.1;
    const rMean = 8.375;
    const rOuter = 9.65;
    const archCenterY = 1.75;
    const segCount = 11;

    const bodyColors = isBP ? ['#181b26', '#231936'] : ['#2b2450', '#221d3e'];
    const soffitColors = isBP ? ['#00FF00', '#a855f7'] : ['#c636b8', '#8a2fb8'];
    const facadeColors = isBP
      ? ['#c4c8d2', '#00FF00', '#a855f7', '#1c1f2e', '#6ee7b7']
      : ['#c4c8d2', '#c636b8', '#ff4fb2', '#2b2450', '#53d6f0'];

    const bodyMats = bodyColors.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.44, metalness: 0.35 })
    );
    const soffitMats = soffitColors.map((c) => {
      const m = new THREE.MeshStandardMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.72,
        roughness: 0.25,
      });
      safeRegisterNight(ctx, m, 1.35);
      return m;
    });
    const facadeMats = facadeColors.map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.36, metalness: 0.25 })
    );
    const silverMat = new THREE.MeshStandardMaterial({ color: '#c4c8d2', roughness: 0.3, metalness: 0.72 });
    const pierMat = new THREE.MeshStandardMaterial({ color: '#9a9da6', roughness: 0.62, metalness: 0.18 });

    // 11 sweeping arch segments spanning 0..PI
    const dTheta = Math.PI / segCount;
    const segChord = 2 * rMean * Math.sin(dTheta * 0.5) + 0.16;
    const segThick = rOuter - rInner; // 2.55m radial depth

    for (let i = 0; i < segCount; i++) {
      const a = (i + 0.5) * dTheta;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);

      // Primary structural arch rib segment
      const rib = new THREE.Mesh(
        new THREE.BoxGeometry(segChord, segThick, depth),
        bodyMats[i % bodyMats.length]
      );
      rib.position.set(rMean * cosA, archCenterY + rMean * sinA, 0);
      rib.rotation.z = a - Math.PI * 0.5;
      rib.castShadow = true;
      g.add(rib);

      // Glowing underside soffit panel
      const soffit = new THREE.Mesh(
        new THREE.BoxGeometry(segChord * 0.94, 0.14, depth * 0.92),
        soffitMats[i % soffitMats.length]
      );
      soffit.position.set((rInner - 0.02) * cosA, archCenterY + (rInner - 0.02) * sinA, 0);
      soffit.rotation.z = a - Math.PI * 0.5;
      g.add(soffit);

      // Decorative front/back facade accent panels
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(segChord * 0.72, segThick * 0.62, depth + 0.16),
        facadeMats[i % facadeMats.length]
      );
      panel.position.set(rMean * cosA, archCenterY + rMean * sinA, 0);
      panel.rotation.z = a - Math.PI * 0.5;
      g.add(panel);
    }

    // 7 Silver crown fins radiating along top of arch
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (0.22 + (0.56 * i) / 6);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 0.5), silverMat);
      fin.position.set((rOuter + 0.45) * Math.cos(a), archCenterY + (rOuter + 0.45) * Math.sin(a), 0);
      fin.rotation.z = a - Math.PI * 0.5;
      g.add(fin);
    }

    // Twin stepped side piers at x = +/- 8.375m
    for (const side of [-1, 1]) {
      const px = side * rMean;
      const basePier = new THREE.Mesh(new THREE.BoxGeometry(3.0, 2.6, 3.9), pierMat);
      basePier.position.set(px, 1.3, 0);
      basePier.castShadow = true;
      g.add(basePier);

      const capPier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 4.1), silverMat);
      capPier.position.set(px, 2.7, 0);
      g.add(capPier);
    }

    // Multi-lane Wristband / Fast Lane piers & check-in gates under arch
    const laneMat = new THREE.MeshStandardMaterial({ color: '#1b1f29', roughness: 0.55, metalness: 0.4 });
    const laneStripMat = new THREE.MeshStandardMaterial({
      color: primaryAccent,
      emissive: primaryAccent,
      emissiveIntensity: 0.55,
    });
    safeRegisterNight(ctx, laneStripMat, 1.1);

    for (let lane = -2; lane <= 2; lane++) {
      const lx = lane * 2.55;
      const divider = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.15, depth + 1.4), laneMat);
      divider.position.set(lx, 0.575, 0);
      g.add(divider);

      const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, depth + 1.42), laneStripMat);
      topStrip.position.set(lx, 1.18, 0);
      g.add(topStrip);
    }

    // Top illuminated signboard (7.4 x 1.85m at y = 11.05m)
    const signTex = makeCanvasSignTexture(
      isBP ? 'BEACH, PLEASE!' : 'NIBIRU',
      'POARTA ACCES 1 · FAST LANE',
      isBP ? '#0a0b10' : '#18132e',
      '#ffffff',
      primaryAccent
    );
    const signMat = new THREE.MeshStandardMaterial({
      color: signTex ? '#ffffff' : '#18132e',
      map: signTex || undefined,
      emissive: '#ffffff',
      emissiveMap: signTex || undefined,
      emissiveIntensity: 0.78,
      roughness: 0.26,
    });
    safeRegisterNight(ctx, signMat, 1.35);

    const signboard = new THREE.Mesh(new THREE.BoxGeometry(7.4, 1.85, 0.45), signMat);
    signboard.position.set(0, 11.05, depth * 0.5 + 0.16);
    g.add(signboard);

    const signStrip = new THREE.Mesh(
      new THREE.BoxGeometry(7.5, 0.16, 0.5),
      soffitMats[0]
    );
    signStrip.position.set(0, 10.06, depth * 0.5 + 0.16);
    g.add(signStrip);

    // End sculptural feature: 6.0m White/Pink Astronaut Statue (NIBIRU) or Fast Lane Totem (BP)
    const endX = span * 0.5 - 1.85;
    if (!isBP) {
      const astro = new THREE.Group();
      astro.position.set(endX, 0, 0);
      const suitMat = new THREE.MeshStandardMaterial({ color: '#f2f2ef', roughness: 0.35, metalness: 0.12 });
      const visorMat = new THREE.MeshStandardMaterial({
        color: '#f055a8',
        emissive: '#e0359a',
        emissiveIntensity: 0.5,
        roughness: 0.18,
        metalness: 0.6,
      });
      const orbMat = new THREE.MeshStandardMaterial({
        color: '#ff5fb5',
        emissive: '#ff5fb5',
        emissiveIntensity: 0.9,
      });
      safeRegisterNight(ctx, visorMat, 1.1);
      safeRegisterNight(ctx, orbMat, 1.5);

      const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.6, 12), pierMat);
      pedestal.position.y = 0.3;
      astro.add(pedestal);

      for (const sx of [-0.36, 0.36]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.0, 10), suitMat);
        leg.position.set(sx, 1.6, 0);
        astro.add(leg);
      }
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.55, 1.8, 12), suitMat);
      torso.position.y = 3.45;
      torso.castShadow = true;
      astro.add(torso);

      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 0.55), suitMat);
      pack.position.set(0, 3.5, -0.6);
      astro.add(pack);

      const chestLight = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.12), orbMat);
      chestLight.position.set(0, 3.6, 0.62);
      astro.add(chestLight);

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), suitMat);
      helmet.position.y = 5.05;
      astro.add(helmet);

      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), visorMat);
      visor.scale.set(1.0, 0.78, 0.55);
      visor.position.set(0, 5.05, 0.44);
      astro.add(visor);

      const heldOrb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), orbMat);
      heldOrb.position.set(-0.92, 4.15, 0.65);
      astro.add(heldOrb);

      g.add(astro);
    } else {
      const totem = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 5.8, 1.2),
        new THREE.MeshStandardMaterial({ color: '#14171f', roughness: 0.45, metalness: 0.5 })
      );
      totem.position.set(endX, 2.9, 0);
      totem.castShadow = true;
      g.add(totem);

      const totemRing = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.35, 1.32), soffitMats[0]);
      totemRing.position.set(endX, 5.5, 0);
      g.add(totemRing);
    }

    safeSetFeatureCenter(ctx, fid, { x: g.position.x, y: 8, z: g.position.z, radius: 18 }, true);
  }

  safeRegisterPickable(g, fid, ctx);
  return g;
}

// ---------------------------------------------------------------------------
// Export 3: buildFaithfulRollerRink
// ---------------------------------------------------------------------------

/**
 * Build faithful `nib-140` Energy Games Roller Rink:
 * - Octagonal white skating slab (8 sides, R = min(L/2, W/2) - 1.2 = 11.665m)
 * - Perimeter translucent glass railing (opacity 0.55) with 8 corner posts & top rail
 * - Center DJ/hub cylinder (base 0.39m) + pole + slowly rotating mirror disco ball at y = 2.5m
 *
 * @param {object} bounds OBB bounds from `polygonBoundsXZ`
 * @param {object} [ctx]
 * @returns {THREE.Group}
 */
export function buildFaithfulRollerRink(bounds, ctx = {}) {
  const g = new THREE.Group();
  g.name = 'FaithfulRollerRink_nib140';
  if (!bounds) return g;

  g.position.set(bounds.obbCenterX ?? bounds.cx ?? 0, 0, bounds.obbCenterZ ?? bounds.cz ?? 0);
  g.rotation.y = bounds.rotationY || 0;

  const L = Number(bounds.length) || 36.38;
  const W = Number(bounds.width) || 25.73;
  const R = Math.max(5.0, Math.min(L * 0.5, W * 0.5) - 1.2); // 11.665m on nib-140
  const slabY = 0.14;
  const baseElevation = 0.08; // Slight lift above terrain surface to prevent z-fighting

  // 1. Octagonal white skating slab (8 sides)
  const slabMat = new THREE.MeshStandardMaterial({
    color: '#e8eaec',
    roughness: 0.3,
    metalness: 0.08,
  });
  const slab = new THREE.Mesh(new THREE.CylinderGeometry(R, R, slabY, 8), slabMat);
  slab.position.y = baseElevation + slabY * 0.5;
  slab.receiveShadow = true;
  g.add(slab);

  // Subtle decorative skating lane track ring on slab
  const trackRing = new THREE.Mesh(
    new THREE.RingGeometry(R * 0.54, R * 0.58, 32),
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      side: THREE.DoubleSide,
      roughness: 0.4,
    })
  );
  trackRing.rotation.x = -Math.PI / 2;
  trackRing.position.y = baseElevation + slabY + 0.01;
  g.add(trackRing);

  // 2. Perimeter octagonal translucent glass railing (opacity 0.55) + 8 corner posts + top rail
  const postMat = new THREE.MeshStandardMaterial({
    color: '#17181c',
    roughness: 0.42,
    metalness: 0.65,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#e8f0f2',
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.14,
    metalness: 0.18,
  });

  // Match Three.js CylinderGeometry(R, R, h, 8) vertex placement: x = R*sin(a), z = R*cos(a)
  const verts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    verts.push({ x: R * Math.sin(a), z: R * Math.cos(a) });
  }

  for (let i = 0; i < 8; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % 8];

    // Corner post (0.14 x 1.3 x 0.14m)
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.3, 0.14), postMat);
    post.position.set(a.x, baseElevation + 0.65, a.z);
    post.castShadow = true;
    g.add(post);

    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const sideLen = Math.hypot(dx, dz);
    const midX = (a.x + b.x) * 0.5;
    const midZ = (a.z + b.z) * 0.5;
    const rotY = -Math.atan2(dz, dx);

    // Glass panel (sideLen x 1.0 x 0.06m at y = 0.64m)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(sideLen - 0.1, 1.0, 0.06), glassMat);
    panel.position.set(midX, baseElevation + 0.64, midZ);
    panel.rotation.y = rotY;
    g.add(panel);

    // Top handrail (sideLen x 0.08 x 0.08m at y = 1.2m)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(sideLen + 0.06, 0.08, 0.08), postMat);
    rail.position.set(midX, baseElevation + 1.2, midZ);
    rail.rotation.y = rotY;
    g.add(rail);
  }

  // 3. Center DJ / hub cylinder (center y = 0.39m) + pole + reflective mirror disco ball at y = 2.5m
  const hubMat = new THREE.MeshStandardMaterial({ color: '#2a2c31', roughness: 0.55, metalness: 0.3 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.55, 0.5, 20), hubMat);
  hub.position.y = 0.39;
  hub.castShadow = true;
  hub.receiveShadow = true;
  g.add(hub);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.14, 1.3, 10),
    new THREE.MeshStandardMaterial({ color: '#4a4d53', metalness: 0.78, roughness: 0.28 })
  );
  pole.position.y = 0.39 + 0.25 + 0.65;
  g.add(pole);

  const discoMat = new THREE.MeshStandardMaterial({
    color: '#d8dce2',
    emissive: '#bcd4f5',
    emissiveIntensity: 0.28,
    metalness: 0.92,
    roughness: 0.12,
    flatShading: true,
  });
  safeRegisterNight(ctx, discoMat, 0.95);

  const discoBall = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 12), discoMat);
  discoBall.position.y = 2.5;
  discoBall.castShadow = true;
  g.add(discoBall);

  safeRegisterUpdater(ctx, (dt) => {
    discoBall.rotation.y += dt * 0.45;
  });

  safeRegisterPickable(g, 'nib-140', ctx);
  safeSetFeatureCenter(ctx, 'nib-140', { x: g.position.x, y: 5, z: g.position.z, radius: R + 3 }, true);
  return g;
}

// ---------------------------------------------------------------------------
// Export 4: buildFaithfulAltosPergola
// ---------------------------------------------------------------------------

/**
 * Build faithful `nib-046` Altos open-air timber pergola structure:
 * - Warm cedar beams (#9a6c38), dark floor deck (#1c1e22)
 * - Warm amber corner & overhead LED accent strips (#ffb45e registered in ctx.nightMaterials)
 * - Dark roof pergola slats, roof foliage + hanging vines
 * - Interior timber bar with 6 hanging pendant lamps + perimeter planter greenery
 *
 * @param {object} bounds OBB bounds from `polygonBoundsXZ`
 * @param {object} [ctx]
 * @returns {THREE.Group}
 */
export function buildFaithfulAltosPergola(bounds, ctx = {}) {
  const g = new THREE.Group();
  g.name = 'FaithfulAltosPergola_nib046';
  if (!bounds) return g;

  g.position.set(bounds.obbCenterX ?? bounds.cx ?? 0, 0, bounds.obbCenterZ ?? bounds.cz ?? 0);
  g.rotation.y = bounds.rotationY || 0;

  const L = Math.max(8, bounds.length || 16.67);
  const W = Math.max(4.5, bounds.width || 8.13);
  const deckH = 0.25;
  const postH = 3.4;

  const deckMat = new THREE.MeshStandardMaterial({ color: '#1c1e22', roughness: 0.78, metalness: 0.08 });
  const cedarMat = new THREE.MeshStandardMaterial({ color: '#9a6c38', roughness: 0.76, metalness: 0.04 });
  const counterTopMat = new THREE.MeshStandardMaterial({ color: '#c59a5f', roughness: 0.65 });
  const slatMat = new THREE.MeshStandardMaterial({ color: '#2b241c', roughness: 0.72, metalness: 0.1 });
  const foliageMat = new THREE.MeshStandardMaterial({ color: '#2e7d3f', roughness: 0.85 });
  const vineMat = new THREE.MeshStandardMaterial({ color: '#3a8448', roughness: 0.85 });
  const planterMat = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.75 });

  const amberLedMat = new THREE.MeshStandardMaterial({
    color: '#ffb45e',
    emissive: '#ffb45e',
    emissiveIntensity: 0.82,
    roughness: 0.22,
  });
  safeRegisterNight(ctx, amberLedMat, 1.5);

  const lampMat = new THREE.MeshStandardMaterial({
    color: '#ffd27a',
    emissive: '#ffb45e',
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  safeRegisterNight(ctx, lampMat, 1.55);

  // 1. Dark floor deck (0.25m)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(L, deckH, W), deckMat);
  deck.position.y = deckH * 0.5;
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // 2. 4 Corner warm cedar timber posts (0.30 x 3.4 x 0.30m) + vertical amber corner LEDs
  const px = L * 0.46;
  const pz = W * 0.44;
  const corners = [
    [-px, -pz],
    [px, -pz],
    [-px, pz],
    [px, pz],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [cx, cz] = corners[i];
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, postH, 0.3), cedarMat);
    post.position.set(cx, deckH + postH * 0.5, cz);
    post.castShadow = true;
    g.add(post);

    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 3.128, 0.06), amberLedMat);
    ledStrip.position.set(
      cx + (cx > 0 ? 0.16 : -0.16),
      deckH + postH * 0.5,
      cz + (cz > 0 ? 0.16 : -0.16)
    );
    g.add(ledStrip);
  }

  // 3. Overhead cedar perimeter top beams + warm amber under-beam LED strips
  const beamY = deckH + postH;
  const longBeamLen = L * 0.96;
  const shortBeamLen = W * 0.92;

  for (const sz of [-pz, pz]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(longBeamLen, 0.4, 0.3), cedarMat);
    beam.position.set(0, beamY, sz);
    beam.castShadow = true;
    g.add(beam);

    const underLed = new THREE.Mesh(new THREE.BoxGeometry(longBeamLen - 0.5, 0.05, 0.06), amberLedMat);
    underLed.position.set(0, beamY - 0.22, sz);
    g.add(underLed);
  }
  for (const sx of [-px, px]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, shortBeamLen), cedarMat);
    beam.position.set(sx, beamY, 0);
    beam.castShadow = true;
    g.add(beam);

    const underLed = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, shortBeamLen - 0.5), amberLedMat);
    underLed.position.set(sx, beamY - 0.22, 0);
    g.add(underLed);
  }

  // 4. Dark open-air roof pergola slats (y = 3.68m + deckH)
  const roofY = deckH + 3.68;
  const slatCount = Math.max(10, Math.round(L / 1.1));
  const slatInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.16, W * 0.96), slatMat, slatCount);
  slatInst.castShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < slatCount; i++) {
    const t = slatCount > 1 ? i / (slatCount - 1) - 0.5 : 0;
    dummy.position.set(t * (L * 0.92), roofY, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slatInst.setMatrixAt(i, dummy.matrix);
  }
  slatInst.instanceMatrix.needsUpdate = true;
  g.add(slatInst);

  // 5. Lush roof foliage spheres (r = 0.42m) + hanging vines along front/back eaves
  const roofLeafCount = 18;
  const roofLeafInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 1), foliageMat, roofLeafCount);
  const vineInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), vineMat, roofLeafCount);
  for (let i = 0; i < roofLeafCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const t = Math.floor(i / 2) / Math.max(1, Math.floor(roofLeafCount / 2) - 1) - 0.5;
    const lx = t * (L * 0.88);
    const lz = side * (pz + 0.06);

    dummy.position.set(lx, roofY + 0.22, lz);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(1.3, 0.7, 1.0);
    dummy.updateMatrix();
    roofLeafInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lx, roofY - 0.45, lz + side * 0.14);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 0.75 + (i % 3) * 0.25, 1);
    dummy.updateMatrix();
    vineInst.setMatrixAt(i, dummy.matrix);
  }
  roofLeafInst.instanceMatrix.needsUpdate = true;
  vineInst.instanceMatrix.needsUpdate = true;
  g.add(roofLeafInst, vineInst);

  // 6. Interior timber bar counter (0.68*L x 1.1 x 1.0m) + under-bar LED + 6 pendant lamps
  const barLen = L * 0.68;
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(barLen, 1.04, 1.0), cedarMat);
  barBase.position.set(0, deckH + 0.52, -W * 0.12);
  barBase.castShadow = true;
  g.add(barBase);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(barLen + 0.12, 0.08, 1.12), counterTopMat);
  barTop.position.set(0, deckH + 1.08, -W * 0.12);
  g.add(barTop);

  const barLed = new THREE.Mesh(new THREE.BoxGeometry(barLen - 0.1, 0.05, 0.06), amberLedMat);
  barLed.position.set(0, deckH + 1.0, -W * 0.12 + 0.52);
  g.add(barLed);

  const cordMat = new THREE.MeshStandardMaterial({ color: '#1c1e22', roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const t = i / 5 - 0.5;
    const lx = t * (barLen * 0.84);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 5), cordMat);
    cord.position.set(lx, roofY - 0.58, -W * 0.12);
    g.add(cord);

    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), lampMat);
    lamp.position.set(lx, roofY - 1.18, -W * 0.12);
    g.add(lamp);
  }

  // 7. Perimeter planter greenery boxes around deck edges
  const planterSpecs = [
    { x: -px + 1.4, z: pz - 0.25, w: 2.2, d: 0.65 },
    { x: px - 1.4, z: pz - 0.25, w: 2.2, d: 0.65 },
    { x: -px + 1.4, z: -pz + 0.25, w: 2.2, d: 0.65 },
    { x: px - 1.4, z: -pz + 0.25, w: 2.2, d: 0.65 },
  ];
  for (let i = 0; i < planterSpecs.length; i++) {
    const p = planterSpecs[i];
    const box = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.55, p.d), planterMat);
    box.position.set(p.x, deckH + 0.275, p.z);
    g.add(box);

    for (let k = -1; k <= 1; k++) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), i % 2 ? foliageMat : vineMat);
      bush.position.set(p.x + k * 0.62, deckH + 0.68, p.z);
      bush.scale.set(1.1, 0.85, 0.9);
      g.add(bush);
    }
  }

  // Subtle vertical teal brand signage pylon at one end (Pass 2 bundle spec, 6.4m)
  const tealMat = new THREE.MeshStandardMaterial({ color: '#2fa8a0', roughness: 0.42 });
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.4, 1.1), tealMat);
  pylon.position.set(L * 0.5 + 0.42, 3.2, -W * 0.28);
  pylon.castShadow = true;
  g.add(pylon);

  const pylonFace = new THREE.Mesh(
    new THREE.BoxGeometry(0.58, 1.8, 0.92),
    new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.35 })
  );
  pylonFace.position.set(L * 0.5 + 0.42, 4.9, -W * 0.28);
  g.add(pylonFace);

  safeRegisterPickable(g, 'nib-046', ctx);
  safeSetFeatureCenter(ctx, 'nib-046', { x: g.position.x, y: 5, z: g.position.z, radius: Math.max(L, W) * 0.7 }, true);
  return g;
}

// ---------------------------------------------------------------------------
// Export 5: buildFaithfulSportsCourtFences
// ---------------------------------------------------------------------------

/**
 * Build faithful `Ax` sports court outer fence & `l6` Padel inner glass enclosures
 * on `nib-145` (Basketball), `nib-146`, and `nib-147` (Padel courts) using dark posts
 * & translucent glass/mesh fence segments (opacity 0.3), leaving the verified entry gap open!
 *
 * @param {string} fid 'nib-145', 'nib-146', or 'nib-147'
 * @param {object} bounds OBB bounds from `polygonBoundsXZ`
 * @param {object} [ctx]
 * @returns {THREE.Group}
 */
export function buildFaithfulSportsCourtFences(fid, bounds, ctx = {}) {
  const g = new THREE.Group();
  g.name = `FaithfulSportsCourtFences_${fid}`;
  if (!bounds) return g;

  g.position.set(bounds.obbCenterX ?? bounds.cx ?? 0, 0, bounds.obbCenterZ ?? bounds.cz ?? 0);
  g.rotation.y = bounds.rotationY || 0;

  const L = Math.max(12, bounds.length || 20.8);
  const W = Math.max(8, bounds.width || 10.5);
  const inset = 0.3;
  const fx = L * 0.5 - inset;
  const fz = W * 0.5 - inset;
  const fenceH = 4.0;
  const panelH = 3.6;
  const postSpacing = 3.0;
  const entryHalfGap = 1.3; // 2.6m verified open pedestrian entry gap on front (+Z) side

  const darkPostMat = new THREE.MeshStandardMaterial({
    color: '#2b3038',
    roughness: 0.42,
    metalness: 0.68,
  });
  const topRailMat = new THREE.MeshStandardMaterial({
    color: '#d9b021',
    roughness: 0.38,
    metalness: 0.62,
  });
  const meshFenceMat = new THREE.MeshStandardMaterial({
    color: '#181c24',
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    depthWrite: false,
    roughness: 0.35,
    metalness: 0.25,
  });

  // Collect outer perimeter fence runs, leaving the entry gap open on the front (+Z) edge
  const runs = [
    // Back long edge (-Z): full span
    { x0: -fx, z0: -fz, x1: fx, z1: -fz },
    // Left short edge (-X): full span
    { x0: -fx, z0: -fz, x1: -fx, z1: fz },
    // Right short edge (+X): full span
    { x0: fx, z0: -fz, x1: fx, z1: fz },
    // Front long edge (+Z): split around verified open entry gap [-entryHalfGap, +entryHalfGap]
    { x0: -fx, z0: fz, x1: -entryHalfGap, z1: fz },
    { x0: entryHalfGap, z0: fz, x1: fx, z1: fz },
  ];

  const postPositions = [];
  const seenPosts = new Set();
  const addUniquePost = (x, z) => {
    const key = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    if (!seenPosts.has(key)) {
      seenPosts.add(key);
      postPositions.push({ x, z });
    }
  };

  for (let r = 0; r < runs.length; r++) {
    const seg = runs[r];
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;

    const midX = (seg.x0 + seg.x1) * 0.5;
    const midZ = (seg.z0 + seg.z1) * 0.5;
    const rotY = -Math.atan2(dz, dx);

    // Translucent mesh fence segment (opacity 0.3, 3.6m tall)
    const panel = new THREE.Mesh(new THREE.BoxGeometry(len, panelH, 0.05), meshFenceMat);
    panel.position.set(midX, 2.0, midZ);
    panel.rotation.y = rotY;
    g.add(panel);

    // Top rail at y = 4.0m
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.08, 0.1, 0.08), topRailMat);
    rail.position.set(midX, fenceH, midZ);
    rail.rotation.y = rotY;
    g.add(rail);

    // Intermediate posts spaced ~3.0m
    const steps = Math.max(1, Math.round(len / postSpacing));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      addUniquePost(seg.x0 + dx * t, seg.z0 + dz * t);
    }
  }

  // Instanced dark posts (0.12 x 4.0 x 0.12m)
  if (postPositions.length > 0) {
    const postInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.12, fenceH, 0.12),
      darkPostMat,
      postPositions.length
    );
    postInst.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < postPositions.length; i++) {
      dummy.position.set(postPositions[i].x, fenceH * 0.5, postPositions[i].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    g.add(postInst);
  }

  // l6 Padel Inner Glass Enclosures (nib-146, nib-147)
  if (fid === 'nib-146' || fid === 'nib-147') {
    const gx = Math.max(4.5, fx - 0.65);
    const gz = Math.max(3.5, fz - 0.65);
    const glassH = 3.0;
    const padelGapHalf = 1.1;

    const padelGlassMat = new THREE.MeshStandardMaterial({
      color: '#bcd3e0',
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      roughness: 0.12,
      metalness: 0.18,
    });

    const innerRuns = [
      { x0: -gx, z0: -gz, x1: gx, z1: -gz },
      { x0: -gx, z0: -gz, x1: -gx, z1: gz },
      { x0: gx, z0: -gz, x1: gx, z1: gz },
      { x0: -gx, z0: gz, x1: -padelGapHalf, z1: gz },
      { x0: padelGapHalf, z0: gz, x1: gx, z1: gz },
    ];

    for (let i = 0; i < innerRuns.length; i++) {
      const seg = innerRuns[i];
      const dx = seg.x1 - seg.x0;
      const dz = seg.z1 - seg.z0;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;

      const glassWall = new THREE.Mesh(new THREE.BoxGeometry(len, glassH, 0.08), padelGlassMat);
      glassWall.position.set((seg.x0 + seg.x1) * 0.5, glassH * 0.5 + 0.15, (seg.z0 + seg.z1) * 0.5);
      glassWall.rotation.y = -Math.atan2(dz, dx);
      g.add(glassWall);
    }

    // 4 Corner posts (0.16 x 3.3 x 0.16m) + 2 entry-gap framing posts
    const innerPosts = [
      [-gx, -gz],
      [gx, -gz],
      [-gx, gz],
      [gx, gz],
      [-padelGapHalf, gz],
      [padelGapHalf, gz],
    ];
    for (let i = 0; i < innerPosts.length; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.3, 0.16), darkPostMat);
      p.position.set(innerPosts[i][0], 1.65 + 0.15, innerPosts[i][1]);
      g.add(p);
    }

    // Center padel net (0.05 x 0.90m, opacity 0.45) + white top net tape
    const netMat = new THREE.MeshStandardMaterial({
      color: '#223344',
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    const net = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, gz * 1.96), netMat);
    net.position.set(0, 0.62, 0);
    g.add(net);

    const netTape = new THREE.Mesh(
      new THREE.BoxGeometry(0.07, 0.07, gz * 1.98),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    netTape.position.set(0, 1.07, 0);
    g.add(netTape);
  }

  safeRegisterPickable(g, fid, ctx);
  safeSetFeatureCenter(ctx, fid, { x: g.position.x, y: 5, z: g.position.z, radius: Math.max(L, W) * 0.65 });
  return g;
}

// ---------------------------------------------------------------------------
// Export 6: buildFaithfulTirolianaRocket
// ---------------------------------------------------------------------------

/**
 * Build faithful Tiroliana catenary steel cables (`TubeGeometry`) between `top1` and `top2`,
 * plus animated white-and-red rocket glider (`ConeGeometry` red nose cone + white
 * `CylinderGeometry` fuselage + 3 radial red tail fins + blue lit cockpit window +
 * dual hanger cables) gliding smoothly along the catenary via `ctx.updaters`.
 *
 * @param {THREE.Vector3|{x:number,y:number,z:number}|number[]} top1 Start anchor (defaults to official North 30m tower)
 * @param {THREE.Vector3|{x:number,y:number,z:number}|number[]} top2 End anchor (defaults to official South 30m tower)
 * @param {object} [ctx]
 * @returns {THREE.Group}
 */
export function buildFaithfulTirolianaRocket(top1, top2, ctx = {}) {
  const g = new THREE.Group();
  g.name = 'FaithfulTirolianaRocket';

  const p1 = toVec3(top1, DEFAULT_TIROLIANA_NORTH);
  const p2 = toVec3(top2, DEFAULT_TIROLIANA_SOUTH);
  const spanVec = p2.clone().sub(p1);
  const spanLen = Math.max(1, spanVec.length());
  const sag = spanLen * 0.03; // Official bundle sagRatio = 0.03

  // Lateral unit vector perpendicular to span in XZ plane for dual cables (+/- 0.5m)
  const flatLen = Math.hypot(spanVec.x, spanVec.z) || 1;
  const latX = -spanVec.z / flatLen;
  const latZ = spanVec.x / flatLen;

  const buildCatenaryCurve = (lateralOffset) => {
    const a = new THREE.Vector3(p1.x + latX * lateralOffset, p1.y, p1.z + latZ * lateralOffset);
    const b = new THREE.Vector3(p2.x + latX * lateralOffset, p2.y, p2.z + latZ * lateralOffset);
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= sag * 2.0; // QuadraticBezier midpoint dip so curve peak sag at t=0.5 equals `sag`
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  };

  const cableMat = new THREE.MeshStandardMaterial({
    color: '#1b1e26',
    roughness: 0.28,
    metalness: 0.85,
  });

  // Dual parallel catenary steel cables (+/- 0.5m)
  for (const offset of [-0.5, 0.5]) {
    const curve = buildCatenaryCurve(offset);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.055, 6, false), cableMat);
    g.add(tube);
  }

  // Central trajectory curve for the gliding rocket
  const centerCurve = buildCatenaryCurve(0);

  // White-and-red Rocket Glider (oriented with nose along local +Z so lookAt aligns with motion!)
  const rocket = new THREE.Group();
  rocket.name = 'TirolianaRocketGlider';

  const whiteMat = new THREE.MeshStandardMaterial({ color: '#e8eaee', roughness: 0.28, metalness: 0.22 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#d23b34', roughness: 0.34, metalness: 0.18 });
  const nozzleMat = new THREE.MeshStandardMaterial({ color: '#9aa0a8', roughness: 0.35, metalness: 0.72 });
  const rodMat = new THREE.MeshStandardMaterial({ color: '#3b414c', roughness: 0.35, metalness: 0.8 });
  const cockpitMat = new THREE.MeshStandardMaterial({
    color: '#35d0ff',
    emissive: '#35d0ff',
    emissiveIntensity: 0.9,
    roughness: 0.16,
  });
  safeRegisterNight(ctx, cockpitMat, 1.5);

  // White cylindrical fuselage (r = 0.38, len = 2.0m) along Z
  const fuselageGeo = new THREE.CylinderGeometry(0.38, 0.38, 2.0, 16);
  fuselageGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuselageGeo, whiteMat);
  fuselage.castShadow = true;
  rocket.add(fuselage);

  // Red conical nose cone (r = 0.38, h = 0.8m) pointing +Z
  const noseGeo = new THREE.ConeGeometry(0.38, 0.8, 16);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, redMat);
  nose.position.z = 1.4;
  nose.castShadow = true;
  rocket.add(nose);

  // Grey rear thruster nozzle
  const nozzleGeo = new THREE.CylinderGeometry(0.38, 0.24, 0.4, 14);
  nozzleGeo.rotateX(Math.PI / 2);
  const nozzle = new THREE.Mesh(nozzleGeo, nozzleMat);
  nozzle.position.z = -1.2;
  rocket.add(nozzle);

  // 3 Radial red tail fins spaced 120 deg around rear fuselage
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 + Math.PI / 2;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.5), redMat);
    fin.position.set(Math.cos(a) * 0.48, Math.sin(a) * 0.48, -0.82);
    fin.rotation.z = a - Math.PI / 2;
    rocket.add(fin);
  }

  // Blue lit cockpit window orb on upper-front fuselage
  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), cockpitMat);
  cockpit.position.set(0, 0.3, 0.42);
  rocket.add(cockpit);

  // Dual hanger cables / suspension rods + twin-cable pulley bar above rocket
  for (const rz of [-0.45, 0.45]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.92, 6), rodMat);
    rod.position.set(0, 0.48, rz);
    rocket.add(rod);
  }
  const trolleyBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 1.15), rodMat);
  trolleyBar.position.set(0, 0.95, 0);
  rocket.add(trolleyBar);

  // Initial placement at canonical bundle t = 0.35
  const initPos = centerCurve.getPoint(0.35);
  const initAhead = centerCurve.getPoint(0.37);
  rocket.position.set(initPos.x, initPos.y - 0.95, initPos.z);
  rocket.lookAt(initAhead.x, initAhead.y - 0.95, initAhead.z);
  g.add(rocket);

  // Smooth catenary gliding animation via ctx.updaters
  const tempPos = new THREE.Vector3();
  const tempTarget = new THREE.Vector3();
  safeRegisterUpdater(ctx, (_dt, elapsed) => {
    const phase = (elapsed || 0) * 0.22 - 0.37;
    const s = Math.sin(phase);
    const dir = Math.cos(phase) >= 0 ? 1 : -1;
    const t = 0.5 + 0.42 * s;
    const tAhead = Math.min(0.98, Math.max(0.02, t + dir * 0.02));

    centerCurve.getPoint(t, tempPos);
    centerCurve.getPoint(tAhead, tempTarget);
    rocket.position.set(tempPos.x, tempPos.y - 0.95, tempPos.z);
    rocket.lookAt(tempTarget.x, tempTarget.y - 0.95, tempTarget.z);
  });

  safeRegisterPickable(g, 'nib-003', ctx);
  return g;
}

// ---------------------------------------------------------------------------
// Export 7: getFaithfulBuildingMeta
// ---------------------------------------------------------------------------

const metaCacheByBundle = new WeakMap();

function getBundleIndex(bundleData) {
  if (!bundleData || typeof bundleData !== 'object') return null;
  let cached = metaCacheByBundle.get(bundleData);
  if (cached) return cached;

  const idSets = bundleData.idSets || {};
  const lB = new Set(idSets.lB_checkInAndTicketPavilions || []);
  const lL = new Set(idSets.lL_barsAndVipLounges || []);
  const lD = new Set(idSets.lD_amusementAndKioskDirect || []);
  const lDollar = new Set(idSets['l$_darkGenericBuildings'] || []);
  const lK = new Set(idSets.lK_fullHeightStacked || []);
  const AF = new Set(idSets.AF_beerGardenUrsusBars || []);
  const legacyAbsent = new Set(idSets.legacyAbsentIdsInLZFilter || []);
  const lz = idSets.lz_standStyles || {};
  const AU = idSets.AU_facadeStyleOverrides || {};
  const lM = idSets.lM_classColors || {};
  const lH = idSets.lH_stackedUpperFloors || {};

  const parentOfChild = new Map();
  const parentSet = new Set();
  for (const [parentId, children] of Object.entries(lH)) {
    parentSet.add(parentId);
    if (Array.isArray(children)) {
      for (let i = 0; i < children.length; i++) {
        parentOfChild.set(children[i], parentId);
      }
    }
  }

  cached = {
    idSets,
    lB,
    lL,
    lD,
    lDollar,
    lK,
    AF,
    legacyAbsent,
    lz,
    AU,
    lM,
    parentOfChild,
    parentSet,
  };
  metaCacheByBundle.set(bundleData, cached);
  return cached;
}

function metaForLzCode(code, fid) {
  if (fid === 'nib-284' || fid === 'nib-285') {
    return {
      categoryTag: 'food_terrace',
      wallColor: '#23272b',
      roofColor: '#1b1e22',
      trimColor: '#c9a227',
      heightOverride: 7.32,
      facadeStyle: 'terrace_louvre',
      isDark: true,
    };
  }
  switch (code) {
    case 'f':
      return {
        categoryTag: 'food',
        wallColor: '#c49a6c',
        roofColor: '#6d7178',
        trimColor: '#c9a227',
        heightOverride: null,
        facadeStyle: 'food_gable',
        isDark: false,
      };
    case 'b':
      return {
        categoryTag: 'bar',
        wallColor: '#223349',
        roofColor: '#152030',
        trimColor: '#c9a227',
        heightOverride: 3.16,
        facadeStyle: 'bar_canopy',
        isDark: true,
      };
    case 'l':
      return {
        categoryTag: 'lounge',
        wallColor: '#ece6d7',
        roofColor: '#ddd6c6',
        trimColor: '#c9a227',
        heightOverride: null,
        facadeStyle: 'lounge_glass',
        isDark: false,
      };
    case 'r':
      return {
        categoryTag: 'retail',
        wallColor: '#ece6d7',
        roofColor: '#ddd6c6',
        trimColor: '#c9a227',
        heightOverride: null,
        facadeStyle: 'retail_glass',
        isDark: false,
      };
    case 's':
      return {
        categoryTag: 'stand',
        wallColor: '#d8d2c4',
        roofColor: '#13233a',
        trimColor: '#13233a',
        heightOverride: null,
        facadeStyle: 'stand_plinth',
        isDark: false,
      };
    default:
      return null;
  }
}

/**
 * Return faithful architectural style metadata for any NIBIRU building ID mapped
 * directly from `bundleData.idSets` (`lB`, `lL`, `lD`, `l$`, `lz`, `lK`, `lH`, `lM`).
 *
 * @param {string} fid Building feature ID (e.g. 'nib-196', 'nib-169', 'nib-244', 'nib-349')
 * @param {object} bundleData Parsed `nibiru-bundle-extracted.json`
 * @returns {{
 *   categoryTag: string,
 *   wallColor: string,
 *   roofColor: string,
 *   trimColor: string,
 *   heightOverride: number|null,
 *   isStacked: boolean,
 *   stackLevel: number,
 *   facadeStyle: string,
 *   hideInNibiru: boolean,
 *   isDark: boolean
 * }}
 */
export function getFaithfulBuildingMeta(fid, bundleData) {
  const idx = getBundleIndex(bundleData);
  const genericWall = idx?.lM?.P || idx?.lM?.['P+1'] || idx?.lM?.['P+2'] || '#d9d0c9';

  const result = {
    categoryTag: 'generic',
    wallColor: genericWall,
    roofColor: '#b8b0a8',
    trimColor: '#7a756f',
    heightOverride: null,
    isStacked: false,
    stackLevel: 0,
    facadeStyle: 'generic',
    hideInNibiru: DEFAULT_HIDE_IN_NIBIRU_IDS.has(fid),
    isDark: false,
  };

  if (!fid || !idx) return result;

  if (idx.legacyAbsent.has(fid)) {
    result.hideInNibiru = true;
  }

  // Stacked upper floor relationship (lH & lK)
  const parentId = idx.parentOfChild.get(fid);
  if (parentId) {
    result.isStacked = true;
    // lK = {"nib-349"} extrudes down to ground (stackLevel 0); other lH children sit on upper level 1
    result.stackLevel = idx.lK.has(fid) ? 0 : 1;
  } else if (idx.parentSet.has(fid)) {
    result.isStacked = true;
    result.stackLevel = 0;
  }

  // Precedence dispatch matching map-bundle.js: l$ -> AF -> lB -> lL -> lD -> lz (+ AU) -> inherited parent -> lM
  if (idx.lDollar.has(fid)) {
    result.categoryTag = 'industrial';
    result.wallColor = idx.idSets['l$_overrideColor'] || '#2f3237';
    result.roofColor = '#1f2226';
    result.trimColor = '#4a5058';
    result.facadeStyle = 'industrial_dark';
    result.isDark = true;
  } else if (idx.AF.has(fid)) {
    result.categoryTag = 'beer_garden_bar';
    result.wallColor = '#1b1e23';
    result.roofColor = '#14161a';
    result.trimColor = '#d0202a';
    result.heightOverride = 3.4;
    result.facadeStyle = 'ursus_bar';
    result.isDark = true;
  } else if (idx.lB.has(fid)) {
    result.categoryTag = 'checkin';
    result.wallColor = '#252936';
    result.roofColor = '#1b1f2a';
    result.trimColor = '#e0359a';
    result.heightOverride = 2.94;
    result.facadeStyle = fid === 'nib-305' ? 'canopy_pavilion' : 'checkin_booth';
    result.isDark = true;
  } else if (idx.lL.has(fid)) {
    result.categoryTag = fid === 'nib-010' ? 'vip_lounge' : 'bar_vip';
    result.wallColor = fid === 'nib-010' ? '#211c2e' : '#244d3c';
    result.roofColor = '#1a2028';
    result.trimColor = '#c9a227';
    result.heightOverride = fid === 'nib-010' ? 4.2 : 3.2;
    result.facadeStyle = fid === 'nib-010' ? 'vip_deck' : 'branded_bar';
    result.isDark = true;
  } else if (idx.lD.has(fid)) {
    if (fid === 'nib-117' || fid === 'nib-129') {
      result.categoryTag = 'utility';
      result.wallColor = '#e2e8f0';
      result.roofColor = '#2b3038';
      result.trimColor = '#0e7490';
      result.heightOverride = 3.4;
      result.facadeStyle = 'utility_block';
    } else if (fid === 'nib-161') {
      result.categoryTag = 'kiosk';
      result.wallColor = '#2fa8a0';
      result.roofColor = '#1d6b66';
      result.trimColor = '#e0359a';
      result.heightOverride = 3.2;
      result.facadeStyle = 'pink_teal_kiosk';
    } else {
      result.categoryTag = 'amusement';
      result.wallColor = '#2c3244';
      result.roofColor = '#1d2230';
      result.trimColor = '#f2c31d';
      result.facadeStyle = 'amusement_direct';
      result.isDark = true;
    }
  } else if (idx.lz[fid]) {
    const lzMeta = metaForLzCode(idx.lz[fid], fid);
    if (lzMeta) Object.assign(result, lzMeta);
  } else if (parentId && idx.lz[parentId]) {
    // Stacked upper floor inherits ground-floor stand palette unless overridden
    const parentMeta = metaForLzCode(idx.lz[parentId], parentId);
    if (parentMeta) Object.assign(result, parentMeta);
  }

  // Apply AU / AL facade style overrides (27 promenade pavilions)
  const au = idx.AU[fid];
  if (au) {
    result.facadeStyle = au.style || result.facadeStyle;
    result.wallColor = au.body || '#9ed3cd';
    if (au.body === '#23272c') {
      result.isDark = true;
      result.roofColor = '#17191d';
    } else {
      result.isDark = false;
      result.roofColor = '#6fa8a2';
    }
    if (au.graf) result.trimColor = au.graf;
    else if (au.inner) result.trimColor = au.inner;
    result.heightOverride = au.style === 'tall' ? 6.2 : 3.55;
  }

  return result;
}

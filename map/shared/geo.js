import * as THREE from 'three';

/**
 * Real-world WGS84 origin from map/data/nibiru-official-geojson.json
 * Right-handed Three.js Y-up meters:
 *   +X = East (toward Black Sea)
 *   -X = West (toward Railway / DN 39)
 *   -Z = North (toward Camping / Tuzla)
 *   +Z = South (toward Costinesti)
 */
export const ORIGIN = Object.freeze({
  lon: 28.643956,
  lat: 43.964672,
});

export const M_PER_DEG_LAT = 111320;
export const M_PER_DEG_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);

/**
 * Convert WGS84 longitude/latitude to Three.js XZ meters.
 * @param {number} lon
 * @param {number} lat
 * @returns {{ x: number, z: number }}
 */
export function lonLatToXZ(lon, lat) {
  return {
    x: (lon - ORIGIN.lon) * M_PER_DEG_LON,
    z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT,
  };
}

/**
 * Inverse projection: Three.js XZ meters back to WGS84 lon/lat.
 * @param {number} x
 * @param {number} z
 * @returns {{ lon: number, lat: number }}
 */
export function xzToLonLat(x, z) {
  return {
    lon: ORIGIN.lon + x / M_PER_DEG_LON,
    lat: ORIGIN.lat - z / M_PER_DEG_LAT,
  };
}

/**
 * Convert OMNIS Z-up coordinates [ox, oy, oz] into Three.js Y-up coordinates.
 * @param {number} ox
 * @param {number} oy
 * @param {number} [oz=0]
 * @returns {{ x: number, y: number, z: number }}
 */
export function omnisToThree(ox, oy, oz = 0) {
  return {
    x: ox,
    y: oz,
    z: -oy,
  };
}

/**
 * Extract rings of { x, z } points from a GeoJSON Polygon or MultiPolygon geometry.
 * Returns an array of polygons, where each polygon is an array of rings (outer + holes),
 * and each ring is an array of { x, z } objects.
 * @param {object} geometry GeoJSON geometry
 * @returns {Array<Array<Array<{ x: number, z: number }>>>}
 */
export function extractRings(geometry) {
  if (!geometry || !geometry.coordinates) return [];

  const convertRing = (coords) => {
    const pts = [];
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      if (!c || c.length < 2) continue;
      pts.push(lonLatToXZ(c[0], c[1]));
    }
    return pts;
  };

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates.map(convertRing).filter((r) => r.length >= 3);
    return rings.length ? [rings] : [];
  }

  if (geometry.type === 'MultiPolygon') {
    const polys = [];
    for (const polyCoords of geometry.coordinates) {
      const rings = polyCoords.map(convertRing).filter((r) => r.length >= 3);
      if (rings.length) polys.push(rings);
    }
    return polys;
  }

  return [];
}

/**
 * Create a THREE.Shape from XZ rings with ZERO mirroring when later rotated by rotateX(-Math.PI / 2).
 *
 * Math verification:
 *   Shape vertex: (px, -pz)
 *   Extrude along +Z gives (px, -pz, h)
 *   rotateX(-PI/2) transforms (x, y, z) -> (x, z, -y) = (px, h, +pz)
 *
 * @param {Array<{ x: number, z: number }>} outerRing
 * @param {Array<Array<{ x: number, z: number }>>} [holes=[]]
 * @returns {THREE.Shape}
 */
export function polygonToShape(outerRing, holes = []) {
  const shape = new THREE.Shape();
  if (!outerRing || outerRing.length < 3) return shape;

  shape.moveTo(outerRing[0].x, -outerRing[0].z);
  for (let i = 1; i < outerRing.length; i++) {
    shape.lineTo(outerRing[i].x, -outerRing[i].z);
  }
  shape.closePath();

  for (const hole of holes) {
    if (!hole || hole.length < 3) continue;
    const path = new THREE.Path();
    path.moveTo(hole[0].x, -hole[0].z);
    for (let i = 1; i < hole.length; i++) {
      path.lineTo(hole[i].x, -hole[i].z);
    }
    path.closePath();
    shape.holes.push(path);
  }

  return shape;
}

/**
 * Build a flat or extruded BufferGeometry from a GeoJSON ring in Three.js Y-up space (ZERO mirroring).
 * @param {Array<{ x: number, z: number }>} outerRing
 * @param {number} [height=0] If <= 0, creates flat ShapeGeometry at Y=0.
 * @param {Array<Array<{ x: number, z: number }>>} [holes=[]]
 * @returns {THREE.BufferGeometry}
 */
export function createPolygonGeometry(outerRing, height = 0, holes = []) {
  const shape = polygonToShape(outerRing, holes);
  const geom =
    height > 0
      ? new THREE.ExtrudeGeometry(shape, {
          depth: height,
          bevelEnabled: false,
          curveSegments: 1,
        })
      : new THREE.ShapeGeometry(shape);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Compute centroid, AABB, area, and oriented bounding box (OBB aligned to longest edge)
 * for an XZ polygon ring.
 *
 * Orientation convention:
 *   `angle` = Math.atan2(dz, dx) of the longest edge in XZ space.
 *   In Three.js Y-up, rotating a local +X axis mesh by `rotation.y = -angle`
 *   maps local (+1, 0, 0) to world (cos(angle), 0, sin(angle)) — exact alignment!
 *
 * @param {Array<{ x: number, z: number }>} ring
 * @returns {{
 *   cx: number, cz: number,
 *   minX: number, maxX: number, minZ: number, maxZ: number,
 *   aabbWidth: number, aabbDepth: number,
 *   angle: number, rotationY: number,
 *   length: number, width: number,
 *   area: number,
 *   obbCenterX: number, obbCenterZ: number
 * }}
 */
export function polygonBoundsXZ(ring) {
  if (!ring || ring.length === 0) {
    return {
      cx: 0,
      cz: 0,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      aabbWidth: 0,
      aabbDepth: 0,
      angle: 0,
      rotationY: 0,
      length: 0,
      width: 0,
      area: 0,
      obbCenterX: 0,
      obbCenterZ: 0,
    };
  }

  // Strip duplicate closing vertex if present
  let n = ring.length;
  if (
    n > 1 &&
    Math.hypot(ring[n - 1].x - ring[0].x, ring[n - 1].z - ring[0].z) < 1e-6
  ) {
    n -= 1;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sumX = 0;
  let sumZ = 0;
  let signedArea2 = 0;
  let areaCx = 0;
  let areaCz = 0;

  let longestLenSq = -1;
  let bestAngle = 0;

  for (let i = 0; i < n; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % n];

    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;

    sumX += p.x;
    sumZ += p.z;

    const cross = p.x * q.z - q.x * p.z;
    signedArea2 += cross;
    areaCx += (p.x + q.x) * cross;
    areaCz += (p.z + q.z) * cross;

    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const lenSq = dx * dx + dz * dz;
    if (lenSq > longestLenSq) {
      longestLenSq = lenSq;
      bestAngle = Math.atan2(dz, dx);
    }
  }

  const area = Math.abs(signedArea2) * 0.5;
  let cx = sumX / Math.max(1, n);
  let cz = sumZ / Math.max(1, n);
  if (Math.abs(signedArea2) > 1e-4) {
    cx = areaCx / (3 * signedArea2);
    cz = areaCz / (3 * signedArea2);
  }

  // Project vertices onto longest-edge axis (u) and perpendicular axis (v)
  const cosA = Math.cos(bestAngle);
  const sinA = Math.sin(bestAngle);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;

  for (let i = 0; i < n; i++) {
    const p = ring[i];
    const u = p.x * cosA + p.z * sinA;
    const v = -p.x * sinA + p.z * cosA;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }

  const length = maxU - minU;
  const width = maxV - minV;
  const midU = (minU + maxU) * 0.5;
  const midV = (minV + maxV) * 0.5;
  const obbCenterX = midU * cosA - midV * sinA;
  const obbCenterZ = midU * sinA + midV * cosA;

  return {
    cx,
    cz,
    minX,
    maxX,
    minZ,
    maxZ,
    aabbWidth: maxX - minX,
    aabbDepth: maxZ - minZ,
    angle: bestAngle,
    rotationY: -bestAngle,
    length,
    width,
    area,
    obbCenterX,
    obbCenterZ,
  };
}

/**
 * Simple 2D ray-casting point-in-polygon check in XZ space.
 * @param {number} x
 * @param {number} z
 * @param {Array<{ x: number, z: number }>} ring
 * @returns {boolean}
 */
export function pointInPolygonXZ(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

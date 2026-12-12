// Local metric projection. Must match map/tools/geo.py exactly.
// x = metres east, y = metres north of the origin.
export const LAT0 = 43.964672
export const LON0 = 28.643956
export const M_PER_DEG_LAT = 111320
export const M_PER_DEG_LON = 111320 * Math.cos((LAT0 * Math.PI) / 180)

export const toLocal = (lon, lat) => [(lon - LON0) * M_PER_DEG_LON, (lat - LAT0) * M_PER_DEG_LAT]
export const toWgs = (x, y) => [LON0 + x / M_PER_DEG_LON, LAT0 + y / M_PER_DEG_LAT]

export function centroid(pts) {
  let a = 0, cx = 0, cy = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const k = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]
    a += k; cx += (pts[j][0] + pts[i][0]) * k; cy += (pts[j][1] + pts[i][1]) * k
  }
  if (Math.abs(a) < 1e-9) return [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
  return [cx / (3 * a), cy / (3 * a)]
}

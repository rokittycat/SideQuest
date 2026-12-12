// Rasterised walking surface. Cell values: 0 unknown (blocked), 1 walkable, 2 blocked.
// Same rules and order as map/tools/walkgrid.py (the reference implementation):
// approach corridors, ground, walk zones, buildings, block zones, barriers, open openings.
export const UNKNOWN = 0, WALK = 1, BLOCK = 2

export function buildWalkGrid(ed, cell = 2, { includeUnverified = false } = {}) {
  const [bx0, by0, bx1, by1] = ed.walkBounds || ed.bounds
  const x0 = Math.floor(bx0), y0 = Math.floor(by0)
  const w = Math.ceil((bx1 - x0) / cell) + 1, h = Math.ceil((by1 - y0) / cell) + 1
  const cells = new Uint8Array(w * h)
  const grid = { w, h, cell, x0, y0, cells }
  for (const a of ed.approach || []) {
    if ((a.status || 'open') !== 'open' && !includeUnverified) continue
    if (a.poly) fillPoly(grid, a.poly, WALK)
    else strokeLine(grid, a.line, WALK, 0, a.width)
  }
  for (const g of ed.ground) fillPoly(grid, g.poly, g.walk ? WALK : BLOCK)
  for (const z of ed.zones || []) if (z.walk) fillPoly(grid, z.poly, WALK)
  // Open floors first, then closed buildings: a closed stand inside an open enclosure (BAR 16 VIP in the
  // Arena, the Ursus bars in the Beer Garden) stays blocked whatever the list order.
  for (const b of ed.buildings) if (!b.staffWalk && b.open) fillPoly(grid, b.poly, WALK)
  for (const b of ed.buildings) if (!b.staffWalk && !b.open) fillPoly(grid, b.poly, BLOCK)
  for (const z of ed.zones || []) if (z.block) fillPoly(grid, z.poly, BLOCK)
  for (const br of ed.barriers || []) strokeLine(grid, br.line, BLOCK)
  for (const gt of ed.openings || []) if (gt.status === 'open' || includeUnverified) strokeLine(grid, gt.line, WALK, 1)
  // Walled, separately ticketed areas (Arena, Beer Garden): enclosure number per cell. astar() only lets a
  // route pass through one if the route starts or ends inside it; nobody cuts through the Arena.
  grid.enclosure = new Uint8Array(w * h)
  const polyOf = new Map(ed.buildings.map((b) => [b.id, b.poly]))
  let k = 0
  for (const br of ed.barriers || []) if (br.kind === 'enclosure' && polyOf.has(br.building)) fillPoly(grid, polyOf.get(br.building), ++k, grid.enclosure)
  return grid
}

export const idx = (g, x, y) => {
  const c = Math.floor((x - g.x0) / g.cell), r = Math.floor((y - g.y0) / g.cell)
  return c >= 0 && c < g.w && r >= 0 && r < g.h ? r * g.w + c : -1
}
export const cellXY = (g, i) => [g.x0 + ((i % g.w) + 0.5) * g.cell, g.y0 + (Math.floor(i / g.w) + 0.5) * g.cell]

function fillPoly(g, pts, v, arr = g.cells) {
  let ymin = Infinity, ymax = -Infinity
  for (const p of pts) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]) }
  const r0 = Math.max(0, Math.floor((ymin - g.y0) / g.cell)), r1 = Math.min(g.h - 1, Math.ceil((ymax - g.y0) / g.cell))
  const xs = []
  for (let r = r0; r <= r1; r++) {
    const yc = g.y0 + (r + 0.5) * g.cell
    xs.length = 0
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xa, ya] = pts[j], [xb, yb] = pts[i]
      if ((ya <= yc && yc < yb) || (yb <= yc && yc < ya)) xs.push(xa + ((yc - ya) * (xb - xa)) / (yb - ya))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - g.x0) / g.cell - 0.5))
      const c1 = Math.min(g.w - 1, Math.floor((xs[k + 1] - g.x0) / g.cell - 0.5))
      arr.fill(v, r * g.w + c0, r * g.w + c1 + 1)
    }
  }
}

// Marks every cell a polyline passes through (plus `pad` cells either side) so diagonals cannot slip through.
// width > 0 paints a corridor that many metres wide (approach streets and paths).
function strokeLine(g, line, v, pad = 0, width = 0) {
  const rad = width / 2, k = Math.ceil((2 * rad) / g.cell)
  for (let i = 1; i < line.length; i++) {
    const [xa, ya] = line[i - 1], [xb, yb] = line[i]
    const L = Math.hypot(xb - xa, yb - ya)
    const n = Math.ceil(L / (g.cell / 3)) + 1
    const nx = L ? -(yb - ya) / L : 0, ny = L ? (xb - xa) / L : 0
    for (let s = 0; s <= n; s++) {
      const x = xa + ((xb - xa) * s) / n, y = ya + ((yb - ya) * s) / n
      for (let o = -k; o <= k; o++) {
        const off = (o * g.cell) / 2
        if (rad <= 0 ? o !== 0 : Math.abs(off) > rad + 1e-9) continue
        const px = x + nx * off, py = y + ny * off
        for (let dx = -pad; dx <= pad; dx++) for (let dy = -pad; dy <= pad; dy++) {
          const j = idx(g, px + dx * g.cell, py + dy * g.cell)
          if (j >= 0) g.cells[j] = v
        }
      }
    }
  }
}

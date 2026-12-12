// 2D vector map: SVG in metres (north-up), heat on a canvas, pins in the shared HTML overlay.
// API (shared with render3d): setHeat(field|null), setRoute(path|null), select(id), fit(), flyTo(x,y,mpp),
// setLayers({accuracy, context}), on('select'|'view', fn), destroy()
import { createOverlay } from '../ui/overlay.js'
import { fieldToCanvas } from '../core/heat.js'
import { centroid } from '../core/project.js'

const NS = 'http://www.w3.org/2000/svg'
const el = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag)
  for (const k in attrs) e.setAttribute(k, attrs[k])
  parent?.appendChild(e)
  return e
}
const d = (pts, close = true) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${(-p[1]).toFixed(1)}`).join('L') + (close ? 'Z' : '')

export function createMap2D(container, ed, theme) {
  container.classList.add('map2d')
  const handlers = { select: [], view: [] }
  const emit = (k, v) => handlers[k].forEach((f) => f(v))

  const base = el('svg', { class: 'map2d-base' }, container)
  const heatCanvas = document.createElement('canvas')
  heatCanvas.className = 'map2d-heat'
  container.appendChild(heatCanvas)
  const top = el('svg', { class: 'map2d-top' }, container)

  drawBase(base, ed, theme)
  const routeG = el('g', { class: 'route' }, top)
  const accG = el('g', { class: 'accuracy' }, top)
  const selG = el('g', { class: 'selection' }, top)
  drawAccuracy(accG, ed, theme)

  const overlay = createOverlay(container, ed, theme, { onSelect: (p) => emit('select', p) })

  // View state: centre (metres) and metres per pixel.
  const view = { cx: 0, cy: 0, mpp: 1 }
  let heat = null

  function apply() {
    const W = container.clientWidth, H = container.clientHeight
    const vb = `${view.cx - (W / 2) * view.mpp} ${-view.cy - (H / 2) * view.mpp} ${W * view.mpp} ${H * view.mpp}`
    base.setAttribute('viewBox', vb)
    top.setAttribute('viewBox', vb)
    container.style.setProperty('--mpp', view.mpp)
    if (heat) {
      const x0 = heat.x0, yTop = heat.y0 + heat.h * heat.cell
      const sx = (x0 - view.cx) / view.mpp + W / 2, sy = (view.cy - yTop) / view.mpp + H / 2
      const k = heat.cell / view.mpp
      heatCanvas.style.transform = `translate(${sx}px, ${sy}px) scale(${k})`
    }
    overlay.update(project, view.mpp)
    emit('view', { ...view })
  }
  const project = (x, y) => [(x - view.cx) / view.mpp + container.clientWidth / 2, (view.cy - y) / view.mpp + container.clientHeight / 2]
  const unproject = (sx, sy) => [view.cx + (sx - container.clientWidth / 2) * view.mpp, view.cy - (sy - container.clientHeight / 2) * view.mpp]
  const clampMpp = (m) => Math.min(4, Math.max(0.06, m))

  function fit(box = ed.focus, pad = 24) {
    const W = container.clientWidth, H = container.clientHeight
    view.cx = (box[0] + box[2]) / 2; view.cy = (box[1] + box[3]) / 2
    view.mpp = clampMpp(Math.max((box[2] - box[0]) / (W - 2 * pad), (box[3] - box[1]) / (H - 2 * pad)))
    apply()
  }

  // Smooth camera move (used by search and the place card).
  let anim = 0
  function flyTo(x, y, mpp = view.mpp, ms = 450) {
    cancelAnimationFrame(anim)
    const a = { ...view }, b = { cx: x, cy: y, mpp: clampMpp(mpp) }, t0 = performance.now()
    const step = (t) => {
      const u = Math.min(1, (t - t0) / ms), e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
      view.cx = a.cx + (b.cx - a.cx) * e; view.cy = a.cy + (b.cy - a.cy) * e
      view.mpp = Math.exp(Math.log(a.mpp) + (Math.log(b.mpp) - Math.log(a.mpp)) * e)
      apply()
      if (u < 1) anim = requestAnimationFrame(step)
    }
    anim = requestAnimationFrame(step)
  }

  // Pan / zoom: mouse, wheel, touch pinch (pointer events).
  const pts = new Map()
  let last = null, moved = 0
  const pos = (e) => { const r = container.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  container.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.pin')) return
    container.setPointerCapture(e.pointerId)
    pts.set(e.pointerId, pos(e)); last = null; moved = 0
  })
  container.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return
    pts.set(e.pointerId, pos(e))
    const arr = [...pts.values()]
    const c = arr.reduce((s, p) => [s[0] + p[0] / arr.length, s[1] + p[1] / arr.length], [0, 0])
    const spread = arr.length > 1 ? Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]) : 0
    if (last && last.n === arr.length) {
      if (spread && last.spread) zoomAt(c[0], c[1], last.spread / spread, false)
      view.cx -= (c[0] - last.c[0]) * view.mpp; view.cy += (c[1] - last.c[1]) * view.mpp
      moved += Math.abs(c[0] - last.c[0]) + Math.abs(c[1] - last.c[1])
      apply()
    }
    last = { c, spread, n: arr.length }
  })
  const up = (e) => { pts.delete(e.pointerId); last = null }
  container.addEventListener('pointerup', (e) => { up(e); if (moved < 4 && !e.target.closest('.pin')) emit('select', null) })
  container.addEventListener('pointercancel', up)
  container.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(...pos(e), Math.exp(e.deltaY * 0.0015)) }, { passive: false })
  container.addEventListener('dblclick', (e) => zoomAt(...pos(e), 0.5))
  function zoomAt(sx, sy, k, redraw = true) {
    const [wx, wy] = unproject(sx, sy)
    view.mpp = clampMpp(view.mpp * k)
    const [nx, ny] = unproject(sx, sy)
    view.cx += wx - nx; view.cy += wy - ny
    if (redraw) apply()
  }

  const ro = new ResizeObserver(() => apply())
  ro.observe(container)
  requestAnimationFrame(() => fit())

  return {
    kind: '2d',
    on(k, f) { handlers[k].push(f) },
    fit, flyTo, project,
    get view() { return { ...view } },
    zoomBy(k) { zoomAt(container.clientWidth / 2, container.clientHeight / 2, k) },
    setHeat(field) {
      heat = field
      heatCanvas.hidden = !field
      if (field) { fieldToCanvas(field, heatCanvas); heatCanvas.style.width = field.w + 'px'; heatCanvas.style.height = field.h + 'px' }
      apply()
    },
    setRoute(path) {
      routeG.replaceChildren()
      if (!path) return
      const pd = d(path, false)
      el('path', { d: pd, class: 'route-halo' }, routeG)
      el('path', { d: pd, class: 'route-line' }, routeG)
      el('path', { d: pd, class: 'route-flow' }, routeG)
      const [a, b] = [path[0], path[path.length - 1]]
      el('circle', { cx: a[0], cy: -a[1], r: 2.6, class: 'route-start' }, routeG)
      el('circle', { cx: b[0], cy: -b[1], r: 3.2, class: 'route-end' }, routeG)
    },
    select(id) {
      overlay.select(id)
      selG.replaceChildren()
      const p = id && ed.placeById.get(id)
      if (!p) return
      const b = p.building && ed.buildings.find((q) => q.id === p.building)
      if (b) el('path', { d: d(b.poly), class: 'sel-outline' }, selG)
    },
    setPlaceStates(states) { overlay.setStates(states) },
    setLayers({ accuracy, hiddenCats } = {}) {
      if (accuracy !== undefined) accG.style.display = accuracy ? '' : 'none'
      if (hiddenCats) overlay.setHiddenCats(hiddenCats)
    },
    destroy() { ro.disconnect(); cancelAnimationFrame(anim); container.replaceChildren(); container.classList.remove('map2d') },
  }
}

function drawBase(svg, ed, t) {
  const ctx = ed.context
  const g = (cls) => el('g', { class: cls }, svg)
  // Surroundings (OpenStreetMap)
  const L = g('ctx')
  el('rect', { x: -6000, y: -6000, width: 12000, height: 12000, fill: t.land }, L)
  el('path', { d: d(ctx.sea), fill: t.sea }, L)
  for (const p of ctx.beach) el('path', { d: d(p), fill: t.beach }, L)
  for (const p of ctx.green) el('path', { d: d(p), fill: t.green }, L)
  for (const p of ctx.parking) el('path', { d: d(p.poly), fill: t.roadCase, 'fill-opacity': 0.55 }, L)
  for (const p of ctx.camping) el('path', { d: d(p.poly), fill: t.green, stroke: t.venueEdge, 'stroke-dasharray': '4 3', 'vector-effect': 'non-scaling-stroke' }, L)
  const town = el('path', { d: ctx.buildings.map((p) => d(p)).join(''), fill: t.town, stroke: t.townRoof, 'stroke-width': 0.6 }, L)
  town.setAttribute('vector-effect', 'non-scaling-stroke')
  for (const p of ctx.breakwaters) el('path', { d: d(p), fill: t.roadCase }, L)
  const roads = ctx.roads.filter((r) => !r.area)
  const W = { major: 9, minor: 6, track: 3.5, path: 2.2 }
  for (const pass of ['case', 'fill']) {
    for (const cls of ['path', 'track', 'minor', 'major']) {
      const segs = roads.filter((r) => r.cls === cls).map((r) => d(r.line, false)).join('')
      if (!segs) continue
      el('path', { d: segs, fill: 'none', stroke: pass === 'case' ? t.roadCase : cls === 'path' || cls === 'track' ? t.path : t.road,
        'stroke-width': W[cls] + (pass === 'case' ? 1.6 : 0), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, L)
    }
  }
  for (const r of ctx.rail) {
    el('path', { d: d(r, false), fill: 'none', stroke: t.rail, 'stroke-width': 2.4 }, L)
    el('path', { d: d(r, false), fill: 'none', stroke: t.land, 'stroke-width': 1.2, 'stroke-dasharray': '3 3' }, L)
  }
  for (const p of ctx.platforms) el('path', { d: d(p), fill: t.roadCase }, L)

  // Venue ground (NIBIRU geometry)
  const V = g('venue')
  el('path', { d: d(ctx.venue), fill: t.ground['iarbă'], 'fill-opacity': 0.45, stroke: t.venueEdge, 'stroke-width': 1.2, 'vector-effect': 'non-scaling-stroke' }, V)
  const order = ['iarbă', 'nisip', 'beton', 'terasă', 'alee', 'piațetă', 'sine']
  for (const type of order) {
    const polys = ed.ground.filter((s) => s.type === type)
    if (!polys.length) continue
    el('path', { d: polys.map((s) => d(s.poly)).join(''), fill: t.ground[type], 'fill-rule': 'nonzero' }, V)
  }
  // Zones
  const Z = g('zones')
  for (const z of ed.zones || []) {
    const c = t.zone[z.kind] || t.accent
    el('path', { d: d(z.poly), fill: c, 'fill-opacity': z.kind === 'audience' ? 0.16 : 0.32, stroke: c, 'stroke-width': 1.4, 'stroke-dasharray': z.src === 'poster-fit' ? '5 4' : '', 'vector-effect': 'non-scaling-stroke' }, Z)
  }
  // Buildings: tinted by what they hold.
  const catOf = new Map(ed.places.filter((p) => p.building).map((p) => [p.building, p.cat]))
  const B = g('buildings')
  const shadow = el('g', { class: 'bshadow' }, B)
  for (const b of ed.buildings) {
    const cat = catOf.get(b.id)
    const stage = b.model === 'stage'
    let fill = b.open ? t.building.open : b.staff ? t.building.staff : t.building.roof
    if (stage) fill = t.stageMesh
    else if (cat && t.catTint[cat] && !b.open) fill = mix(t.building.roof, t.catTint[cat], t.mode === 'dark' ? 0.32 : 0.3)
    if (!b.open && !stage) el('path', { d: d(b.poly.map(([x, y]) => [x + 0.5, y - 0.7])), fill: t.mode === 'dark' ? '#000' : '#6a5f78', 'fill-opacity': t.mode === 'dark' ? 0.5 : 0.18 }, shadow)
    el('path', { d: d(b.poly), fill, 'fill-opacity': b.open ? 0.6 : 1, stroke: stage ? t.stageMesh : t.building.edge, 'stroke-width': 0.8, 'vector-effect': 'non-scaling-stroke', 'data-id': b.id }, B)
    for (const tier of b.tiers || []) el('path', { d: d(tier.poly), fill: mix(fill, t.mode === 'dark' ? '#ffffff' : '#000000', 0.06), stroke: t.building.edge, 'stroke-width': 0.8, 'vector-effect': 'non-scaling-stroke' }, B)
  }
  // Props: trees as soft dots
  const P = g('props')
  const trees = ed.props.filter((p) => p.kind === 'tree' || p.kind === 'tree2')
  el('path', { d: trees.map((p) => `M${p.x - 1.6} ${-p.y}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0`).join(''), fill: t.mode === 'dark' ? '#1f3a27' : '#9fd08a', 'fill-opacity': 0.9 }, P)
  for (const p of ed.props.filter((p) => p.kind === 'sphere' || p.kind === 'dome')) {
    el('circle', { cx: p.x, cy: -p.y, r: p.kind === 'dome' ? 4 : (p.h || 3) * 0.6, fill: p.color || t.accent, 'fill-opacity': 0.85 }, P)
  }
}

function drawAccuracy(g, ed, t) {
  g.style.display = 'none'
  for (const p of ed.places) {
    if (!p.err_m) continue
    el('circle', { cx: p.x, cy: -p.y, r: p.err_m, class: 'err-ring' }, g)
  }
  for (const z of ed.zones || []) {
    if (z.err_m) { const [cx, cy] = centroid(z.poly); el('circle', { cx, cy: -cy, r: z.err_m, class: 'err-ring' }, g) }
  }
}

function mix(a, b, k) {
  const pa = hex(a), pb = hex(b)
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * k).toString(16).padStart(2, '0')).join('')
}
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

// 2D vector map: SVG in metres (north-up), heat on a canvas, pins in the shared HTML overlay.
// API (shared with render3d): setHeat(field|null), setRoute(path|null), select(id), fit(box?, pad?),
// flyTo(x, y, mpp?, ms?), setPadding({top, right, bottom, left, rects}), setLayers({accuracy, hiddenCats}),
// setPlaceStates(states), on('select'|'view', fn), mode ('light'|'dark'), destroy()
import { createOverlay } from '../ui/overlay.js'
import { fieldToCanvas, heatOpacity } from '../core/heat.js'
import { centroid } from '../core/project.js'
import { stageSymbol } from '../core/stage.js'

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

  // Drawing a view. Rewriting the SVG viewBox makes the browser re-rasterize every shape (100+ ms per
  // frame on a mid-range phone while zooming), so during a gesture or a fly-to the two SVG layers are only
  // moved and scaled with a CSS transform (compositor work). The layers are drawn with a quarter screen of
  // margin on every side, so a pan or a zoom-out shows drawn map, not blank edges. The viewBox is written
  // once the view has been still for 140 ms, or as soon as the moved layer would no longer cover the
  // screen or is scaled past 3x. Pins and heat follow the live view every frame, and several input events
  // within one frame are drawn once (requestAnimationFrame).
  const M = 0.25
  // Container size, cached: reading clientWidth in the per-frame draw forces a layout whenever the
  // page has pending DOM changes. Updated by the ResizeObserver below.
  const dim = { W: container.clientWidth || 1, H: container.clientHeight || 1 }
  let marked = false, committed = null, raf = 0, idle = 0, lastCommit = 0, flying = false
  for (const svg of [base, top]) svg.style.willChange = 'transform'
  function draw(commit) {
    raf = 0
    const { W, H } = dim
    const s = committed ? committed.mpp / view.mpp : 1
    const tx = committed ? (W / 2) * (1 - s) + (committed.cx - view.cx) / view.mpp : 0
    const ty = committed ? (H / 2) * (1 - s) + (view.cy - committed.cy) / view.mpp : 0
    // Screen box of the moved layer: it spans [-M, 1 + M] screens before the transform.
    const covers = committed && -M * W * s + tx <= 0 && (1 + M) * W * s + tx >= W && -M * H * s + ty <= 0 && (1 + M) * H * s + ty >= H
    // While flying, re-commit at most every 150 ms (a fast flight across the site may briefly show an
    // undrawn edge, as tiled web maps do, rather than re-rasterizing every frame).
    const now = performance.now(), throttled = flying && now - lastCommit < 150
    if (commit || (!throttled && (!covers || s > 3)) || committed.W !== W || committed.H !== H) {
      lastCommit = now
      const vb = `${view.cx - (W * (0.5 + M)) * view.mpp} ${-view.cy - (H * (0.5 + M)) * view.mpp} ${W * (1 + 2 * M) * view.mpp} ${H * (1 + 2 * M) * view.mpp}`
      for (const svg of [base, top]) {
        svg.setAttribute('viewBox', vb)
        if (!committed || committed.W !== W || committed.H !== H) {
          Object.assign(svg.style, { left: `${-M * W}px`, top: `${-M * H}px`, width: `${W * (1 + 2 * M)}px`, height: `${H * (1 + 2 * M)}px`, transformOrigin: `${M * W}px ${M * H}px` })
        }
        svg.style.transform = ''
      }
      committed = { ...view, W, H }
    } else {
      base.style.transform = top.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${s.toFixed(5)})`
    }
    if (heat) {
      const hp = heatCanvas.heat
      const sx = (hp.x0 - view.cx) / view.mpp + W / 2, sy = (view.cy - hp.yTop) / view.mpp + H / 2
      heatCanvas.style.transform = `translate(${sx.toFixed(2)}px, ${sy.toFixed(2)}px) scale(${(hp.px / view.mpp).toFixed(5)})`
      const op = heatOpacity(view.mpp).toFixed(2)
      if (heatCanvas.style.opacity !== op) heatCanvas.style.opacity = op
    }
    overlay.update(project, view.mpp)
    emit('view', { ...view })
    if (!marked && W > 1) { marked = true; performance.mark('map:first-frame') }
  }
  // Moving: draw on the next frame, commit when still. apply(true): draw and commit now.
  function apply(now = false) {
    clearTimeout(idle)
    if (now) { cancelAnimationFrame(raf); draw(true); return }
    if (!raf) raf = requestAnimationFrame(() => draw(false))
    idle = setTimeout(() => { cancelAnimationFrame(raf); draw(true) }, 140)
  }
  const project = (x, y) => [(x - view.cx) / view.mpp + dim.W / 2, (view.cy - y) / view.mpp + dim.H / 2]
  const unproject = (sx, sy) => [view.cx + (sx - dim.W / 2) * view.mpp, view.cy - (sy - dim.H / 2) * view.mpp]
  const clampMpp = (m) => Math.min(4, Math.max(0.06, m))

  // Frame a box in the part of the screen the page's panels leave free (setPadding edges), pad px inside it.
  const edges = { top: 0, right: 0, bottom: 0, left: 0 }
  function fit(box = ed.focus, pad = 12) {
    const { W, H } = dim
    const fw = Math.max(40, W - edges.left - edges.right - 2 * pad), fh = Math.max(40, H - edges.top - edges.bottom - 2 * pad)
    view.mpp = clampMpp(Math.max((box[2] - box[0]) / fw, (box[3] - box[1]) / fh))
    view.cx = (box[0] + box[2]) / 2 + ((edges.right - edges.left) / 2) * view.mpp
    view.cy = (box[1] + box[3]) / 2 + ((edges.top - edges.bottom) / 2) * view.mpp
    apply(true)
  }

  // Smooth camera move (used by search and the place card).
  let anim = 0
  function flyTo(x, y, mpp = view.mpp, ms = 450) {
    cancelAnimationFrame(anim)
    const a = { ...view }, b = { cx: x, cy: y, mpp: clampMpp(mpp) }, t0 = performance.now()
    const step = (t) => {
      // The frame time can be earlier than t0, and ms may be 0: clamp, or the view goes NaN.
      const u = ms > 0 ? Math.min(1, Math.max(0, (t - t0) / ms)) : 1, e = u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2
      view.cx = a.cx + (b.cx - a.cx) * e; view.cy = a.cy + (b.cy - a.cy) * e
      view.mpp = Math.exp(Math.log(a.mpp) + (Math.log(b.mpp) - Math.log(a.mpp)) * e)
      flying = u < 1
      apply(u >= 1)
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

  const ro = new ResizeObserver(() => { dim.W = container.clientWidth || 1; dim.H = container.clientHeight || 1; apply(true) })
  ro.observe(container)
  requestAnimationFrame(() => fit())
  if (/[?&]shot=1/.test(location.search)) setTimeout(() => fit(), 0)  // headless screenshots: no rAF

  return {
    kind: '2d',
    on(k, f) { handlers[k].push(f) },
    fit, flyTo, project,
    // How much of each screen edge the page's UI covers (px): fit() frames the free area. p.rects: the UI
    // panels' rectangles (container px): pins and labels avoid them.
    setPadding(p = {}) {
      for (const k in edges) if (typeof p[k] === 'number') edges[k] = p[k]
      if (p.rects) overlay.setChrome(p.rects)
    },
    mode: theme.mode,
    get view() { return { ...view } },
    zoomBy(k) { zoomAt(dim.W / 2, dim.H / 2, k) },
    setHeat(field) {
      heat = field
      heatCanvas.hidden = !field
      if (field) { fieldToCanvas(field, heatCanvas, theme.mode === 'dark'); heatCanvas.style.width = heatCanvas.width + 'px'; heatCanvas.style.height = heatCanvas.height + 'px' }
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
      if (b) el('path', { d: d(b.model === 'stage' ? stageSymbol(ed, b).deck : b.poly), class: 'sel-outline' }, selG)
    },
    setPlaceStates(states) { overlay.setStates(states) },
    setLayers({ accuracy, hiddenCats } = {}) {
      if (accuracy !== undefined) accG.style.display = accuracy ? '' : 'none'
      if (hiddenCats) overlay.setHiddenCats(hiddenCats)
    },
    destroy() { ro.disconnect(); cancelAnimationFrame(anim); cancelAnimationFrame(raf); clearTimeout(idle); overlay.destroy(); container.replaceChildren(); container.classList.remove('map2d') },
  }
}

function drawBase(svg, ed, t) {
  const ctx = ed.context
  const dark = t.mode === 'dark'
  const g = (cls) => el('g', { class: cls }, svg)
  const NS_STROKE = { 'vector-effect': 'non-scaling-stroke' }
  // Surroundings (OpenStreetMap): quiet, so the venue carries the colour.
  const L = g('ctx')
  el('rect', { x: -6000, y: -6000, width: 12000, height: 12000, fill: t.land }, L)
  el('path', { d: d(ctx.sea), fill: t.sea }, L)
  el('path', { d: ctx.beach.map((p) => d(p)).join(''), fill: t.beach }, L)
  el('path', { d: ctx.green.map((p) => d(p)).join(''), fill: t.green }, L)
  el('path', { d: ctx.parking.map((p) => d(p.poly)).join(''), fill: t.parking }, L)
  el('path', { d: ctx.camping.map((p) => d(p.poly)).join(''), fill: t.green }, L)
  el('path', { d: ctx.buildings.map((p) => d(p)).join(''), fill: t.town, stroke: t.townEdge, 'stroke-width': 0.75, ...NS_STROKE }, L)
  el('path', { d: ctx.breakwaters.map((p) => d(p)).join(''), fill: t.roadCase }, L)
  const roads = ctx.roads.filter((r) => !r.area)
  const W = { major: 9, minor: 6, track: 3.5, path: 2.2 }
  for (const pass of ['case', 'fill']) {
    for (const cls of ['path', 'track', 'minor', 'major']) {
      const segs = roads.filter((r) => r.cls === cls).map((r) => d(r.line, false)).join('')
      if (!segs) continue
      if (pass === 'case' && (cls === 'path' || cls === 'track')) continue
      el('path', { d: segs, fill: 'none', stroke: pass === 'case' ? t.roadCase : cls === 'path' || cls === 'track' ? t.path : t.road,
        'stroke-width': W[cls] + (pass === 'case' ? 1.4 : 0), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, L)
    }
  }
  const railD = ctx.rail.map((r) => d(r, false)).join('')
  el('path', { d: railD, fill: 'none', stroke: t.rail, 'stroke-width': 2.6 }, L)
  el('path', { d: railD, fill: 'none', stroke: t.land, 'stroke-width': 1.1, 'stroke-dasharray': '4 4' }, L)
  el('path', { d: ctx.platforms.map((p) => d(p)).join(''), fill: t.roadCase }, L)

  // Venue ground (NIBIRU geometry)
  const V = g('venue')
  el('path', { d: d(ctx.venue), fill: t.venue, stroke: t.venueEdge, 'stroke-width': 1.5, ...NS_STROKE }, V)
  for (const type of ['iarbă', 'nisip', 'beton', 'terasă', 'alee', 'piațetă', 'sine']) {
    const polys = ed.ground.filter((s) => s.type === type)
    if (polys.length) el('path', { d: polys.map((s) => d(s.poly)).join(''), fill: t.ground[type] }, V)
  }
  // Festival zones: soft tint, solid hairline. Audience areas get only the tint.
  const Z = g('zones')
  for (const z of ed.zones || []) {
    const c = t.zone[z.kind] || t.accent
    const audience = z.kind === 'audience'
    el('path', { d: d(z.poly), fill: c, 'fill-opacity': audience ? (dark ? 0.07 : 0.08) : (dark ? 0.2 : 0.22),
      stroke: audience ? 'none' : c, 'stroke-opacity': 0.8, 'stroke-width': 1.2, ...NS_STROKE }, Z)
  }
  // Buildings: one neutral roof colour with a soft drop shadow; open floors lighter. Never tinted by
  // what they sell (that is what pins are for), and staff buildings look like any other building.
  const B = g('buildings')
  const shadow = el('path', { fill: t.building.shadow, 'fill-opacity': dark ? 0.55 : 0.14 }, B)
  const sh = [], roofs = [], open = [], tiers = []
  for (const b of ed.buildings) {
    if (b.model === 'stage') continue
    if (b.open) { open.push(d(b.poly)); continue }
    sh.push(d(b.poly.map(([x, y]) => [x + 0.6, y - 0.9])))
    roofs.push(d(b.poly))
    for (const tier of b.tiers || []) tiers.push(d(tier.poly))
  }
  shadow.setAttribute('d', sh.join(''))
  el('path', { d: open.join(''), fill: t.building.open, stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE }, B)
  el('path', { d: roofs.join(''), fill: t.building.roof, stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE }, B)
  if (tiers.length) el('path', { d: tiers.join(''), fill: 'none', stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE }, B)
  // Stages from above, in the same family as the other roofs (no dark slab): the deck in the open-floor
  // tone, the stage house roof in the roof colour, two PA towers in the edge tone, and one accent line
  // along its front, which is what says "stage" (with the pin).
  for (const b of ed.buildings.filter((b) => b.model === 'stage')) {
    const { deck, house } = stageSymbol(ed, b)
    el('path', { d: d(deck.map(([x, y]) => [x + 0.6, y - 0.9])), fill: t.building.shadow, 'fill-opacity': dark ? 0.55 : 0.14 }, B)
    el('path', { d: d(deck), fill: t.building.open, stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE, 'data-id': b.id }, B)
    if (!house) continue
    el('path', { d: d(house.roof), fill: t.building.roof, stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE }, B)
    el('path', { d: house.towers.map((q) => d(q)).join(''), fill: t.building.edge }, B)
    el('path', { d: d(house.frontLine, false), fill: 'none', stroke: t.stage.trim, 'stroke-width': 3.5, 'stroke-linecap': 'round', ...NS_STROKE }, B)
  }
  // Trees, and the planet sculptures as quiet landmarks (one muted tone, not a box of coloured balls).
  const P = g('props')
  const trees = ed.props.filter((p) => p.kind === 'tree' || p.kind === 'tree2')
  el('path', { d: trees.map((p) => circ(p.x, p.y, 1.7)).join(''), fill: t.tree }, P)
  const planets = ed.props.filter((p) => p.kind === 'sphere' || p.kind === 'dome')
  if (planets.length) el('path', { d: planets.map((p) => circ(p.x, p.y, p.kind === 'dome' ? 3.2 : Math.max(1.2, (p.h || 3) * 0.45))).join(''),
    fill: t.planet, stroke: t.building.edge, 'stroke-width': 0.75, ...NS_STROKE }, P)
}
const circ = (x, y, r) => `M${(x - r).toFixed(1)} ${(-y).toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`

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

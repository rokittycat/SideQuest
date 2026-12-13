// Map page: edition + view from the URL (?edition=nibiru|beach-please&view=2d|3d), shared UI around a renderer.
import { loadEdition, EDITIONS } from './core/data.js'
import { THEMES, CATEGORIES, applyTheme, darkChrome, isFanPlace, pinColor, pinInk, fanText, accuracyLine } from './editions/themes.js'
import { iconSvg } from './ui/icons.js'
import { escapeHtml, shortName } from './ui/overlay.js'
import { buildWalkGrid } from './core/walkgrid.js'
import { pathLength } from './core/astar.js'
import { findRoute } from './core/route.js'
import { createField, demoHeat, heatMask, RAMP } from './core/heat.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const state = {
  edition: EDITIONS.includes(params.get('edition')) ? params.get('edition') : 'nibiru',
  // ?nav=1: the navigation demo (3D, heading-up follow, walking a real route). &time=day|night, &to=<place id>.
  view: params.get('nav') === '1' ? (params.get('view') === 'tilt' ? 'tilt' : '3d') : ['2d', 'tilt', '3d'].includes(params.get('view')) ? params.get('view') : '2d',
  heat: params.get('heat') === '1', route: false, accuracy: params.get('acc') === '1',
  hiddenCats: new Set(), selected: null,
}
let ed, theme, map, grid, field, heatTimer, heatT = 0

async function boot() {
  ed = await loadEdition(state.edition)
  theme = THEMES[state.edition]
  applyTheme(theme)
  document.title = `${theme.name} map`
  $('brand-name').textContent = theme.name
  $('brand-sub').textContent = theme.tagline
  for (const b of $('edition-seg').children) b.setAttribute('aria-selected', b.dataset.edition === state.edition)
  for (const b of $('view-seg').children) b.setAttribute('aria-selected', b.dataset.view === state.view)
  $('attrib').innerHTML = 'Venue geometry © NIBIRU · Surroundings © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  grid = null; field = null
  buildChips(); buildLegend()
  await mountRenderer()
  // Deep link: ?place=<id>[&z=<metres per pixel>] opens a stand (used by the fan app and for share links).
  const deep = params.get('place') && ed.placeById.get(params.get('place'))
  if (deep && !isFanPlace(deep)) params.delete('place')   // staff and production places have no public link
  if (deep && isFanPlace(deep) && !booted) {
    const z = Number(params.get('z')) || 0.22
    setTimeout(() => { map.flyTo(deep.x, deep.y, z); select(deep.id) }, 50)
  } else if (params.get('z') && !booted) setTimeout(() => map.flyTo(...centerOf(ed), Number(params.get('z'))), 50)
  booted = true
  warmHeat()
}
// The walk grid and the heat mask take about half a second on a slow phone: build them while the page
// is idle after it opens, so turning on the crowd heat later does not freeze the map.
function warmHeat() {
  const e = ed, idle = window.requestIdleCallback || ((f) => setTimeout(f, 1))
  setTimeout(() => idle(() => { if (e !== ed) return; field ||= createField(walk(), 4); idle(() => { if (e === ed) heatMask(field) }, { timeout: 4000 }) }, { timeout: 4000 }), 2500)
}
let booted = false
const centerOf = (e) => [(e.focus[0] + e.focus[2]) / 2, (e.focus[1] + e.focus[3]) / 2]

async function mountRenderer() {
  const keep = map?.view
  map?.destroy()
  const container = $('map')
  if (state.view !== '2d') {
    // 'tilt': the semi-3D map; '3d': the detailed 3D scene.
    const { createMap3D } = await import('./render3d/map3d.js')
    try {
      map = createMap3D(container, ed, theme, { detail: state.view === '3d' ? 'full' : 'tilt', time: params.get('time') || undefined })
    } catch (e) {
      if (e.code !== 'NO_WEBGL') throw e
      toast('3D needs WebGL, which this browser lacks: showing the 2D map'); state.view = '2d'
      return mountRenderer()
    }
  } else {
    const { createMap2D } = await import('./render2d/map2d.js')
    map = createMap2D(container, ed, theme)
  }
  if (params.get('perf') === '1') Object.assign(window, { __map: map, __ed: ed })   // performance probes
  map.on('select', (p) => select(p?.id || null))
  map.on('view', onView)
  // A night 3D scene gets dark panels, so the scale, attribution and cards stay legible on it.
  applyTheme(map.mode === 'dark' ? darkChrome(theme) : theme)
  map.setLayers({ accuracy: state.accuracy, hiddenCats: state.hiddenCats })
  if (state.heat) startHeat()
  if (state.route) drawRoute()
  if (state.selected) map.select(state.selected)
  syncChrome()
  if (params.get('nav') === '1' && map.setMe) navDemo()
  void keep
}

// The page's own panels, so the map keeps its pins, labels and the mission chip out from under them, and
// fit() frames the site between the top bar and the right-hand rail. Every panel is position: fixed, so
// visibility is read from the layout (getClientRects), not offsetParent (always null for fixed elements).
const shown = (el) => el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
function syncChrome() {
  if (!map?.setPadding) return
  const rects = []
  for (const el of document.querySelectorAll('.bar.top > *, #rail, #compass, #legend, #card, #layers, #nav-follow, #toast')) {
    if (!shown(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width && r.height) rects.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4])
  }
  const top = Math.max(0, ...[...document.querySelectorAll('.bar.top > *')].filter(shown).map((el) => el.getBoundingClientRect().bottom))
  const rail = $('rail').getBoundingClientRect()
  map.setPadding({ rects, top, right: Math.max(0, innerWidth - rail.left) })   // the place card only masks pins; it does not move the scene
}
addEventListener('resize', () => requestAnimationFrame(syncChrome))

// ---------------------------------------------------------------- navigation demo (?nav=1)
// Walks the real walking route from the main entrance to a stage's crowd (or &to=<place id>) at 4x walking
// pace, feeding the map a position and compass heading four times a second, like a phone's GPS would.
let navTimer = 0
function navDemo() {
  clearInterval(navTimer)
  const from = mainGate()
  const to = ed.placeById.get(params.get('to')) || ed.places.find((p) => p.cat === 'stage' && p.crowdX != null) || ed.places.find((p) => p.cat === 'stage')
  const end = to.crowdX != null ? [to.crowdX, to.crowdY] : to.entry || [to.x, to.y]
  const path = findRoute(walk(), ed, from.entry || [from.x, from.y], end)
  if (!path) return
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]))
  const total = cum[cum.length - 1]
  const at = (s) => {
    s = Math.max(0, Math.min(total, s))
    let i = 1; while (i < cum.length - 1 && cum[i] < s) i++
    const k = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1])
    return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * k, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * k]
  }
  map.setRoute(path)
  map.setTarget(end[0], end[1], shortName(to))
  map.setFollow('heading')
  let s = (Number(params.get('navAt')) || 0) * total
  const tick = () => {
    const [x, y] = at(s), [ax, ay] = at(s + 8)        // heading: towards the route 8 m ahead
    const h = (Math.atan2(ax - x, ay - y) * 180) / Math.PI
    map.setMe(x, y, s >= total ? null : h, 5)
  }
  tick()
  if (/[?&]shot=1/.test(location.search)) return
  navTimer = setInterval(() => { s = s >= total ? 0 : s + 1.4 * 4 * 0.25; tick() }, 250)
  map.on('follow', (m) => { $('nav-follow').hidden = m !== 'off' })
  $('nav-follow').onclick = () => map.setFollow('heading')
}

function onView(v) {
  // Scale bar: pick a round length that is 60–120 px long.
  const mpp = v.mpp
  const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]
  const len = nice.find((m) => m / mpp >= 60) || 1000
  $('scale-bar').style.width = `${Math.round(len / mpp)}px`
  $('scale-label').textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`
  $('compass').querySelector('svg').style.transform = `rotate(${-(v.bearing || 0)}deg)`
}

// ---------------------------------------------------------------- selection + card
function select(id) {
  if (id && !isFanPlace(ed.placeById.get(id))) id = null   // a click on a staff building selects nothing
  state.selected = id
  map.select(id)
  const card = $('card')
  if (!id) { card.hidden = true; syncChrome(); if (state.route) drawRoute(); return }
  const p = ed.placeById.get(id)
  const meta = CATEGORIES[p.cat] || CATEGORIES.service
  const { desc } = fanText(p)
  const acc = accuracyLine(p)
  card.style.setProperty('--pin', pinColor(theme, p.cat))
  card.style.setProperty('--pin-ink', pinInk(theme, p.cat))
  card.innerHTML = `
    <div class="head">
      <div class="badge">${iconSvg(meta.icon, 20)}</div>
      <div class="title"><h2>${escapeHtml(shortName(p))}</h2><div class="meta">${escapeHtml(meta.label)}${p.legend ? ` · ${escapeHtml(p.legend.key)} on the official map` : ''}</div></div>
      <button class="close" aria-label="Close"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </div>
    ${desc ? `<p class="desc">${escapeHtml(desc)}</p>` : ''}
    ${acc ? `<p class="acc">${escapeHtml(acc)}</p>` : ''}
    <div class="actions"><button class="btn primary" id="card-route">Walk here</button><button class="btn" id="card-zoom">Show on map</button></div>`
  card.hidden = false
  requestAnimationFrame(syncChrome)
  card.querySelector('.close').onclick = () => select(null)
  $('card-zoom').onclick = () => map.flyTo(p.x, p.y, 0.18)
  $('card-route').onclick = () => { setRoute(true); drawRoute() }
  if (state.route) drawRoute()
}

// ---------------------------------------------------------------- demos
function walk() { return (grid ||= buildWalkGrid(ed, 2)) }
function mainGate() {
  return ed.places.find((p) => p.id === 'bp-gate-west') || ed.places.find((p) => p.id === 'nib-poarta-acces-1') || ed.places.find((p) => p.cat === 'gate')
}
function drawRoute() {
  const from = mainGate()
  const to = (state.selected && ed.placeById.get(state.selected)) || ed.places.find((p) => p.cat === 'stage')
  // Stages: where the audience stands. Stands: in front of the counter (entry). Else the place itself.
  const target = to.crowdX != null ? [to.crowdX, to.crowdY] : to.entry || [to.x, to.y]
  const path = findRoute(walk(), ed, from.entry || [from.x, from.y], target)
  map.setRoute(path)
  if (path) toast(`${shortName(from)} → ${shortName(to)} · ${Math.round(pathLength(path))} m · about ${Math.max(1, Math.round(pathLength(path) / 70))} min walk`)
}
function startHeat() {
  field ||= createField(walk(), 4)
  const tick = () => { heatT += 1; map.setHeat(demoHeat(ed, field, heatT)) }
  tick(); clearInterval(heatTimer); heatTimer = setInterval(tick, 1600)
}
function setHeat(on) {
  state.heat = on; $('lyr-heat').checked = on; $('legend').classList.toggle('heat', on)
  if (on) startHeat(); else { clearInterval(heatTimer); map.setHeat(null) }
}
function setRoute(on) {
  state.route = on; $('lyr-route').checked = on
  if (on) drawRoute(); else map.setRoute(null)
}

// ---------------------------------------------------------------- legend, chips, search
function groupsPresent() {
  const groups = new Map()
  for (const p of ed.places) {
    const m = CATEGORIES[p.cat]; if (!m || !isFanPlace(p)) continue
    if (!groups.has(m.group)) groups.set(m.group, new Set())
    groups.get(m.group).add(p.cat)
  }
  return groups
}
function buildChips() {
  const box = $('cat-chips'); box.replaceChildren()
  for (const [group, cats] of groupsPresent()) {
    const b = document.createElement('button')
    b.className = 'chip'; b.style.setProperty('--pin', pinColor(theme, [...cats][0]))
    b.innerHTML = `<i></i>${group}`
    b.setAttribute('aria-pressed', ![...cats].some((c) => state.hiddenCats.has(c)))
    b.onclick = () => {
      const hide = b.getAttribute('aria-pressed') === 'true'
      for (const c of cats) hide ? state.hiddenCats.add(c) : state.hiddenCats.delete(c)
      b.setAttribute('aria-pressed', !hide)
      map.setLayers({ hiddenCats: state.hiddenCats })
    }
    box.appendChild(b)
  }
}
// Legend: what the pin colours mean, in the groups a fan looks for. Only groups present in the edition.
const LEGEND = [['Stages', 'stage'], ['Entrances', 'gate'], ['First aid', 'medical'], ['Toilets', 'toilet'], ['Food', 'food'], ['Drinks', 'bar'], ['Top-up', 'topup'], ['Shops', 'shop'], ['Fun', 'ride']]
function buildLegend() {
  const present = new Set(ed.places.filter(isFanPlace).map((p) => (CATEGORIES[p.cat] || {}).group))
  const items = LEGEND.filter(([g]) => present.has(g) || (g === 'Top-up' && present.has('Money')))
  const grad = `linear-gradient(90deg, ${RAMP.slice(1).map(([, c]) => `rgba(${c[0]},${c[1]},${c[2]},1)`).join(',')})`
  $('legend').innerHTML = items.map(([n, cat]) => `<div class="li"><span class="sw" style="--pin:${pinColor(theme, cat)};--pin-ink:${pinInk(theme, cat)}">${iconSvg(CATEGORIES[cat].icon, 11)}</span>${n}</div>`).join('') +
    `<div class="heatbar"><b style="background:${grad}"></b><span><em>Free</em><em>Busy</em><em>Packed</em></span></div>`
  $('legend').classList.toggle('heat', state.heat)
}
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
function search(q) {
  const box = $('results')
  q = norm(q.trim())
  if (!q) { box.hidden = true; return }
  const hits = ed.places.filter(isFanPlace).map((p) => {
    const n = norm(p.name), c = norm((CATEGORIES[p.cat] || {}).label || ''), aka = (p.aka || []).map(norm)
    const s = n.startsWith(q) ? 3 : n.includes(q) ? 2 : aka.some((a) => a.includes(q)) ? 1.5 : c.includes(q) ? 1 : 0
    return [s, p]
  }).filter(([s]) => s).sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).slice(0, 12)
  box.innerHTML = hits.length ? hits.map(([, p]) => `<button class="result" data-id="${p.id}" style="--pin:${pinColor(theme, p.cat)}"><span class="dot">${iconSvg((CATEGORIES[p.cat] || CATEGORIES.service).icon, 14)}</span><span><b>${escapeHtml(shortName(p))}</b><small>${escapeHtml((CATEGORIES[p.cat] || {}).label || p.cat)}</small></span></button>`).join('') : '<div class="result"><small>No match</small></div>'
  box.hidden = false
  for (const b of box.querySelectorAll('[data-id]')) b.onclick = () => {
    const p = ed.placeById.get(b.dataset.id)
    box.hidden = true; $('q').value = ''; $('q').blur()
    map.flyTo(p.x, p.y, 0.22); select(p.id)
  }
}

let toastTimer
// Toasts sit at the bottom, above the place card when it is open, never over the search bar.
function toast(msg) {
  const t = $('toast'), card = $('card')
  t.textContent = msg
  t.style.bottom = shown(card) ? `${innerHeight - card.getBoundingClientRect().top + 10}px` : ''
  t.hidden = false; syncChrome()
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; syncChrome() }, 3800)
}

function syncUrl() {
  const u = new URLSearchParams({ edition: state.edition, view: state.view })
  if (state.heat) u.set('heat', '1')
  if (state.accuracy) u.set('acc', '1')
  for (const k of ['shot', 'place', 'z', 'nav', 'time', 'to', 'navAt']) if (params.get(k)) u.set(k, params.get(k))
  history.replaceState(null, '', `?${u}`)
}

// ---------------------------------------------------------------- wiring
$('edition-seg').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.edition === state.edition) return; state.edition = b.dataset.edition; state.selected = null; $('card').hidden = true; syncUrl(); boot() }
$('view-seg').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.view === state.view) return; state.view = b.dataset.view; syncUrl(); for (const x of $('view-seg').children) x.setAttribute('aria-selected', x === b); mountRenderer() }
$('zoom-in').onclick = () => map.zoomBy(0.6)
$('zoom-out').onclick = () => map.zoomBy(1 / 0.6)
$('recenter').onclick = () => map.fit()
$('compass').onclick = () => map.resetBearing?.()
$('layers-btn').onclick = () => { const l = $('layers'); l.hidden = !l.hidden; $('layers-btn').setAttribute('aria-pressed', !l.hidden); syncChrome() }
$('lyr-heat').onchange = (e) => { setHeat(e.target.checked); syncUrl() }
$('lyr-route').onchange = (e) => setRoute(e.target.checked)
$('lyr-acc').onchange = (e) => { state.accuracy = e.target.checked; map.setLayers({ accuracy: state.accuracy }); syncUrl() }
$('lyr-heat').checked = state.heat; $('lyr-acc').checked = state.accuracy
$('q').addEventListener('input', (e) => search(e.target.value))
$('q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.target.value = ''; search('') } if (e.key === 'Enter') $('results').querySelector('[data-id]')?.click() })
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return
  if (e.key === '/') { e.preventDefault(); $('q').focus() }
  if (e.key === 'Escape') select(null)
})

boot().catch((err) => { document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;inset:auto 12px 12px;padding:12px;background:#fff;color:#b00;z-index:99">${escapeHtml(err.stack || err)}</pre>`) })

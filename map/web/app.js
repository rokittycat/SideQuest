// Map page: edition + view from the URL (?edition=nibiru|beach-please&view=2d|3d), shared UI around a renderer.
import { loadEdition, EDITIONS } from './core/data.js'
import { THEMES, CATEGORIES, applyTheme, pinColor } from './editions/themes.js'
import { iconSvg } from './ui/icons.js'
import { escapeHtml, shortName } from './ui/overlay.js'
import { buildWalkGrid } from './core/walkgrid.js'
import { astar, pathLength } from './core/astar.js'
import { createField, demoHeat, RAMP } from './core/heat.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const state = {
  edition: EDITIONS.includes(params.get('edition')) ? params.get('edition') : 'nibiru',
  view: params.get('view') === '3d' ? '3d' : '2d',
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
  if (deep && !booted) {
    const z = Number(params.get('z')) || 0.22
    setTimeout(() => { map.flyTo(deep.x, deep.y, z); select(deep.id) }, 50)
  } else if (params.get('z') && !booted) setTimeout(() => map.flyTo(...centerOf(ed), Number(params.get('z'))), 50)
  booted = true
}
let booted = false
const centerOf = (e) => [(e.focus[0] + e.focus[2]) / 2, (e.focus[1] + e.focus[3]) / 2]

async function mountRenderer() {
  const keep = map?.view
  map?.destroy()
  const container = $('map')
  if (state.view === '3d') {
    const { createMap3D } = await import('./render3d/map3d.js')
    map = createMap3D(container, ed, theme)
  } else {
    const { createMap2D } = await import('./render2d/map2d.js')
    map = createMap2D(container, ed, theme)
  }
  map.on('select', (p) => select(p?.id || null))
  map.on('view', onView)
  map.setLayers({ accuracy: state.accuracy, hiddenCats: state.hiddenCats })
  if (state.heat) startHeat()
  if (state.route) drawRoute()
  if (state.selected) map.select(state.selected)
  void keep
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
  state.selected = id
  map.select(id)
  const card = $('card')
  if (!id) { card.hidden = true; if (state.route) drawRoute(); return }
  const p = ed.placeById.get(id)
  const meta = CATEGORIES[p.cat] || CATEGORIES.service
  const acc = p.src === 'nibiru-geojson' ? ['NIBIRU map geometry', '≈ 3 m', 'acc-good']
    : p.src === 'nibiru-entity' ? ['NIBIRU listing pin', `± ${p.err_m} m`, 'acc-mid']
    : p.src === 'osm' ? ['OpenStreetMap footprint', '≈ 5 m', 'acc-good']
    : p.src === 'nibiru-sketch' ? ['Hand-drawn on the official map', `± ${p.err_m} m`, 'acc-bad']
    : p.src === 'inferred' ? ['Inferred from the 2025 official map', `± ${p.err_m} m`, 'acc-bad']
    : ['Read off the official poster', `± ${p.err_m} m`, 'acc-mid']
  card.style.setProperty('--pin', pinColor(theme, p.cat))
  card.innerHTML = `
    <div class="head">
      <div class="badge">${iconSvg(meta.icon, 20)}</div>
      <div><h2>${escapeHtml(shortName(p))}</h2><div class="meta">${escapeHtml(meta.label)}${p.legend ? ` · map key ${escapeHtml(p.legend.key)}` : ''}${p.inferred ? ' · location inferred' : ''}</div></div>
      <button class="close" aria-label="Close">✕</button>
    </div>
    ${p.aka?.length ? `<p class="meta">Also listed as ${p.aka.map(escapeHtml).join(', ')}</p>` : ''}
    ${p.desc ? `<p>${escapeHtml(p.desc.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())}</p>` : ''}
    ${p.note && p.inferred ? `<p class="meta">${escapeHtml(p.note)}</p>` : ''}
    <dl class="facts">
      <dt>Position</dt><dd>${acc[0]}, <span class="${acc[2]}">${acc[1]}</span></dd>
      <dt>Coordinates</dt><dd>${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}</dd>
    </dl>
    <div class="actions"><button class="btn primary" id="card-route">Walk here</button><button class="btn" id="card-zoom">Zoom to</button></div>`
  card.hidden = false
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
  const path = astar(walk(), from.entry || [from.x, from.y], target)
  map.setRoute(path)
  if (path) toast(`Demo route: ${shortName(from)} → ${shortName(to)} · ${Math.round(pathLength(path))} m · about ${Math.max(1, Math.round(pathLength(path) / 70))} min`)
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
    const m = CATEGORIES[p.cat]; if (!m) continue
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
function buildLegend() {
  const t = theme
  const items = [['Path / plaza', t.ground.alee], ['Lawn', t.ground['iarbă']], ['Venue building', t.building.roof], ['Open floor', t.building.open]]
  if (ed.zones.some((z) => z.kind === 'vip')) items.push(['VIP area', t.zone.vip])
  if (ed.buildings.some((b) => b.model === 'stage' && b.id.startsWith('bp-'))) items.push(['Main Stage', t.stageMesh])
  const grad = `linear-gradient(90deg, ${RAMP.slice(1).map(([, c]) => `rgba(${c[0]},${c[1]},${c[2]},1)`).join(',')})`
  $('legend').innerHTML = items.map(([n, c]) => `<div class="li"><span class="sw" style="background:${c};border:1px solid var(--hairline)"></span>${n}</div>`).join('') +
    `<div class="heatbar"><b style="background:${grad}"></b><span><em>quiet</em><em>busy</em><em>packed (demo)</em></span></div>`
  $('legend').classList.toggle('heat', state.heat)
}
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
function search(q) {
  const box = $('results')
  q = norm(q.trim())
  if (!q) { box.hidden = true; return }
  const hits = ed.places.map((p) => {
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
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3800) }

function syncUrl() {
  const u = new URLSearchParams({ edition: state.edition, view: state.view })
  if (state.heat) u.set('heat', '1')
  if (state.accuracy) u.set('acc', '1')
  for (const k of ['shot', 'place', 'z']) if (params.get(k)) u.set(k, params.get(k))
  history.replaceState(null, '', `?${u}`)
}

// ---------------------------------------------------------------- wiring
$('edition-seg').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.edition === state.edition) return; state.edition = b.dataset.edition; state.selected = null; $('card').hidden = true; syncUrl(); boot() }
$('view-seg').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.view === state.view) return; state.view = b.dataset.view; syncUrl(); for (const x of $('view-seg').children) x.setAttribute('aria-selected', x === b); mountRenderer() }
$('zoom-in').onclick = () => map.zoomBy(0.6)
$('zoom-out').onclick = () => map.zoomBy(1 / 0.6)
$('recenter').onclick = () => map.fit()
$('compass').onclick = () => map.resetBearing?.()
$('layers-btn').onclick = () => { const l = $('layers'); l.hidden = !l.hidden; $('layers-btn').setAttribute('aria-pressed', !l.hidden) }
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

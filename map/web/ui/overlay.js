// HTML pin + label layer shared by the 2D and semi-3D renderers.
// The renderer calls update(project, mpp) whenever the view changes:
//   project(x, y, z=0) -> [sx, sy] in container pixels, or null when behind the camera
//   mpp = metres per screen pixel (a number, or a function of position in tilted 3D)
//
// Level of detail, by category tier (editions/themes.js):
//   tier 1  stages, entrances, first aid: always shown; stages always named, entrances from 2 m/px
//   tier 2  toilets, top-up, info, VIP, camping: once the site fills the screen
//   tier 3  food, bars, shops, fun: once you zoom into an area. At area zoom a named stand shows only
//           with its name (a wall of identical icons tells a fan nothing); at street zoom every icon shows.
//   tier 0  staff only: never shown to fans
// Pins are placed in priority order; a pin or label that would overlap one already placed is dropped.
// Tier-1 dots are placed before any label, so a label never hides an entrance or first aid.
// Generic names ("Bar", "Toilets", "First aid") get no label: the icon already says it.
import { CATEGORIES, pinColor, pinInk, isFanPlace } from '../editions/themes.js'
import { iconSvg } from './icons.js'

const SHOW_AT = { 1: Infinity, 2: 0.95, 3: 0.42 }      // max metres per pixel at which a tier appears
const LABEL_AT = { stage: Infinity, 1: 2, 2: 0.95, 3: 0.42 }   // ... and at which its pins get a label
const STREET = 0.2                                     // m/px: below this every tier-3 icon shows, named or not
const SIZE = { stage: 30, 1: 24, 2: 20, 3: 17 }        // dot diameter, px
const PRIORITY = { stage: 100, gate: 92, medical: 88, vip: 70, camping: 68, toilet: 60, topup: 52, atm: 48, info: 46, police: 40, transport: 38, parking: 36, bar: 30, food: 28, coffee: 26, ride: 25, activity: 24, shop: 20 }
const GENERIC = /^(bar|toilets?|wc|first aid|medical|medical tent|top-?up|atm|check-?in|lockers?|police|police \(mai\)|info|info point|help desk|cup return|tickets|food|drinks|coffee|stand|kiosk|shop)$/i
// No text label for a name that only says what the pin's icon already says: "Bar", "Toilets", or a
// placeholder from the data that is a category plus a number ("BAR 11", "Bar 09", "Food 3", "Top-up 10").
// Stages and entrances keep theirs ("Scena 01", "Entrance 2" are real names). The pin always stays.
export function genericName(name, cat) {
  const n = String(name || '').trim()
  if (cat === 'stage' || cat === 'gate') return false
  return GENERIC.test(n) || GENERIC.test(n.replace(/\s*#?\d+$/, ''))
}

export function createOverlay(container, ed, theme, { onSelect } = {}) {
  const root = document.createElement('div')
  root.className = 'pins'
  container.appendChild(root)
  let hiddenCats = new Set(), selected = null, lastArgs = null
  const measure = document.createElement('canvas').getContext('2d')

  const items = []
  for (const p of ed.places) {
    if (!isFanPlace(p)) continue   // staff-only, and OSM fence gates that are an entrance shown elsewhere
    const meta = CATEGORIES[p.cat] || CATEGORIES.service
    const name = shortName(p)
    const size = p.cat === 'stage' ? SIZE.stage : SIZE[meta.tier]
    const el = document.createElement('button')
    el.type = 'button'
    el.className = `pin cat-${p.cat} tier-${meta.tier}${meta.always ? ' pin-major' : ''}`
    el.style.setProperty('--pin', pinColor(theme, p.cat))
    el.style.setProperty('--pin-ink', pinInk(theme, p.cat))
    el.style.setProperty('--size', size + 'px')
    el.dataset.id = p.id
    el.innerHTML = `<span class="pin-dot">${iconSvg(meta.icon, Math.round(size * 0.56))}</span><span class="pin-label">${escapeHtml(name)}</span>`
    el.setAttribute('aria-label', `${name}, ${meta.label}`)
    el.addEventListener('click', (e) => { e.stopPropagation(); onSelect?.(p) })
    root.appendChild(el)
    const stage = p.cat === 'stage'
    measure.font = `${stage ? 700 : 600} ${stage ? 13 : 12}px ${theme.font}`
    items.push({
      p, el, size, tier: meta.tier,
      prio: (PRIORITY[p.cat] ?? 15) + (p.legend ? 1 : 0),
      generic: genericName(name, p.cat),
      labelW: Math.min(244, Math.ceil(measure.measureText(name).width) + 8),   // the CSS caps a label at 240 px
      labelAt: stage ? LABEL_AT.stage : LABEL_AT[meta.tier],
      lift: stage ? 6 : 0,
    })
  }
  items.sort((a, b) => b.prio - a.prio)

  const hide = (it) => { if (it.shown !== false) { it.el.hidden = true; it.shown = false } }
  let W = 0, H = 0, tierCap = 3, chrome = []
  const ro = new ResizeObserver(() => { W = container.clientWidth; H = container.clientHeight })
  ro.observe(container)
  function update(project, mpp) {
    lastArgs = [project, mpp]
    if (!W) { W = container.clientWidth; H = container.clientHeight }
    // The page's own panels count as taken, so pins and labels never sit under them.
    const taken = chrome.slice()
    const hitIn = (r, list) => { for (const t of list) if (r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]) return true; return false }
    const hit = (r) => hitIn(r, taken)
    // The selected pin goes first so nothing hides it.
    const order = selected ? [...items.filter((i) => i.p.id === selected), ...items.filter((i) => i.p.id !== selected)] : items
    // Pass 1: the dots of the selected pin and of tier 1 (stages, entrances, first aid), so no label can
    // push one of them off the map. Pass 2: their labels, then every other pin with its label.
    const place = (it) => {
      const m = typeof mpp === 'function' ? mpp(it.p.x, it.p.y) : mpp
      const isSel = selected === it.p.id
      const show = isSel || (it.tier <= tierCap && !hiddenCats.has(it.p.cat) && m < SHOW_AT[it.tier])
      const s = show ? project(it.p.x, it.p.y, it.lift) : null
      if (!s || s[0] < -60 || s[1] < -60 || s[0] > W + 60 || s[1] > H + 60) return null
      const r = it.size / 2 + 2
      // Two stages closer than a pin (the Arena and Scena 02 at site zoom): the later one steps aside,
      // along the line between them, so both stay visible and named.
      if (it.p.cat === 'stage') for (const o of stagesAt) {
        const dx = s[0] - o[0], dy = s[1] - o[1], d = Math.hypot(dx, dy), need = r + o[2]
        if (d < need) { const k = d > 0.5 ? (need - d) / d : 0; s[0] += d > 0.5 ? dx * k : 0; s[1] += d > 0.5 ? dy * k : need }
      }
      const box = [s[0] - r, s[1] - r, s[0] + r, s[1] + r]
      // Tier-1 pins may overlap each other by up to about a third of a dot (an entrance beside a stage),
      // and a stage gives way only to the page's panels: every stage is always on the map.
      const k = it.tier === 1 ? r * 0.35 : 0, kb = k ? [box[0] + k, box[1] + k, box[2] - k, box[3] - k] : box
      if (!isSel && (it.p.cat === 'stage' ? hitIn(kb, chrome) : hit(kb))) return null
      return { s, r, m, isSel, box }
    }
    const firm = new Map(), stagesAt = []
    for (const it of order) {
      if (it.tier !== 1 && selected !== it.p.id) continue
      const at = place(it)
      if (at) { taken.push(at.box); firm.set(it, at); if (it.p.cat === 'stage') stagesAt.push([at.s[0], at.s[1], at.r]) } else hide(it)
    }
    for (const it of order) {
      const { el } = it
      let at = firm.get(it)
      if (!at) { if (it.tier === 1 || selected === it.p.id) continue; at = place(it); if (!at) { hide(it); continue } }
      const { s, r, m, isSel, box } = at
      // The label goes right of its pin, or left of it when the right side runs off the screen or into
      // something already placed; with neither side free it is dropped (the selected pin always keeps it).
      let labelled = false, side = '', lb = null
      if (isSel || (!it.generic && m < it.labelAt)) {
        const cands = [['', [s[0] + r, s[1] - 9, s[0] + r + it.labelW, s[1] + 9]], ['left', [s[0] - r - it.labelW, s[1] - 9, s[0] - r, s[1] + 9]]]
        // A stage's name may also go under or over its pin: stages are always named.
        if (it.p.cat === 'stage') {
          const x0 = s[0] - it.labelW / 2
          cands.push(['below', [x0, s[1] + r, x0 + it.labelW, s[1] + r + 18]], ['above', [x0, s[1] - r - 18, x0 + it.labelW, s[1] - r]])
        }
        const fits = ([, b]) => b[0] >= 4 && b[2] <= W - 4 && !hit(b)
        const c = cands.find(fits) || (isSel ? (cands[0][1][2] > W - 4 && cands[1][1][0] >= 4 ? cands[1] : cands[0]) : null)
        if (c) { side = c[0]; lb = c[1]; labelled = true }
      }
      // Area zoom: a named stand without room for its name is left out rather than shown as a bare icon.
      if (!firm.has(it) && it.tier === 3 && !it.generic && !labelled && m >= STREET) { hide(it); continue }
      if (!firm.has(it)) taken.push(box)
      if (lb) taken.push(lb)
      if (it.side !== side) { if (it.side) el.classList.remove('label-' + it.side); if (side) el.classList.add('label-' + side); it.side = side }
      // Write only what changed: this runs every frame while the 3D camera follows the visitor.
      if (it.shown !== true) { el.hidden = false; it.shown = true }
      if (it.labelled !== labelled) { el.classList.toggle('labelled', labelled); it.labelled = labelled }
      if (it.sel !== isSel) { el.classList.toggle('selected', isSel); it.sel = isSel }
      const tf = `translate(${s[0].toFixed(1)}px, ${s[1].toFixed(1)}px)`
      if (it.tf !== tf) { el.style.transform = tf; it.tf = tf }
    }
  }

  return {
    update,
    setHiddenCats(set) { hiddenCats = new Set(set); if (lastArgs) update(...lastArgs) },
    select(id) { selected = id; if (lastArgs) update(...lastArgs) },
    // Show pins up to this tier only (the 3D map uses 2 while navigating: stages, entrances, aid, toilets, top-up).
    setTierCap(n) { tierCap = n; if (lastArgs) update(...lastArgs) },
    // rects: [[x0, y0, x1, y1], ...] in container px, covered by the page's UI.
    setChrome(rects = []) { chrome = rects.map((r) => r.slice()); if (lastArgs) update(...lastArgs) },
    // states: { [placeId]: 'free' | 'busy' | 'packed' | 'unknown' }; places not listed lose their state.
    setStates(states = {}) {
      for (const it of items) {
        const v = states[it.p.id]
        if (v) it.el.dataset.status = v
        else delete it.el.dataset.status
      }
    },
    destroy() { ro.disconnect(); root.remove() },
  }
}

export function shortName(p) {
  return p.name
    .replace(/\s*·\s*Fast Lane$/, '')
    .replace(/^Main entrance \(West, by the railway\)$/, 'Main entrance')
    .replace(/^South-East entrance.*$/, 'South-East entrance')
    .replace(/^General Access · /, 'Entrance · ')
    .replace(/^Nibiru /, 'NIBIRU ')
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

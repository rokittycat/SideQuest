// HTML pin + label layer shared by the 2D and semi-3D renderers.
// The renderer calls update(project, mpp) whenever the view changes:
//   project(x, y, z=0) -> [sx, sy] in container pixels, or null when behind the camera
//   mpp = metres per screen pixel (a number, or a function of position in tilted 3D)
//
// Level of detail, by category tier (editions/themes.js):
//   tier 1  stages, entrances, first aid: always shown
//   tier 2  toilets, top-up, info, VIP, camping: once the site fills the screen
//   tier 3  food, bars, shops, fun: once you zoom into an area
//   tier 0  staff only: never shown to fans
// Pins are placed in priority order; a pin or label that would overlap one already placed is dropped.
// Generic names ("Bar", "Toilets", "First aid") get no label: the icon already says it.
import { CATEGORIES, pinColor, pinInk } from '../editions/themes.js'
import { iconSvg } from './icons.js'

const SHOW_AT = { 1: Infinity, 2: 0.95, 3: 0.42 }      // max metres per pixel at which a tier appears
const LABEL_AT = { 1: 1.3, 2: 0.32, 3: 0.2 }           // ... and at which its pins get a label
const SIZE = { stage: 30, 1: 24, 2: 20, 3: 17 }        // dot diameter, px
const PRIORITY = { stage: 100, gate: 92, medical: 88, vip: 70, camping: 68, toilet: 60, topup: 52, atm: 48, info: 46, police: 40, transport: 38, parking: 36, bar: 30, food: 28, coffee: 26, ride: 25, activity: 24, shop: 20 }
const GENERIC = /^(bar|toilets?|wc|first aid|medical|medical tent|top-?up|atm|check-?in|lockers?|police|police \(mai\)|info|info point|help desk|cup return|tickets)$/i

export function createOverlay(container, ed, theme, { onSelect } = {}) {
  const root = document.createElement('div')
  root.className = 'pins'
  container.appendChild(root)
  let hiddenCats = new Set(), selected = null, lastArgs = null
  const measure = document.createElement('canvas').getContext('2d')

  const items = []
  for (const p of ed.places) {
    const meta = CATEGORIES[p.cat] || CATEGORIES.service
    if (!meta.tier || p.same_as) continue   // staff-only, and OSM fence gates that are an entrance shown elsewhere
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
      generic: GENERIC.test(name.trim()),
      labelW: Math.ceil(measure.measureText(name).width) + 8,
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
    const hit = (r) => { for (const t of taken) if (r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]) return true; return false }
    // The selected pin goes first so nothing hides it.
    const order = selected ? [...items.filter((i) => i.p.id === selected), ...items.filter((i) => i.p.id !== selected)] : items
    for (const it of order) {
      const { p, el } = it
      const isSel = selected === p.id
      const m = typeof mpp === 'function' ? mpp(p.x, p.y) : mpp
      let show = isSel || (it.tier <= tierCap && !hiddenCats.has(p.cat) && m < SHOW_AT[it.tier])
      const s = show ? project(p.x, p.y, it.lift) : null
      if (!s || s[0] < -60 || s[1] < -60 || s[0] > W + 60 || s[1] > H + 60) { hide(it); continue }
      const r = it.size / 2 + 2
      const box = [s[0] - r, s[1] - r, s[0] + r, s[1] + r]
      if (!isSel && hit(box)) { hide(it); continue }
      taken.push(box)
      // The label goes right of its pin, or left of it when the right side runs off the screen or into
      // something already placed; with neither side free it is dropped (the selected pin always keeps it).
      let labelled = false, left = false
      if (isSel || (!it.generic && m < LABEL_AT[it.tier])) {
        const rbox = [s[0] + r, s[1] - 9, s[0] + r + it.labelW, s[1] + 9]
        const lbox = [s[0] - r - it.labelW, s[1] - 9, s[0] - r, s[1] + 9]
        const fitsR = rbox[2] <= W - 4 && !hit(rbox), fitsL = lbox[0] >= 4 && !hit(lbox)
        if (fitsR || fitsL) { left = !fitsR; taken.push(left ? lbox : rbox); labelled = true }
        else if (isSel) { left = rbox[2] > W - 4 && lbox[0] >= 4; taken.push(left ? lbox : rbox); labelled = true }
      }
      if (it.left !== left) { el.classList.toggle('label-left', left); it.left = left }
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

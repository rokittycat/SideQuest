// HTML pin + label layer shared by the 2D and semi-3D renderers.
// The renderer calls update(project, mpp) whenever the view changes:
//   project(x, y, z=0) -> [sx, sy] in container pixels, or null when behind the camera
//   mpp = metres per screen pixel at the view centre (drives level of detail)
import { CATEGORIES, pinColor } from '../editions/themes.js'
import { iconSvg } from './icons.js'

const PRIORITY = { staff: 5, stage: 100, gate: 90, medical: 85, vip: 80, camping: 75, toilet: 60, bar: 55, topup: 40, police: 35, atm: 30, info: 30, food: 20, coffee: 18, ride: 22, activity: 21, shop: 10 }
const FACILITY = new Set(['bar', 'toilet', 'topup', 'atm', 'police', 'info', 'checkin', 'locker', 'tickets', 'cupreturn', 'service', 'transport', 'parking'])

export function createOverlay(container, ed, theme, { onSelect } = {}) {
  const root = document.createElement('div')
  root.className = 'pins'
  container.appendChild(root)
  let hiddenCats = new Set(), selected = null, lastArgs = null

  const items = ed.places.map((p) => {
    const meta = CATEGORIES[p.cat] || CATEGORIES.service
    const el = document.createElement('button')
    el.type = 'button'
    el.className = `pin cat-${p.cat}${meta.always ? ' pin-major' : ''}`
    el.style.setProperty('--pin', pinColor(theme, p.cat))
    el.dataset.id = p.id
    el.innerHTML = `<span class="pin-dot">${iconSvg(meta.icon, meta.always ? 16 : 13)}</span><span class="pin-label">${escapeHtml(shortName(p))}</span>`
    el.setAttribute('aria-label', `${p.name}, ${meta.label}`)
    el.addEventListener('click', (e) => { e.stopPropagation(); onSelect?.(p) })
    root.appendChild(el)
    return { p, el, prio: (PRIORITY[p.cat] ?? 15) + (p.legend ? 2 : 0), major: !!meta.always, facility: FACILITY.has(p.cat) }
  })
  items.sort((a, b) => b.prio - a.prio)

  function update(project, mpp) {
    lastArgs = [project, mpp]
    const W = container.clientWidth, H = container.clientHeight
    const taken = []
    const hit = (r) => taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])
    for (const it of items) {
      const { p, el } = it
      // mpp may be a number (2D) or a function of position (tilted 3D: near pins are bigger than far ones).
      const m = typeof mpp === 'function' ? mpp(p.x, p.y) : mpp
      let show = !hiddenCats.has(p.cat)
      if (show && !it.major) show = it.facility ? m < 1.6 : m < 0.75
      const s = show ? project(p.x, p.y, it.p.cat === 'stage' ? 6 : 0) : null
      if (!s || s[0] < -40 || s[1] < -40 || s[0] > W + 40 || s[1] > H + 40) { el.hidden = true; continue }
      const isSel = selected === p.id
      const r = isSel ? 0 : it.major ? 14 : 10
      const box = [s[0] - r, s[1] - r, s[0] + r, s[1] + r]
      if (!isSel && hit(box)) { el.hidden = true; continue }
      const wantLabel = isSel || it.major || m < (it.facility && it.p.cat !== 'bar' ? 0.25 : 0.32)
      let labelled = false
      if (wantLabel) {
        const w = Math.min(160, 7 * shortName(p).length + 10)
        const lbox = [s[0] + r, s[1] - 9, s[0] + r + w, s[1] + 9]
        if (isSel || !hit(lbox)) { taken.push(lbox); labelled = true }
      }
      taken.push(box)
      el.hidden = false
      el.classList.toggle('labelled', labelled)
      el.classList.toggle('selected', isSel)
      el.style.transform = `translate(${s[0].toFixed(1)}px, ${s[1].toFixed(1)}px)`
    }
  }

  return {
    update,
    setHiddenCats(set) { hiddenCats = new Set(set); if (lastArgs) update(...lastArgs) },
    select(id) { selected = id; if (lastArgs) update(...lastArgs) },
    // states: { [placeId]: 'free' | 'busy' | 'packed' | 'unknown' }; places not listed lose their state.
    setStates(states = {}) {
      for (const it of items) {
        const v = states[it.p.id]
        if (v) it.el.dataset.status = v
        else delete it.el.dataset.status
      }
    },
    destroy() { root.remove() },
  }
}

export function shortName(p) {
  return p.name.replace(/\s*·\s*Fast Lane$/, '').replace(/^Main entrance \(West, by the railway\)$/, 'Main entrance').replace(/^South-East entrance.*$/, 'South-East entrance')
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

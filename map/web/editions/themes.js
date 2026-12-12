// Visual themes, one per edition.
//   NIBIRU: a day map after the official 2026 poster (fresh lawn, cream promenade, white pavilions, one pink).
//   Beach, Please!: a night map in the festival's black and lime, lifted to blue-ink so the site stays legible.
// Rule for both: the accent marks stages and the selection only. Buildings are neutral, never tinted by
// what they sell: colour on the map is the pins' job. The heat ramp (core/heat.js) avoids both accents.

export const THEMES = {
  nibiru: {
    id: 'nibiru',
    name: 'NIBIRU',
    tagline: 'Promenada · Costinești',
    mode: 'light',
    font: '"Space Grotesk", "Inter", system-ui, sans-serif',
    accent: '#ff2fa8',
    accentInk: '#ffffff',
    ink: '#1c1824',
    inkSoft: '#6c6677',
    panel: 'rgba(255,255,255,0.86)',
    panelSolid: '#ffffff',
    hairline: 'rgba(28,24,36,0.09)',
    halo: 'rgba(255,255,255,0.92)',
    // surroundings
    land: '#f1efe8',
    town: '#e4e0d6',
    townEdge: '#d7d2c6',
    sea: '#9dd4ea',
    beach: '#f4e7c5',
    green: '#d3eac2',
    road: '#ffffff',
    roadCase: '#dcd7cb',
    path: '#ebe6da',
    rail: '#a29d93',
    parking: '#e6e3dc',
    // venue
    venue: '#cdebb6',
    venueEdge: '#9fcf86',
    ground: { 'iarbă': '#b4e39a', alee: '#faf4e6', 'piațetă': '#f6ecd6', 'terasă': '#f1e5cc', beton: '#ece7dd', nisip: '#f5e6bd', sine: '#d3cec4' },
    building: { roof: '#ffffff', wall: '#e8e2ec', edge: '#ddd3e3', open: '#f6f1f8', shadow: '#7a6c86' },
    tree: '#8fcf78', treeDark: '#6fb35c', trunk: '#9b7d5c',
    planet: '#e9e3ef',
    stage: { deck: '#5a5166', structure: '#3a3245', canopy: '#ffffff', roof: '#3a3245', trim: '#ff2fa8' },
    zone: { vip: '#c9a227', audience: '#ff2fa8', 'golden-circle': '#e0a100' },
    sun: { color: '#fff4e6', intensity: 2.1, sky: '#ffffff', ground: '#d9d4c8', hemi: 1.55 },
    kiosk: { body: '#fbf8fd', wall: '#e6deee', roof: '#ffffff', roofEdge: '#d9cfe2', stripe: '#ffffff' },
    ride: { frame: '#ffffff', cabins: ['#ff2fa8', '#2b95e8', '#f06a1d', '#8a4dff', '#13976b'], lights: '#ffd6f0', court: '#d0673a', padel: '#2f6fd6', rink: '#d9e8f5' },
    fence: { panel: '#6f6880', opacity: 0.32, post: '#5a536a', wall: '#ddd6e3', wallTop: '#f4f0f7', gate: '#2a2433' },
    // The detailed 3D view: a night scene in NIBIRU's own violet (as on nibiru.net/harta).
    night: {
      mode: 'dark', accent: '#ff2fa8',
      sky: '#100e24', land: '#16142d', town: '#221f45', townEdge: '#2f2b5b', sea: '#13103a', beach: '#2d2948', green: '#162520',
      road: '#2c2954', roadCase: '#1f1c40', path: '#36326b', rail: '#47436f', parking: '#1d1a41',
      venue: '#17261f', venueEdge: '#284034',
      ground: { 'iarbă': '#1b3427', alee: '#4c4977', 'piațetă': '#55527f', 'terasă': '#47446f', beton: '#42406a', nisip: '#5c5571', sine: '#35325b' },
      building: { roof: '#bdb9dc', wall: '#706c9e', edge: '#e2deff', open: '#302d5e', shadow: '#000000' },
      tree: '#24704a', treeDark: '#185436', trunk: '#4a3a3a', planet: '#c4bfe8',
      stage: { deck: '#2a2552', structure: '#17132f', canopy: '#ece9ff', roof: '#17132f', trim: '#ff2fa8' },
      zone: { vip: '#e0b030', audience: '#ff2fa8', 'golden-circle': '#ffb020' },
      kiosk: { body: '#efeaff', wall: '#a7a1d8', roof: '#ffffff', roofEdge: '#cfc9f0', stripe: '#ffffff' },
      ride: { frame: '#f4f2ff', cabins: ['#ff2fa8', '#3cc8ff', '#ff9a3c', '#a06bff', '#2fd49a'], lights: '#ffd6f0', court: '#c0633a', padel: '#2f6fd6', rink: '#c9dcf2' },
      fence: { panel: '#b9b3e6', opacity: 0.28, post: '#d6d1f5', wall: '#6f6aa8', wallTop: '#9a95cf', gate: '#17132f' },
      sun: { color: '#ebe6ff', intensity: 1.05, sky: '#aca5dc', ground: '#16142d', hemi: 1.45 },
    },
  },
  'beach-please': {
    id: 'beach-please',
    name: 'BEACH, PLEASE!',
    tagline: '8–12 July 2026 · Costinești',
    mode: 'dark',
    font: '"Inter", system-ui, sans-serif',
    display: '"Anton", "Inter", system-ui, sans-serif',
    accent: '#c6ff00',
    accentInk: '#0b0d0b',
    ink: '#eef1f6',
    inkSoft: '#97a0b3',
    panel: 'rgba(20,24,33,0.86)',
    panelSolid: '#161a24',
    hairline: 'rgba(238,241,246,0.10)',
    halo: 'rgba(14,17,25,0.9)',
    // surroundings
    land: '#121620',
    town: '#1b2030',
    townEdge: '#232a3c',
    sea: '#0c2433',
    beach: '#2b2a26',
    green: '#152119',
    road: '#262d3d',
    roadCase: '#1a1f2c',
    path: '#20263a',
    rail: '#3a4152',
    parking: '#181d2a',
    // venue
    venue: '#18241f',
    venueEdge: '#2c4034',
    ground: { 'iarbă': '#1b2d22', alee: '#2a3142', 'piațetă': '#2f3648', 'terasă': '#2c3242', beton: '#262c3b', nisip: '#35322a', sine: '#353b4b' },
    building: { roof: '#3a4256', wall: '#272d3c', edge: '#4a5368', open: '#222838', shadow: '#000000' },
    tree: '#26402f', treeDark: '#1d3325', trunk: '#3a3128',
    planet: '#3d4559',
    stage: { deck: '#2c3243', structure: '#1d2230', canopy: '#d8dde8', roof: '#232938', trim: '#c6ff00' },
    zone: { vip: '#e6b422', audience: '#c6ff00', 'golden-circle': '#ffb020' },
    sun: { color: '#c9d6ff', intensity: 1.3, sky: '#9aaad0', ground: '#1a1f2c', hemi: 2.0 },
    kiosk: { body: '#4a5268', wall: '#30374a', roof: '#5a637a', roofEdge: '#3a4256', stripe: '#e8ecf4' },
    ride: { frame: '#e8ecf4', cabins: ['#c6ff00', '#2b95e8', '#f06a1d', '#8a4dff', '#13976b'], lights: '#f4ffcc', court: '#9a4f2e', padel: '#2a5fbf', rink: '#556a85' },
    fence: { panel: '#8a93a8', opacity: 0.28, post: '#9aa3b8', wall: '#2e3446', wallTop: '#3e465b', gate: '#0d0f14' },
    // Daylight for the 3D map (createMap3D opts.time 'day'): the beach in the sun, ink-black and lime kept for accents.
    day: {
      mode: 'light', accent: '#c6ff00',
      land: '#eeeee8', town: '#e2e1da', townEdge: '#d2d1c8', sea: '#8fd0e8', beach: '#f3e4bd', green: '#d0e6bf',
      road: '#ffffff', roadCase: '#d8d6cc', path: '#e9e6dc', rail: '#9f9c94', parking: '#e4e3dd',
      venue: '#c8e5b0', venueEdge: '#98c882',
      ground: { 'iarbă': '#acdc92', alee: '#f7f3ea', 'piațetă': '#f2ecdf', 'terasă': '#ede4d1', beton: '#e9e6df', nisip: '#f3e3b8', sine: '#d0ccc2' },
      building: { roof: '#ffffff', wall: '#e2e4ea', edge: '#d4d7df', open: '#f4f5f7', shadow: '#6d7280' },
      tree: '#86c86f', treeDark: '#66ad55', trunk: '#987a5a', planet: '#e6e8ee',
      stage: { deck: '#4a505e', structure: '#2a2e38', canopy: '#ffffff', roof: '#2a2e38', trim: '#86b800' },
      zone: { vip: '#c9a227', audience: '#86b800', 'golden-circle': '#e0a100' },
      sun: { color: '#fff4e6', intensity: 2.1, sky: '#ffffff', ground: '#d6d3c8', hemi: 1.55 },
      kiosk: { body: '#fbfbfc', wall: '#e2e4ea', roof: '#ffffff', roofEdge: '#d4d7df', stripe: '#ffffff' },
      ride: { frame: '#ffffff', cabins: ['#9ccc00', '#2b95e8', '#f06a1d', '#8a4dff', '#13976b'], lights: '#f4ffcc', court: '#d0673a', padel: '#2f6fd6', rink: '#d9e8f5' },
      fence: { panel: '#6c7282', opacity: 0.32, post: '#585e6c', wall: '#dcdfe6', wallTop: '#f2f3f6', gate: '#22252d' },
    },
  },
}

// Category metadata shared by both renderers and the fan app: label, filter group, icon key.
//   tier: when the pin appears. 1 always (stages, entrances, first aid), 2 when the site fills the
//   screen (toilets, top-up, info), 3 when zoomed into an area (food, bars, shops, fun), 0 never.
//   always: kept for the fan app (major pin). generic: names like "Bar" or "Toilets" get no label.
export const CATEGORIES = {
  stage: { label: 'Stage', group: 'Stages', icon: 'stage', always: true, tier: 1 },
  gate: { label: 'Entrance', group: 'Entrances', icon: 'gate', always: true, tier: 1 },
  medical: { label: 'First aid', group: 'First aid', icon: 'medical', always: true, tier: 1 },
  vip: { label: 'VIP', group: 'Entrances', icon: 'vip', always: true, tier: 2 },
  camping: { label: 'Camping', group: 'Entrances', icon: 'camping', always: true, tier: 2 },
  toilet: { label: 'Toilets', group: 'Toilets', icon: 'toilet', tier: 2 },
  topup: { label: 'Top-up', group: 'Money', icon: 'topup', tier: 2 },
  atm: { label: 'ATM', group: 'Money', icon: 'atm', tier: 2 },
  info: { label: 'Info point', group: 'Services', icon: 'info', tier: 2 },
  police: { label: 'Police', group: 'Services', icon: 'police', tier: 2 },
  transport: { label: 'Transport', group: 'Entrances', icon: 'bus', tier: 2 },
  parking: { label: 'Parking', group: 'Entrances', icon: 'parking', tier: 2 },
  bar: { label: 'Bar', group: 'Drinks', icon: 'bar', tier: 3 },
  food: { label: 'Food', group: 'Food', icon: 'food', tier: 3 },
  coffee: { label: 'Coffee', group: 'Food', icon: 'coffee', tier: 3 },
  ride: { label: 'Ride', group: 'Fun', icon: 'ride', tier: 3 },
  activity: { label: 'Activity', group: 'Fun', icon: 'activity', tier: 3 },
  shop: { label: 'Shop', group: 'Shops', icon: 'shop', tier: 3 },
  checkin: { label: 'Check-in', group: 'Services', icon: 'checkin', tier: 3 },
  locker: { label: 'Lockers', group: 'Services', icon: 'locker', tier: 3 },
  tickets: { label: 'Tickets', group: 'Services', icon: 'tickets', tier: 3 },
  cupreturn: { label: 'Cup return', group: 'Services', icon: 'cup', tier: 3 },
  service: { label: 'Service', group: 'Services', icon: 'info', tier: 3 },
  staff: { label: 'Staff only', group: 'Staff', icon: 'staff', tier: 0 },
}

// Pin colours: a few families a fan can learn at a glance. 'accent' = the edition's accent.
export const PIN_COLORS = {
  stage: 'accent',
  gate: 'ink', vip: '#b8890f', camping: '#3c8a4a', transport: '#4b5a78', parking: '#4b5a78',
  medical: '#e5263f',
  toilet: '#2f6fe0',
  topup: '#13976b', atm: '#13976b',
  food: '#f06a1d', coffee: '#f06a1d',
  bar: '#8a4dff',
  shop: '#0f9aa8',
  ride: '#2b95e8', activity: '#2b95e8',
  info: '#5e6678', police: '#5e6678', checkin: '#5e6678', locker: '#5e6678', tickets: '#5e6678', cupreturn: '#5e6678', service: '#5e6678',
  staff: '#8a8494',
}

export function applyTheme(theme, el = document.documentElement) {
  const s = el.style
  s.setProperty('--accent', theme.accent)
  s.setProperty('--accent-ink', theme.accentInk)
  s.setProperty('--ink', theme.ink)
  s.setProperty('--ink-soft', theme.inkSoft)
  s.setProperty('--panel', theme.panel)
  s.setProperty('--panel-solid', theme.panelSolid)
  s.setProperty('--hairline', theme.hairline)
  s.setProperty('--halo', theme.halo || theme.panelSolid)
  s.setProperty('--land', theme.land)
  s.setProperty('--font', theme.font)
  s.setProperty('--display', theme.display || theme.font)
  el.dataset.mode = theme.mode
  el.dataset.edition = theme.id
}

export const pinColor = (theme, cat) => {
  const c = PIN_COLORS[cat] || '#5e6678'
  return c === 'accent' ? theme.accent : c === 'ink' ? (theme.mode === 'dark' ? '#eef1f6' : theme.ink) : c
}
// The glyph colour on a pin: dark on light pins (the lime accent, the white BP entrance), white otherwise.
export const pinInk = (theme, cat) => {
  const c = PIN_COLORS[cat]
  return (c === 'accent' && theme.accentInk) || (c === 'ink' && theme.mode === 'dark' ? '#121620' : '#ffffff')
}

// What a fan sees about a place: the description as plain text (build.py strips CMS notes; p.note is never shown). Shared by the map page and the fan app.
export function fanText(p) {
  const desc = (p.desc || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ').trim()
  return { desc }
}
// Accuracy in one short line, or null when the position is as good as the venue's own model.
export function accuracyLine(p) {
  if (!p.err_m || p.err_m < 6) return null
  const how = p.src === 'inferred' || p.inferred ? 'Approximate location' : 'Location'
  return `${how}, within about ${Math.round(p.err_m / 5) * 5 || 5} m`
}

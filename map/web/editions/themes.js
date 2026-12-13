// Visual themes, one per edition.
//   NIBIRU: a day map after the official 2026 poster (fresh lawn, cream promenade, white pavilions, one pink).
//   Beach, Please!: a day map after the festival's light-green site poster, lime for accents; its
//   black-and-lime night is an option of the 3D view (?time=night).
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
    // Night for the 3D view: calm dark slate with warm lit accents (stand counters, ride lights), a
    // trace of NIBIRU's violet in the shadows, and the pink kept for stages and the route.
    night: {
      mode: 'dark', accent: '#ff2fa8',
      sky: '#0e1016', land: '#121419', town: '#1c1f27', townEdge: '#262a33', sea: '#0d1622', beach: '#2a2925', green: '#141b17',
      road: '#23262e', roadCase: '#191b21', path: '#2a2d36', rail: '#3a3d47', parking: '#191b22',
      venue: '#151a17', venueEdge: '#253029',
      ground: { 'iarbă': '#18211b', alee: '#3b3e4a', 'piațetă': '#424553', 'terasă': '#393b46', beton: '#33363f', nisip: '#423e35', sine: '#2e3038' },
      building: { roof: '#5b5e6b', wall: '#3a3d48', edge: '#8a8ea0', open: '#262832', shadow: '#000000' },
      tree: '#1f3a2b', treeDark: '#173022', trunk: '#3a3230', planet: '#9a96a2',
      stage: { deck: '#262833', structure: '#14161c', canopy: '#d9dbe3', roof: '#14161c', trim: '#ff2fa8' },
      zone: { vip: '#c9a227', audience: '#ff2fa8', 'golden-circle': '#e0a100' },
      kiosk: { body: '#e6e2db', wall: '#8b877f', roof: '#efebe4', roofEdge: '#c4bfb6', stripe: '#f4f1ea' },
      ride: { frame: '#e6e4df', cabins: ['#ff2fa8', '#e8b04a', '#7aa7d6', '#dcd8cf', '#a08fd6'], lights: '#ffd9a0', court: '#6e4433', padel: '#2c4a72', rink: '#3f4f63' },
      fence: { panel: '#9aa0ae', opacity: 0.2, post: '#b4b9c4', wall: '#3b3f4a', wallTop: '#525765', gate: '#101216' },
      sun: { color: '#ffe9cf', intensity: 0.95, sky: '#a3abc0', ground: '#121419', hemi: 1.35 },
    },
  },
  'beach-please': {
    id: 'beach-please',
    name: 'BEACH, PLEASE!',
    tagline: '8–12 July 2026 · Costinești',
    font: '"Inter", system-ui, sans-serif',
    display: '"Anton", "Inter", system-ui, sans-serif',
    // Day, like the festival's own light-green site map: lime kept for accents, ink-black for type.
    accentInk: '#0b0d0b',
    accentLine: '#5f8a00',
    ink: '#16191f',
    inkSoft: '#5b6270',
    panel: 'rgba(255,255,255,0.88)',
    panelSolid: '#ffffff',
    hairline: 'rgba(22,25,31,0.10)',
    halo: 'rgba(255,255,255,0.92)',
    mode: 'light',
    accent: '#c6ff00',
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
    // Night (3D, ?time=night): the festival's black and lime, lifted to blue-ink so the site stays legible.
    night: {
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
  // The accent as a line or ring on the map (a pale lime needs a deeper shade to read on light ground).
  s.setProperty('--accent-line', theme.accentLine || theme.accent)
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

// The page's panels over a dark 3D scene (night): light text on dark glass, the edition's accent kept.
const DARK_CHROME = { mode: 'dark', ink: '#eef1f6', inkSoft: '#97a0b3', panel: 'rgba(20,24,33,0.86)', panelSolid: '#161a24', hairline: 'rgba(238,241,246,0.10)', halo: 'rgba(14,17,25,0.9)' }
export const darkChrome = (theme) => ({ ...theme, ...DARK_CHROME, land: theme.night?.land || '#121620' })

// What fans may see: not staff-only or production places (tier 0), not the OSM fence gates that
// duplicate an entrance (same_as). Pins, search, the layer chips and deep links all go through this.
export const isFanPlace = (p) => !!p && (CATEGORIES[p.cat] || CATEGORIES.service).tier > 0 && !p.same_as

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
  if (p.inferred && !p.err_m) return 'Approximate location, inferred from the site plan'
  if (!p.err_m || p.err_m < 6) return null
  const how = p.src === 'inferred' || p.inferred ? 'Approximate location' : 'Location'
  return `${how}, within about ${Math.round(p.err_m / 5) * 5 || 5} m`
}

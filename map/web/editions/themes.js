// Visual themes. Brand values from each festival's 2026 identity; the heat ramp (core/heat.js)
// deliberately avoids both brands' accent hues (no pink/magenta, no green).

export const THEMES = {
  nibiru: {
    id: 'nibiru',
    name: 'NIBIRU',
    tagline: 'Costinești · season 2026',
    mode: 'light',
    font: '"Space Grotesk", "Inter", system-ui, sans-serif',
    accent: '#ff3db8',
    accentInk: '#ffffff',
    ink: '#1d1726',
    inkSoft: '#6b6478',
    panel: 'rgba(255,255,255,0.82)',
    panelSolid: '#ffffff',
    hairline: 'rgba(29,23,38,0.10)',
    land: '#eef0ea',
    town: '#dcdfd8',
    townRoof: '#e6e8e2',
    sea: '#a7d5ee',
    seaDeep: '#86c2e3',
    beach: '#f3e6c4',
    green: '#d4ebc6',
    road: '#ffffff',
    roadCase: '#cfd3cb',
    path: '#e6e1d6',
    rail: '#9c978e',
    venueEdge: '#c9c3d4',
    ground: { 'iarbă': '#c4e5b0', alee: '#f6efe2', 'piațetă': '#f0e4cf', 'terasă': '#eadcc5', beton: '#e1ddd6', nisip: '#f1e2ba', sine: '#cfcac1' },
    building: { roof: '#ffffff', wall: '#e9e1ee', edge: '#cdbfd8', open: '#f3e9f6', staff: '#e4e2e6' },
    catTint: { stage: '#ff3db8', food: '#ffb27a', coffee: '#c99a6b', bar: '#ff6fae', shop: '#b79cff', activity: '#6cc7ff', ride: '#6cc7ff', vip: '#c1a5fc' },
    zone: { vip: '#c1a5fc', audience: '#ffd1ea', 'golden-circle': '#f2b400' },
    stageMesh: '#ff3db8',
    sky: ['#fde7f3', '#eaf4ff'],
  },
  'beach-please': {
    id: 'beach-please',
    name: 'BEACH, PLEASE!',
    tagline: 'Costinești · 8–12 July 2026',
    mode: 'dark',
    font: '"Inter", system-ui, sans-serif',
    display: '"Anton", "Inter", system-ui, sans-serif',
    accent: '#c6ff00',
    accentInk: '#0b0d0b',
    ink: '#f2f5ef',
    inkSoft: '#9aa39a',
    panel: 'rgba(16,19,17,0.82)',
    panelSolid: '#121513',
    hairline: 'rgba(242,245,239,0.10)',
    land: '#0d100e',
    town: '#1b201d',
    townRoof: '#222823',
    sea: '#0e2633',
    seaDeep: '#0a1d28',
    beach: '#2a2a22',
    green: '#14221a',
    road: '#2b302d',
    roadCase: '#1a1e1b',
    path: '#262b28',
    rail: '#4a4f4b',
    venueEdge: '#3a4a2a',
    ground: { 'iarbă': '#17301f', alee: '#2b302c', 'piațetă': '#323630', 'terasă': '#2e3129', beton: '#262a27', nisip: '#35332a', sine: '#3a3d39' },
    building: { roof: '#3a403b', wall: '#272c28', edge: '#4c544d', open: '#20251f', staff: '#1f2320' },
    catTint: { stage: '#c6ff00', food: '#ff9a52', coffee: '#c99a6b', bar: '#e24cf8', shop: '#8f7cff', activity: '#3ccfff', ride: '#3ccfff', vip: '#ffc94d' },
    zone: { vip: '#ffc94d', audience: '#c6ff00', 'golden-circle': '#ff8a00' },
    stageMesh: '#c6ff00',
    sky: ['#0b1210', '#050706'],
  },
}

// Category metadata shared by both renderers: label, legend group, pin colour role, icon key.
export const CATEGORIES = {
  stage: { label: 'Stage', group: 'Stages', icon: 'stage', always: true },
  gate: { label: 'Entrance', group: 'Access', icon: 'gate', always: true },
  bar: { label: 'Bar', group: 'Drinks', icon: 'bar' },
  food: { label: 'Food', group: 'Food', icon: 'food' },
  coffee: { label: 'Coffee', group: 'Food', icon: 'coffee' },
  toilet: { label: 'Toilets', group: 'Services', icon: 'toilet' },
  medical: { label: 'First aid', group: 'Services', icon: 'medical', always: true },
  topup: { label: 'Top-up', group: 'Services', icon: 'topup' },
  atm: { label: 'ATM', group: 'Services', icon: 'atm' },
  police: { label: 'Police (MAI)', group: 'Services', icon: 'police' },
  info: { label: 'Info', group: 'Services', icon: 'info' },
  checkin: { label: 'Check-in', group: 'Services', icon: 'checkin' },
  locker: { label: 'Lockers', group: 'Services', icon: 'locker' },
  tickets: { label: 'Tickets', group: 'Services', icon: 'tickets' },
  cupreturn: { label: 'Cup return', group: 'Services', icon: 'cup' },
  ride: { label: 'Ride', group: 'Fun', icon: 'ride' },
  activity: { label: 'Activity', group: 'Fun', icon: 'activity' },
  shop: { label: 'Shop', group: 'Shops', icon: 'shop' },
  vip: { label: 'VIP', group: 'Access', icon: 'vip', always: true },
  camping: { label: 'Camping', group: 'Access', icon: 'camping', always: true },
  transport: { label: 'Transport', group: 'Access', icon: 'bus' },
  parking: { label: 'Parking', group: 'Access', icon: 'parking' },
  service: { label: 'Service', group: 'Services', icon: 'info' },
  staff: { label: 'Staff only', group: 'Staff', icon: 'staff' },
}

export const PIN_COLORS = {
  stage: 'accent', gate: '#1d1726', bar: '#d6249f', food: '#f07a2b', coffee: '#9a6b3f', toilet: '#2f6fd6',
  medical: '#e0263b', topup: '#1f9d6b', atm: '#1f9d6b', police: '#2741a8', info: '#5b6170', checkin: '#5b6170',
  locker: '#5b6170', tickets: '#5b6170', cupreturn: '#5b6170', ride: '#0d9bd8', activity: '#0d9bd8', shop: '#7b5cf0',
  vip: '#b8860b', camping: '#3d8b3d', transport: '#5b6170', parking: '#2f6fd6', service: '#5b6170', staff: '#8a8494',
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
  s.setProperty('--land', theme.land)
  s.setProperty('--font', theme.font)
  s.setProperty('--display', theme.display || theme.font)
  el.dataset.mode = theme.mode
  el.dataset.edition = theme.id
}

export const pinColor = (theme, cat) => {
  const c = PIN_COLORS[cat] || '#5b6170'
  return c === 'accent' ? theme.accent : c
}

// Minimal 24x24 line glyphs (stroke = currentColor, width 2). Drawn for this map; no icon fonts or emoji.
const G = {
  stage: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5" fill="currentColor"/><circle cx="16.5" cy="15.5" r="2.5" fill="currentColor"/>',   // music, not a house
  gate: '<path d="M10 4h8a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-8"/><path d="M4 12h10M11 8l4 4-4 4"/>',
  bar: '<path d="M6 5h12l-1.5 6a4.5 4.5 0 0 1-9 0z"/><path d="M12 15.5V20M9 20h6"/>',
  food: '<path d="M7 4v7a2 2 0 0 0 2 2v7M11 4v7M9 4v5"/><path d="M16 20V4c2 1.5 3 4 3 7h-3"/>',
  coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M9 3v3M12 3v3"/>',
  toilet: '<circle cx="8" cy="5" r="1.6"/><circle cx="16" cy="5" r="1.6"/><path d="M8 8v12M6 9h4l-.5 5M16 8l-2.5 7h5zM15 15v5M17 15v5"/>',
  medical: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>',
  topup: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 10h16M8 15h3"/>',
  atm: '<rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M8 19h8M12 15v4M9 10h6"/>',
  police: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>',
  checkin: '<path d="M5 12l4 4 10-10"/>',
  locker: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  tickets: '<path d="M4 8a2 2 0 0 0 0 4v4h16v-4a2 2 0 0 1 0-4V4H4z" transform="translate(0 2)"/>',
  cup: '<path d="M7 4h10l-1.5 16h-7z"/><path d="M8 9h8"/>',
  ride: '<circle cx="12" cy="11" r="7"/><path d="M12 4v14M5 11h14M7 6l10 10M17 6L7 16M8 21l4-3 4 3"/>',
  activity: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  shop: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  vip: '<path d="M4 8l4 4 4-7 4 7 4-4-2 11H6z"/>',
  camping: '<path d="M3 20L12 4l9 16zM12 20l-3-6h6z"/>',
  bus: '<rect x="5" y="4" width="14" height="13" rx="2"/><path d="M5 11h14M8 20v-3M16 20v-3"/>',
  parking: '<path d="M8 20V4h5a4 4 0 0 1 0 8H8"/>',
  staff: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
}

export function iconSvg(key, size = 16) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${G[key] || G.info}</svg>`
}

export const ICONS = Object.keys(G)

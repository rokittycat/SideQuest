const s = (d: string) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
export const ICON = {
  map: s('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'),
  quests: s('<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>'),
  close: s('<path d="M6 6l12 12M18 6 6 18"/>'),
  walk: s('<circle cx="13" cy="4" r="2"/><path d="M9 21l2-6 3 3v3M7 12l3-3 3 1 2 3h3M10 9l-1 4"/>'),
  route: s('<path d="M6 19c0-4 12-4 12-8s-6-3-6-6"/><circle cx="6" cy="19" r="2"/><circle cx="12" cy="5" r="2"/>'),
  tap: s('<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>'),
  pin: s('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'),
}

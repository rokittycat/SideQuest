// Which edition this page is (from <html data-edition>), its theme (from David's map) and its built data.
import { loadEdition, type Edition, type Place } from '@map/core/data.js'
import { THEMES, applyTheme, type Theme } from '@map/editions/themes.js'

export type EditionId = 'nibiru' | 'beach-please'
export const EDITION_ID = (document.documentElement.dataset.edition === 'beach-please' ? 'beach-please' : 'nibiru') as EditionId

export interface EditionData { id: EditionId; theme: Theme; ed: Edition }

export async function loadEditionData(): Promise<EditionData> {
  const ed = await loadEdition(EDITION_ID)
  const theme = THEMES[EDITION_ID]
  applyTheme(theme)
  return { id: EDITION_ID, theme, ed }
}

/** The fenced festival site, for the opening view (the map's own focus includes the town). */
export function siteBox(ed: Edition): [number, number, number, number] {
  const ring = ed.site?.perimeter
  if (!ring?.length) return ed.focus
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

export const GAME_ZONES = new Set([
  'center-stage', 'nibiru-arena', 'the-fool', 'ursus-beer-station', 'ursus-remix', 'ursus-cooler',
  'beer-garden', 'aryo-gaming', 'hype-play', 'energy-games-roller-rink', 'ferris-wheel',
])
export const isGameZone = (p: Pick<Place, 'id'>) => GAME_ZONES.has(p.id)

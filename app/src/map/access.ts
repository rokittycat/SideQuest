// Places a festival fan with a general ticket can't walk into: the VIP area and its bar, backstage, staff points.
import type { Place } from '@map/core/data.js'

const CLOSED_CATS = new Set(['vip', 'staff'])
const CLOSED_WORDS = /\b(vip|backstage|staff|crew|artists?)\b/i

/** False for VIP, backstage and staff places: never suggest, list or route a fan there. */
export const fanCanEnter = (p: Pick<Place, 'id' | 'name' | 'cat'>) =>
  !CLOSED_CATS.has(p.cat) && !CLOSED_WORDS.test(p.name) && !CLOSED_WORDS.test(p.id.replace(/-/g, ' '))

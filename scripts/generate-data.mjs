#!/usr/bin/env node
// Turns demo-data/ (plus the map geometry in nibiru-data/) into everything the app needs:
//   supabase/seed.sql        idempotent upserts for locations, entities, events, zones, scenario
//   src/data/zones.json      game zones with projected map coordinates (used by the screens)
//   src/data/scenario.json   the scripted demo night (headliner, hot bar, quiet zone, start clock)
//   public/site-map.json     slim, projected site map (buildings + surfaces) for the SVG map
//
// Re-run after changing demo-data/:  npm run db:generate
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
// The demo set (see scripts/build-demo-data.mjs); only the map geometry comes from the raw extraction.
const DATA = join(ROOT, 'demo-data')
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))
const write = (rel, text) => {
  const p = join(ROOT, rel)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, text)
  console.log(`wrote ${rel} (${(text.length / 1024).toFixed(0)} KB)`)
}

// ---------- load + filter -------------------------------------------------
const allEntities = readJson(join(DATA, 'entities.json'))
const entities = allEntities.filter((e) => !e.is_dummy) // real stands only
const events = readJson(join(DATA, 'events.json'))
const locationsTree = readJson(join(DATA, 'locations.json'))
const geometry = readJson(join(ROOT, 'nibiru-data', 'venue-geometry.geojson'))
const config = readJson(join(DATA, 'zones.json'))

// locations.json nests children; flatten with parents first so foreign keys resolve.
const locations = []
const walk = (list, parent_id) => {
  for (const l of list) {
    locations.push({ ...l, parent_id: l.parent_id ?? parent_id })
    walk(l.children ?? [], l.id)
  }
}
walk(locationsTree, null)

// ---------- SQL helpers ---------------------------------------------------
const str = (v) => (v === null || v === undefined || v === '' ? 'null' : `'${String(v).replaceAll("'", "''")}'`)
const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 'null' : String(Number(v)))
const bool = (v) => (v ? 'true' : 'false')
const textArr = (a) => (a?.length ? `array[${a.map(str).join(',')}]::text[]` : `'{}'::text[]`)
const json = (v) => `${str(JSON.stringify(v ?? null))}::jsonb`
// Event times are local Bucharest time without a zone in the source files.
const localTs = (s) => `(${str(s)}::timestamp at time zone 'Europe/Bucharest')`

function upsert(table, cols, rows, key, updatable = cols.filter((c) => c !== key)) {
  if (!rows.length) return ''
  const values = rows.map((r) => `  (${r.join(', ')})`).join(',\n')
  const set = updatable.map((c) => `${c} = excluded.${c}`).join(', ')
  return `insert into ${table} (${cols.join(', ')}) values\n${values}\non conflict (${key}) do update set ${set};\n`
}

// ---------- projection (same as scripts/build-map.py) ----------------------
const LAT0 = 43.965
const LNG0 = 28.643
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180)
const KY = 110540
const project = (lng, lat) => [(lng - LNG0) * KX, -(lat - LAT0) * KY]

// ---------- zones + scenario ----------------------------------------------
const byPublicId = new Map(entities.map((e) => [e.public_id, e]))
const zones = config.zones.map((z, i) => {
  const e = byPublicId.get(z.id)
  if (!e) throw new Error(`demo-data/zones.json: no real entity with public_id "${z.id}"`)
  const [x, y] = project(e.lng, e.lat)
  return {
    id: z.id,
    name: z.name ?? e.name,
    short: z.short ?? z.name ?? e.name,
    kind: z.kind,
    capacity: z.capacity,
    lat: e.lat,
    lng: e.lng,
    x: Math.round(x * 10) / 10,
    y: Math.round(y * 10) / 10,
    label: z.label ?? 'below',
    entity_public_id: e.public_id,
    sort_order: i,
    service_rate: z.service_rate ?? null,
    idle_fill: z.idle_fill ?? null,
    wave: z.wave ?? null,
    quest_allowed: z.quest_allowed ?? true,
    linked_activation: z.linked_activation ?? e.name,
    feature_id: (e.venue_feature_ids ?? [])[0] ?? null,
  }
})
for (const k of ['headliner_zone', 'hot_bar_zone', 'quiet_zone']) {
  if (!zones.some((z) => z.id === config.scenario[k])) throw new Error(`scenario.${k} is not a configured zone`)
}
const headliner = events.find((e) => e.id === config.scenario.headliner_event_id)
if (!headliner) throw new Error('scenario.headliner_event_id not found in events.json')
const endTime = headliner.end.split(' ')[1].split(':')
const endMin = Number(endTime[0]) * 60 + Number(endTime[1])
const scenario = {
  headliner_event: { id: headliner.id, title: headliner.title, start: headliner.start, end: headliner.end },
  headliner_zone: config.scenario.headliner_zone,
  hot_bar_zone: config.scenario.hot_bar_zone,
  quiet_zone: config.scenario.quiet_zone,
  headliner_end_clock: endMin,
  start_clock: endMin - config.scenario.minutes_before_headliner_end,
}

// ---------- partners: the demo brands, one entry per name --------------------
const brandIds = new Set(config.zones.filter((z) => z.kind === 'stand').map((z) => z.id))
const byName = new Map()
for (const e of entities.filter((x) => brandIds.has(x.public_id))) {
  const [x, y] = project(e.lng, e.lat)
  const stands = byName.get(e.name) ?? byName.set(e.name, []).get(e.name)
  stands.push({ id: e.public_id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, lat: e.lat, lng: e.lng })
}
const partners = [...byName]
  .sort(([a], [b]) => a.localeCompare(b, 'ro'))
  .map(([name, stands]) => ({ name, stands: stands.map((s, i) => ({ label: stands.length > 1 ? `Stand ${i + 1}` : name, ...s })) }))

// ---------- slim site map ---------------------------------------------------
const pad = 45
const xs = zones.map((z) => z.x)
const ys = zones.map((z) => z.y)
const bounds = {
  x0: Math.floor(Math.min(...xs) - pad),
  y0: Math.floor(Math.min(...ys) - pad),
  x1: Math.ceil(Math.max(...xs) + pad),
  y1: Math.ceil(Math.max(...ys) + pad),
}
// Margin so shapes that straddle the edge are still drawn.
const inView = (pts) =>
  pts.some(([x, y]) => x > bounds.x0 - 40 && x < bounds.x1 + 40 && y > bounds.y0 - 40 && y < bounds.y1 + 40)

function simplify(pts, eps) {
  if (pts.length < 3) return pts
  const [ax, ay] = pts[0]
  const [bx, by] = pts[pts.length - 1]
  const len = Math.hypot(bx - ax, by - ay) || 1
  let maxD = 0
  let idx = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((by - ay) * pts[i][0] - (bx - ax) * pts[i][1] + bx * ay - by * ax) / len
    if (d > maxD) {
      maxD = d
      idx = i
    }
  }
  if (maxD <= eps) return [pts[0], pts[pts.length - 1]]
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)]
}
const r1 = (n) => Math.round(n * 10) / 10
function pathOf(rings) {
  return rings
    .map((ring) => {
      const closed = ring.slice(0, -1)
      // A closed ring has identical end points, so split it at the vertex farthest from the start first.
      let far = 0
      for (let i = 1; i < closed.length; i++) {
        if (Math.hypot(closed[i][0] - closed[0][0], closed[i][1] - closed[0][1]) > Math.hypot(closed[far][0] - closed[0][0], closed[far][1] - closed[0][1])) far = i
      }
      const a = simplify(closed.slice(0, far + 1), 0.35)
      const b = simplify(closed.slice(far).concat([closed[0]]), 0.35)
      const pts = a.slice(0, -1).concat(b.slice(0, -1))
      if (pts.length < 3) return ''
      return `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`
    })
    .join('')
}
const surfaces = []
const buildings = []
const footprints = new Map()
for (const f of geometry.features) {
  if (f.geometry.type !== 'Polygon') continue
  const rings = f.geometry.coordinates.map((r) => r.map(([lng, lat]) => project(lng, lat)))
  if (f.properties.kind === 'building') footprints.set(f.properties.id, pathOf(rings))
  if (!inView(rings[0])) continue
  const p = pathOf(rings)
  if (!p) continue
  if (f.properties.kind === 'surface') surfaces.push({ t: f.properties.type, p })
  else if (f.properties.kind === 'building') {
    buildings.push({ id: f.properties.id, p, e: f.properties.entity_public_id ?? undefined })
  }
}
const siteMap = { bounds, surfaces, buildings }
// Spec field zones.polygon: the zone's building footprint as an SVG path (a small circle if it has none).
for (const z of zones) {
  const r = 8
  z.polygon =
    footprints.get(z.feature_id) || `M${z.x - r} ${z.y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`
  delete z.feature_id
}

// ---------- seed.sql ----------------------------------------------------
const sql = []
sql.push(`-- GENERATED by scripts/generate-data.mjs from nibiru-data/. Do not edit by hand.
-- Idempotent: safe to re-run. Reference data is synced to match the source files;
-- live game data (taps, bands, quests, ...) is never touched.
begin;
`)

sql.push(
  upsert(
    'locations',
    ['id', 'parent_id', 'title', 'short_description', 'description', 'url_key', 'type', 'landscape_image', 'show_on_map', 'tags'],
    locations.map((l) => [
      num(l.id),
      num(l.parent_id),
      str(l.title),
      str(l.short_description),
      str(l.description),
      str(l.url_key),
      str(l.type),
      str(l.landscape_image),
      bool(l.show_on_map),
      json(l.tags),
    ]),
    'id',
  ),
)

sql.push(
  upsert(
    'entities',
    [
      'id', 'public_id', 'name', 'description', 'category', 'type', 'lat', 'lng', 'logo_url', 'banner_url',
      'allow_public_chat', 'verified', 'venue_feature_ids', 'parent_public_ids',
    ],
    entities.map((e) => [
      str(e.id),
      str(e.public_id),
      str(e.name),
      str(e.description),
      str(e.category),
      str(e.type),
      num(e.lat),
      num(e.lng),
      str(e.logo_url),
      str(e.banner_url),
      bool(e.allow_public_chat),
      bool(e.verified),
      textArr(e.venue_feature_ids),
      textArr((e.parents ?? []).map((p) => p.public_id)),
    ]),
    'id',
  ),
)

sql.push(
  upsert(
    'events',
    [
      'id', 'title', 'url', 'starts_at', 'ends_at', 'location_id', 'sublocation_id', 'tags', 'min_price',
      'is_featured', 'short_description', 'poster', 'products',
    ],
    events.map((e) => [
      num(e.id),
      str(e.title),
      str(e.url),
      localTs(e.start),
      localTs(e.end),
      num(e.location_id),
      num(e.sublocation_id),
      textArr(e.tags),
      num(e.min_price),
      bool(e.is_featured),
      str(e.short_description),
      str(e.poster),
      json(e.products ?? []),
    ]),
    'id',
  ),
)

sql.push(
  upsert(
    'zones',
    ['zone_id', 'entity_public_id', 'name', 'short_name', 'kind', 'capacity', 'service_rate', 'linked_activation', 'quest_allowed', 'polygon', 'lat', 'lng', 'sort_order', 'idle_fill'],
    zones.map((z) => [
      str(z.id), str(z.entity_public_id), str(z.name), str(z.short), str(z.kind), num(z.capacity), num(z.service_rate),
      str(z.linked_activation), bool(z.quest_allowed), str(z.polygon), num(z.lat), num(z.lng), num(z.sort_order), num(z.idle_fill),
    ]),
    'zone_id',
  ),
)
sql.push(`insert into zone_state (zone_id) select zone_id from zones on conflict do nothing;\n`)
sql.push(
  `insert into scenario (id, headliner_event_id, headliner_zone, hot_bar_zone, quiet_zone, start_clock)
values (1, ${num(scenario.headliner_event.id)}, ${str(scenario.headliner_zone)}, ${str(scenario.hot_bar_zone)}, ${str(scenario.quiet_zone)}, ${num(scenario.start_clock)})
on conflict (id) do update set headliner_event_id = excluded.headliner_event_id, headliner_zone = excluded.headliner_zone,
  hot_bar_zone = excluded.hot_bar_zone, quiet_zone = excluded.quiet_zone, start_clock = excluded.start_clock;\n`,
)

// Remove reference rows that disappeared from the source (children first).
const ids = (list, f) => list.map(f).join(', ')
sql.push(`-- sync deletions
delete from zones where zone_id not in (${ids(zones, (z) => str(z.id))});
delete from events where id not in (${ids(events, (e) => num(e.id))});
delete from entities where id not in (${ids(entities, (e) => str(e.id))});
delete from locations where id not in (${ids(locations, (l) => num(l.id))});
`)
// ---------- the demo set (scripts/generate-mocks.mjs) -----------------------
const mocks = {
  fans: readJson(join(DATA, 'mocks', 'fans.json')),
  campaigns: readJson(join(DATA, 'mocks', 'campaigns.json')),
  ...readJson(join(DATA, 'mocks', 'history.json')),
}
const plain = (table, cols, rows) => `insert into ${table} (${cols.join(', ')}) values\n${rows.map((r) => `  (${r.join(', ')})`).join(',\n')};\n`
sql.push('delete from demo_fans;\ndelete from demo_campaigns;\ndelete from campaign_history;\ndelete from place_history;\n')
sql.push(plain('demo_fans', ['band_id', 'age_band', 'interests', 'language', 'partner_offers', 'zone_id'],
  mocks.fans.map((f) => [str(f.band_id), str(f.age_band), textArr(f.interests), str(f.language), bool(f.partner_offers), str(f.zone_id)])))
sql.push(plain('demo_campaigns', ['campaign_id', 'brief'],
  mocks.campaigns.map(({ campaign_id, ...brief }) => [str(campaign_id), json(brief)])))
sql.push(plain('campaign_history', ['campaign_id', 'day', 'hour', 'offered', 'accepted', 'declined', 'completed'],
  mocks.history.map((h) => [str(h.campaign_id), str(h.day), num(h.hour), num(h.offered), num(h.accepted), num(h.declined), num(h.completed)])))
sql.push(plain('place_history', ['zone_id', 'day', 'hour', 'fill'], mocks.crowds.map((h) => [str(h.zone_id), str(h.day), num(h.hour), num(h.fill)])))
sql.push('select restore_demo();\n')

sql.push('commit;\n')

write('supabase/seed.sql', sql.join('\n'))
write('src/data/zones.json', JSON.stringify({ projection: { lat0: LAT0, lng0: LNG0 }, bounds, zones }, null, 1) + '\n')
write('src/data/scenario.json', JSON.stringify(scenario, null, 1) + '\n')
write('public/site-map.json', JSON.stringify(siteMap))
write('src/data/mocks.json', JSON.stringify(mocks) + '\n')
write('src/data/partners.json', JSON.stringify(partners) + '\n')

console.log(
  `\n${entities.length}/${allEntities.length} entities (real only), ${events.length} events, ${locations.length} locations, ${zones.length} zones`,
)
console.log(`site map: ${surfaces.length} surfaces, ${buildings.length} buildings in view`)
console.log(`scenario: "${headliner.title}" ends ${headliner.end}, sim starts at clock ${scenario.start_clock}`)

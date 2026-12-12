#!/usr/bin/env python3
"""Build a self-contained NIBIRU site map (one HTML file, no network needed).

Usage (from the SideQuest folder):
    python3 scripts/build-map.py            # writes nibiru-map.html
    python3 scripts/build-map.py out.html

Inputs: nibiru-data/venue-geometry.geojson, entities.json, events.json
Template: scripts/map-template.html (the data is injected at /*__DATA__*/).
"""
import json, math, sys, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'nibiru-data'
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'nibiru-map.html'

LAT0, LNG0 = 43.965, 28.643          # projection origin (site centre)
KX = 111320 * math.cos(math.radians(LAT0))
KY = 110540

def xy(lng, lat):
    """Local equirectangular projection in metres; y grows southward (SVG)."""
    return round((lng - LNG0) * KX, 1), round(-(lat - LAT0) * KY, 1)

def ring(coords):
    flat = []
    for lng, lat in coords[:-1] if coords[0] == coords[-1] else coords:
        flat += xy(lng, lat)
    return flat

def area_centroid(flat):
    a = cx = cy = 0.0
    n = len(flat) // 2
    for i in range(n):
        x0, y0 = flat[2 * i], flat[2 * i + 1]
        x1, y1 = flat[(2 * i + 2) % (2 * n)], flat[(2 * i + 3) % (2 * n)]
        c = x0 * y1 - x1 * y0
        a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c
    if abs(a) < 1e-9:
        return 0, flat[0], flat[1]
    return abs(a) / 2, round(cx / (3 * a), 1), round(cy / (3 * a), 1)

venue = json.loads((DATA / 'venue-geometry.geojson').read_text(encoding='utf-8'))
entities = json.loads((DATA / 'entities.json').read_text(encoding='utf-8'))
events = json.loads((DATA / 'events.json').read_text(encoding='utf-8'))

real = {e['public_id']: e for e in entities if not e.get('is_dummy')}

surfaces, buildings, props, xs, ys = [], [], [], [], []
for f in venue['features']:
    p, g = f['properties'], f['geometry']
    if p['kind'] == 'prop3d':
        x, y = xy(*g['coordinates'])
        props.append([x, y, p.get('type') or 'tree', p.get('color'), p.get('height_m')])
        continue
    flat = ring(g['coordinates'][0])
    xs += flat[0::2]; ys += flat[1::2]
    if p['kind'] == 'surface':
        surfaces.append([p.get('type'), flat])
    else:
        a, cx, cy = area_centroid(flat)
        ent = p.get('entity_public_id')
        buildings.append({
            'id': p['id'], 'name': (real.get(ent) or {}).get('name') or p.get('name'),
            'h': p.get('height_m'), 'cls': p.get('class'), 'cat': p.get('category') if ent in real else None,
            'entity': ent if ent in real else None, 'pts': flat, 'area': round(a), 'cx': cx, 'cy': cy,
        })
# draw big buildings first so small ones stay clickable on top
buildings.sort(key=lambda b: -b['area'])

bld_of = {}
for b in buildings:
    if b['entity']:
        bld_of.setdefault(b['entity'], b)
SNAP_M = 300  # a place further than this from its own building has bad coordinates in the source
ents_out = []
for e in real.values():
    x, y = xy(e['lng'], e['lat'])
    b = bld_of.get(e['public_id'])
    if b and math.hypot(x - b['cx'], y - b['cy']) > SNAP_M:
        print(f"  snapped {e['name']!r} from ({x}, {y}) to its building {b['id']}")
        x, y = b['cx'], b['cy']
    if math.hypot(x, y) > 1500:  # e.g. 'beach-please-hub' sits ~10 km away at the old Beach, Please! site
        print(f"  skipped {e['public_id']!r} ({e['name']}): {round(math.hypot(x, y))} m from the park")
        continue
    ents_out.append({'id': e['public_id'], 'name': e['name'], 'cat': e['category'], 'x': x, 'y': y,
                     'desc': e.get('description') or '', 'logo': e.get('logo_url') or ''})
ents_out.sort(key=lambda e: e['name'].lower())

def venue_of(ev):
    t = ev['title']
    if 'Space Theater' in t: return 'Space Theater'
    if ev.get('sublocation') == 'Center Stage' or 'Center Stage' in t: return 'Center Stage'
    return ev.get('location')

VENUE_ENTITY = {  # event venue -> map entity
    'Center Stage': 'center-stage', 'Space Theater': 'space-theater', 'Nibiru Arena': 'nibiru-arena',
    'The Beer Garden': 'beer-garden', 'The Fool': 'the-fool', 'Nibiru Promenade': 'center-stage',
}
VENUE_ENTITY = {k: v for k, v in VENUE_ENTITY.items() if v in real}

events_out = [{'title': ev['title'], 'start': ev['start'], 'end': ev['end'], 'venue': venue_of(ev),
               'price': ev.get('min_price') or None, 'url': ev['url']} for ev in events]
events_out.sort(key=lambda v: v['start'])

data = {
    'bounds': [min(xs), min(ys), max(xs), max(ys)],
    'surfaces': surfaces, 'buildings': buildings, 'props': props,
    'entities': ents_out, 'events': events_out, 'venueEntity': VENUE_ENTITY,
    'today': datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
}
tpl = (Path(__file__).parent / 'map-template.html').read_text(encoding='utf-8')
payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
OUT.write_text(tpl.replace('/*__DATA__*/null', payload), encoding='utf-8')
print(f'wrote {OUT} ({OUT.stat().st_size // 1024} KB): {len(surfaces)} surfaces, {len(buildings)} buildings, '
      f'{len(props)} props, {len(ents_out)} places, {len(events_out)} events, venues linked: {VENUE_ENTITY}')

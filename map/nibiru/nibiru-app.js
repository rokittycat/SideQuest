import { createMapApp } from '../shared/map-engine.js';

const WEEKLY_UNIVERSES = [
  { id: 'mon', day: 'Mon', title: 'Summer Disco Love', color: '#DDBB63', desc: 'Solar-gold promenade lighting and retro summer disco anthems.' },
  { id: 'tue', day: 'Tue', title: 'American Soul System', color: '#FF7A7A', desc: 'Live brass, Broadway production, and coastal hip-hop choreography.' },
  { id: 'wed', day: 'Wed', title: 'Worlds of NIBIRU', color: '#FFA0D1', desc: 'Flagship all-universe parade uniting every NIBIRU world.' },
  { id: 'thu', day: 'Thu', title: 'Circus of Wonders', color: '#C1A5FC', desc: 'Aerialists, kinetic acrobatics, and open-air theatrical staging.' },
  { id: 'fri', day: 'Fri', title: 'Neon Asia', color: '#BCE7FF', desc: 'Ice-blue illuminated promenade, light dragons, and night-market sets.' },
  { id: 'sat', day: 'Sat', title: 'Velvet Cabaret', color: '#EB5E9E', desc: 'Parisian cabaret glamour, spotlights, and ensemble choreography.' },
  { id: 'sun', day: 'Sun', title: 'Barrio Carnaval', color: '#F5C451', desc: 'Latin percussion, street samba parades, and carnival floats.' },
];

const NIBIRU_LOGO_HTML = `
  <div class="nibiru-brand-lockup">
    <svg class="nibiru-emblem" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#0B0A10" stroke="rgba(255,160,209,0.34)" stroke-width="1.6" />
      <circle cx="32" cy="32" r="12.5" fill="#FFA0D1" />
      <ellipse cx="32" cy="32" rx="24" ry="7.6" transform="rotate(-22 32 32)" stroke="#BCE7FF" stroke-width="2.4" />
    </svg>
    <div>
      <div class="nibiru-wordmark">NIBIRU</div>
      <div class="nibiru-brand-sub">Costinești · Black Sea 2026</div>
    </div>
  </div>
`;

/**
 * 9 Verified NIBIRU 2026 Viewpoints (Hotkeys 1–9)
 * Synced to nibiru-bundle-extracted.json & nibiru-exact-spec.md
 */
const CAMERA_PRESETS = [
  {
    id: 'resort-overview',
    label: 'Overview',
    pos: [335, 238, 355],
    target: [-10, 6, -15],
  },
  {
    id: 'nibiru-arena',
    label: 'NIBIRU Arena',
    pos: [-112, 34, 52],
    target: [-70, 12, 160],
  },
  {
    id: 'central-stage',
    label: 'Center Stage',
    pos: [90, 36, 18],
    target: [179, 13, -36],
  },
  {
    id: 'promenade',
    label: 'Promenade',
    pos: [95, 36, 108],
    target: [28, 5, 12],
  },
  {
    id: 'roller-ferris',
    label: 'Roller & Wheel',
    pos: [-238, 48, -24],
    target: [-156, 12, -118],
  },
  {
    id: 'beer-garden',
    label: 'Beer Garden',
    pos: [-138, 30, -162],
    target: [-194, 5, -148],
  },
  {
    id: 'hype-gate-2',
    label: 'Hype & Gate 2',
    pos: [122, 36, 266],
    target: [56, 7, 184],
  },
  {
    id: 'planets-museum',
    label: 'Planets Park',
    pos: [-158, 32, 92],
    target: [-215, 6, 20],
    atmosphere: 'night',
  },
  {
    id: 'black-sea-evanghelia',
    label: 'Evanghelia',
    pos: [410, 56, 565],
    target: [549, 10, 457],
  },
];

const POI_OVERRIDES = {
  'nib-155': {
    name: 'NIBIRU Arena',
    category: 'events',
    badge: '30,000 CAP OPEN-AIR',
    capacity: '30,000 CAP',
    subtitle: 'Open-Air Courtyard · Translucent West Glass Rail · Twin VIP Decks',
    description:
      'Monumental open-air mega-club courtyard with zero solid outer walls, lined along its western curve by a 29.6m translucent glass crowd rail (sn), circular lawn medallions, flanking VIP decks, and the Scena 02 planetary portal stage.',
    highlights: ['Open-Air Courtyard (Zero Walls)', 'Translucent West Glass Rail', 'Twin VIP Terraces'],
  },
  'nib-189': {
    name: 'Scena 02 · NIBIRU Arena',
    category: 'events',
    badge: 'CIRCULAR PORTAL STAGE',
    subtitle: '4 Concentric Rings · 3-Tier LED Wings · Twin 15.5m Towers',
    description:
      'Signature NIBIRU Arena production stage anchored by a central circular LED portal framed by four concentric ivory-and-gold torus rings (15.7–20.4m), 15 upper spotlights, twin 15.5m truss towers, and 3-tier stepped LED side wings.',
    highlights: ['4 Concentric Torus Rings', '3-Tier Stepped LED Wings', 'Twin 15.5m Truss Towers'],
  },
  'nib-009': {
    name: 'Ultra VIP Zone · Arena',
    category: 'events',
    badge: 'ULTRA VIP',
    subtitle: 'Western Elevated Hospitality Terrace',
    description:
      'Elevated charcoal-and-gold VIP terrace flanking the western wing of NIBIRU Arena with rooftop safety railings, cabanas, lounge seating, and unobstructed sightlines to Scena 02.',
    highlights: ['Elevated Sightline', 'Private Bar & Cabanas'],
  },
  'nib-010': {
    name: 'BAR 16 · Arena VIP',
    category: 'nightlife',
    badge: 'VIP TERRACE',
    subtitle: 'Eastern Elevated VIP Deck',
    description:
      'Eastern elevated VIP hospitality deck inside NIBIRU Arena featuring gold trim, private bar counter, lounge cabanas, and direct overlook across the Arena floor.',
    highlights: ['Eastern Arena Wing', 'Express Bottle Service'],
  },
  'nib-350': {
    name: 'NIBIRU Center Stage',
    category: 'entertainment',
    badge: 'PROMENADE STAGE',
    capacity: '12,000 CAP',
    subtitle: 'Twin 20m Silver Towers · 9-Segment Crown Arch',
    description:
      'Sculptural northeast Promenade concert stage featuring twin 20m silver towers with magenta-violet vertical LEDs, a 9-segment curved crown arch, central medallion disc, and flanking 12.5m screen towers for the 7 weekly universes.',
    highlights: ['Twin 20m Silver Towers', '9-Segment Crown Arch', '7 Weekly Universes'],
  },
  'nib-404': {
    name: 'Kent Lounge · Promenade',
    category: 'nightlife',
    badge: 'ARCHITECTURAL CANOPY',
    subtitle: '7.4m Tinted Canopy · Mural Wall · Interior Palm Grove',
    description:
      'Signature Promenade lounge pavilion under a 7.4m semi-translucent tinted roof canopy, featuring a 10m back mural wall with pink emblem disc, cyan-lit interior bar, nine interior palms, twin entrance pylons, and neighboring l8 café seating.',
    highlights: ['7.4m Tinted Canopy', '9 Interior Palms', 'Adjacent l8 Café Plaza'],
  },
  'nib-046': {
    name: 'Altos · Timber Pergola Bar',
    category: 'nightlife',
    badge: 'PERGOLA & BAR',
    subtitle: 'Warm Amber LED Timber Pergola · Hanging Vines',
    description:
      'Central Promenade timber pergola bar wrapped in warm amber vertical corner LEDs, lush rooftop foliage and hanging vines, six pendant lamps, and a 6.4m teal side pylon.',
    highlights: ['Timber & Amber LEDs', 'Hanging Foliage Canopy', 'Central Promenade'],
  },
  'nib-162': {
    name: 'Berăria NIBIRU by Ursus',
    category: 'nightlife',
    badge: '1,000 SEATS OPEN-AIR',
    subtitle: 'Open Courtyard · 131 Timber Picnic Tables · 8 Ursus Bars',
    description:
      'Sprawling open-air Ursus beer garden with zero solid perimeter walls—built on a flat translucent dark slab filled with 131 aligned wooden picnic tables (l5), perimeter tree planters, 6.4m light poles, eight surrounding Ursus bars, and Scena 01.',
    highlights: ['131 Timber Picnic Tables', '8 Perimeter Ursus Bars', 'Scena 01 Live Stage'],
  },
  'nib-195': {
    name: 'Scena 01 · Berăria Live Stage',
    category: 'entertainment',
    badge: 'LIVE BANDS',
    subtitle: 'Ursus Beer Garden Concert Bandstand',
    description:
      'Open truss-goalpost live bandstand facing into Berăria NIBIRU with colored stage lighting, twin 5-box line arrays, drum kit, keyboards, and nightly live ensembles.',
    highlights: ['6m Truss Goalpost', 'Nightly Live Ensembles'],
  },
  'nib-002': {
    name: 'Hype Play',
    category: 'activities',
    badge: 'FAMILY MEGA-PARK',
    capacity: '3,500 SQM',
    subtitle: 'Geodesic Igloo Dome · Climbing, Slides & Ninja Warrior',
    description:
      '3,500 m² coastal family attraction hub beside Poarta Acces 2 featuring the signature white-and-glass geodesic igloo dome, Gravity Climb wall, Ninja Warrior course, Drop Tower & Galaxy Glider slides, Inflatable Planet, and giant astronaut helmet.',
    highlights: ['Geodesic Igloo Dome', 'Gravity Climb & Ninja', 'Drop Tower Slides'],
  },
  'nib-004': {
    name: 'Mina Square',
    category: 'entertainment',
    badge: 'IMMERSIVE ART',
    subtitle: 'MINA Museum of Immersive New Art',
    description:
      'Contemporary visual art pavilion in the eastern central plaza hosting 360° projections beside Nibiru Space Theater and the Promenade l8 café seating area.',
    highlights: ['360° Visual Art', 'Next to Space Theater'],
  },
  'nib-405': {
    name: 'NIBIRU Space Theater',
    category: 'entertainment',
    badge: 'OPEN-AIR CINEMA',
    subtitle: '36m Wide Screen · 85 Outdoor Seats · 4 Lighting Towers',
    description:
      'Open-air cinema and audiovisual theater beside Mina Square with a 36m × 8m projection screen, four 7.5m truss lighting towers, and 85 colorful outdoor seats.',
    highlights: ['36m × 8m Screen', '85 Outdoor Seats', '4 Truss Towers'],
  },
  'nib-075': {
    name: 'The Fool · Summer Comedy Club',
    category: 'entertainment',
    badge: '500 SEATS',
    subtitle: 'Open-Air Stand-Up Comedy Amphitheater',
    description:
      'Open-air amphitheater along the eastern Promenade hosting Romanian stand-up comedians, Roast Battles, and summer improv nights.',
    highlights: ['Top Stand-Up Acts', '500-Seat Amphitheater'],
  },
  'nib-140': {
    name: 'Roller Rink by Energy Games',
    category: 'activities',
    badge: 'OCTAGONAL SKATING RINK',
    subtitle: 'Glass-Railed Octagonal Track · Central Mirror Disco Ball',
    description:
      'Open-air octagonal white roller-skating rink (23.3m diameter) ringed by translucent glass safety panels and anchored by a central island with a 2.1m mirror disco ball.',
    highlights: ['Octagonal Skating Slab', 'Central Mirror Disco Ball', 'Glass Perimeter Rail'],
  },
  'nib-006': {
    name: 'Roata Panoramică · 40m Ferris Wheel',
    category: 'entertainment',
    badge: '40M LANDMARK',
    subtitle: 'Coastal Observation Wheel · NW Park',
    description:
      'Iconic white panoramic observation wheel with 12 twin-spoke gondola cabins on a deep-blue plinth, overlooking Roller Rink, Amusement Park, Costinești, and the Black Sea.',
    highlights: ['40m Coastal Landmark', '12 Panoramic Gondolas', 'Black Sea Horizon'],
  },
  'nib-157': {
    name: 'Parc de distracții · VMax',
    category: 'activities',
    badge: 'FUNFAIR & BUMPER CARS',
    subtitle: 'VMax 10-Car Track · Fly Tower · Pendul · Enterprise',
    description:
      'Northwestern seaside carnival featuring the VMax 10-car bumper-car pavilion with carnival-striped fascia alongside the 19.15m Fly Tower, 9.2m Pendul, Alibaba, and Enterprise thrill rides.',
    highlights: ['VMax 10-Car Bumper Track', '19.15m Fly Tower', 'Pendul & Enterprise'],
  },
  'nib-003': {
    name: 'Tiroliana LIDL · South Tower #1',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: '12m Stacked-Cube Zipline Tower',
    description:
      'LIDL blue-red-yellow stacked-cube zipline tower linked by dual catenary cables diagonally across the Promenade to Tower #2 (paired with the 30m NE Tiroliana Rocket Glider span).',
    highlights: ['Dual Catenary Cables', 'Powered by LIDL'],
  },
  'nib-005': {
    name: 'Tiroliana LIDL · North Tower #2',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: '4-Tier Stepped Tower · Shade Sails & Lounge',
    description:
      'Four-tier stepped zipline platform with shade sails, lounge chairs, and kiosk connecting the diagonal aerial ride beside BT Basketball and LIDL Padel Courts.',
    highlights: ['4-Tier Stepped Platform', 'Sports District Link'],
  },
  'nib-053': {
    name: 'LIDL Supermarket',
    category: 'shopping',
    badge: 'SUPERMARKET',
    subtitle: 'Full-Scale Resort Market · East Promenade',
    description:
      'Full-scale LIDL supermarket with sloped roof, glazed storefront canopy, and rooftop emblem offering chilled drinks, fresh bakery, and summer essentials at everyday store prices.',
    highlights: ['Everyday Prices', 'Fresh Bakery & Drinks'],
  },
  'nib-145': {
    name: 'Basketball Court by BT',
    category: 'activities',
    badge: 'SPORTS',
    subtitle: 'Floodlit Court · 4m Gold-Post Perimeter Fence',
    description:
      'Tournament acrylic 3x3 and full-court basketball arena enclosed in a 4m gold-post dark-mesh sports fence in the central sports hub.',
    highlights: ['4m Gold-Post Enclosure', '3x3 Tournaments'],
  },
  'nib-146': {
    name: 'LIDL Padel Court 1',
    category: 'activities',
    badge: 'PADEL',
    subtitle: '3m Inner Glass Walls · 4m Gold Outer Fence',
    description: 'Panoramic padel court featuring 3m translucent inner glass walls, center net, and 4m gold-post outer perimeter fencing.',
    highlights: ['3m Glass Enclosure', 'Racket Rental'],
  },
  'nib-147': {
    name: 'LIDL Padel Court 2',
    category: 'activities',
    badge: 'PADEL',
    subtitle: '3m Inner Glass Walls · 4m Gold Outer Fence',
    description: 'Adjacent panoramic glass padel court inside the north-central sports cluster.',
    highlights: ['3m Glass Enclosure', 'Evening Matches'],
  },
  'nib-planet': {
    name: 'Muzeul Planetelor',
    category: 'entertainment',
    badge: '21 SPHERES',
    subtitle: 'Illuminated Solar System Park · SW Lawn',
    description:
      'Open-air astronomical garden featuring 21 illuminated planetary spheres (1.0–3.5m radius) and the monumental 4.8m banded purple-magenta ringed Nibiru hero planet on the southwest lawn.',
    highlights: ['21 Illuminated Spheres', '4.8m Ringed Hero Planet', 'SW Green Lawn'],
  },
  'nib-156': {
    name: 'Poarta Acces 1 · Nord',
    category: 'entries',
    badge: 'COSMIC ARCH GATE',
    subtitle: '11-Segment Cosmic Arch · 6m Astronaut · Rail & Camping',
    description:
      'Monumental northwest entrance crowned by an 11-segment dark-indigo and neon-magenta cosmic semicircle arch (11.5m tall) and a 6m Astronaut statue, linking Parking 1 & 2, Bus Hub, railway crossing, and Camping.',
    highlights: ['11.5m Cosmic Arch', '6m Astronaut Statue', 'Bus & Camping Link'],
  },
  'nib-008': {
    name: 'Poarta Acces 2 · Sud',
    category: 'entries',
    badge: 'COSTINEȘTI GATE',
    subtitle: 'Twin White Gable Canopies · 8 Turnstile Lanes',
    description:
      'Southeast entrance welcoming visitors from Costinești beachfront through twin pitched white gable canopies, eight turnstile lanes, and magenta check-in panels beside Hype Play and the 9-unit vending bay.',
    highlights: ['Twin White Gables', '8 Turnstile Lanes', 'Costinești Access'],
  },
  'nib-095': {
    name: 'Cort Medical · Spital',
    category: 'medical',
    badge: '24/7 MEDICAL',
    subtitle: 'Field Hospital & Emergency Triage',
    description:
      'Round-the-clock emergency medical compound along the western railway perimeter with glazed triage front and direct ambulance access.',
    highlights: ['24/7 Medical Team', 'Emergency Triage'],
  },
  'nib-351': {
    name: 'NIBIRU Camping · Lun.R',
    category: 'activities',
    badge: '12.5 HA CAMPING',
    subtitle: 'Tents, Glamping Domes & Bungalows · North',
    description:
      'Seaside camping and glamping village north of Gate 1 toward Tuzla with showers, lounges, and direct resort access.',
    highlights: ['Glamping & Tents', 'Direct Gate 1 Walk'],
  },
  'epava-evanghelia': {
    name: 'Epava Evanghelia',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: '1968 Shipwreck · Exact Coastline Coordinates',
    description:
      'The historic 136m Greek cargo vessel grounded offshore in the Black Sea southeast of NIBIRU — rendered directly from its true OpenStreetMap hull footprint.',
    highlights: ['136m Shipwreck Hull', 'True GPS Coordinates', 'Costinești Icon'],
  },
};

const FEATURED_PIN_IDS = [
  'nib-155',
  'nib-350',
  'nib-404',
  'nib-046',
  'nib-162',
  'nib-002',
  'nib-140',
  'nib-006',
  'nib-075',
  'nib-planet',
  'nib-157',
  'nib-053',
  'nib-145',
  'nib-156',
  'nib-008',
  'nib-351',
  'epava-evanghelia',
];

function mountWeeklyUniversesWidget(app) {
  const root = document.querySelector('.map-app-root');
  const triggerBtn = root?.querySelector('.nibiru-nights-btn');
  if (!root || !triggerBtn) return;

  let activeId = null;
  let open = false;

  const panel = document.createElement('section');
  panel.className = 'nibiru-universes-panel glass-panel';
  panel.setAttribute('aria-label', '7 Weekly Universes');
  panel.innerHTML = `
    <div class="nibiru-uni-head">
      <div>
        <div class="nibiru-uni-title">7 Weekly Universes · Promenada NIBIRU</div>
        <div class="nibiru-uni-sub">Artistic Direction: Răzvan Dincă · Nightly from 17:00</div>
      </div>
      <button type="button" class="hud-detail-close" data-uni-close aria-label="Close">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </div>
    <div class="nibiru-uni-strip"></div>
    <div class="nibiru-uni-desc">
      <span class="nibiru-uni-copy">Select any night to preview its theme across Promenada & Center Stage.</span>
      <button type="button" class="nibiru-uni-jump" data-uni-stage>Fly to Center Stage</button>
    </div>
  `;
  root.appendChild(panel);

  const stripEl = panel.querySelector('.nibiru-uni-strip');
  const copyEl = panel.querySelector('.nibiru-uni-copy');

  function setOpen(next) {
    open = next;
    panel.classList.toggle('open', open);
    triggerBtn.classList.toggle('open', open);
    triggerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderStrip() {
    stripEl.innerHTML = WEEKLY_UNIVERSES.map(
      (u) => `
      <button type="button" class="nibiru-uni-chip ${u.id === activeId ? 'active' : ''}" style="--uni-color:${u.color}" data-uni="${u.id}">
        <span class="nibiru-uni-day">${u.day}</span>
        <span>${u.title}</span>
      </button>`
    ).join('');
  }

  stripEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.nibiru-uni-chip');
    if (!btn) return;
    const id = btn.dataset.uni;
    if (id === activeId) {
      activeId = null;
      document.documentElement.style.setProperty('--accent', '#ffa0d1');
      copyEl.textContent = 'Select any night to preview its theme across Promenada & Center Stage.';
    } else {
      const uni = WEEKLY_UNIVERSES.find((u) => u.id === id);
      if (uni) {
        activeId = id;
        document.documentElement.style.setProperty('--accent', uni.color);
        copyEl.textContent = uni.desc;
      }
    }
    renderStrip();
  });

  triggerBtn.addEventListener('click', () => setOpen(!open));
  panel.querySelector('[data-uni-close]').addEventListener('click', () => setOpen(false));
  panel.querySelector('[data-uni-stage]').addEventListener('click', () => {
    setOpen(false);
    app.flyToPreset('central-stage');
  });

  renderStrip();
}

async function boot() {
  const app = await createMapApp({
    container: '#app',
    edition: 'nibiru',
    title: 'NIBIRU',
    subtitle: 'Costinești · Black Sea 2026',
    logoHtml: NIBIRU_LOGO_HTML,
    topSlotHtml: `<button type="button" class="nibiru-nights-btn" aria-expanded="false"><span class="nibiru-nights-dot"></span><span>7 Nights</span></button>`,
    defaultAtmosphere: 'golden',
    homeUrl: '../index.html',
    map2dUrl: '../assets/nibiru-harta-oficiala-2026.webp',
    geojsonUrl: '../data/nibiru-official-geojson.json',
    catalogUrl: '../data/nibiru-official-catalog.json',
    surroundingsUrl: '../data/nibiru-surroundings.json',
    orientationsUrl: '../data/nibiru-orientations.json',
    bundleExtractedUrl: '../data/nibiru-bundle-extracted.json',
    switchEdition: {
      label: 'BEACH, PLEASE!',
      url: '../beach-please/index.html',
    },
    cameraPresets: CAMERA_PRESETS,
    featuredPinIds: FEATURED_PIN_IDS,
    poiOverrides: POI_OVERRIDES,
    palette: {
      accent: '#ffa0d1',
      categories: {
        events: '#e0429e',
        nightlife: '#d870a8',
        entertainment: '#947ae0',
        activities: '#3ca36e',
        food: '#d97b48',
        coffee: '#a87846',
        shopping: '#7aa8d8',
        beauty: '#d97ba8',
        entries: '#d99b38',
        toilets: '#2ba8be',
        medical: '#e04f4f',
        government: '#788496',
        landmark: '#3b9cd8',
      },
    },
  });

  mountWeeklyUniversesWidget(app);
  window.__nibiruMapApp = app;
}

boot().catch((err) => {
  console.error('Failed to initialize NIBIRU 3D Map:', err);
  const status = document.querySelector('.hud-loader-status');
  if (status) {
    status.textContent = `Could not load NIBIRU 3D Map: ${err.message}`;
  }
});

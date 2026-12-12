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
 * 8 Verified NIBIRU 2026 Viewpoints (Hotkeys 1–8)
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
    pos: [-96, 36, 48],
    target: [-72, 13, 162],
  },
  {
    id: 'central-stage',
    label: 'Center Stage',
    pos: [88, 38, 22],
    target: [179, 12, -36],
  },
  {
    id: 'promenade',
    label: 'Promenade',
    pos: [-32, 42, 92],
    target: [28, 6, -32],
  },
  {
    id: 'planets-museum',
    label: 'Planets Park',
    pos: [-165, 34, 92],
    target: [-238, 8, 30],
    atmosphere: 'night',
  },
  {
    id: 'ferris-funfair',
    label: 'Ferris Wheel',
    pos: [-72, 48, -42],
    target: [-152, 18, -110],
  },
  {
    id: 'beer-garden',
    label: 'Beer Garden',
    pos: [-142, 32, -148],
    target: [-194, 6, -142],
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
    badge: '30,000 CAP CLUB',
    capacity: '30,000 CAP',
    subtitle: "Open-Air Mega-Club · Galaxia, Nebula X & Retrograde",
    description:
      'Monumental 184 × 133m open-air stadium venue anchored by the iconic concentric planetary portal ring stage (Scena 02) and flanked by twin elevated VIP hospitality decks.',
    highlights: ['30,000 Capacity', 'Concentric Planetary Portal', 'Twin VIP Terraces'],
  },
  'nib-189': {
    name: 'Scena 02 · NIBIRU Arena',
    category: 'events',
    badge: 'CIRCULAR PORTAL STAGE',
    subtitle: 'Monumental Ring Portal & 3-Tier LED Wings',
    description:
      'Signature NIBIRU Arena production stage crowned by a 20m concentric ivory-and-gold planetary portal ring, circular center LED disc, stepped horizontal LED wings, and flanking lighting towers.',
    highlights: ['20m Concentric Ring Portal', '3-Tier Stepped LED Wings', 'Twin Lattice Towers'],
  },
  'nib-009': {
    name: 'Ultra VIP Zone · Arena',
    category: 'events',
    badge: 'ULTRA VIP',
    subtitle: 'Western Elevated Hospitality Terrace',
    description:
      'Two-tier elevated VIP deck flanking the western wing of NIBIRU Arena with private lounge service and unobstructed sightlines to the portal stage.',
    highlights: ['Elevated Sightline', 'Private Bar Service'],
  },
  'nib-010': {
    name: 'BAR 16 · Arena VIP',
    category: 'nightlife',
    badge: 'VIP TERRACE',
    subtitle: 'Eastern Elevated VIP Deck',
    description:
      'Eastern two-tier hospitality terrace inside NIBIRU Arena with express bar service and direct overlook across the Arena floor.',
    highlights: ['Eastern Arena Wing', 'Express Bottle Service'],
  },
  'nib-350': {
    name: 'NIBIRU Center Stage',
    category: 'entertainment',
    badge: 'PROMENADE STAGE',
    capacity: '12,000 CAP',
    subtitle: 'Northeast Promenade Concert Plaza',
    description:
      'Sculptural silver twin-tower concert stage with curved crown arch anchoring the northeastern Promenade for nightly free-entry shows and the 7 weekly thematic universes.',
    highlights: ['Curved Silver Arch', '7 Weekly Universes', 'Promenade Entry'],
  },
  'nib-162': {
    name: 'Berăria NIBIRU by Ursus',
    category: 'nightlife',
    badge: '1,000 SEATS',
    subtitle: 'Northwest Open-Air Beer Hall · 6 Ursus Bars',
    description:
      'Sprawling open-air Ursus beer garden inside Gate 1 with long communal timber picnic tables, crisscross tungsten string lights, and Scena 01 live bandstand.',
    highlights: ['1,000 Table Seats', 'Scena 01 Live Stage', '6 Ursus Bars'],
  },
  'nib-195': {
    name: 'Scena 01 · Berăria Live Stage',
    category: 'entertainment',
    badge: 'LIVE BANDS',
    subtitle: 'Ursus Beer Garden Concert Stage',
    description:
      'Pitched-roof live-music stage inside Berăria NIBIRU hosting nightly acoustic pop, Balkan brass, and live band sets.',
    highlights: ['Nightly Live Ensembles', 'Twin LED Totems'],
  },
  'nib-002': {
    name: 'Hype Play',
    category: 'activities',
    badge: 'FAMILY MEGA-PARK',
    capacity: '5,000 SQM',
    subtitle: 'White Geodesic Dome · Climbing & VR Arcade',
    description:
      'Landmark coastal family entertainment hub beside Gate 2 anchored by its signature 19m white geodesic igloo dome, interactive LED floors, and outdoor climbing structure.',
    highlights: ['White Geodesic Igloo', 'Interactive LED Arena', '5,000 sqm Complex'],
  },
  'nib-004': {
    name: 'Mina Square',
    category: 'entertainment',
    badge: 'IMMERSIVE ART',
    subtitle: 'MINA Museum of Immersive New Art',
    description:
      'Contemporary visual art pavilion in the eastern central plaza hosting 360° projections beside Nibiru Space Theater.',
    highlights: ['360° Visual Art', 'Next to Space Theater'],
  },
  'nib-405': {
    name: 'NIBIRU Space Theater',
    category: 'entertainment',
    badge: 'OPEN-AIR THEATER',
    subtitle: 'Cinema, Musicals & Audiovisual Shows',
    description:
      'Dark-box theatrical & cinema pavilion next to Mina Square presenting evening screenings, musicals, and audiovisual performances.',
    highlights: ['Seaside Cinema', 'Theatre & Musicals'],
  },
  'nib-075': {
    name: 'The Fool · Summer Comedy Club',
    category: 'entertainment',
    badge: '500 SEATS',
    subtitle: 'Open-Air Stand-Up Comedy Amphitheater',
    description:
      'Open-air sandy amphitheater hosting top Romanian stand-up comedians, Roast Battles, and summer improv nights.',
    highlights: ['Top Stand-Up Acts', '500-Seat Amphitheater'],
  },
  'nib-006': {
    name: 'Roata Panoramică · 40m Ferris Wheel',
    category: 'entertainment',
    badge: '40M LANDMARK',
    subtitle: 'Coastal Observation Wheel · NW Park',
    description:
      '40-meter white panoramic observation wheel with 18 gondolas offering sunset and night panoramas across Costinești, Tuzla, and the Black Sea.',
    highlights: ['40m Peak Height', '18 Gondolas', 'Black Sea Horizon'],
  },
  'nib-157': {
    name: 'Parc de distracții · VMax',
    category: 'activities',
    badge: 'FUNFAIR',
    subtitle: 'Amusement Rides, Karting & Midway',
    description:
      'Northwestern carnival district combining VMax karting with Pendul, Fly Tower, and Enterprise thrill rides.',
    highlights: ['Pendul & Fly Tower', 'Enterprise Centrifuge', 'VMax Pavilion'],
  },
  'nib-003': {
    name: 'Tiroliana LIDL · Launch Tower #1',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: 'Aerial Zipline Platform',
    description:
      'Elevated steel zipline tower launching riders diagonally over the central Promenade toward Tower #2.',
    highlights: ['Aerial Promenade Crossing', 'Powered by LIDL'],
  },
  'nib-005': {
    name: 'Tiroliana LIDL · Landing Tower #2',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: 'North-West Sports District Tower',
    description:
      'Landing receiver tower connecting the diagonal zipline run beside BT Basketball and LIDL Padel Courts.',
    highlights: ['Sports District Link', 'Powered by LIDL'],
  },
  'nib-053': {
    name: 'LIDL Supermarket',
    category: 'shopping',
    badge: 'SUPERMARKET',
    subtitle: 'Full-Scale Resort Market · East Promenade',
    description:
      'Full-scale LIDL store inside the resort offering chilled drinks, fresh bakery, and summer essentials at everyday store prices.',
    highlights: ['Everyday Prices', 'Fresh Bakery & Drinks'],
  },
  'nib-140': {
    name: 'Energy Games Roller Rink',
    category: 'activities',
    badge: 'ROLLER SKATING',
    subtitle: 'Open-Air Skating Oval · West Promenade',
    description:
      'Open-air roller skating track with on-site rentals and evening DJ sessions.',
    highlights: ['Open-Air Oval', 'Skate Rentals'],
  },
  'nib-145': {
    name: 'Basketball Court by BT',
    category: 'activities',
    badge: 'SPORTS',
    subtitle: 'Full-Size Floodlit Outdoor Court',
    description:
      'Tournament acrylic 3x3 and full-court basketball arena in the central sports district.',
    highlights: ['Floodlit Court', '3x3 Tournaments'],
  },
  'nib-146': {
    name: 'LIDL Padel Court 1',
    category: 'activities',
    badge: 'PADEL',
    subtitle: 'Glass-Walled Tournament Court',
    description: 'Panoramic glass padel court with turf surface and equipment rental.',
    highlights: ['Glass Enclosure', 'Racket Rental'],
  },
  'nib-147': {
    name: 'LIDL Padel Court 2',
    category: 'activities',
    badge: 'PADEL',
    subtitle: 'Glass-Walled Tournament Court',
    description: 'Adjacent panoramic glass padel court in the north-central sports cluster.',
    highlights: ['Glass Enclosure', 'Evening Matches'],
  },
  'nib-planet': {
    name: 'Muzeul Planetelor',
    category: 'entertainment',
    badge: '21 SPHERES',
    subtitle: 'Illuminated Solar System Park · SW Lawn',
    description:
      'Open-air astronomical garden featuring 21 scaled planetary spheres and the monumental ringed Nibiru centerpiece across the southwest lawn.',
    highlights: ['21 Planetary Spheres', 'Ringed Centerpiece', 'SW Green Lawn'],
  },
  'nib-156': {
    name: 'Poarta Acces 1 · Nord',
    category: 'entries',
    badge: 'MAIN GATE',
    subtitle: 'Parking, Bus Hub, Railway & Camping Entry',
    description:
      'Primary northwest resort gate linking Parking 1 & 2, Bus Hub, railway crossing, and NIBIRU Camping.',
    highlights: ['Fast Lane', 'Bus & Parking Link'],
  },
  'nib-008': {
    name: 'Poarta Acces 2 · Sud',
    category: 'entries',
    badge: 'COSTINEȘTI GATE',
    subtitle: 'Str. Henri Coandă & Str. Emil Costinescu',
    description:
      'Southeast entrance welcoming visitors from Costinești beachfront beside Hype Play and NIBIRU Arena.',
    highlights: ['Costinești Access', 'Fast Lane'],
  },
  'nib-095': {
    name: 'Cort Medical · Spital',
    category: 'medical',
    badge: '24/7 MEDICAL',
    subtitle: 'Field Hospital & Emergency Triage',
    description:
      'Round-the-clock emergency medical compound along the western perimeter with ambulance access.',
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
      'The historic 131m Greek cargo vessel grounded offshore in the Black Sea southeast of NIBIRU — rendered directly from its true OpenStreetMap hull footprint.',
    highlights: ['131m Shipwreck Hull', 'True GPS Coordinates', 'Costinești Icon'],
  },
};

const FEATURED_PIN_IDS = [
  'nib-155',
  'nib-350',
  'nib-162',
  'nib-002',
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

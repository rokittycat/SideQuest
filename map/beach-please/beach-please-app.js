import { createMapApp } from '../shared/map-engine.js';

const BEACH_PLEASE_LOGO_HTML = `
  <div class="bp-brand-lockup">
    <span class="bp-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M13.5 3L5.5 13.5H11.5L9.5 21L18.5 10.5H12.5L13.5 3Z" fill="#00FF00" />
      </svg>
    </span>
    <div>
      <div class="bp-wordmark">BEACH, PLEASE!</div>
      <div class="bp-brand-sub">8–12 July 2026 · Costinești</div>
    </div>
  </div>
`;

/**
 * 2026 BEACH, PLEASE! SW Main Stage, Golden Circle & 3-Tier West VIP Platform
 * Metadata linked cleanly to structures-builder.js geometry (bp-main-stage, bp-golden-circle, bp-vip-west).
 */
const EXTRA_LANDMARKS = [
  {
    id: 'bp-main-stage',
    name: 'MAIN STAGE',
    category: 'events',
    badge: '1,100 M² LED · 70,000+ SCAFFOLD PIECES',
    capacity: '110,000 CAP',
    subtitle: 'SW Festival Lawn · Facing NNE Across Golden Circle',
    description:
      'Colossal 8-bay cantilevered chevron steel mega-stage (>104m wide, 1,100 m² LED screens, 36m catwalk & octagonal B-stage) hosting Playboi Carti, Future, Don Toliver, Tyla, Yeat, Quavo, and Ski Mask the Slump God.',
    highlights: [
      'Playboi Carti · Future · Don Toliver',
      'Yeat · Tyla · Quavo',
      '36m Catwalk + Octagonal B-Stage',
      '1,100 m² Panoramic LED',
    ],
  },
  {
    id: 'bp-golden-circle',
    name: 'GOLDEN CIRCLE & FOH',
    category: 'events',
    badge: 'FRONT PIT + 4 DELAY TOWERS',
    subtitle: 'Trapezoidal Front Pit · Fast Lane Entry',
    description:
      'Dedicated trapezoidal pit directly in front of the Main Stage catwalk and B-stage, backed by the 2-story FOH control booth and four symmetrical audio/lighting delay towers across the main lawn.',
    highlights: [
      'Closest Stage & Catwalk Sightline',
      '2-Story FOH Control Booth',
      '4 Mid-Field Delay Towers',
      'Fast Lane Entry',
    ],
  },
  {
    id: 'bp-vip-west',
    name: 'ULTRA VIP & VIP WEST PLATFORM',
    category: 'events',
    badge: '3-TIER TERRACE',
    capacity: '92M ELEVATED DECK',
    subtitle: 'West Flank Parallel to Railway · Facing Main Stage',
    description:
      'Monumental 3-tier elevated stadium deck along the western lawn corridor featuring warm gold-slat fascia, glass balustrades, reserved lounge tables, backlit VIP cocktail bars, and overhead tungsten string lights.',
    highlights: [
      '3 Stepped Viewing Tiers',
      'Reserved Bottle Service Tables',
      'Private Bars & Restrooms',
      'Direct Main Stage & Pit Vista',
    ],
  },
];

/**
 * Authentic 2026 BEACH, PLEASE! POI Overrides (no outdated 2023–2024 stages)
 */
const FESTIVAL_POI_OVERRIDES = {
  'nib-189': {
    name: 'NIBIRU ARENA STAGE',
    category: 'events',
    badge: 'STAGE 3 · ARENA',
    capacity: '30,000 CAP',
    subtitle: 'Circular Portal Stage · Electronic & Night Sets',
    description:
      'Official third performance hub of Beach, Please! 2026 inside the Nibiru Arena courtyard, anchored by the concentric ring portal stage for late-night DJ showcases (DJ Andi, Moonsound, Nano, Mentol, Arias) until dawn.',
    highlights: ['Concentric Portal Ring', 'Late-Night DJ Showcase', 'Arena Courtyard'],
  },
  'nib-155': {
    name: 'NIBIRU ARENA COURTYARD',
    category: 'events',
    badge: 'ARENA PERIMETER',
    subtitle: 'Enclosed Night Club Courtyard · Flanking VIP Decks',
    description:
      'Enclosed 30,000-capacity open-air arena precinct west of Hype Play, flanked by twin VIP platforms and FOH sound booth.',
    highlights: ['30,000 Capacity', 'Flanking VIP Decks', 'Direct Main Promenade Link'],
  },
  'nib-350': {
    name: 'THE ESSENCE STAGE',
    category: 'events',
    badge: 'STAGE 2 · ESSENCE',
    capacity: '30,000 CAP',
    subtitle: 'NE Cliffside · Romanian Trap, Day 0 Warm-Up & Guest Acts',
    description:
      'Second-largest festival stage set at the northeast cliffside next to LIDL, featuring twin 21m open truss towers flanking stacked LED cube modules. Hosted Day 0 warm-up (Killa Fonic, Șatra B.E.N.Z., Albert NBN, Petre Ștefan, Rava) plus Gheboasă, La Familia, and OG Eastbull.',
    highlights: [
      'Killa Fonic · Șatra B.E.N.Z.',
      'Albert NBN · Petre Ștefan · Rava',
      'Day 0 Opening Showcase',
      'Stacked Modular LED Cubes',
    ],
  },
  'nib-009': {
    name: 'ARENA ULTRA VIP DECK',
    category: 'events',
    badge: 'ARENA VIP',
    subtitle: 'West Elevated Arena Deck',
    description: 'Elevated multi-tier viewing terrace overlooking Nibiru Arena.',
    highlights: ['Elevated Arena View', 'Private Bar'],
  },
  'nib-010': {
    name: 'ARENA VIP · BAR 16',
    category: 'nightlife',
    badge: 'ARENA VIP',
    subtitle: 'East Elevated Arena Deck',
    description: 'Eastern viewing terrace inside Nibiru Arena.',
    highlights: ['Bottle Service', 'Arena Sightline'],
  },
  'nib-006': {
    name: '40M FERRIS WHEEL',
    category: 'entertainment',
    badge: '40M SKY VIEW',
    subtitle: 'Central-West Observation Wheel',
    description:
      'Iconic 40m white panoramic wheel standing directly across the Main Stage lawn — delivering aerial vistas over Main Stage, Golden Circle, Essence Stage, and the Black Sea.',
    highlights: ['40m Height', 'Main Stage Panorama', '18 Gondolas'],
  },
  'nib-157': {
    name: 'FUNFAIR & THRILL RIDES',
    category: 'entertainment',
    badge: 'CARNIVAL ZONE',
    subtitle: 'Pendul · Fly Tower · Enterprise · VMax',
    description:
      'Northwest festival funfair inside Gate 1 featuring Pendul, Fly Tower freefall, Enterprise centrifuge, and VMax pavilion.',
    highlights: ['Pendul', 'Fly Tower', 'Enterprise'],
  },
  'nib-002': {
    name: 'HYPE PLAY · GEODESIC ARENA',
    category: 'activities',
    badge: 'GEODESIC DOME',
    subtitle: 'White Igloo Dome & Activity Park · SE Gate 2',
    description:
      'Large activity park and white geodesic igloo dome next to SE Costinești Gate 2.',
    highlights: ['Geodesic Dome', 'Interactive Floor', 'Near Gate 2'],
  },
  'nib-053': {
    name: 'LIDL FESTIVAL SUPERMARKET',
    category: 'shopping',
    badge: 'REGULAR PRICES',
    subtitle: 'Seafront Pop-Up Market · Near Essence Stage',
    description:
      'Full-scale >1,000 m² festival LIDL supermarket offering cold drinks, fresh bakery, fruit, and festival essentials at regular retail prices.',
    highlights: ['Regular Store Prices', 'Cold Drinks & Bakery', 'ASAP Recycling'],
  },
  'nib-156': {
    name: 'GATE 1 · NW MAIN ENTRANCE',
    category: 'entries',
    badge: 'MAIN ENTRY + FAST LANE',
    subtitle: '200m from Camping · Parking, Bus Hub & Rail Link',
    description:
      'Primary northwest festival entrance with General Access and Fast Lane (Acces Rapid) gates, nominal ID wristband check-in, cashless Top-Up, and Fanbox lockers.',
    highlights: ['200m to Camping', 'Fast Lane Gates', 'Cashless Top-Up'],
  },
  'nib-008': {
    name: 'GATE 2 · SE COSTINEȘTI ENTRANCE',
    category: 'entries',
    badge: 'SEAFRONT ENTRY',
    subtitle: 'Str. Henri Coandă & Str. Emil Costinescu',
    description:
      'Southeastern festival gate welcoming attendees from Costinești resort and southern hotels.',
    highlights: ['Costinești Access', 'Fast Lane Screening'],
  },
  'nib-095': {
    name: 'FESTIVAL HOSPITAL (SPITAL)',
    category: 'medical',
    badge: '24/7 EMERGENCY',
    subtitle: 'Field Hospital · Red Cross · Ambulance Bay',
    description:
      '24/7 on-site festival medical compound staffed by emergency doctors and Romanian Red Cross immediately north of the West VIP Platform.',
    highlights: ['24/7 Emergency Team', 'Ambulance Corridor'],
  },
  'nib-351': {
    name: 'OFFICIAL CAMPING VILLAGE',
    category: 'activities',
    badge: '200M FROM GATE 1',
    subtitle: 'Pre-Pitched · Glamping · Squad Cabins · RV Camp',
    description:
      'Official Beach, Please! camping village 200m north of Gate 1 toward Tuzla, offering pre-pitched tents, glamping tents, campervan plots, showers, flush toilets, food, and 24/7 security.',
    highlights: ['200m to Main Gates', 'Glamping & Pre-Pitched', 'Showers & Lockers'],
  },
  'nib-401': {
    name: 'SHUTTLE BUS TERMINAL',
    category: 'entries',
    badge: '24/7 SHUTTLES',
    subtitle: 'Coastal Loop & Bucharest OTP Airport Buses',
    description:
      'Non-stop coastal shuttle bus hub west of the railway linking Costinești, Constanța, Mangalia, and Bucharest Otopeni (OTP).',
    highlights: ['24/7 Shuttles', 'OTP Airport Line'],
  },
  'nib-402': {
    name: 'FESTIVAL PARKING 1',
    category: 'entries',
    badge: 'DN39 LOT',
    subtitle: 'Primary Car Park · West of Railway',
    description: 'Primary festival car park directly off DN39 highway.',
    highlights: ['DN39 Direct Entry', 'Walk to Gate 1'],
  },
  'nib-403': {
    name: 'FESTIVAL PARKING 2',
    category: 'entries',
    badge: 'DN39 OVERFLOW',
    subtitle: 'Secondary Car Park · West Corridor',
    description: 'High-capacity overflow car park supporting peak festival attendance.',
    highlights: ['Peak Weekend Capacity'],
  },
  heliport: {
    name: 'VIP HELIPORT',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'West Railway Corridor',
    description: 'Concrete helipad between Parking 1 and the Shuttle Bus Terminal.',
    highlights: ['Artist & VIP Transfers', 'Medical Airlift'],
  },
  'epava-evanghelia': {
    name: 'EPAVA EVANGHELIA',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: '1968 Shipwreck · Offshore SE',
    description: 'Historic 131m Greek cargo shipwreck resting offshore in the Black Sea.',
    highlights: ['131m Hull', 'Black Sea Horizon'],
  },
};

/**
 * 8 Curated BEACH, PLEASE! 2026 Camera Viewpoints (verified Three.js coordinates)
 */
const FESTIVAL_CAMERA_PRESETS = [
  {
    id: 'overview',
    label: 'Overview',
    pos: [-395, 215, 265],
    target: [-95, 10, -5],
  },
  {
    id: 'main-stage',
    label: 'Main Stage',
    pos: [-176, 36, -34],
    target: [-232, 16, 86],
  },
  {
    id: 'golden-circle',
    label: 'Golden Circle',
    pos: [-198, 22, 6],
    target: [-232, 12, 82],
  },
  {
    id: 'west-vip',
    label: 'West VIP',
    pos: [-278, 24, -18],
    target: [-215, 12, 68],
  },
  {
    id: 'nibiru-arena',
    label: 'Nibiru Arena',
    pos: [-94, 34, 46],
    target: [-72, 14, 158],
  },
  {
    id: 'essence-stage',
    label: 'Essence Stage',
    pos: [95, 34, -4],
    target: [179, 13, -36],
  },
  {
    id: 'promenade',
    label: 'Promenade',
    pos: [-32, 42, 86],
    target: [25, 6, -32],
  },
  {
    id: 'camping',
    label: 'Camping',
    pos: [-230, 120, -185],
    target: [95, 4, -335],
  },
];

const FEATURED_PIN_IDS = [
  'bp-main-stage',
  'bp-golden-circle',
  'bp-vip-west',
  'nib-350',
  'nib-189',
  'nib-006',
  'nib-156',
  'nib-008',
  'nib-095',
  'nib-351',
  'nib-053',
  'epava-evanghelia',
];

const FESTIVAL_ATMOSPHERE = {
  night: {
    skyTop: '#030408',
    skyMid: '#090b14',
    skyHorizon: '#141724',
    fogColor: '#07090e',
    fogDensity: 0.00034,
    sunColor: '#a4bfff',
    sunIntensity: 0.88,
    sunPos: [280, 280, -240],
    hemiSky: '#3b4a6e',
    hemiGround: '#101216',
    hemiIntensity: 0.64,
    fillColor: '#7a94bd',
    fillIntensity: 0.28,
    exposure: 1.04,
    starOpacity: 0.9,
    emissiveFactor: 0.95,
    beamOpacity: 0.65,
    fireworks: true,
    celestialColor: '#e0ecff',
  },
  golden: {
    skyTop: '#1d2448',
    skyMid: '#ab6068',
    skyHorizon: '#eead70',
    fogColor: '#cf926e',
    fogDensity: 0.00032,
    sunColor: '#ffb56b',
    sunIntensity: 2.35,
    sunPos: [-480, 118, 120],
    hemiSky: '#ffc08c',
    hemiGround: '#3d3345',
    hemiIntensity: 0.85,
    fillColor: '#8aa4d4',
    fillIntensity: 0.4,
    exposure: 1.02,
    starOpacity: 0.16,
    emissiveFactor: 0.45,
    beamOpacity: 0.24,
    fireworks: false,
    celestialColor: '#ffd480',
  },
  day: {
    skyTop: '#2373c4',
    skyMid: '#7bc3f2',
    skyHorizon: '#e4f1fb',
    fogColor: '#d6e9f7',
    fogDensity: 0.00022,
    sunColor: '#fff8ea',
    sunIntensity: 2.45,
    sunPos: [290, 440, 190],
    hemiSky: '#c6e5ff',
    hemiGround: '#6c7265',
    hemiIntensity: 0.98,
    fillColor: '#b7daff',
    fillIntensity: 0.36,
    exposure: 1.04,
    starOpacity: 0.0,
    emissiveFactor: 0.03,
    beamOpacity: 0.0,
    fireworks: false,
    celestialColor: '#fffbe8',
  },
};

const FESTIVAL_PALETTE = {
  accent: '#00ff00',
  categories: {
    events: '#00dd00',
    nightlife: '#c948df',
    entertainment: '#2aa4d8',
    activities: '#38b54a',
    food: '#d97236',
    coffee: '#a8703f',
    shopping: '#8b5cf6',
    beauty: '#db4b8c',
    entries: '#eab308',
    medical: '#ff453a',
    toilets: '#0891b2',
    government: '#64748b',
    landmark: '#38bdf8',
  },
};

createMapApp({
  container: '#app',
  edition: 'beach-please',
  title: 'BEACH, PLEASE!',
  subtitle: '8–12 July 2026 · Costinești',
  defaultAtmosphere: 'night',
  homeUrl: '../index.html',
  map2dUrl: '../assets/beach-please-map-2026.webp',
  geojsonUrl: '../data/nibiru-official-geojson.json',
  catalogUrl: '../data/nibiru-official-catalog.json',
  surroundingsUrl: '../data/nibiru-surroundings.json',
  orientationsUrl: '../data/nibiru-orientations.json',
  logoHtml: BEACH_PLEASE_LOGO_HTML,
  switchEdition: {
    label: 'NIBIRU',
    url: '../nibiru/index.html',
  },
  categoryOrder: [
    'events',
    'nightlife',
    'entertainment',
    'activities',
    'food',
    'coffee',
    'shopping',
    'entries',
    'medical',
    'toilets',
    'government',
    'beauty',
    'landmark',
  ],
  palette: FESTIVAL_PALETTE,
  atmosphere: FESTIVAL_ATMOSPHERE,
  extraLandmarks: EXTRA_LANDMARKS,
  poiOverrides: FESTIVAL_POI_OVERRIDES,
  featuredPinIds: FEATURED_PIN_IDS,
  cameraPresets: FESTIVAL_CAMERA_PRESETS,
}).catch((err) => {
  console.error('[BEACH, PLEASE! 3D Map] Initialization failed:', err);
  const statusEl = document.querySelector('.hud-loader-status');
  if (statusEl) {
    statusEl.textContent = `Load error: ${err?.message || 'Unable to initialize 3D map'}`;
  }
});

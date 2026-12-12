import { createMapApp } from '../shared/map-engine.js';

/**
 * Official BEACH, PLEASE! Festival Brutalist Wordmark Lockup
 * Stacked industrial display typography with electric acid-green (#00FF00) lightning/wave slash.
 */
const BEACH_PLEASE_LOGO_HTML = `
  <div class="bp-brand-lockup" aria-label="BEACH, PLEASE! Official Festival 3D Map">
    <svg class="bp-brand-svg" viewBox="0 0 218 44" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-hidden="true">
      <rect x="0.75" y="0.75" width="38.5" height="42.5" rx="3" fill="#050505" stroke="#00FF00" stroke-width="1.5" />
      <path d="M23.5 6L10 23.5H19.5L16.5 38L30 20.5H20.5L23.5 6Z" fill="#00FF00" />
      <path d="M5 33.5C11 30.2 15.5 35.8 21.5 32.5C27 29.5 31 33.5 35 31.2" stroke="#E24CF8" stroke-width="2" stroke-linecap="square" />
      <text x="49" y="21" fill="#FFFFFF" font-family="Anton, Impact, sans-serif" font-size="22" letter-spacing="1.2">BEACH, PLEASE!</text>
      <rect x="49" y="26.5" width="166" height="2" fill="url(#bpSlashGrad)" />
      <text x="49" y="40" fill="#73F84C" font-family="Montserrat, sans-serif" font-size="9.5" font-weight="900" letter-spacing="2.4">FESTIVAL 3D · COSTINEȘTI</text>
      <defs>
        <linearGradient id="bpSlashGrad" x1="49" y1="27.5" x2="215" y2="27.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#00FF00" />
          <stop offset="62%" stop-color="#E24CF8" />
          <stop offset="100%" stop-color="#FFC94D" />
        </linearGradient>
      </defs>
    </svg>
    <div class="bp-brand-meta">
      <div class="bp-brand-badge-row">
        <span class="bp-live-dot"></span>
        <span class="bp-brand-tag">WORLD'S LARGEST HIP-HOP FESTIVAL</span>
      </div>
      <span class="bp-brand-sub">BLACK SEA · 21 HA · 749 GPS FEATURES</span>
    </div>
  </div>
`;

/**
 * Live High-Voltage Festival Ticker Strip
 */
const FESTIVAL_TICKER_ITEMS = [
  "BEACH, PLEASE! COSTINEȘTI · WORLD'S LARGEST HIP-HOP FESTIVAL",
  '600,000+ VISITS · 5 DAYS · 21 HECTARES ON THE BLACK SEA',
  '130M MAIN STAGE · 1,100 SQM LED · CLAYPAKY SKYLOS BEAMS',
  'MAIN STAGE · ESSENCE STAGE · TRAM STAGE · RAPSTALGIA',
  'GOLDEN CIRCLE · ULTRA VIP WEST DECK · VIP EAST DECK',
  'OFFICIAL CAMPING 200M FROM GATE 1 · SHUTTLES 24/7',
];

/**
 * Extra BEACH, PLEASE! Festival 3D Landmarks
 * Placed on verified open plazas in real-world Three.js XZ meters (+X East, -Z North, +Z South).
 */
const EXTRA_LANDMARKS = [
  {
    id: 'bp-tram-stage',
    kind: 'tram-stage',
    name: 'TRAM STAGE',
    category: 'events',
    badge: '360° DJ BOOTH',
    capacity: '5,000–8,000 CAP',
    subtitle: 'Electronic · House · Techno · Bass · Central Park',
    description:
      'Signature Beach, Please! vintage urban tram carriage wrapped in neon street graffiti and retrofitted into a 360° open-air DJ booth with line-array towers, catenary laser arch, and late-night club sets.',
    highlights: [
      'Graffiti Vintage Tram',
      '360° Dancefloor',
      'House & Techno Sets',
      'Neon Catenary Arch',
      'GA Included',
    ],
    x: -118,
    z: -14,
    width: 18,
    depth: 10,
    height: 8,
    rotationY: 0.45,
    color: '#E24CF8',
  },
  {
    id: 'bp-rapstalgia-stage',
    kind: 'rapstalgia-stage',
    name: 'RAPSTALGIA STAGE',
    category: 'events',
    badge: '2000s THROWBACK',
    capacity: '8,000–12,000 CAP',
    subtitle: 'Golden-Era Hip-Hop & Classic Rap Anthems · East-Central Plaza',
    description:
      'High-voltage golden-era hip-hop throwback arena anchored by a monumental glowing boombox speaker rig, twin illuminated sub-woofers, and non-stop 2000s rap classics buffered acoustically from Main & Essence.',
    highlights: [
      'Giant Boombox Rig',
      '2000s Hip-Hop Classics',
      'Gold & Magenta Lasers',
      'Open-Air Plaza Floor',
      'GA Included',
    ],
    x: 20,
    z: 74,
    width: 22,
    depth: 12,
    height: 11,
    rotationY: -1.91,
    color: '#FFC94D',
  },
  {
    id: 'bp-backstage-village',
    kind: 'backstage-village',
    name: 'BACKSTAGE & ARTIST VILLAGE',
    category: 'events',
    badge: 'ARTISTS ONLY',
    capacity: 'RESTRICTED ZONE',
    subtitle: 'Headliner Compound · Green Rooms · Production Load-In',
    description:
      'Fenced high-security artist village directly behind the Main Stage off Str. Henri Coandă, featuring luxury hospitality trailers, private green rooms, backstage lounge tables, and headliner transfer lanes.',
    highlights: [
      'Artist Hospitality Trailers',
      'Backstage Lounge Tables',
      'Main Stage Load-In',
      'AAA Wristband Required',
    ],
    x: -75,
    z: 214,
    width: 48,
    depth: 24,
    height: 5,
    rotationY: -0.35,
    color: '#FFC94D',
  },
];

/**
 * Comprehensive Beach, Please! Festival POI Rebranding & Real-World Metadata
 */
const FESTIVAL_POI_OVERRIDES = {
  'nib-189': {
    name: 'MAIN STAGE',
    category: 'events',
    badge: '130M MEGA-STAGE',
    capacity: '110,000 CAP',
    subtitle: 'Global Hip-Hop & Trap Headliners · 1,100 m² LED · Claypaky Skylos',
    description:
      'Colossal 130m-wide, 30m-tall brutalist steel scaffolding mega-stage (>70,000 scaffolding pieces) featuring a 1,100 m² UHD panoramic LED cliff, twin IMAG wings, Claypaky Skylos sky-piercing searchlights, synchronized lasers, CO2 cryo jets, and flame pyro columns facing North into the Main Arena.',
    highlights: [
      'Travis Scott · A$AP Rocky',
      'Playboi Carti · Future',
      'Don Toliver · Yeat',
      '21 Savage · Young Thug',
      '1,100 m² LED Wall',
      'Claypaky Skylos Beams',
    ],
  },
  'nib-155': {
    name: 'MAIN STAGE ARENA · GA & GOLDEN CIRCLE',
    category: 'events',
    badge: 'FRONT PIT + LAWN',
    capacity: '110,000 FANS',
    subtitle: 'Golden Circle Pit · General Access (GA / GA+) · FOH Tower',
    description:
      'Massive coastal mosh-pit and standing arena lawn facing the 130m Main Stage. Directly in front of the stage catwalk sits the high-energy Golden Circle front pit (Fast Lane access), backed by the 80,000+ General Access lawn, central FOH sound/lighting tower, and stadium delay speaker arrays.',
    highlights: [
      'Golden Circle Front Pit',
      'General Access (GA / GA+)',
      'Central FOH Control Tower',
      'Delay Audio Arrays',
      'Flanked by Ultra VIP & VIP',
    ],
  },
  'nib-009': {
    name: 'ULTRA VIP WEST DECK · GLO BELLEVIEW',
    category: 'events',
    badge: 'ULTRA VIP TIER',
    capacity: 'ELEVATED DECK',
    subtitle: 'Multi-Tier West Flank · Reserved Tables · Private Bars & Lounge',
    description:
      'Flagship multi-tier elevated scaffolding deck flanking the West side of Main Stage alongside the Glo BELLEVIEW lounge. Designed for Ultra VIP & Ultra VIP + Golden Circle pass holders with reserved bottle-service tables, unobstructed Main Stage sightlines, dedicated bars, and private restrooms.',
    highlights: [
      'Ultra VIP + Golden Circle',
      'Glo BELLEVIEW Lounge',
      'Reserved VIP Tables',
      'Elevated West Sightline',
      'Private Bars & Restrooms',
    ],
  },
  'nib-010': {
    name: 'VIP EAST DECK · BAR 16 VIP',
    category: 'events',
    badge: 'VIP TIER',
    capacity: 'ELEVATED DECK',
    subtitle: 'East Flank Elevated Viewing Platform · Private VIP Bars',
    description:
      'Elevated steel viewing terrace flanking the East side of Main Stage (Bar 16 · VIP) offering panoramic aerial views over the Golden Circle mosh-pit, express bottle & cocktail bars, shaded lounge seating, and adjacent VIP restrooms.',
    highlights: [
      'VIP / Premium VIP Access',
      'Bar 16 Private Deck',
      'Elevated East Sightline',
      'Dedicated VIP Restrooms',
      'Fast Lane Entry',
    ],
  },
  'nib-350': {
    name: 'ESSENCE STAGE',
    category: 'events',
    badge: 'TRAP & UNDERGROUND',
    capacity: '30,000 CAP',
    subtitle: 'NE Seafront Stage · Romanian Trap, Supporting Acts & Day 0 Warm-Up',
    description:
      'Second-largest festival stage set on the northeast seafront cliff pad facing southwest into the central promenade. Armed with heavy black truss rigging, 280 m² LED screens, aggressive electric magenta (#E24CF8) strobe arrays, and the Black Sea directly behind the booth.',
    highlights: [
      'Killa Fonic · Șatra B.E.N.Z.',
      'Albert NBN · RAVA',
      'Ian · Azteca · Oscar',
      'Day 0 Official Warm-Up',
      'Black Sea Cliff Backdrop',
    ],
  },
  'nib-162': {
    name: 'BERĂRIA BY URSUS · BEER GARDEN',
    category: 'nightlife',
    badge: '1,000 SEATS',
    capacity: '2,500 CAP',
    subtitle: 'Open-Air Beer Hall & Pre-Party Hub · Inside NW Gate 1',
    description:
      'Sprawling 1,000-seat open-air wooden beer garden powered by URSUS just inside Main Entrance Gate 1, lined with long communal picnic tables, festoon canopy lights, cold draft taps, and live pre-headliner energy.',
    highlights: ['Powered by URSUS', '1,000 Picnic Seats', 'Draft Beer Bars', 'Festoon Night Lighting'],
  },
  'nib-195': {
    name: 'BEER GARDEN LIVE STAGE',
    category: 'events',
    badge: 'LIVE BANDS',
    capacity: '2,500 CAP',
    subtitle: 'Covered Concert Bandstand · Pop, Rock & Daytime Warm-Up',
    description:
      'Covered live concert bandstand facing East across the Berăria by URSUS beer garden, hosting Romanian live bands, acoustic jams, and afternoon crowd warm-up sets before Main Stage doors explode.',
    highlights: ['Live Romanian Bands', 'Afternoon Sets', 'Ursus Beer Garden View', 'GA Included'],
  },
  'nib-006': {
    name: '40M FERRIS WHEEL (ROATA PANORAMICĂ)',
    category: 'entertainment',
    badge: '40M LANDMARK',
    capacity: '360° SKY VIEW',
    subtitle: 'Illuminated Observation Wheel · Central-West Park',
    description:
      'Iconic 40-meter neon-lit panoramic observation wheel rising above the festival park, delivering unmatched nighttime aerial views across the Main Stage laser canopy, Essence Stage, Funfair, and Black Sea fireworks.',
    highlights: ['40m Peak Elevation', 'Main Stage & Sea Views', 'Neon LED Spokes', 'Festival Photo Icon'],
  },
  'nib-157': {
    name: 'FESTIVAL FUNFAIR & CARNIVAL',
    category: 'entertainment',
    badge: 'THRILL RIDES',
    subtitle: 'Neon Night Carnival · Pendul · Fly Tower · Enterprise',
    description:
      'High-adrenaline illuminated night carnival immediately inside NW Main Gate 1, packed with extreme thrill rides, carnival prize booths, neon arcade games, and late-night festival fairground lights.',
    highlights: ['Pendul Thrill Ride', 'Fly Tower Drop', 'Enterprise Spinner', 'Carnival Games'],
  },
  'nib-318': {
    name: 'PENDUL THRILL RIDE',
    category: 'entertainment',
    badge: 'EXTREME RIDE',
    subtitle: 'Giant Swinging Pendulum · NW Funfair Zone',
    description:
      'Massive glowing pendulum swing launching riders high over the NW festival carnival with panoramic views of Main Entrance Gate 1 and the Ferris Wheel.',
    highlights: ['High-G Swing', 'Neon Gondola', 'NW Carnival'],
  },
  'nib-319': {
    name: 'FLY TOWER FREEFALL',
    category: 'entertainment',
    badge: 'ADRENALINE',
    subtitle: 'Vertical Drop Tower · NW Funfair Zone',
    description:
      'Towering vertical freefall drop attraction lifting riders above the carnival roofline for a split-second view of the Black Sea before plunging back into the rave.',
    highlights: ['Freefall Drop', 'Festival Skyline View', 'NW Carnival'],
  },
  'nib-320': {
    name: 'ENTERPRISE SPINNER',
    category: 'entertainment',
    badge: 'CARNIVAL ICON',
    subtitle: 'Vertical Rotating Thrill Wheel · NW Funfair Zone',
    description:
      'Classic high-speed tilting centrifuge carousel lit in neon festival strobes right beside the NW Entrance promenade.',
    highlights: ['90° Vertical Tilt', 'Neon Strobe Ring', 'NW Carnival'],
  },
  'nib-002': {
    name: 'HYPE PLAY & ACTIVATION PARK',
    category: 'activities',
    badge: '3,500 M² ARENA',
    subtitle: 'Extreme Play · Urban Activations · SE Main Stage Corridor',
    description:
      '3,500 m² interactive urban play, climbing, ninja obstacle, and brand activation compound positioned right between the VIP East Deck and SE Costinești Gate 2.',
    highlights: ['3,500 m² Play Zone', 'Climbing & Ninja Course', 'Brand Pop-Ups', 'Near SE Gate 2'],
  },
  'nib-053': {
    name: 'LIDL FESTIVAL SUPERMARKET',
    category: 'shopping',
    badge: 'REGULAR PRICES',
    capacity: '>1,000 M² STORE',
    subtitle: 'Seafront Pop-Up Supermarket · Str. Emil Costinescu',
    description:
      'Full-scale >1,000 m² custom Beach, Please! pop-up Lidl supermarket along the eastern seafront cliff road offering regular supermarket prices, fresh bakery, ice-cold drinks, fruit, cooling mist lounge, and the gamified ASAP Recycling activation.',
    highlights: ['Regular Store Prices', 'Fresh Bakery & Drinks', 'Cooling Lounge', 'ASAP Recycling Hub'],
  },
  'nib-156': {
    name: 'GATE 1 · NW MAIN ENTRANCE & ACCES RAPID',
    category: 'entries',
    badge: 'PRIMARY PORTAL',
    subtitle: 'Acces Rapid Fast Lane · Wristband Check-In · 200m from Camping',
    description:
      'Monumental northwest arrival portal linking Official Camping (200m north) and the railway pedestrian crossing from Parking, Shuttle Bus Terminal, and Heliport. Equipped with GA & Fast Lane (Acces Rapid) lanes, nominal ID Check-In wristband swap, cashless Top-Up booths, Fanbox Lockers, and MAI Police post.',
    highlights: [
      'GA + Acces Rapid Fast Lane',
      '200m to Official Camping',
      'Wristband Check-In & Top-Up',
      'Fanbox Security Lockers',
    ],
  },
  'nib-008': {
    name: 'GATE 2 · SE COSTINEȘTI ENTRANCE',
    category: 'entries',
    badge: 'SEAFRONT PORTAL',
    subtitle: 'Str. Henri Coandă & Str. Emil Costinescu · Acces Rapid',
    description:
      'Major southeastern festival entrance serving pedestrians arriving from Costinești resort, beach hotels, and southern beachfront. Features GA and Acces Rapid Fast Lane screening, wristband check-in, cashless Top-Up, ATMs, and MAI security checkpoint.',
    highlights: [
      'Costinești Beachfront Access',
      'GA + Acces Rapid Fast Lane',
      'Wristband Check-In & ATMs',
      'Direct to Main Stage East',
    ],
  },
  'nib-095': {
    name: 'FESTIVAL HOSPITAL (SPITAL) & RED CROSS',
    category: 'medical',
    badge: '24/7 EMERGENCY',
    subtitle: 'Main Medical Compound · Caravana cu Medici · Red Cross · Ambulance Bay',
    description:
      'Primary on-site festival hospital staffed 24/7 by emergency physicians, Caravana cu Medici, and Romanian Red Cross rescue teams, positioned on the western perimeter for instant ambulance ingress/egress.',
    highlights: ['24/7 Emergency Doctors', 'Romanian Red Cross', 'Caravana cu Medici', 'Dedicated Ambulance Bay'],
  },
  'nib-351': {
    name: 'OFFICIAL BEACH, PLEASE! CAMPING & GLAMPING',
    category: 'activities',
    badge: '24/7 VILLAGE',
    capacity: '200M FROM GATE 1',
    subtitle: 'BYO Tents · Pre-Pitched · Safari Glamping · Squad Cabins · RV Park',
    description:
      'Secured wristband-only official festival camping & glamping community stretching north toward Tuzla just 200m from Gate 1. Features BYO tent plots, pre-pitched 2-person tents, luxury safari glamping domes with real beds, Squad Cabins, RV hookups, hot showers, flush toilets, food trucks, phone charging, lockers, and day sports.',
    highlights: [
      '200m Walk to Gate 1',
      'Safari Glamping & Cabins',
      'BYO & Pre-Pitched Tents',
      '24/7 Security & Showers',
      'Food Trucks & Charging',
    ],
  },
  'nib-401': {
    name: 'FESTIVAL SHUTTLE BUS TERMINAL',
    category: 'entries',
    badge: '24/7 SHUTTLES',
    subtitle: 'Non-Stop Coastal & Airport Buses · West of Railway Crossing',
    description:
      'Dedicated Beach, Please! shuttle bus terminal immediately west of the NW pedestrian railway crossing, operating non-stop day and night routes to Constanța, Gara Costinești, Eforie, Neptun, Olimp, Mangalia, and Bucharest Otopeni Airport (OTP).',
    highlights: [
      '24/7 Non-Stop Shuttles',
      'Constanța & Resort Loop',
      'Bucharest OTP Transfers',
      'Steps to NW Gate 1',
    ],
  },
  'nib-402': {
    name: 'OFFICIAL FESTIVAL PARKING 1',
    category: 'entries',
    badge: 'DN39 ACCESS',
    subtitle: 'Primary Guarded Car Park · West of Railway',
    description:
      'Primary official festival parking compound directly accessible off DN 39 highway with lit pedestrian corridors to the Shuttle Terminal and NW Main Entrance Gate 1.',
    highlights: ['Direct DN 39 Access', '24/7 Lit Lot', 'Walk to Gate 1'],
  },
  'nib-403': {
    name: 'OFFICIAL FESTIVAL PARKING 2',
    category: 'entries',
    badge: 'OVERFLOW LOT',
    subtitle: 'Extended Car & Campervan Parking · West DN39 Corridor',
    description:
      'High-capacity secondary festival parking lot west of the railway corridor handling peak 155,000/day festival weekend arrivals.',
    highlights: ['Peak Day Capacity', 'Direct DN 39 Link', 'Shuttle Access'],
  },
  heliport: {
    name: 'HEADLINER & VIP HELIPORT',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'Private Helicopter Landing Pad · West Railway Corridor',
    description:
      'Beacon-lit concrete helipad west of the Costinești–Constanța railway dedicated to international hip-hop headliner transfers, Ultra VIP air charters, and emergency medical airlift.',
    highlights: ['Headliner Air Transfers', 'Ultra VIP Charters', 'Perimeter Amber Beacons'],
  },
  'nib-145': {
    name: 'BT STREETBALL BASKETBALL COURT',
    category: 'activities',
    badge: 'URBAN SPORTS',
    subtitle: 'Daytime 3x3 Tournaments · Powered by Banca Transilvania',
    description:
      'Full-court urban streetball arena hosting daytime 3x3 hip-hop tournaments, dunk showcases, and chill bleachers before evening stage sets kick off.',
    highlights: ['3x3 Streetball', 'Daytime Tournaments', 'Powered by BT'],
  },
  'nib-140': {
    name: 'ENERGY GAMES ROLLER RINK',
    category: 'activities',
    badge: 'NEON SKATE',
    subtitle: 'Neon Oval Roller Rink & Urban Skate Zone · West Park',
    description:
      'Acid-green and electric-magenta lit open-air roller rink & skate zone between Beer Garden and the Planets Park, pulsing with afternoon DJ sessions.',
    highlights: ['Neon Roller Oval', 'Skate Rentals', 'Afternoon DJs'],
  },
  'nib-003': {
    name: 'LIDL AERIAL ZIPLINE · LANDING TOWER',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: 'Tiroliana Lidl · Central Promenade Landing',
    description:
      'High-adrenaline diagonal festival zipline landing tower dropping riders down from the northeast seafront right over the central festival promenade.',
    highlights: ['Aerial Festival Flight', 'Promenade Crossing', 'Powered by Lidl'],
  },
  'nib-005': {
    name: 'LIDL AERIAL ZIPLINE · LAUNCH TOWER',
    category: 'activities',
    badge: 'ZIPLINE',
    subtitle: 'Tiroliana Lidl · High Launch Platform',
    description:
      'Elevated zipline launch tower offering sweeping aerial views over the central activation grid and Ferris Wheel.',
    highlights: ['22m Launch Deck', 'Soar Over Crowd', 'Powered by Lidl'],
  },
  'nib-004': {
    name: 'MINA IMMERSIVE SQUARE',
    category: 'entertainment',
    badge: 'VISUAL ARTS',
    subtitle: '360° Digital Projection Hub · East-Central Plaza',
    description:
      'Immersive digital art pavilion adjacent to Rapstalgia Stage and Space Theatre delivering cool A/C breaks and trippy audio-reactive visuals.',
    highlights: ['360° Projections', 'Audio-Reactive Art', 'Cool Chill Zone'],
  },
  'nib-405': {
    name: 'SPACE THEATRE DOME',
    category: 'entertainment',
    badge: 'AV DOME',
    subtitle: 'Immersive Visual Dome · East-Central Promenade',
    description:
      'Circular architectural projection dome showcasing immersive AV performances and late-night ambient visuals steps from Rapstalgia Stage.',
    highlights: ['Geodesic AV Dome', 'Night Visuals', 'Near Rapstalgia'],
  },
  'nib-planet': {
    name: 'PLANETS CHILL PARK (MUZEUL PLANETELOR)',
    category: 'entertainment',
    badge: 'NIGHT CHILL ZONE',
    subtitle: '21 Illuminated Planetary Spheres · SW Green Park',
    description:
      'Glowing outdoor sculpture park featuring 21 illuminated planetary spheres along shaded grass walkways — the ultimate late-night chill-out and photo meetup zone west of Main Stage.',
    highlights: ['21 Glowing Spheres', 'Shaded Grass Lawn', 'Meetup Landmark'],
  },
  'epava-evanghelia': {
    name: 'EPAVA EVANGHELIA SHIPWRECK',
    category: 'landmark',
    badge: 'COSTINEȘTI ICON',
    subtitle: '1968 Black Sea Shipwreck · 140m Offshore SE',
    description:
      'Legendary 1968 Greek cargo shipwreck resting offshore in the Black Sea just southeast of Beach, Please! — framed by coastal festival fireworks at midnight and golden Costinești sunsets at 18:00.',
    highlights: ['Costinești Silhouette', 'Midnight Fireworks Backdrop', 'Golden-Hour Horizon', '140m Offshore'],
  },
};

/**
 * 9 Curated Festival POV Camera Presets (Hotkeys 1-9)
 * Verified against real-world Three.js XZ coordinates (+X East, -Z North, +Z South)
 * and OrbitControls maxPolarAngle constraints so every shot frames cleanly with zero clipping.
 */
const FESTIVAL_CAMERA_PRESETS = [
  {
    id: 'festival-drone',
    label: 'Festival Drone',
    shortLabel: 'Festival Drone',
    icon: '✦',
    pos: [195, 195, 295],
    target: [-45, 12, 15],
  },
  {
    id: 'golden-circle-pov',
    label: 'Golden Circle POV',
    shortLabel: 'Golden Circle',
    icon: '🔥',
    pos: [-94, 7.2, 102],
    target: [-72, 4.8, 164],
  },
  {
    id: 'ultra-vip-deck',
    label: 'Ultra VIP Deck POV',
    shortLabel: 'Ultra VIP Deck',
    icon: '♛',
    pos: [-136, 22, 102],
    target: [-64, 12, 154],
  },
  {
    id: 'essence-stage',
    label: 'Essence Stage',
    shortLabel: 'Essence Stage',
    icon: '⚡',
    pos: [84, 34, 8],
    target: [178, 12, -38],
  },
  {
    id: 'tram-stage',
    label: 'Tram Stage',
    shortLabel: 'Tram Stage',
    icon: '🚋',
    pos: [-94, 15, 16],
    target: [-118, 5, -14],
  },
  {
    id: 'rapstalgia-stage',
    label: 'Rapstalgia Stage',
    shortLabel: 'Rapstalgia',
    icon: '📻',
    pos: [-26, 17, 56],
    target: [20, 7, 74],
  },
  {
    id: 'main-gate-1',
    label: 'Main Entrance Gate 1',
    shortLabel: 'Gate 1 Entry',
    icon: '↦',
    pos: [-220, 42, -260],
    target: [-138, 12, -162],
  },
  {
    id: 'camping-shuttles',
    label: 'Official Camping & Shuttles',
    shortLabel: 'Camping & Bus',
    icon: '⛺',
    pos: [-420, 175, -155],
    target: [-105, 10, -385],
  },
  {
    id: 'sunset-evanghelia',
    label: 'Sunset Coast & Evanghelia',
    shortLabel: 'Evanghelia',
    icon: '⚓',
    pos: [145, 55, 260],
    target: [325, 10, 165],
    atmosphere: 'golden',
  },
];

/**
 * Featured 3D Floating Map Pins visible by default in overview
 */
const FEATURED_PIN_IDS = [
  'nib-189',
  'nib-350',
  'bp-tram-stage',
  'bp-rapstalgia-stage',
  'bp-backstage-village',
  'nib-009',
  'nib-010',
  'nib-156',
  'nib-008',
  'nib-006',
  'nib-095',
  'nib-351',
  'nib-053',
  'epava-evanghelia',
];

/**
 * Beach, Please! Obsidian Night, Costinești Sunset & Daylight Atmospheres
 */
const FESTIVAL_ATMOSPHERE = {
  night: {
    skyTop: '#030306',
    skyMid: '#0a0816',
    skyHorizon: '#161124',
    fogColor: '#06070c',
    fogDensity: 0.00062,
    sunColor: '#a6c4ff',
    sunIntensity: 0.88,
    sunPos: [290, 270, -250],
    hemiSky: '#2e4a38',
    hemiGround: '#0d0d12',
    hemiIntensity: 0.68,
    fillColor: '#E24CF8',
    fillIntensity: 0.55,
    exposure: 1.18,
    starOpacity: 1.0,
    emissiveFactor: 1.14,
    beamOpacity: 1.08,
    fireworks: true,
    celestialColor: '#e2ffe8',
    celestialGlow: 'rgba(0, 255, 0, 0.35)',
  },
  golden: {
    skyTop: '#1b1438',
    skyMid: '#b84a5e',
    skyHorizon: '#ff9e52',
    fogColor: '#c9785d',
    fogDensity: 0.00054,
    sunColor: '#ffa654',
    sunIntensity: 2.55,
    sunPos: [-460, 110, 120],
    hemiSky: '#ffb87c',
    hemiGround: '#2f2438',
    hemiIntensity: 0.85,
    fillColor: '#E24CF8',
    fillIntensity: 0.45,
    exposure: 1.06,
    starOpacity: 0.28,
    emissiveFactor: 0.72,
    beamOpacity: 0.52,
    fireworks: false,
    celestialColor: '#ffd480',
    celestialGlow: 'rgba(255, 160, 80, 0.75)',
  },
  day: {
    skyTop: '#186bc2',
    skyMid: '#6cc0f5',
    skyHorizon: '#e2f2fc',
    fogColor: '#c8e4f7',
    fogDensity: 0.0004,
    sunColor: '#fff9eb',
    sunIntensity: 2.4,
    sunPos: [260, 420, 180],
    hemiSky: '#a8dcff',
    hemiGround: '#4a5a46',
    hemiIntensity: 1.05,
    fillColor: '#98c8ff',
    fillIntensity: 0.45,
    exposure: 1.08,
    starOpacity: 0.0,
    emissiveFactor: 0.22,
    beamOpacity: 0.0,
    fireworks: false,
    celestialColor: '#fffbe6',
    celestialGlow: 'rgba(255, 248, 210, 0.55)',
  },
};

/**
 * Beach, Please! Ground, Sea & Category 3D Palette
 */
const FESTIVAL_PALETTE = {
  accent: '#00FF00',
  terrainBase: '#121712',
  campingGrass: '#1e4226',
  grass: '#1e3c22',
  sand: '#d9bc86',
  sea: '#07273e',
  concrete: '#2b2e35',
  plaza: '#343740',
  walkway: '#3f424c',
  terrace: '#4c3e32',
  categories: {
    events: '#00FF00',
    nightlife: '#E24CF8',
    entertainment: '#00F0FF',
    activities: '#73F84C',
    food: '#FF6B35',
    coffee: '#D99B52',
    shopping: '#A855F7',
    beauty: '#F43F9E',
    entries: '#FFC94D',
    medical: '#FF453A',
    toilets: '#22D3EE',
    government: '#94A3B8',
    landmark: '#38BDF8',
  },
};

// Bootstrap the Official BEACH, PLEASE! 3D Festival Map Edition
createMapApp({
  container: '#app',
  edition: 'beach-please',
  title: 'BEACH, PLEASE! 3D',
  subtitle: 'COSTINEȘTI · BLACK SEA 2026',
  defaultAtmosphere: 'night',
  homeUrl: '../index.html',
  map2dUrl: '../assets/nibiru-harta-oficiala-2026.webp',
  geojsonUrl: '../data/nibiru-official-geojson.json',
  catalogUrl: '../data/nibiru-official-catalog.json',
  logoHtml: BEACH_PLEASE_LOGO_HTML,
  tickerItems: FESTIVAL_TICKER_ITEMS,
  switchEdition: {
    label: 'NIBIRU Theme',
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

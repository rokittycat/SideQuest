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
 * Calibrated 2026 BEACH, PLEASE! POI Overrides (0.77m RMS affine fit)
 * Covers all 18 bp-* structures built by bp-2026-builder.js plus verified active nib-* venues.
 * Contains ZERO hidden NIBIRU IDs (all 21 planet spheres & 24 Berăria IDs excluded).
 */
const FESTIVAL_POI_OVERRIDES = {
  'bp-main-stage': {
    name: 'MAIN STAGE',
    category: 'events',
    badge: '104M CHEVRON · 152M WINGS',
    capacity: '110,000 CAP',
    subtitle: 'SW Festival Field · Facing NNE 21° Toward Central Roundabout',
    description:
      'Colossal 8-bay cantilevered chevron steel mega-stage (104m core, 152m full wing span, 30m height, 1,100 m² LED, >70,000 scaffold elements) with a 36m lime-green catwalk, 11.6m octagonal B-stage, and 4.5m front Mojo security moat hosting Playboi Carti, Future, Don Toliver, Tyla, Yeat, and Quavo.',
    highlights: [
      'Playboi Carti · Future · Don Toliver',
      '36m Catwalk + Octagonal B-Stage',
      '1,100 m² LED · 152m Wing Span',
      'Claypaky Skylos Beams & Pyro',
    ],
  },
  'bp-golden-circle': {
    name: 'GOLDEN CIRCLE',
    category: 'events',
    badge: '4,032 M² FRONT PIT',
    subtitle: 'Trapezoidal Pit · Checkered Approach · West & East Gates',
    description:
      'Fenced trapezoidal front-of-stage pit (92m front, 52m rear, 56m depth) wrapping the 36m catwalk and octagonal B-stage, split by the 5m central camera/emergency corridor and approached along the checkered cobblestone promenade carpet.',
    highlights: [
      '4,032 m² Trapezoidal Pit',
      'Dedicated West & East Entry Chutes',
      'Catwalk & B-Stage Sightline',
      'Central FOH Emergency Corridor',
    ],
  },
  'bp-gc-entrance-west': {
    name: 'GOLDEN CIRCLE · WEST GATE',
    category: 'entries',
    badge: 'WRISTBAND CHECK',
    subtitle: '7.5m Fenced Chute · Ultra VIP + GC & West Lawn Access',
    description:
      'Dedicated 7.5m fenced wristband-check chute on the western Golden Circle boundary serving Ultra VIP + Golden Circle ticket holders descending from West VIP and the western lawn.',
    highlights: ['Golden Circle', 'Ultra VIP + Golden Circle', '7.5m Check-In Chute'],
  },
  'bp-gc-entrance-east': {
    name: 'GOLDEN CIRCLE · EAST GATE',
    category: 'entries',
    badge: 'WRISTBAND CHECK',
    subtitle: '7.5m Fenced Chute · Promenade & Nibiru Arena Access',
    description:
      'Dedicated 7.5m fenced wristband-check chute on the eastern Golden Circle flank connecting the curved central promenade and Nibiru Arena walkway directly into the East GC pit.',
    highlights: ['Golden Circle', 'Ultra VIP + Golden Circle', 'Promenade Link'],
  },
  'bp-vip-west': {
    name: 'WEST VIP & ULTRA VIP DECK',
    category: 'events',
    badge: '3-TIER STADIUM TERRACE',
    capacity: '92M × 28M DECK',
    subtitle: 'Surveyed surf-126 · Facing ESE Across Main Stage & GC',
    description:
      'Monumental 3-tier stepped purple-and-gold VIP & Ultra VIP grandstand (elevations 2.6m, 4.5m, 6.4m) with northern Ultra VIP table grid, southern lounge deck, two east front bars, and a 94m × 15m lavender West VIP Access Corridor with private restrooms.',
    highlights: [
      '3 Stepped Viewing Tiers',
      'Lavender West VIP Corridor',
      'Private Bars & Restrooms',
      'Direct Main Stage & Pit Vista',
    ],
  },
  'bp-vip-entrance': {
    name: 'WEST VIP ENTRANCE',
    category: 'entries',
    badge: 'VIP · ULTRA VIP PORTAL',
    subtitle: '10m North Entry Into Lavender West VIP Corridor',
    description:
      'Dedicated north entrance immediately south of Festival Hospital (nib-095) feeding the 94m lavender West VIP Access Corridor, private VIP restrooms, west check-in bar, and all three elevated VIP & Ultra VIP tiers.',
    highlights: ['VIP & Ultra VIP Passes', 'VIP Table Bottle Service', 'Dedicated Corridor'],
  },
  'bp-nw-gate-1': {
    name: 'NW GATE 1 · MAIN ENTRANCE',
    category: 'entries',
    badge: 'PRIMARY GATE · 200M CAMPING',
    subtitle: 'Twin Screening Tents · 8 GA Snake Queues · Rail Crossing',
    description:
      'Primary northwest festival arrival hub linking Official Camping (via the fenced 200m exterior walkway) and the CFR railway level crossing from Shuttle Bus Hub & Parking 1–2 into twin pink security screening tents, four Top-Up booths, MAI command post, and NW WC block.',
    highlights: ['200m Camping Walkway', '8 GA Snake Queues', 'Top-Up · ATM · MAI'],
  },
  'bp-nw-fast-lane': {
    name: 'NW GATE 1 · FAST LANE',
    category: 'entries',
    badge: 'ACCES RAPID',
    subtitle: 'Expedited Magenta Priority Corridor · North Edge',
    description:
      'Dedicated expedited Acces Rapid corridor running along the northern edge of NW Gate 1 straight into priority security screening for GA+, Golden Circle, VIP, Ultra VIP, and Ultra VIP + Golden Circle pass holders.',
    highlights: ['GA+ · GC · VIP · UVIP', 'Expedited Security Lanes', 'North Approach Shoulder'],
  },
  'bp-se-gate-2': {
    name: 'SE GATE 2 · COSTINEȘTI GATE',
    category: 'entries',
    badge: 'SEAFRONT ENTRANCE',
    subtitle: 'Circular Pink Turnstile Plaza · Twin Screening Tents',
    description:
      'Southeastern Costinești seafront arrival gateway featuring a 23m-diameter woven pink circular General Access turnstile plaza feeding twin security screening tents beside Hype Play, MAI security, first aid, ATM, and Top-Up 16.',
    highlights: ['12-Lane Turnstile Plaza', 'Costinești Beachfront Link', 'Top-Up · MAI · First Aid'],
  },
  'bp-se-fast-lane': {
    name: 'SE GATE 2 · FAST LANE',
    category: 'entries',
    badge: 'ACCES RAPID',
    subtitle: 'Expedited Magenta Priority Lane · East Tree-Line',
    description:
      'Dedicated Acces Rapid priority lane hugging the eastern seafront tree-line shoulder at SE Gate 2, bypassing the General Access turnstile plaza directly into security screening.',
    highlights: ['GA+ · GC · VIP · UVIP', 'East Seafront Shoulder', 'Direct Tent Screening'],
  },
  'bp-foh': {
    name: 'FOH CONTROL & 4 DELAY TOWERS',
    category: 'events',
    badge: 'AUDIO · LIGHTING HUB',
    subtitle: '2-Story FOH Booth · 4 Symmetrical 16m Delay Towers',
    description:
      'Two-story Front-of-House audio, GrandMA3 timecode lighting, and broadcast control booth at the rear of Golden Circle, paired with four symmetrical 16m delay audio/lighting towers spanning the main lawn 86m forward of Main Stage.',
    highlights: ['2-Story FOH Tower', '4 × 16m Delay Towers', 'GrandMA3 Timecode Rig'],
  },
  'bp-backstage': {
    name: 'BACKSTAGE & ARTIST VILLAGE',
    category: 'government',
    badge: 'RESTRICTED COMPOUND',
    subtitle: '8 Artist Production Trailers · South Service Road',
    description:
      'Opaque-fenced backstage production compound directly behind the SW Main Stage chevron housing eight artist cabins/trailers and linked along the wide South Backstage Service Road continuing behind Nibiru Arena and Hype Play.',
    highlights: ['8 Production Trailers', 'South Backstage Service Road', 'Direct Load-In'],
  },
  'bp-nibiru-arena-stage': {
    name: 'NIBIRU ARENA STAGE · STAGE 3',
    category: 'events',
    badge: 'STAGE 3 · OPEN COURTYARD',
    capacity: '30,000 CAP',
    subtitle: 'Acid-Green & Black BP 2026 Rig · Open-Front Palm Plaza',
    description:
      'Stage 3 of Beach, Please! 2026 inside the 100% open-front Nibiru Arena courtyard (zero north wall or overhead blocking arch), re-skinned in acid-green and obsidian with a 4m front security moat, twin palm clusters, center swirl emblem, and late-night DJ showcases.',
    highlights: ['Open-Front North Courtyard', 'Acid-Green BP 2026 Skin', 'Twin Palm Clusters'],
  },
  'bp-essence-stage': {
    name: 'THE ESSENCE STAGE · STAGE 2',
    category: 'events',
    badge: 'STAGE 2 · NE CLIFFSIDE',
    capacity: '30,000 CAP',
    subtitle: 'Twin 21m Truss Towers · Modular LED Cubes · Day 0 Warm-Up',
    description:
      'Second-largest festival stage positioned on the northeast cliffside pad (nib-350) facing WSW across the NE plaza, pairing twin 21m open truss towers with stacked modular LED cubes and a front security moat for Day 0 warm-up (Killa Fonic, Șatra B.E.N.Z., Albert NBN, Petre Ștefan, Rava).',
    highlights: ['Killa Fonic · Șatra B.E.N.Z.', 'Twin 21m Truss Towers', 'Modular LED Cube Wall'],
  },
  'bp-nw-funfair': {
    name: 'NW CARNIVAL & THRILL RIDES',
    category: 'entertainment',
    badge: 'DARK-NEON FUNFAIR',
    subtitle: 'Spoked Panoramic Wheel · Enterprise/Pendul · Striped Ramp',
    description:
      'Dark-purple checkered carnival deck inside NW Gate 1 (nib-157) featuring a bright spoked panoramic wheel, circular thrill ride (Enterprise/Pendul), north ride pavilion, and striped carnival entry ramp.',
    highlights: ['Spoked Panoramic Wheel', 'Enterprise & Pendul Rides', 'Checkered Neon Deck'],
  },
  'bp-west-circular-zone': {
    name: 'WEST CIRCULAR PAD · ROLLER',
    category: 'activities',
    badge: 'WEST ACTIVATION ZONE',
    subtitle: 'Terracotta Circular Pad (nib-140) · SE of Hospital',
    description:
      'Retained 27m-diameter terracotta circular activation and Roller Rink pad positioned directly southeast of the Festival Field Hospital along the west festival spine.',
    highlights: ['Retained nib-140 Pad', 'West Corridor Landmark'],
  },
  'bp-zipline-central': {
    name: 'TIROLIANA LIDL · CENTRAL ZIPLINE',
    category: 'activities',
    badge: '93.2M AERIAL SPAN',
    subtitle: 'Launch Tower nib-005 → Landing Tower nib-003',
    description:
      '93.2-meter aerial zipline launching from the 18m tower at nib-005 overlooking the Main Stage lawn and gliding SSE down to the nib-003 landing tower beside the central promenade bar row.',
    highlights: ['93.2m Cable Span', '18m Launch Tower', 'Powered by Lidl'],
  },
  'bp-zipline-ne': {
    name: 'NE CLIFFSIDE ZIPLINE',
    category: 'activities',
    badge: '137.9M AERIAL SPAN',
    subtitle: 'North Promenade → A-Frame Truss → East Seafront Cliff',
    description:
      '137.9-meter northeast aerial zipline soaring SSE from the North Promenade launch tower (east of nib-129 WC), passing over an intermediate A-frame lattice truss across the Essence Stage & Lidl plaza to the east seafront ridge.',
    highlights: ['137.9m Cable Span', 'A-Frame Mid Truss', 'Essence & Lidl Vista'],
  },
  'nib-155': {
    name: 'NIBIRU ARENA OPEN COURTYARD',
    category: 'events',
    badge: 'OPEN-FRONT PLAZA',
    subtitle: 'Zero North Wall · Twin Palm Clusters · Center Swirl',
    description:
      'Completely open-front southern concert plaza opening seamlessly onto the central promenade (zero north wall or blocking arch), anchored by two 5-palm clusters, center swirl emblem, Stage 3, flanking UVIP/VIP decks, and House of Glo.',
    highlights: ['100% Open North Edge', '10 Interior Palms', 'Flanking UVIP & VIP Decks'],
  },
  'nib-189': {
    name: 'NIBIRU ARENA STAGE · STAGE 3',
    category: 'events',
    badge: 'STAGE 3 · ARENA',
    capacity: '30,000 CAP',
    subtitle: 'Acid-Green & Black BP 2026 Stage · Open Courtyard',
    description:
      'Official Stage 3 inside the open-front Nibiru Arena courtyard, re-skinned in Beach, Please! acid-green and obsidian for nightly urban and late-night DJ showcases.',
    highlights: ['Stage 3 · Open Courtyard', 'Late-Night DJ Showcase', 'Front Security Moat'],
  },
  'nib-350': {
    name: 'THE ESSENCE STAGE · STAGE 2',
    category: 'events',
    badge: 'STAGE 2 · ESSENCE',
    capacity: '30,000 CAP',
    subtitle: 'NE Cliffside · Romanian Trap & Day 0 Warm-Up',
    description:
      'Northeast cliffside Stage 2 beside Lidl Supermarket with twin 21m truss towers and stacked modular LED cubes.',
    highlights: ['Day 0 Opening Showcase', 'Twin 21m Truss Towers', 'NE Seafront Plaza'],
  },
  'nib-009': {
    name: 'ARENA ULTRA VIP DECK',
    category: 'events',
    badge: 'ARENA UVIP',
    subtitle: 'West Elevated Arena Deck',
    description: 'Elevated multi-tier Ultra VIP viewing terrace overlooking the open Nibiru Arena plaza.',
    highlights: ['Elevated Arena View', 'Private Bar'],
  },
  'nib-010': {
    name: 'ARENA VIP · BAR 16',
    category: 'nightlife',
    badge: 'ARENA VIP',
    subtitle: 'East Elevated Arena Deck · Near East Arena WC',
    description: 'Eastern viewing terrace inside Nibiru Arena immediately south of the East Arena restroom block.',
    highlights: ['Bottle Service', 'Arena Sightline'],
  },
  'nib-011': {
    name: 'HOUSE OF GLO',
    category: 'nightlife',
    badge: 'PARTNER LOUNGE',
    subtitle: 'West Arena Entrance · G Badge Pavilion',
    description: 'Branded multi-level Glo lounge pavilion positioned at the northwest approach to Nibiru Arena.',
    highlights: ['Partner Activation', 'Elevated Lounge'],
  },
  'nib-002': {
    name: 'HYPE PLAY · ACTIVITY PARK',
    category: 'activities',
    badge: 'DARK-NEON ARENA',
    subtitle: 'Checkered Festival Skin · NW Geodesic Dome · Near SE Gate 2',
    description:
      'Retained interactive activity park beside SE Gate 2 re-skinned in dark-navy checkered decking with neon-purple and acid-green play tracks and its signature NW geodesic dome.',
    highlights: ['Geodesic Dome', 'Neon Play Tracks', 'Near SE Gate 2'],
  },
  'nib-053': {
    name: 'LIDL FESTIVAL SUPERMARKET',
    category: 'shopping',
    badge: 'REGULAR PRICES',
    subtitle: '>1,000 m² Seafront Market · ASAP Recycling Kiosks',
    description:
      'Full-scale >1,000 m² festival LIDL supermarket south of Essence Stage offering chilled drinks, fresh bakery, fruit, and festival essentials at regular retail prices alongside two ASAP Recycling kiosks.',
    highlights: ['Regular Store Prices', 'Cold Drinks & Bakery', 'ASAP Recycling'],
  },
  'nib-095': {
    name: 'FESTIVAL FIELD HOSPITAL',
    category: 'medical',
    badge: '24/7 EMERGENCY',
    subtitle: 'Spital (+) · Caravana cu Medici · West Rail Corridor',
    description:
      '24/7 on-site festival medical compound staffed by emergency doctors and Romanian Red Cross immediately north of the West VIP Entrance, paired with the Caravana cu Medici tent and west ambulance corridor.',
    highlights: ['24/7 Emergency Team', 'Caravana cu Medici Tent', 'Ambulance Corridor'],
  },
  'nib-006': {
    name: '40M FERRIS WHEEL',
    category: 'entertainment',
    badge: '40M SKYLINE ICON',
    subtitle: 'Central-West Observation Wheel · Main Lawn Panorama',
    description:
      'Iconic 40-meter observation wheel standing between the Main Stage lawn and NW corridor, delivering panoramic night vistas across Main Stage, Golden Circle, Essence Stage, and the Black Sea.',
    highlights: ['40m Skyline View', 'Main Stage Panorama', 'Black Sea Horizon'],
  },
  'nib-075': {
    name: 'THE FOOL AMPHITHEATER',
    category: 'entertainment',
    badge: 'RETAINED VENUE',
    subtitle: 'Open-Air Semi-Circular Bowl · North of Hype Play',
    description: 'Retained open-air semi-circular comedy and showcase amphitheater north of Hype Play.',
    highlights: ['Semi-Circular Bowl', 'Promenade Access'],
  },
  'nib-405': {
    name: 'NIBIRU SPACE THEATRE',
    category: 'entertainment',
    badge: 'RETAINED DOME',
    subtitle: 'Piațeta Nibiru · Twin Geodesic Domes Nearby',
    description: 'Retained open-air theater pavilion bordering Piațeta Nibiru and the twin central geodesic domes (p3-020, p3-021).',
    highlights: ['Piațeta Nibiru', 'Twin Geodesic Domes'],
  },
  'nib-145': {
    name: 'BASKETBALL COURT BY BT',
    category: 'activities',
    badge: 'URBAN SPORTS',
    subtitle: 'Central Sports Hub · Next to Lidl Padel Courts',
    description: 'Retained floodlit streetball and 3x3 basketball court powered by Banca Transilvania.',
    highlights: ['3x3 Streetball', 'Central Sports Hub'],
  },
  'nib-146': {
    name: 'LIDL PADEL COURT WEST',
    category: 'activities',
    badge: 'PADEL',
    subtitle: 'Glass-Walled Court · Central Sports Hub',
    description: 'Retained glass-walled padel court next to BT Basketball in the central promenade.',
    highlights: ['Glass Enclosure', 'Daytime Matches'],
  },
  'nib-147': {
    name: 'LIDL PADEL COURT EAST',
    category: 'activities',
    badge: 'PADEL',
    subtitle: 'Glass-Walled Court · Central Sports Hub',
    description: 'Adjacent retained glass-walled padel court in the central sports cluster.',
    highlights: ['Glass Enclosure', 'Daytime Matches'],
  },
  'nib-156': {
    name: 'FUNFAIR ENTRY BRIDGE · NW',
    category: 'entries',
    badge: 'NW FUNFAIR RAMP',
    subtitle: 'Striped Carnival Approach · 35m SE of Gate 1 Tents',
    description:
      'Striped carnival entrance bridge leading into the NW Funfair deck immediately inside NW Gate 1 screening tents and Top-Up row.',
    highlights: ['NW Funfair Link', 'Near Gate 1 Top-Up'],
  },
  'nib-008': {
    name: 'SE GATE 2 · PORTAL',
    category: 'entries',
    badge: 'COSTINEȘTI APPROACH',
    subtitle: 'Str. Henri Coandă & Str. Emil Costinescu',
    description: 'Southeastern portal marker welcoming festival-goers arriving from Costinești into SE Gate 2 Fast Lane and circular turnstile plaza.',
    highlights: ['Costinești Access', 'Fast Lane & GA Plaza'],
  },
  'nib-351': {
    name: 'OFFICIAL CAMPING VILLAGE',
    category: 'activities',
    badge: '200M FROM NW GATE 1',
    subtitle: 'BYO Plots · Pre-Pitched · Glamping · Squad Cabins · RV',
    description:
      'Official Beach, Please! camping village 200m north of NW Gate 1 toward Tuzla (linked via a fenced exterior pedestrian walkway), offering BYO tent plots, pre-pitched tents, glamping, cabins, container homes, RV hookups, showers, lockers, and 24/7 security.',
    highlights: ['Fenced Gate 1 Walkway', 'Glamping & Squad Cabins', 'Showers & 24/7 Security'],
  },
  'nib-401': {
    name: 'SHUTTLE BUS TERMINAL',
    category: 'entries',
    badge: '100+ SHUTTLE BUSES',
    subtitle: '15 Coastal Stops · 11 Daily Bucharest OTP Airport Buses',
    description:
      'Non-stop branded shuttle bus terminal west of the CFR railway crossing operating 100+ buses across 15 coastal stops (Constanța–Olimp), hourly Mangalia/Constanța lines, return night shuttles (00:00–06:00), and 11 daily direct OTP Airport transfers.',
    highlights: ['100+ Branded Shuttles', '15 Coastal Stops', '11 Daily OTP Transfers'],
  },
  'nib-402': {
    name: 'FESTIVAL PARKING 1',
    category: 'entries',
    badge: 'DN39 LOT',
    subtitle: 'Primary Car Park · West of Railway',
    description: 'Primary festival car park west of the CFR railway with direct DN39 highway access.',
    highlights: ['DN39 Direct Entry', 'Walk to NW Gate 1'],
  },
  'nib-403': {
    name: 'FESTIVAL PARKING 2',
    category: 'entries',
    badge: 'DN39 OVERFLOW',
    subtitle: 'Secondary Car Park · West Corridor',
    description: 'High-capacity overflow car park west of the railway supporting 155,000 peak daily attendance.',
    highlights: ['Peak Capacity Lot', 'Near Heliport'],
  },
  heliport: {
    name: 'VIP HELIPORT',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'Circular Helipad · Between Parking 2 & Bus Road',
    description: 'Concrete circular helipad west of the railway corridor for artist, VIP, and emergency medical airlift transfers.',
    highlights: ['Artist & VIP Transfers', 'Emergency Airlift'],
  },
  'epava-evanghelia': {
    name: 'EPAVA EVANGHELIA',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: '1968 Shipwreck · Offshore SE',
    description: 'Historic 136m Greek cargo shipwreck resting offshore in the Black Sea southeast of SE Gate 2.',
    highlights: ['136m Hull', 'Black Sea Horizon'],
  },
};

/**
 * 9 Calibrated BEACH, PLEASE! 2026 Camera Viewpoints (Hotkeys 1–9)
 * Synced directly from map/data/beach-please-2026-layout.json
 */
const FESTIVAL_CAMERA_PRESETS = [
  {
    id: 'overview',
    label: 'Overview',
    pos: [-405, 225, 275],
    target: [-85, 10, -10],
  },
  {
    id: 'main-stage',
    label: 'Main Stage',
    pos: [-174, 38, -22],
    target: [-232.37, 16, 99.15],
  },
  {
    id: 'golden-circle-entrances',
    label: 'Golden Circle',
    pos: [-186, 26, 12],
    target: [-216.58, 8, 58.08],
  },
  {
    id: 'vip-west-deck',
    label: 'West VIP',
    pos: [-302, 26, -68],
    target: [-242, 10, 32],
  },
  {
    id: 'nw-gate-1-fast-lane',
    label: 'NW Gate 1',
    pos: [-285, 42, -268],
    target: [-176, 4, -200],
  },
  {
    id: 'se-gate-2-hype-play',
    label: 'SE Gate 2',
    pos: [135, 38, 285],
    target: [62, 6, 178],
  },
  {
    id: 'nibiru-arena-open',
    label: 'Nibiru Arena',
    pos: [-48, 32, 48],
    target: [-70.06, 12, 165.66],
  },
  {
    id: 'essence-stage',
    label: 'Essence Stage',
    pos: [92, 34, -12],
    target: [178.9, 13, -35.67],
  },
  {
    id: 'camping-logistics',
    label: 'Camping',
    pos: [-260, 135, -180],
    target: [-45, 4, -340],
  },
];

const FEATURED_PIN_IDS = [
  'bp-main-stage',
  'bp-golden-circle',
  'bp-gc-entrance-west',
  'bp-gc-entrance-east',
  'bp-vip-west',
  'bp-vip-entrance',
  'bp-nw-gate-1',
  'bp-nw-fast-lane',
  'bp-se-gate-2',
  'bp-se-fast-lane',
  'bp-foh',
  'bp-backstage',
  'bp-nibiru-arena-stage',
  'bp-essence-stage',
  'bp-nw-funfair',
  'bp-west-circular-zone',
  'bp-zipline-central',
  'bp-zipline-ne',
  'nib-002',
  'nib-053',
  'nib-095',
  'nib-006',
  'nib-351',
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
  bundleExtractedUrl: '../data/nibiru-bundle-extracted.json',
  bpLayoutUrl: '../data/beach-please-2026-layout.json',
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

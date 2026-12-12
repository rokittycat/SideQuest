import { createMapApp } from '../shared/map-engine.js';

/**
 * Official NIBIRU 7 Weekly Themed Universes (Artistic Direction: Răzvan Dincă)
 * Each evening from 17:00 onward transforms Promenada NIBIRU & Central Stage.
 */
const WEEKLY_UNIVERSES = [
  {
    id: 'mon',
    day: 'Mon',
    fullDay: 'Monday',
    title: 'Summer Disco Love',
    color: '#DDBB63',
    description:
      'Solar-gold promenade lighting, giant disco-ball energy, sequined dancers, and timeless retro summer anthems.',
  },
  {
    id: 'tue',
    day: 'Tue',
    fullDay: 'Tuesday',
    title: 'American Soul System',
    color: '#FF6A6A',
    description:
      'Three-act coastal production spanning live blues brass, Broadway spectacle, and high-energy hip-hop choreography.',
  },
  {
    id: 'wed',
    day: 'Wed',
    fullDay: 'Wednesday',
    title: 'Worlds of NIBIRU',
    color: '#FFA0D1',
    description:
      'Flagship all-universe crossover night uniting characters, costumes, parades, and soundtracks from every world.',
  },
  {
    id: 'thu',
    day: 'Thu',
    fullDay: 'Thursday',
    title: 'Circus of Wonders',
    color: '#C1A5FC',
    description:
      'International circus aerialists, kinetic acrobatics, exotic vocals, and bold open-air theatrical staging.',
  },
  {
    id: 'fri',
    day: 'Fri',
    fullDay: 'Friday',
    title: 'Neon Asia',
    color: '#BCE7FF',
    description:
      'Electric ice-blue glowing promenade, illuminated light dragons, floating lanterns, and Asian night-market beats.',
  },
  {
    id: 'sat',
    day: 'Sat',
    fullDay: 'Saturday',
    title: 'Velvet Cabaret',
    color: '#DB2475',
    description:
      'High-contrast Parisian glamour, crimson-magenta spotlights, couture silhouettes, and grand ensemble choreography.',
  },
  {
    id: 'sun',
    day: 'Sun',
    fullDay: 'Sunday',
    title: 'Barrio Carnaval',
    color: '#FFD268',
    description:
      'Vibrant Latin percussion, street samba parades, feathered carnival floats, and sunset-to-midnight celebration.',
  },
];

const NIBIRU_LOGO_HTML = `
  <div class="nibiru-brand-lockup">
    <svg class="nibiru-emblem" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="nibiruPlanetGrad" x1="12" y1="10" x2="52" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FFA0D1" />
          <stop offset="52%" stop-color="#C1A5FC" />
          <stop offset="100%" stop-color="#BCE7FF" />
        </linearGradient>
        <linearGradient id="nibiruRingGrad" x1="4" y1="36" x2="60" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#FF3DB8" />
          <stop offset="50%" stop-color="#FFA0D1" />
          <stop offset="100%" stop-color="#BCE7FF" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="#0A0A0E" stroke="rgba(255,147,217,0.34)" stroke-width="1.6" />
      <path d="M11 39.5C6.5 36.2 7 30.8 14.5 26.8C22 22.8 35.5 20.6 46.5 22.6C54.8 24.1 58.2 28.4 54.5 32.5" stroke="url(#nibiruRingGrad)" stroke-width="2.4" stroke-linecap="round" opacity="0.55" />
      <circle cx="32" cy="32" r="13.5" fill="url(#nibiruPlanetGrad)" />
      <ellipse cx="27.5" cy="27.2" rx="4.5" ry="2.8" transform="rotate(-24 27.5 27.2)" fill="rgba(255,255,255,0.45)" />
      <path d="M9.5 38.2C14.8 41.8 28.8 42.4 42.4 38.2C52.6 35.0 58.2 30.5 55.2 26.8" stroke="url(#nibiruRingGrad)" stroke-width="3.2" stroke-linecap="round" />
      <circle cx="49" cy="16" r="2" fill="#BCE7FF" />
      <circle cx="16" cy="48" r="1.4" fill="#FFA0D1" />
    </svg>
    <div class="nibiru-brand-text">
      <div class="nibiru-brand-line">
        <span class="nibiru-wordmark">NIBIRU</span>
        <span class="nibiru-season-pill">RESORT 3D · 2026</span>
      </div>
      <div class="nibiru-brand-sub">Costinești–Tuzla · Black Sea Universe</div>
    </div>
  </div>
`;

/**
 * 9 Curated Cinematic POV Camera Presets (Hotkeys 1–9)
 * Verified Three.js coordinates: +X East (Black Sea), -Z North (Camping/Tuzla), +Z South (Costinești)
 */
const CAMERA_PRESETS = [
  {
    id: 'resort-overview',
    label: 'Resort Overview',
    shortLabel: 'Overview',
    icon: '✦',
    pos: [245, 225, 310],
    target: [-25, 8, -10],
  },
  {
    id: 'nibiru-arena',
    label: 'NIBIRU Arena',
    shortLabel: 'Arena',
    icon: '★',
    pos: [-92, 42, 34],
    target: [-76, 12, 152],
  },
  {
    id: 'promenade-mall',
    label: 'Promenade & Mall',
    shortLabel: 'Promenade',
    icon: '◈',
    pos: [-38, 36, 98],
    target: [28, 6, -32],
  },
  {
    id: 'central-stage-sea',
    label: 'Central Stage & Sea',
    shortLabel: 'Central Stage',
    icon: '♪',
    pos: [86, 44, 38],
    target: [182, 10, -34],
  },
  {
    id: 'planets-museum',
    label: 'Planets Museum',
    shortLabel: 'Planets',
    icon: '🪐',
    pos: [-158, 34, 96],
    target: [-238, 8, 36],
    atmosphere: 'night',
  },
  {
    id: 'ferris-funfair',
    label: 'Ferris Wheel & Funfair',
    shortLabel: 'Funfair',
    icon: '🎡',
    pos: [-62, 54, -46],
    target: [-148, 18, -142],
  },
  {
    id: 'hype-theater',
    label: 'Hype Play & Theater',
    shortLabel: 'Hype & Mina',
    icon: '✧',
    pos: [148, 52, 196],
    target: [46, 8, 108],
  },
  {
    id: 'sports-zipline',
    label: 'Sports & Zipline',
    shortLabel: 'Sports & Zip',
    icon: '⚡',
    pos: [-12, 46, 48],
    target: [-96, 10, -68],
  },
  {
    id: 'black-sea-evanghelia',
    label: 'Black Sea & Evanghelia',
    shortLabel: 'Evanghelia',
    icon: '⚓',
    pos: [465, 68, 295],
    target: [255, 6, 95],
  },
];

/**
 * Rich NIBIRU POI metadata overrides backed by official 2026–2027 resort specs.
 */
const POI_OVERRIDES = {
  'nib-155': {
    name: 'NIBIRU Arena',
    category: 'events',
    badge: 'FLAGSHIP MEGA-CLUB',
    capacity: '30,000 CAP',
    subtitle: "World's Largest Open-Air Nightclub · South-West District",
    description:
      'Monumental 184 × 133m open-air stadium-club anchored by the 66m curved LED Scena 02 and flanked by twin elevated VIP decks. Hosts Galaxia, Nebula X, Rock Days, K-Pop Days, STARDUST & RETROGRADE across the July–September season.',
    highlights: [
      '30,000 Open-Air Capacity',
      '66m Curved LED Mega-Stage',
      'Twin 2-Tier VIP Platforms',
      'Season: 16 Jul – 6 Sep 2026',
    ],
  },
  'nib-189': {
    name: 'Scena 02 · NIBIRU Arena Stage',
    category: 'events',
    badge: '66M MEGA STAGE',
    capacity: '18M HIGH RIG',
    subtitle: 'Curved LED Main Stage · Facing North (-Z)',
    description:
      'Flagship 66 × 41m open-air concert and electronic production wall equipped with panoramic high-brightness LED arrays, synchronized laser banks, and concert-grade line-array acoustics.',
    highlights: ['66m Curved LED Wall', 'Laser & Pyrotechnic Rig', 'International Headliners'],
  },
  'nib-009': {
    name: 'Ultra VIP Zone · NIBIRU Arena',
    category: 'events',
    badge: 'ULTRA VIP',
    capacity: '6.4M ELEVATED',
    subtitle: 'Western 2-Tier Hospitality Deck · Arena Overlook',
    description:
      'Elevated two-story western VIP pavilion overlooking the entire NIBIRU Arena dancefloor and Scena 02 with dedicated fast-track entry, private lounges, and table service.',
    highlights: ['2-Tier Elevated View', 'Private Lounge & Service', 'Direct Arena Sightline'],
  },
  'nib-010': {
    name: 'BAR 16 · Arena VIP',
    category: 'nightlife',
    badge: 'VIP HOSPITALITY',
    capacity: '6.4M DECK',
    subtitle: 'Eastern Elevated VIP Deck & Bottle-Service Bar',
    description:
      'Signature eastern two-tier VIP platform flanking NIBIRU Arena, pairing signature cocktails and bottle service with unobstructed stage views.',
    highlights: ['Eastern VIP Terrace', 'Signature Cocktail Bar', 'Arena Dancefloor Views'],
  },
  'nib-350': {
    name: 'NIBIRU Central Stage',
    category: 'entertainment',
    badge: 'SEASIDE STAGE',
    capacity: '12,000 CAP',
    subtitle: 'NE Cliffside Concert Plaza · Facing SW',
    description:
      'Primary Promenade live-concert stage perched beside the Black Sea cliffside. Hosts daily concerts and all 7 weekly thematic productions directed by Răzvan Dincă with offshore fireworks.',
    highlights: [
      'Included in Promenade Entry',
      '7 Weekly Themed Universes',
      'Black Sea Fireworks Vista',
    ],
  },
  'nib-162': {
    name: 'Berăria NIBIRU by Ursus',
    category: 'nightlife',
    badge: 'BEER GARDEN',
    capacity: '1,000 SEATS',
    subtitle: 'Northwest Open-Air Beer Hall & 6 Ursus Bars',
    description:
      'Sprawling 67 × 75m timber-and-steel open-air beer garden inside Gate 1 featuring 1,000 communal table seats, string-lit canopies, grill counters, six Ursus bars, and its own live concert stage.',
    highlights: [
      '1,000 Seats · Free Complex Entry',
      '6 Ursus Beer Garden Bars',
      'Nightly Live Music at Scena 01',
    ],
  },
  'nib-195': {
    name: 'Scena 01 · Berăria Live Stage',
    category: 'entertainment',
    badge: 'LIVE BANDS',
    subtitle: 'Dedicated Beer Garden Concert Stage',
    description:
      'Intimate live-music stage anchoring Berăria NIBIRU by Ursus, programmed nightly with Balkan brass, Greek tavern ensembles, Romanian folk, and acoustic pop showcases.',
    highlights: ['Nightly Live Ensembles', 'Steps from Gate 1', 'Open-Air Canopy Sound'],
  },
  'nib-002': {
    name: 'Hype Play',
    category: 'activities',
    badge: 'FAMILY MEGA-PARK',
    capacity: '5,000 SQM',
    subtitle: 'Largest Black Sea Kids & Family Playground · SE District',
    description:
      'Futuristic 9.6m-tall family entertainment complex spanning 3,500–5,000 sqm beside Gate 2, packed with interactive LED floors, climbing walls, giant slides, arcade zones, and VR simulators.',
    highlights: [
      '3,500–5,000 sqm Family Park',
      'Interactive LED Floor & VR',
      'Climbing Walls & Slides',
    ],
  },
  'nib-004': {
    name: 'Mina Square',
    category: 'entertainment',
    badge: 'IMMERSIVE ART',
    capacity: '360° PROJECTION',
    subtitle: 'MINA Museum of Immersive New Art · East-Central Plaza',
    description:
      'Open-air new-media cultural plaza curated with MINA, showcasing 360° visual spectacles including "În Inima Oceanului", framed by glowing neon magenta geodesic domes.',
    highlights: [
      'MINA 360° Visual Projections',
      'Neon Magenta Domes',
      'Adjacent to Space Theater',
    ],
  },
  'nib-405': {
    name: 'NIBIRU Space Theater',
    category: 'entertainment',
    badge: 'CULTURE & CINEMA',
    capacity: '2,000 CAP',
    subtitle: 'Open-Air Performing Arts, Cinema & Musicals',
    description:
      'Architectural dark-box and open-air theatrical hub next to Mina Square hosting seaside cinema screenings, contemporary theatre, musicals, and audiovisual showcases.',
    highlights: ['Open-Air Cinema & Theatre', 'Musicals & Live Shows', 'Connected to Piațeta Nibiru'],
  },
  'nib-075': {
    name: 'The Fool · Summer Comedy Club',
    category: 'entertainment',
    badge: 'STAND-UP COMEDY',
    capacity: '500 SEATS',
    subtitle: "Romania's Only Seaside Open-Air Comedy Amphitheater",
    description:
      'Intimate open-air stand-up comedy amphitheater with sand underfoot on the eastern Promenade, hosting top Romanian comedians, Roast Battles, Improv Nights, and Open Mic sessions.',
    highlights: ['Top Romanian Stand-Up Acts', 'Roast Battles & Improv', 'Open-Air Sandy Amphitheater'],
  },
  'nib-006': {
    name: 'Roata Panoramică · 40m Ferris Wheel',
    category: 'entertainment',
    badge: '40M SKY LANDMARK',
    capacity: '40M HEIGHT',
    subtitle: 'Illuminated Panoramic Ferris Wheel · NW Horizon',
    description:
      'Iconic 40-meter LED-choreographed panoramic wheel rising above the northwestern resort sector, delivering 360° sunset and night views across NIBIRU, Costinești, Tuzla, and the Black Sea.',
    highlights: ['40m Coastal Panorama', 'Synchronized LED Spoke Show', 'Sunset & Night Landmark'],
  },
  'nib-157': {
    name: 'Parc de distracții · Nighttime Funfair',
    category: 'activities',
    badge: 'AMUSEMENT PARK',
    capacity: '4,000 CAP',
    subtitle: 'Seaside Thrill Rides, Bumper Cars & Midway Games',
    description:
      'High-energy illuminated amusement park in the northwest sector combining extreme kinetic rides (Pendul, Fly Tower, Enterprise, Alibaba) with electric bumper cars, Rebound Island, and carnival skill games.',
    highlights: ['Pendul, Fly Tower & Enterprise', 'Midway Games & Bumper Cars', 'Music-Synced Carnival Lights'],
  },
  'nib-318': {
    name: 'Pendul · Extreme Swing',
    category: 'entertainment',
    badge: 'THRILL RIDE',
    subtitle: 'Giant Illuminated Pendulum · Funfair Core',
    description:
      'High-adrenaline sweeping pendulum ride towering over Parc de distracții with full LED arm lighting and zero-gravity apex swings.',
    highlights: ['Extreme G-Force Swing', 'LED Kinetic Lighting', 'NW Funfair Centerpiece'],
  },
  'nib-319': {
    name: 'Fly Tower',
    category: 'entertainment',
    badge: 'SKY CAROUSEL',
    capacity: '26M TOWER',
    subtitle: 'Elevated Rotating Swing Tower · Funfair',
    description:
      'Soaring vertical swing carousel lifting riders high above the northwest carnival and Beer Garden with sweeping views toward the Black Sea.',
    highlights: ['High-Altitude Swing', 'Panoramic Resort Views', 'Night Beacon Crown'],
  },
  'nib-320': {
    name: 'Enterprise',
    category: 'entertainment',
    badge: 'VERTICAL WHEEL',
    subtitle: 'High-Speed Tilting Gondola Wheel · Funfair',
    description:
      'Classic high-velocity carnival centrifuge lifting riders from horizontal spin into a dramatic vertical loop under neon funfair floodlights.',
    highlights: ['Vertical Inversion Spin', 'Neon Carnival Canopy', 'Funfair Thrill Trio'],
  },
  'nib-003': {
    name: 'Tiroliana LIDL · Launch Tower #1',
    category: 'activities',
    badge: 'AERIAL ZIPLINE',
    subtitle: 'South Zipline Launch Platform · Central Promenade',
    description:
      'Elevated steel launch tower sending riders gliding diagonally across the central Promenada NIBIRU boulevard toward LIDL Landing Tower #2.',
    highlights: ['Aerial Promenade Flyover', 'Powered by LIDL', 'Dual Harness Run'],
  },
  'nib-005': {
    name: 'Tiroliana LIDL · Tower #2',
    category: 'activities',
    badge: 'ZIPLINE LANDING',
    subtitle: 'North-West Landing Tower · Near Sports & Ferris Wheel',
    description:
      'Northern aerial zipline receiver tower connecting riders directly into the Sports District, Food Corner, and Roata Panoramică plaza.',
    highlights: ['100m+ Elevated Cable Run', 'Near Sports & Funfair', 'Night-Lit Truss Frame'],
  },
  'nib-053': {
    name: 'LIDL Supermarket',
    category: 'shopping',
    badge: 'ON-SITE MARKET',
    capacity: '1,200 CAP',
    subtitle: 'Full-Scale Coastal Festival Supermarket · East Cliffside',
    description:
      'Dedicated 45 × 39m modular LIDL supermarket inside the resort along the eastern cliffside promenade, offering chilled drinks, fresh bakery, snacks, and beach essentials at everyday prices.',
    highlights: ['Everyday Supermarket Prices', 'Fresh Bakery & Cold Drinks', 'Steps from Central Stage'],
  },
  'nib-140': {
    name: 'Energy Games Roller Rink',
    category: 'activities',
    badge: 'RETRO SKATING',
    capacity: '350 CAP',
    subtitle: 'Neon-Lit Open-Air Roller Skating Arena · West Edge',
    description:
      'Retro-futuristic 43 × 37m open-air skating arena powered by Energy Games with perimeter neon dasher boards, DJ booth, and skate rentals between Planets Park and the Ferris Wheel.',
    highlights: ['Neon-Lit Open-Air Rink', 'On-Site Skate Rentals', 'Live DJ Skating Sets'],
  },
  'nib-145': {
    name: 'Basketball Court by BT',
    category: 'activities',
    badge: 'SPORTS HUB',
    subtitle: 'Full-Size Floodlit Outdoor Court · North-Central Promenade',
    description:
      'Official tournament-grade blue acrylic outdoor basketball court powered by Banca Transilvania, hosting 3x3 summer tournaments, pick-up games, and evening floodlit sessions.',
    highlights: ['Full-Size Acrylic Court', 'LED Night Floodlights', '3x3 Summer Tournaments'],
  },
  'nib-146': {
    name: 'LIDL Padel Court 1 · Central',
    category: 'activities',
    badge: 'PADEL ARENA',
    subtitle: 'Bookable Glass-Walled Padel Court · Sports District',
    description:
      'Professional panoramic glass padel court built with LIDL in the north-central Sports District, featuring tournament turf, overhead LED lighting, and racket rental.',
    highlights: ['Bookable Pro Turf Court', 'Glass Walls & Floodlights', 'Equipment Rental On Site'],
  },
  'nib-147': {
    name: 'LIDL Padel Court 2 · Panoramic',
    category: 'activities',
    badge: 'PADEL ARENA',
    subtitle: 'Second Tournament Padel Court · Sports District',
    description:
      'Twin panoramic glass-walled padel court paired beside Court 1 and BT Basketball, welcoming casual coastal rallies and evening summer matches.',
    highlights: ['Panoramic Glass Enclosure', 'Evening Floodlit Matches', 'Next to Food Corner'],
  },
  'nib-planet': {
    name: 'Muzeul Planetelor · Planets Park',
    category: 'entertainment',
    badge: 'COSMIC GALLERY',
    capacity: '21 SPHERES',
    subtitle: 'Illuminated Solar System Sculpture Park · SW Green Lawn',
    description:
      'Signature open-air astronomical garden across the landscaped southwest lawn featuring 21 individually illuminated Solar System spheres (2m–7m diameter) crowned by the monumental ringed Nibiru centerpiece.',
    highlights: [
      '21 Illuminated Planetary Spheres',
      'Ringed NIBIRU Centerpiece',
      'Most Photographed Night Walk',
    ],
  },
  'nib-156': {
    name: 'Poarta Acces 1 · NW Main Gate',
    category: 'entries',
    badge: 'NORTHWEST GATE',
    subtitle: 'Parking 1 & 2, Coastal Bus Hub, Railway & Camping Entry',
    description:
      'Primary northwest festival portal equipped with Fast Lane (Acces Rapid), wristband check-in, ticketing booths, and guarded pedestrian approach from the CFR railway crossing, Bus Hub, and NIBIRU Camping.',
    highlights: ['Fast Lane (Acces Rapid)', 'Link to Parking & Bus Hub', 'MAI Security Post Nearby'],
  },
  'nib-008': {
    name: 'Poarta Acces 2 · SE Costinești Gate',
    category: 'entries',
    badge: 'SOUTHEAST GATE',
    subtitle: 'Str. Henri Coandă & Str. Emil Costinescu · Official Waze Pin',
    description:
      'Southeast resort entrance welcoming visitors arriving from Costinești, the coastal promenade, and Str. Henri Coandă, with Fast Lane check-in right beside Hype Play and NIBIRU Arena.',
    highlights: ['Fast Lane Check-In', 'Costinești Coastal Access', 'Steps from Hype Play & Arena'],
  },
  'nib-095': {
    name: 'Spital / Cort Medical',
    category: 'medical',
    badge: '24/7 MEDICAL',
    subtitle: 'Main Field Hospital & Emergency Triage · West Perimeter',
    description:
      'Primary 48 × 54m on-site medical compound and emergency triage hospital staffed around the clock alongside Caravana cu Medici and rapid-response paramedics.',
    highlights: ['24/7 Emergency Triage', 'Caravana cu Medici Partner', 'Ambulance Corridor Access'],
  },
  'nib-351': {
    name: 'NIBIRU Camping · Lun.R Camp',
    category: 'activities',
    badge: 'SEASIDE CAMPING',
    capacity: '12.5 HA · 8,000 CAP',
    subtitle: 'Official Camping & Glamping Village · North Toward Tuzla',
    description:
      'Expansive 12.5-hectare coastal camping and glamping village operated by Lun.R Camp directly north of Gate 1, offering 6 accommodation tiers from shaded tents to geodesic glamping domes and AC bungalows.',
    highlights: [
      'Operated by Lun.R Camp',
      '6 Tent, Glamping & Bungalow Tiers',
      'Direct Link to Gate 1 & Beach',
    ],
  },
  'nib-407': {
    name: 'Trenuleț NIBIRU',
    category: 'activities',
    badge: 'RESORT SHUTTLE',
    subtitle: 'Open-Air Internal Promenade Mini-Train Loop',
    description:
      'Illuminated open-air resort road train gliding along the landscaped promenade avenues, connecting families effortlessly between gates, NIBIRU Arena, and central plazas.',
    highlights: ['Hop-On Promenade Loop', 'Family Friendly', 'Evening LED Trim'],
  },
  'nib-211': {
    name: 'Book Zone Library & Café',
    category: 'coffee',
    badge: 'READING LOUNGE',
    subtitle: 'Open-Air Bookshop, Coffee & Kids Workshops',
    description:
      'Relaxed coastal reading pavilion and café along the central promenade hosting daytime children’s workshops, curated summer reads, and specialty coffee.',
    highlights: ['Open-Air Reading Lounge', 'Kids Creative Workshops', 'Specialty Coffee Bar'],
  },
  'nib-274': {
    name: 'Aryo Gaming / No Name Lounge',
    category: 'activities',
    badge: 'ESPORTS & VR',
    subtitle: 'Coastal Gaming Internet Café & VR Simulators',
    description:
      'Dedicated high-refresh esports gaming pavilion and VR simulator lounge on the eastern Promenade between Space Theater and LIDL.',
    highlights: ['Esports Gaming Stations', 'VR Simulators', 'Air-Conditioned Lounge'],
  },
  'nib-301': {
    name: 'Help Desk & Visitor Info',
    category: 'government',
    badge: 'CONCIERGE',
    subtitle: 'Central Information, Lost & Found & Accessibility Desk',
    description:
      'Official NIBIRU visitor services hub near the eastern promenade and LIDL, supporting cashless top-up inquiries, lost & found, and accessibility assistance.',
    highlights: ['Visitor Information', 'Lost & Found', 'Accessibility Support'],
  },
  'nib-401': {
    name: 'NIBIRU Coastal Bus Hub',
    category: 'entries',
    badge: 'SHUTTLE TERMINAL',
    subtitle: 'Dedicated Coastal Shuttles · West of CFR Railway',
    description:
      'Dedicated coastal shuttle terminal linking NIBIRU with Costinești, Tuzla, Eforie, Constanța, and Mamaia (20 RON fare, running every 30–45 minutes until 03:00).',
    highlights: ['Every 30–45 Min Until 03:00', '20 RON Coastal Shuttles', 'Direct Path to Gate 1'],
  },
  'nib-402': {
    name: 'Parking 1 · North Mega-Lot',
    category: 'government',
    badge: 'PARKING · DN39',
    subtitle: 'Primary Arrival Parking Directly Off DN39',
    description:
      'Expansive 294 × 321m managed visitor parking field west of the CFR railway with direct highway entry from DN39 (E87) and illuminated pedestrian access to Gate 1.',
    highlights: ['Direct DN39 Highway Access', 'Pedestrian Link to Gate 1', 'Illuminated Aisles'],
  },
  'nib-403': {
    name: 'Parking 2 · West Mega-Lot',
    category: 'government',
    badge: 'PARKING · DN39',
    subtitle: 'Secondary Arrival Parking Off DN39 Corridor',
    description:
      '284 × 257m overflow and festival mega-parking zone flanking the western DN39 transport gateway, supporting peak concert nights and weekend crowds.',
    highlights: ['Peak Festival Capacity', 'Adjacent to Bus Hub', 'Fast DN39 Egress'],
  },
  'epava-evanghelia': {
    name: 'Epava Evanghelia',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: '1968 Costinești Shipwreck · Offshore SE',
    description:
      'The legendary 1968 Greek cargo vessel resting offshore in the Black Sea just southeast of NIBIRU — Costinești’s unmistakable coastal silhouette against sunrise and golden-hour horizons.',
    highlights: ['1968 Historic Shipwreck', '~140m Offshore in Black Sea', 'Iconic Coastal Panorama'],
  },
  heliport: {
    name: 'Heliport VIP',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'Private Helicopter Landing Pad · West Corridor',
    description:
      'Dedicated circular concrete helipad west of the CFR Costinești–Constanța railway line, fitted with amber perimeter navigation beacons and windsock for VIP, artist, and medical air transfers.',
    highlights: ['VIP & Artist Air Transfers', '3.5 km South of Tuzla Aerodrome', '24/7 Beacon Lighting'],
  },
};

const FEATURED_PIN_IDS = [
  'nib-155',
  'nib-350',
  'nib-162',
  'nib-002',
  'nib-006',
  'nib-405',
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

/**
 * Mount a clean, non-intrusive collapsible "7 Universes" selector inside the topbar
 * with a centered glassmorphic popover that never blocks the drawer, detail card, dock, or radar.
 */
function mountWeeklyUniversesWidget(app) {
  const root = document.querySelector('.map-app-root');
  const controlsRow = root?.querySelector('.hud-controls-row');
  if (!root || !controlsRow) return;

  const DEFAULT_ACCENT = '#ffa0d1';
  let activeUniverseId = null;
  let isOpen = false;

  // Trigger pill in topbar (before cross-edition switch link)
  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = 'hud-btn outline nibiru-uni-trigger';
  triggerBtn.setAttribute('aria-expanded', 'false');
  triggerBtn.innerHTML = `<span class="nibiru-uni-dot"></span><span class="nibiru-uni-label">7 Universes</span>`;

  const switchEl = controlsRow.querySelector('[data-action="switch-edition"]');
  if (switchEl) {
    controlsRow.insertBefore(triggerBtn, switchEl);
  } else {
    controlsRow.appendChild(triggerBtn);
  }

  // Floating collapsible popover panel centered below topbar
  const panel = document.createElement('section');
  panel.className = 'nibiru-universes-panel';
  panel.setAttribute('aria-label', 'NIBIRU 7 Weekly Themed Universes');
  panel.innerHTML = `
    <div class="nibiru-uni-head">
      <div>
        <div class="nibiru-uni-title">✦ 7 Weekly Universes · Promenada NIBIRU</div>
        <div class="nibiru-uni-sub">Artistic Direction: Răzvan Dincă · Nightly transformations from 17:00</div>
      </div>
      <div class="nibiru-uni-head-actions">
        <button type="button" class="nibiru-uni-reset" data-uni-reset>Reset Pink</button>
        <button type="button" class="hud-close-btn" data-uni-close title="Close">×</button>
      </div>
    </div>
    <div class="nibiru-uni-strip"></div>
    <div class="nibiru-uni-detail">
      <div class="nibiru-uni-detail-copy">
        <div class="nibiru-uni-detail-heading">Select a night to preview its coastal universe</div>
        <div class="nibiru-uni-detail-desc">
          Clicking any of the 7 Promenade nights tints the NIBIRU HUD accent and highlights its evening atmosphere at Central Stage &amp; Promenada.
        </div>
      </div>
      <div class="nibiru-uni-detail-actions">
        <button type="button" class="hud-btn active" data-uni-stage>♪ Central Stage</button>
        <button type="button" class="hud-btn outline" data-uni-night>✦ Night Mood</button>
      </div>
    </div>
  `;
  root.appendChild(panel);

  const stripEl = panel.querySelector('.nibiru-uni-strip');
  const headingEl = panel.querySelector('.nibiru-uni-detail-heading');
  const descEl = panel.querySelector('.nibiru-uni-detail-desc');
  const labelEl = triggerBtn.querySelector('.nibiru-uni-label');

  function setPanelOpen(next) {
    isOpen = next;
    panel.classList.toggle('open', isOpen);
    triggerBtn.classList.toggle('open', isOpen);
    triggerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  }

  function applyUniverse(uni) {
    const docStyle = document.documentElement.style;
    if (!uni) {
      activeUniverseId = null;
      docStyle.setProperty('--accent', DEFAULT_ACCENT);
      labelEl.textContent = '7 Universes';
      headingEl.textContent = 'NIBIRU Signature Cosmic Pink · 2026 Season';
      descEl.textContent =
        '16 July – 6 September 2026 (Season 2: 24 June – 5 September 2027). Choose any weekday above to explore the 7 nightly Promenade universes.';
    } else {
      activeUniverseId = uni.id;
      docStyle.setProperty('--accent', uni.color);
      labelEl.textContent = `${uni.day}: ${uni.title}`;
      headingEl.textContent = `${uni.fullDay} — ${uni.title}`;
      descEl.textContent = uni.description;
    }
    renderStrip();
  }

  function renderStrip() {
    stripEl.innerHTML = WEEKLY_UNIVERSES.map(
      (u) => `
        <button
          type="button"
          class="nibiru-uni-chip ${u.id === activeUniverseId ? 'active' : ''}"
          style="--uni-color:${u.color}"
          data-uni="${u.id}"
        >
          <span class="nibiru-uni-day">${u.day}</span>
          <span class="nibiru-uni-name">${u.title}</span>
        </button>
      `
    ).join('');
  }

  stripEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.nibiru-uni-chip');
    if (!btn) return;
    const id = btn.dataset.uni;
    if (id === activeUniverseId) {
      applyUniverse(null);
      return;
    }
    const found = WEEKLY_UNIVERSES.find((u) => u.id === id);
    if (found) applyUniverse(found);
  });

  triggerBtn.addEventListener('click', () => setPanelOpen(!isOpen));
  panel.querySelector('[data-uni-close]').addEventListener('click', () => setPanelOpen(false));
  panel.querySelector('[data-uni-reset]').addEventListener('click', () => applyUniverse(null));

  panel.querySelector('[data-uni-stage]').addEventListener('click', () => {
    setPanelOpen(false);
    app.flyToPreset('central-stage-sea');
  });

  panel.querySelector('[data-uni-night]').addEventListener('click', () => {
    app.setAtmosphereMode('night');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) setPanelOpen(false);
  });

  renderStrip();
}

async function boot() {
  const app = await createMapApp({
    container: '#app',
    edition: 'nibiru',
    title: 'NIBIRU',
    subtitle: 'COSTINEȘTI–TUZLA · BLACK SEA 2026',
    logoHtml: NIBIRU_LOGO_HTML,
    defaultAtmosphere: 'golden',
    homeUrl: '../index.html',
    map2dUrl: '../assets/nibiru-harta-oficiala-2026.webp',
    geojsonUrl: '../data/nibiru-official-geojson.json',
    catalogUrl: '../data/nibiru-official-catalog.json',
    switchEdition: {
      label: 'Beach, Please! Theme',
      url: '../beach-please/index.html',
    },
    cameraPresets: CAMERA_PRESETS,
    featuredPinIds: FEATURED_PIN_IDS,
    poiOverrides: POI_OVERRIDES,
    palette: {
      accent: '#ffa0d1',
      terrainBase: '#273b2a',
      grass: '#32663a',
      campingGrass: '#2e5f3d',
      sand: '#e8cfa0',
      sea: '#0e5b88',
      concrete: '#6e7380',
      plaza: '#c8beb6',
      walkway: '#d9d0c9',
      terrace: '#a58565',
      categories: {
        events: '#ff3db8',
        nightlife: '#ffa0d1',
        entertainment: '#c1a5fc',
        activities: '#74ca3b',
        food: '#ff8a5b',
        coffee: '#ddbb63',
        shopping: '#bce7ff',
        beauty: '#ffafaf',
        entries: '#f2b84b',
        toilets: '#38bdf8',
        medical: '#ff6a6a',
        government: '#94a3b8',
        landmark: '#5eead4',
      },
    },
    atmosphere: {
      day: {
        skyTop: '#1674c9',
        skyMid: '#7bcbf7',
        skyHorizon: '#eef7fd',
        fogColor: '#d4ebf9',
        fogDensity: 0.00038,
        sunColor: '#fff9eb',
        sunIntensity: 2.4,
        sunPos: [260, 430, 180],
        hemiSky: '#b4e2ff',
        hemiGround: '#566b52',
        hemiIntensity: 1.08,
        fillColor: '#a8d5ff',
        fillIntensity: 0.45,
        exposure: 1.08,
      },
      golden: {
        skyTop: '#24184e',
        skyMid: '#cc5c8a',
        skyHorizon: '#ffbb7a',
        fogColor: '#d98a78',
        fogDensity: 0.00052,
        sunColor: '#ffb067',
        sunIntensity: 2.55,
        sunPos: [-460, 112, 115],
        hemiSky: '#ffbe94',
        hemiGround: '#392c46',
        hemiIntensity: 0.88,
        fillColor: '#c1a5fc',
        fillIntensity: 0.56,
        exposure: 1.08,
        starOpacity: 0.28,
        emissiveFactor: 0.68,
        beamOpacity: 0.46,
        celestialColor: '#ffd996',
      },
      night: {
        skyTop: '#020208',
        skyMid: '#120829',
        skyHorizon: '#2f124c',
        fogColor: '#0b071a',
        fogDensity: 0.00064,
        sunColor: '#bce7ff',
        sunIntensity: 0.96,
        sunPos: [280, 260, -240],
        hemiSky: '#58449c',
        hemiGround: '#110d1c',
        hemiIntensity: 0.76,
        fillColor: '#ff7ec8',
        fillIntensity: 0.54,
        exposure: 1.18,
        starOpacity: 1.0,
        emissiveFactor: 1.12,
        beamOpacity: 1.0,
        fireworks: true,
        celestialColor: '#e2f1ff',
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

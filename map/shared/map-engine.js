import * as THREE from 'three';
import { xzToLonLat, extractRings } from './geo.js';
import { AtmosphereController } from './atmosphere.js';
import { buildTerrain } from './terrain-builder.js';
import { buildStructures } from './structures-builder.js';
import { CameraController } from './camera-controller.js';

const BP_EXCLUDED_POIS = new Set([
  'nib-planet', 'nib-162', 'nib-195', 'nib-163', 'nib-164', 'nib-165', 'nib-166', 'nib-167',
  'nib-168', 'nib-169', 'nib-170', 'nib-171', 'nib-172', 'nib-173', 'nib-174', 'nib-175',
  'nib-176', 'nib-177', 'nib-178', 'nib-306', 'nib-321', 'nib-322', 'nib-323', 'nib-324',
  'nib-325',
]);

const ICONS = {
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  list: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  sunset: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10V4m0 0-3 3m3-3 3 3"/><path d="M3 17h18"/><path d="M5 17a7 7 0 0 1 14 0"/><path d="M5 21h14"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  minus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M5 12h14"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  corridors: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 2 8 12 13 22 8 12 3"/><polyline points="2 13 12 18 22 13"/><polyline points="2 18 12 23 22 18"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
};

const CAT_SVGS = {
  events: `<svg viewBox="0 0 24 24"><polygon points="12 3 14.9 8.9 21.4 9.8 16.7 14.4 17.8 20.9 12 17.8 6.2 20.9 7.3 14.4 2.6 9.8 9.1 8.9 12 3"/></svg>`,
  nightlife: `<svg viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  entertainment: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><path d="M12 4v16M4 12h16"/></svg>`,
  activities: `<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  food: `<svg viewBox="0 0 24 24"><path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M17 3v18M14 3v6a3 3 0 0 0 3 3"/></svg>`,
  coffee: `<svg viewBox="0 0 24 24"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/></svg>`,
  shopping: `<svg viewBox="0 0 24 24"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`,
  beauty: `<svg viewBox="0 0 24 24"><path d="m12 3 2.2 6.2L20 11l-5.8 1.8L12 19l-2.2-6.2L4 11l5.8-1.8z"/></svg>`,
  entries: `<svg viewBox="0 0 24 24"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>`,
  toilets: `<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="2"/><path d="M7 10h4v5l-1 6H8l-1-6z"/><circle cx="16" cy="6" r="2"/><path d="M14 10h4l1 5h-2l-1 6h-1v-6h-1z"/></svg>`,
  medical: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  government: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>`,
  landmark: `<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><path d="M12 7v14M5 12H2a10 10 0 0 0 20 0h-3"/></svg>`,
};

const BUILTIN_POIS = {
  'epava-evanghelia': {
    name: 'Epava Evanghelia',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: 'Costinești Coastal Shipwreck · Offshore SE',
    description:
      'Iconic 1968 131m Greek cargo shipwreck resting offshore in the Black Sea southeast of the NIBIRU coastline.',
    highlights: ['131m Hull', 'Black Sea Horizon', 'Official OSM Footprint'],
  },
  heliport: {
    name: 'Heliport',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'Private Helicopter Pad · West Corridor',
    description:
      'Concrete helipad west of the Costinești railway line between Parking 1 and Bus Stop.',
    highlights: ['VIP Air Transfers', 'Emergency Pad', 'West Corridor'],
  },
  'nib-407': {
    name: 'Trenuleț',
    category: 'activities',
    badge: 'INTERNAL SHUTTLE',
    subtitle: 'Resort Mini-Train Loop',
    description:
      'Open-air resort road train circulating along the internal promenade connecting southern gates and central attractions.',
    highlights: ['Hop-on Loop', 'Promenade Route'],
  },
  'nib-planet': {
    name: 'Muzeul Planetelor',
    category: 'entertainment',
    badge: 'OUTDOOR GALLERY',
    subtitle: '21 Illuminated Planetary Spheres',
    description:
      'Open-air astronomical sculpture park featuring 21 scaled planetary spheres and the central ringed Nibiru monument.',
    highlights: ['21 Spheres', 'Ringed Centerpiece', 'SW Lawn'],
  },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function fetchOptionalJson(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Bootstrap a complete themed Three.js 3D Map application using official 2026 datasets.
 *
 * @param {object} config
 */
export async function createMapApp(config = {}) {
  const edition = config.edition || 'nibiru';
  const title = config.title || (edition === 'beach-please' ? 'BEACH, PLEASE!' : 'NIBIRU');
  const subtitle = config.subtitle || 'COSTINEȘTI · 2026';
  const homeUrl = config.homeUrl || '../index.html';
  const map2dUrl =
    config.map2dUrl ||
    (edition === 'beach-please'
      ? '../assets/beach-please-map-2026.webp'
      : '../assets/nibiru-harta-oficiala-2026.webp');
  const geojsonUrl = config.geojsonUrl || '../data/nibiru-official-geojson.json';
  const catalogUrl = config.catalogUrl || '../data/nibiru-official-catalog.json';
  const surroundingsUrl = config.surroundingsUrl !== undefined ? config.surroundingsUrl : '../data/nibiru-surroundings.json';
  const orientationsUrl = config.orientationsUrl !== undefined ? config.orientationsUrl : '../data/nibiru-orientations.json';
  const bundleExtractedUrl =
    config.bundleExtractedUrl !== undefined
      ? config.bundleExtractedUrl
      : '../data/nibiru-bundle-extracted.json';

  const host =
    typeof config.container === 'string'
      ? document.querySelector(config.container)
      : config.container || document.body;

  const isBP = edition === 'beach-please';
  const bpLayoutUrl = isBP
    ? config.bpLayoutUrl !== undefined
      ? config.bpLayoutUrl
      : '../data/beach-please-2026-layout.json'
    : null;
  const nibiruUrl = isBP ? config.switchEdition?.url || '../nibiru/index.html' : './index.html';
  const bpUrl = isBP ? './index.html' : config.switchEdition?.url || '../beach-please/index.html';

  const root = document.createElement('div');
  root.className = `map-app-root edition-${edition}`;
  root.innerHTML = `
    <div class="map-canvas-host"></div>

    <div class="map-2d-overlay" aria-hidden="true">
      <div class="map-2d-stage">
        <img src="${escapeHtml(map2dUrl)}" alt="Official 2026 2D Map" draggable="false" />
      </div>
      <div class="map-2d-controls glass-panel">
        <button type="button" data-2d="zoom-out">Zoom Out</button>
        <button type="button" data-2d="reset">Reset</button>
        <button type="button" data-2d="zoom-in">Zoom In</button>
        <button type="button" data-2d="back-3d">Return to 3D</button>
      </div>
    </div>

    <div class="hud-pins-layer"></div>

    <!-- Top-Left Floating Apple Maps Search & Explorer Pill/Card -->
    <aside class="hud-explorer glass-panel" aria-label="Search and explore venues">
      <div class="hud-explorer-head">
        <div class="hud-brand-row">
          <div class="hud-brand-main">
            ${
              config.logoHtml
                ? config.logoHtml
                : `<div>
                     <div class="hud-brand-title">${escapeHtml(title)}</div>
                     <div class="hud-brand-sub">${escapeHtml(subtitle)}</div>
                   </div>`
            }
          </div>
          <div class="hud-head-actions">
            <button type="button" class="hud-icon-btn" data-action="toggle-list" title="Toggle Venues List" aria-label="Toggle Venues List">
              ${ICONS.list}
            </button>
          </div>
        </div>

        <div class="hud-search-box">
          <span class="hud-search-icon" aria-hidden="true">${ICONS.search}</span>
          <input class="hud-search-input" type="search" placeholder="Search venues, food, gates..." autocomplete="off" />
          <span class="hud-count-pill">0</span>
        </div>

        <div class="hud-cat-strip"></div>
      </div>
      <div class="hud-poi-list"></div>
    </aside>

    <!-- Top-Right Floating Control Pills -->
    <div class="hud-top-controls">
      <div class="hud-seg glass-panel" role="group" aria-label="Map Edition">
        <a class="hud-seg-btn ${!isBP ? 'active' : ''}" ${!isBP ? 'aria-current="page"' : 'data-action="switch-edition"'} href="${escapeHtml(nibiruUrl)}">NIBIRU</a>
        <a class="hud-seg-btn ${isBP ? 'active' : ''}" ${isBP ? 'aria-current="page"' : 'data-action="switch-edition"'} href="${escapeHtml(bpUrl)}">BEACH, PLEASE!</a>
      </div>

      ${config.topSlotHtml ? config.topSlotHtml : ''}

      <div class="hud-seg glass-panel" role="group" aria-label="Map Dimension">
        <button type="button" class="hud-seg-btn active" data-view="3d">3D</button>
        <button type="button" class="hud-seg-btn" data-view="2d">2D</button>
      </div>

      <div class="hud-seg glass-panel" role="group" aria-label="Lighting">
        <button type="button" class="hud-seg-btn icon-only" data-atmo="day" title="Daylight" aria-label="Daylight">${ICONS.sun}</button>
        <button type="button" class="hud-seg-btn icon-only" data-atmo="golden" title="Golden Hour" aria-label="Golden Hour">${ICONS.sunset}</button>
        <button type="button" class="hud-seg-btn icon-only" data-atmo="night" title="Night" aria-label="Night">${ICONS.moon}</button>
      </div>

      <a class="hud-portal-btn glass-panel" href="${escapeHtml(homeUrl)}" title="Portal Hub" aria-label="Portal Hub">
        ${ICONS.home}
      </a>
    </div>

    <!-- Right-Edge Vertical Apple Maps Control Rail -->
    <div class="hud-rail">
      <button type="button" class="hud-compass glass-panel" title="Reset North Overview (R)" aria-label="Reset Compass">
        <div class="hud-compass-dial">
          <span class="hud-compass-n">N</span>
          <span class="hud-compass-needle"></span>
        </div>
      </button>

      <div class="hud-rail-stack glass-panel">
        <button type="button" class="hud-rail-btn" data-action="zoom-in" title="Zoom In" aria-label="Zoom In">${ICONS.plus}</button>
        <button type="button" class="hud-rail-btn" data-action="zoom-out" title="Zoom Out" aria-label="Zoom Out">${ICONS.minus}</button>
      </div>

      <div class="hud-rail-stack glass-panel" data-rail="layers">
        <button type="button" class="hud-rail-btn active" data-action="pins" title="Toggle Map Pins" aria-label="Toggle Map Pins">${ICONS.pin}</button>
        <button type="button" class="hud-rail-btn" data-action="tour" title="Cinematic Tour" aria-label="Cinematic Tour">${ICONS.play}</button>
        <button type="button" class="hud-rail-btn" data-action="minimap" title="Toggle Overview Radar" aria-label="Toggle Overview Radar">${ICONS.map}</button>
      </div>
    </div>

    <div class="hud-minimap-pop glass-panel" aria-hidden="true">
      <canvas width="336" height="276"></canvas>
    </div>

    <!-- Floating Apple Maps Place Inspector Sheet -->
    <section class="hud-detail-card glass-panel" aria-live="polite">
      <div class="hud-detail-top">
        <div class="hud-detail-eyebrow"></div>
        <button type="button" class="hud-detail-close" title="Close" aria-label="Close">${ICONS.close}</button>
      </div>
      <h2 class="hud-detail-title"></h2>
      <div class="hud-detail-sub"></div>
      <p class="hud-detail-desc"></p>
      <div class="hud-detail-tags"></div>
      <div class="hud-detail-gps"></div>
      <div class="hud-detail-actions">
        <button type="button" class="hud-action-btn primary" data-detail="street">Street View</button>
        <button type="button" class="hud-action-btn" data-detail="aerial">Aerial View</button>
      </div>
    </section>

    <!-- Bottom-Center Viewpoints Pill Dock -->
    <nav class="hud-camera-dock glass-panel" aria-label="Viewpoints"></nav>

    <div class="hud-loader">
      <div class="hud-loader-title">${escapeHtml(title)}</div>
      <div class="hud-loader-bar-wrap"><div class="hud-loader-bar"></div></div>
      <div class="hud-loader-status">Loading 2026 coastal dataset...</div>
    </div>
  `;

  host.innerHTML = '';
  host.appendChild(root);

  const canvasHost = root.querySelector('.map-canvas-host');
  const pinsLayer = root.querySelector('.hud-pins-layer');
  const loaderEl = root.querySelector('.hud-loader');
  const loaderBar = root.querySelector('.hud-loader-bar');
  const loaderStatus = root.querySelector('.hud-loader-status');

  const setProgress = (pct, text) => {
    loaderBar.style.width = `${pct}%`;
    loaderStatus.textContent = text;
  };

  setProgress(24, 'Loading GeoJSON, catalog & coastal surroundings...');
  const [geojson, catalog, surroundings, orientations, bundleData, bpLayout] = await Promise.all([
    fetch(geojsonUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${geojsonUrl}: ${r.status}`);
      return r.json();
    }),
    fetch(catalogUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${catalogUrl}: ${r.status}`);
      return r.json();
    }),
    fetchOptionalJson(surroundingsUrl).catch(() => null),
    fetchOptionalJson(orientationsUrl).catch(() => null),
    fetchOptionalJson(bundleExtractedUrl).catch(() => null),
    bpLayoutUrl ? fetchOptionalJson(bpLayoutUrl).catch(() => null) : Promise.resolve(null),
  ]);

  if (isBP && Array.isArray(bpLayout?.removedOrReplacedNibiruIds?.hiddenIds)) {
    for (const hiddenId of bpLayout.removedOrReplacedNibiruIds.hiddenIds) {
      BP_EXCLUDED_POIS.add(hiddenId);
    }
  }

  setProgress(52, 'Initializing WebGL renderer...');

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvasHost.clientWidth || window.innerWidth, canvasHost.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    46,
    (canvasHost.clientWidth || window.innerWidth) / Math.max(1, canvasHost.clientHeight || window.innerHeight),
    1.5,
    5200
  );

  const atmosphere = new AtmosphereController(scene, renderer, config);

  const defaultPreset = config.cameraPresets?.[0];
  const cameraController = new CameraController(camera, renderer.domElement, {
    defaultPos: defaultPreset?.pos || [210, 215, 315],
    defaultTarget: defaultPreset?.target || [-35, 10, -5],
  });

  setProgress(72, 'Building Black Sea coastline & 159 ground surfaces...');
  const terrain = buildTerrain(geojson, config, surroundings);
  scene.add(terrain.group);

  setProgress(88, 'Constructing 2026 stages, venues & props...');
  const structures = buildStructures(geojson, catalog, config, orientations, bundleData, bpLayout);
  scene.add(structures.group);

  for (const item of [...(terrain.nightMaterials || []), ...(structures.nightMaterials || [])]) {
    atmosphere.registerNightEmissive(item.mat, item.baseIntensity);
  }
  for (const bg of structures.beamGroups || []) {
    atmosphere.registerBeamGroup(bg);
  }

  // Respect optional ?atmo= or ?view= query params from portal quick jumps
  const urlParams = new URLSearchParams(window.location.search);
  const initialAtmo = urlParams.get('atmo') || config.defaultAtmosphere || 'golden';
  atmosphere.setMode(['day', 'golden', 'night'].includes(initialAtmo) ? initialAtmo : 'golden');

  const featureCenters = { ...(terrain.featureCenters || {}), ...(structures.featureCenters || {}) };
  const pickableMeshes = [...(terrain.pickableMeshes || []), ...(structures.pickableMeshes || [])];

  const selRingMat = new THREE.MeshBasicMaterial({
    color: config.palette?.accent || (isBP ? '#00FF00' : '#ffa0d1'),
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.84, 1.0, 40), selRingMat);
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.48;
  selRing.visible = false;
  scene.add(selRing);

  const categoryMeta = {};
  for (const c of catalog.categories || []) {
    categoryMeta[c.key] = {
      key: c.key,
      label: c.label,
      color: config.palette?.categories?.[c.key] || c.color,
      svg: CAT_SVGS[c.key] || CAT_SVGS.government,
    };
  }
  categoryMeta.landmark = {
    key: 'landmark',
    label: 'Landmarks',
    color: config.palette?.categories?.landmark || '#38bdf8',
    svg: CAT_SVGS.landmark,
  };

  const poisById = {};
  for (const [fid, stand] of Object.entries(catalog.stands || {})) {
    if (isBP && BP_EXCLUDED_POIS.has(fid)) continue;
    poisById[fid] = {
      id: fid,
      name: stand.name || fid,
      category: stand.category || catalog.categoryById?.[fid] || 'government',
      description: stand.description || '',
      brands: catalog.brandsById?.[fid] || [],
      highlights: catalog.brandsById?.[fid] || [],
    };
  }

  for (const [fid, fac] of Object.entries(catalog.facilities || {})) {
    if (isBP && BP_EXCLUDED_POIS.has(fid)) continue;
    poisById[fid] = {
      id: fid,
      name: fac.name || fid,
      category: catalog.categoryById?.[fid] || 'government',
      description:
        fid === 'nib-095'
          ? 'On-site medical compound with emergency response team and first-aid station.'
          : fid === 'nib-156' || fid === 'nib-008'
          ? 'Access gate with wristband check-in and Fast Lane security lanes.'
          : 'Dedicated restroom and sanitation facility block.',
      highlights: [fac.name || fid],
    };
  }

  for (const f of geojson.features || []) {
    const p = f.properties || {};
    if (p.kind !== 'building') continue;
    const fid = p.id;
    if (isBP && BP_EXCLUDED_POIS.has(fid)) continue;
    if (!poisById[fid] && featureCenters[fid]) {
      poisById[fid] = {
        id: fid,
        name: p.name || fid,
        category: catalog.categoryById?.[fid] || 'events',
        description: `${p.name || fid} inside the Costinești venue grounds.`,
        highlights: p.class ? [`Structure ${p.class}`] : [],
      };
    }
  }

  for (const [fid, info] of Object.entries(BUILTIN_POIS)) {
    if (isBP && BP_EXCLUDED_POIS.has(fid)) continue;
    if (featureCenters[fid]) {
      poisById[fid] = { id: fid, ...info };
    }
  }

  for (const lm of config.extraLandmarks || []) {
    if (!featureCenters[lm.id] && lm.x === undefined) continue;
    poisById[lm.id] = {
      id: lm.id,
      name: lm.name || lm.id,
      category: lm.category || 'events',
      badge: lm.badge || '',
      capacity: lm.capacity || '',
      subtitle: lm.subtitle || '',
      description: lm.description || '',
      highlights: lm.highlights || [],
    };
  }

  for (const [fid, ov] of Object.entries(config.poiOverrides || {})) {
    if (isBP && BP_EXCLUDED_POIS.has(fid)) continue;
    const prev = poisById[fid] || { id: fid, name: fid, category: 'events', description: '', highlights: [] };
    poisById[fid] = {
      ...prev,
      ...ov,
      id: fid,
      highlights: ov.highlights ?? prev.highlights ?? [],
    };
  }

  const allPois = Object.values(poisById)
    .filter((p) => Boolean(featureCenters[p.id]))
    .sort((a, b) => a.name.localeCompare(b.name, 'ro'));

  const featuredSet = new Set(
    config.featuredPinIds || [
      'nib-189',
      'nib-350',
      'nib-006',
      'nib-009',
      'nib-002',
      'nib-156',
      'nib-008',
      'nib-095',
      'nib-351',
      'epava-evanghelia',
    ]
  );

  let selectedPoiId = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let pinsVisible = true;
  let viewMode = '3d';
  let tourActive = false;
  let tourIndex = 0;
  let tourTimer = 0;
  let minimapOpen = false;
  let activePresetId = defaultPreset?.id || null;

  // ==================== Explorer Drawer ====================
  const explorerEl = root.querySelector('.hud-explorer');
  const toggleListBtn = root.querySelector('[data-action="toggle-list"]');
  const searchInput = root.querySelector('.hud-search-input');
  const countPill = root.querySelector('.hud-count-pill');
  const catStrip = root.querySelector('.hud-cat-strip');
  const poiListEl = root.querySelector('.hud-poi-list');

  function setExplorerExpanded(open) {
    explorerEl.classList.toggle('expanded', open);
    toggleListBtn.classList.toggle('active', open);
  }

  toggleListBtn.addEventListener('click', () => {
    setExplorerExpanded(!explorerEl.classList.contains('expanded'));
  });

  const orderedCats = config.categoryOrder?.length
    ? config.categoryOrder
    : [
        'events',
        'nightlife',
        'entertainment',
        'activities',
        'food',
        'coffee',
        'shopping',
        'beauty',
        'entries',
        'toilets',
        'medical',
        'government',
        'landmark',
      ];

  const availableCats = ['all', ...orderedCats.filter((k) => categoryMeta[k])];
  for (const key of Object.keys(categoryMeta)) {
    if (!availableCats.includes(key)) availableCats.push(key);
  }

  function renderCategoryChips() {
    catStrip.innerHTML = availableCats
      .map((key) => {
        if (key === 'all') {
          return `<button type="button" class="hud-cat-chip ${activeCategory === 'all' ? 'active' : ''}" data-cat="all">All</button>`;
        }
        const meta = categoryMeta[key];
        return `<button type="button" class="hud-cat-chip ${activeCategory === key ? 'active' : ''}" data-cat="${escapeHtml(key)}">
          <span class="hud-cat-dot" style="background:${escapeHtml(meta.color)}"></span>
          <span>${escapeHtml(meta.label)}</span>
        </button>`;
      })
      .join('');
  }

  function getFilteredPois() {
    const q = searchQuery.trim().toLowerCase();
    return allPois.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) return false;
      if (!q) return true;
      const hay = `${p.name} ${p.subtitle || ''} ${p.badge || ''} ${p.description || ''} ${(p.highlights || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function renderPoiList() {
    const list = getFilteredPois();
    countPill.textContent = String(list.length);
    poiListEl.innerHTML = list
      .map((p) => {
        const meta = categoryMeta[p.category] || { color: '#94a3b8', label: p.category };
        return `<button type="button" class="hud-poi-item ${p.id === selectedPoiId ? 'selected' : ''}" data-poi="${escapeHtml(p.id)}">
          <span class="hud-cat-dot" style="background:${escapeHtml(meta.color)}"></span>
          <div class="hud-poi-item-info">
            <div class="hud-poi-item-name">${escapeHtml(p.name)}</div>
            <div class="hud-poi-item-meta">${escapeHtml(p.badge || p.subtitle || meta.label)}</div>
          </div>
        </button>`;
      })
      .join('');
  }

  catStrip.addEventListener('click', (e) => {
    const btn = e.target.closest('.hud-cat-chip');
    if (!btn) return;
    activeCategory = btn.dataset.cat;
    renderCategoryChips();
    renderPoiList();
    rebuildPinElements();
    if (activeCategory !== 'all') setExplorerExpanded(true);
  });

  const bindHorizontalWheel = (el) => {
    if (!el) return;
    el.addEventListener(
      'wheel',
      (e) => {
        if (el.scrollWidth <= el.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          el.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  };
  bindHorizontalWheel(catStrip);

  searchInput.addEventListener('focus', () => {
    setExplorerExpanded(true);
  });
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    setExplorerExpanded(true);
    renderPoiList();
    rebuildPinElements();
  });

  poiListEl.addEventListener('click', (e) => {
    const item = e.target.closest('.hud-poi-item');
    if (!item) return;
    selectPoi(item.dataset.poi, { fly: true });
    if (window.innerHeight < 780) setExplorerExpanded(false);
  });

  renderCategoryChips();
  renderPoiList();

  // ==================== Floating 3D Apple Maps Pins ====================
  let activePinNodes = [];

  function rebuildPinElements() {
    pinsLayer.innerHTML = '';
    activePinNodes = [];
    if (!pinsVisible || viewMode !== '3d') return;

    let candidates;
    if (activeCategory === 'all' && !searchQuery.trim()) {
      candidates = allPois.filter((p) => featuredSet.has(p.id) || p.id === selectedPoiId);
    } else {
      candidates = getFilteredPois().slice(0, 34);
      if (selectedPoiId && poisById[selectedPoiId] && !candidates.some((c) => c.id === selectedPoiId)) {
        candidates.unshift(poisById[selectedPoiId]);
      }
    }

    for (const p of candidates) {
      const center = featureCenters[p.id];
      if (!center) continue;
      const meta = categoryMeta[p.category] || { color: '#64748b', svg: CAT_SVGS.government };
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `hud-pin${p.id === selectedPoiId ? ' selected' : ''}`;
      el.dataset.poi = p.id;
      el.innerHTML = `<span class="hud-pin-badge" style="background:${escapeHtml(meta.color)}">${meta.svg}</span><span class="hud-pin-label">${escapeHtml(p.name)}</span>`;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectPoi(p.id, { fly: true });
      });
      pinsLayer.appendChild(el);
      activePinNodes.push({
        id: p.id,
        el,
        worldPos: new THREE.Vector3(center.x, Math.max(6, center.y + 4), center.z),
      });
    }
  }

  const _projVec = new THREE.Vector3();
  function updatePinsProjection() {
    if (!pinsVisible || viewMode !== '3d') return;
    const w = canvasHost.clientWidth || window.innerWidth;
    const h = canvasHost.clientHeight || window.innerHeight;
    const camPos = camera.position;

    const visiblePins = [];
    for (const pin of activePinNodes) {
      _projVec.copy(pin.worldPos).project(camera);
      if (_projVec.z > 1 || _projVec.z < -1) {
        pin.el.style.display = 'none';
        continue;
      }
      const sx = (_projVec.x * 0.5 + 0.5) * w;
      const sy = (-_projVec.y * 0.5 + 0.5) * h;
      const isSelected = pin.id === selectedPoiId;
      if (!isSelected && (sx < 74 || (sx < 368 && sy < 176) || sx > w - 104 || sy < 76 || sy > h - 80)) {
        pin.el.style.display = 'none';
        continue;
      }
      if (sx < -100 || sx > w + 100 || sy < -60 || sy > h + 60) {
        pin.el.style.display = 'none';
        continue;
      }
      const dist = camPos.distanceTo(pin.worldPos);
      visiblePins.push({ pin, sx, sy, dist, isSelected });
    }

    visiblePins.sort((a, b) => {
      if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
      return a.dist - b.dist;
    });

    const placed = [];
    for (const entry of visiblePins) {
      if (
        !entry.isSelected &&
        placed.some((p) => Math.abs(entry.sx - p.sx) < 156 && Math.abs(entry.sy - p.sy) < 48)
      ) {
        entry.pin.el.style.display = 'none';
        continue;
      }
      const opacity = entry.isSelected ? 1 : THREE.MathUtils.clamp(1.22 - entry.dist / 900, 0.3, 1);
      entry.pin.el.style.display = 'inline-flex';
      entry.pin.el.style.transform = `translate(${entry.sx.toFixed(1)}px, ${entry.sy.toFixed(1)}px) translate(-50%, -100%)`;
      entry.pin.el.style.opacity = opacity.toFixed(2);
      placed.push({ sx: entry.sx, sy: entry.sy });
    }
  }

  // ==================== Place Detail Sheet ====================
  const detailCard = root.querySelector('.hud-detail-card');
  const detailEyebrow = root.querySelector('.hud-detail-eyebrow');
  const detailTitle = root.querySelector('.hud-detail-title');
  const detailSub = root.querySelector('.hud-detail-sub');
  const detailDesc = root.querySelector('.hud-detail-desc');
  const detailTags = root.querySelector('.hud-detail-tags');
  const detailGps = root.querySelector('.hud-detail-gps');

  function closeDetailCard() {
    selectedPoiId = null;
    detailCard.classList.remove('visible');
    selRing.visible = false;
    renderPoiList();
    rebuildPinElements();
  }

  root.querySelector('.hud-detail-close').addEventListener('click', closeDetailCard);

  root.querySelector('[data-detail="street"]').addEventListener('click', () => {
    if (!selectedPoiId || !featureCenters[selectedPoiId]) return;
    const c = featureCenters[selectedPoiId];
    cameraController.focusPoint(c.x, c.y * 0.4, c.z, Math.max(28, (c.radius || 16) * 1.35), 11, 0.95);
  });

  root.querySelector('[data-detail="aerial"]').addEventListener('click', () => {
    if (!selectedPoiId || !featureCenters[selectedPoiId]) return;
    const c = featureCenters[selectedPoiId];
    cameraController.focusPoint(c.x, c.y, c.z, Math.max(72, (c.radius || 20) * 2.5), 54, 1.0);
  });

  function selectPoi(fid, { fly = true } = {}) {
    const poi = poisById[fid];
    const center = featureCenters[fid];
    if (!poi || !center) return;

    stopTour();
    selectedPoiId = fid;

    const meta = categoryMeta[poi.category] || { color: '#94a3b8', label: poi.category };
    const eyeParts = [
      `<span class="hud-cat-dot" style="background:${escapeHtml(meta.color)}"></span>`,
      `<span>${escapeHtml(poi.badge || meta.label)}</span>`,
    ];
    if (poi.capacity) eyeParts.push(`<span>· ${escapeHtml(poi.capacity)}</span>`);
    detailEyebrow.innerHTML = eyeParts.join('');

    detailTitle.textContent = poi.name;
    detailSub.textContent = poi.subtitle || '';
    detailSub.style.display = poi.subtitle ? 'block' : 'none';
    detailDesc.textContent = poi.description || 'Official 2026 Costinești venue landmark.';

    const tags = (poi.highlights || []).filter(Boolean).slice(0, 4);
    detailTags.innerHTML = tags.map((t) => `<span class="hud-detail-tag">${escapeHtml(t)}</span>`).join('');
    detailTags.style.display = tags.length ? 'flex' : 'none';

    const gps = xzToLonLat(center.x, center.z);
    detailGps.textContent = `${gps.lat.toFixed(5)}° N, ${gps.lon.toFixed(5)}° E · ${fid}`;

    setExplorerExpanded(false);
    detailCard.classList.add('visible');

    const ringRadius = Math.max(8, Math.min(54, (center.radius || 14) * 1.05));
    selRing.position.set(center.x, 0.48, center.z);
    selRing.scale.setScalar(ringRadius);
    selRing.visible = true;

    if (fly) {
      if (viewMode !== '3d') setViewMode('3d');
      cameraController.focusPoint(
        center.x,
        center.y,
        center.z,
        Math.max(58, Math.min(185, (center.radius || 18) * 2.4)),
        Math.max(26, Math.min(84, (center.radius || 18) * 1.1)),
        1.05
      );
    }

    renderPoiList();
    rebuildPinElements();
  }

  // ==================== Bottom Viewpoints Dock ====================
  const cameraPresets = config.cameraPresets?.length
    ? config.cameraPresets
    : [
        { id: 'overview', label: 'Overview', pos: [210, 215, 315], target: [-35, 10, -5] },
        { id: 'main-stage', label: 'Nibiru Arena', pos: [-115, 38, 72], target: [-75, 16, 160] },
        { id: 'ferris', label: 'Ferris Wheel', pos: [-95, 42, -55], target: [-154, 22, -99] },
        { id: 'center-stage', label: 'Center Stage', pos: [95, 45, -10], target: [178, 12, -40] },
      ];

  const dockEl = root.querySelector('.hud-camera-dock');
  function renderCameraDock() {
    dockEl.innerHTML = cameraPresets
      .map(
        (p) =>
          `<button type="button" class="hud-cam-btn ${p.id === activePresetId ? 'active' : ''}" data-preset="${escapeHtml(p.id)}">${escapeHtml(p.shortLabel || p.label)}</button>`
      )
      .join('');
  }

  function flyToPreset(presetOrId, fromTour = false) {
    const preset =
      typeof presetOrId === 'string'
        ? cameraPresets.find((p) => p.id === presetOrId)
        : presetOrId;
    if (!preset) return;
    if (!fromTour) stopTour();
    if (viewMode !== '3d') setViewMode('3d');
    activePresetId = preset.id;
    cameraController.flyTo(preset.pos, preset.target, 1.2);
    if (preset.atmosphere && !fromTour && !urlParams.get('atmo')) {
      setAtmosphereMode(preset.atmosphere);
    }
    renderCameraDock();
  }

  dockEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.hud-cam-btn');
    if (!btn) return;
    flyToPreset(btn.dataset.preset);
  });
  bindHorizontalWheel(dockEl);
  renderCameraDock();

  // ==================== 2D Map Viewer, Atmosphere, Tour, Pins, Zoom, Edition Switch ====================
  const overlay2d = root.querySelector('.map-2d-overlay');
  const stage2d = root.querySelector('.map-2d-stage');
  let map2dScale = 1;
  let map2dX = 0;
  let map2dY = 0;
  let drag2d = null;

  function apply2dTransform() {
    stage2d.style.transform = `translate(${map2dX}px, ${map2dY}px) scale(${map2dScale})`;
  }

  overlay2d.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.map-2d-controls')) return;
    drag2d = { x: e.clientX - map2dX, y: e.clientY - map2dY };
    overlay2d.setPointerCapture(e.pointerId);
  });
  overlay2d.addEventListener('pointermove', (e) => {
    if (!drag2d) return;
    map2dX = e.clientX - drag2d.x;
    map2dY = e.clientY - drag2d.y;
    apply2dTransform();
  });
  overlay2d.addEventListener('pointerup', () => {
    drag2d = null;
  });
  overlay2d.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      map2dScale = THREE.MathUtils.clamp(map2dScale * factor, 0.7, 5.5);
      apply2dTransform();
    },
    { passive: false }
  );

  root.querySelector('[data-2d="zoom-in"]').addEventListener('click', () => {
    map2dScale = Math.min(5.5, map2dScale * 1.25);
    apply2dTransform();
  });
  root.querySelector('[data-2d="zoom-out"]').addEventListener('click', () => {
    map2dScale = Math.max(0.7, map2dScale * 0.8);
    apply2dTransform();
  });
  root.querySelector('[data-2d="reset"]').addEventListener('click', () => {
    map2dScale = 1;
    map2dX = 0;
    map2dY = 0;
    apply2dTransform();
  });
  root.querySelector('[data-2d="back-3d"]').addEventListener('click', () => setViewMode('3d'));

  const railEl = root.querySelector('.hud-rail');

  function setViewMode(mode) {
    viewMode = mode;
    overlay2d.classList.toggle('active', mode === '2d');
    overlay2d.setAttribute('aria-hidden', mode === '2d' ? 'false' : 'true');
    root.querySelectorAll('[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === mode);
    });
    dockEl.style.display = mode === '3d' ? '' : 'none';
    if (railEl) railEl.style.display = mode === '3d' ? '' : 'none';
    detailCard.style.display = mode === '3d' ? '' : 'none';
    if (mode === '2d') {
      setExplorerExpanded(false);
      if (minimapOpen) {
        minimapOpen = false;
        minimapBtn.classList.remove('active');
        minimapPop.classList.remove('open');
        minimapPop.setAttribute('aria-hidden', 'true');
      }
    }
    pinsLayer.style.display = mode === '3d' && pinsVisible ? 'block' : 'none';
    if (mode === '3d') rebuildPinElements();
  }

  root.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => setViewMode(b.dataset.view));
  });
  if (urlParams.get('view') === '2d') {
    setViewMode('2d');
  }

  function setAtmosphereMode(mode) {
    atmosphere.setMode(mode);
    root.querySelectorAll('[data-atmo]').forEach((b) => {
      b.classList.toggle('active', b.dataset.atmo === mode);
    });
  }
  root.querySelectorAll('[data-atmo]').forEach((b) => {
    b.addEventListener('click', () => setAtmosphereMode(b.dataset.atmo));
  });
  setAtmosphereMode(atmosphere.getMode());

  const tourBtn = root.querySelector('[data-action="tour"]');
  function stopTour() {
    tourActive = false;
    tourBtn.classList.remove('active');
    tourBtn.innerHTML = ICONS.play;
  }
  tourBtn.addEventListener('click', () => {
    if (tourActive) {
      stopTour();
    } else {
      tourActive = true;
      tourBtn.classList.add('active');
      tourBtn.innerHTML = ICONS.pause;
      tourIndex = 0;
      tourTimer = 0;
      flyToPreset(cameraPresets[0], true);
    }
  });
  cameraController.controls.addEventListener('start', stopTour);

  const pinsBtn = root.querySelector('[data-action="pins"]');
  pinsBtn.addEventListener('click', () => {
    pinsVisible = !pinsVisible;
    pinsBtn.classList.toggle('active', pinsVisible);
    pinsLayer.style.display = pinsVisible && viewMode === '3d' ? 'block' : 'none';
    rebuildPinElements();
  });

  // Apple Liquid Glass Corridors & Barriers Overlay Toggle (hotkey: C)
  let corridorsVisible = Boolean(structures.corridorsOverlayGroup?.visible);
  let corridorsBtn = null;

  function setCorridorsVisible(visible) {
    corridorsVisible = Boolean(visible);
    if (structures.corridorsOverlayGroup) {
      structures.corridorsOverlayGroup.visible = corridorsVisible;
    }
    if (corridorsBtn) {
      corridorsBtn.classList.toggle('active', corridorsVisible);
      corridorsBtn.setAttribute('aria-pressed', corridorsVisible ? 'true' : 'false');
    }
  }

  if (structures.corridorsOverlayGroup) {
    const layersStack = root.querySelector('.hud-rail-stack[data-rail="layers"]');
    if (layersStack) {
      corridorsBtn = document.createElement('button');
      corridorsBtn.type = 'button';
      corridorsBtn.className = `hud-rail-btn${corridorsVisible ? ' active' : ''}`;
      corridorsBtn.dataset.action = 'corridors';
      corridorsBtn.title = 'Toggle Fences & Corridors (C)';
      corridorsBtn.setAttribute('aria-label', 'Toggle Fences & Corridors (C)');
      corridorsBtn.setAttribute('aria-pressed', corridorsVisible ? 'true' : 'false');
      corridorsBtn.innerHTML = ICONS.corridors;
      corridorsBtn.addEventListener('click', () => {
        setCorridorsVisible(!corridorsVisible);
      });
      layersStack.appendChild(corridorsBtn);
    }
  }

  // Smooth zoom step buttons on right rail
  const stepZoom = (factor) => {
    stopTour();
    const tgt = cameraController.controls.target;
    const offset = new THREE.Vector3().subVectors(camera.position, tgt);
    const nextDist = THREE.MathUtils.clamp(offset.length() * factor, 18, 900);
    offset.setLength(nextDist);
    cameraController.flyTo(tgt.clone().add(offset), tgt.clone(), 0.45);
  };
  root.querySelector('[data-action="zoom-in"]').addEventListener('click', () => stepZoom(0.68));
  root.querySelector('[data-action="zoom-out"]').addEventListener('click', () => stepZoom(1.42));

  // Cross-edition switcher preserving exact #cam=... POV
  const switchLink = root.querySelector('[data-action="switch-edition"]');
  if (switchLink) {
    switchLink.addEventListener('click', (e) => {
      e.preventDefault();
      const baseUrl = switchLink.getAttribute('href').split('#')[0];
      window.location.href = `${baseUrl}${cameraController.serializeHash()}`;
    });
  }

  // ==================== 3D Raycast Click Picking ====================
  const raycaster = new THREE.Raycaster();
  const pointerDownPos = { x: 0, y: 0 };
  const ndc = new THREE.Vector2();

  renderer.domElement.addEventListener('pointerdown', (e) => {
    pointerDownPos.x = e.clientX;
    pointerDownPos.y = e.clientY;
  });

  renderer.domElement.addEventListener('pointerup', (e) => {
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (moved > 6 || e.button !== 0) return;

    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickableMeshes, false);
    if (hits.length) {
      const fid = hits[0].object.userData?.featureId;
      if (fid && poisById[fid]) {
        selectPoi(fid, { fly: false });
      }
    }
  });

  const onGlobalKeyDown = (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    if (e.key === 'Escape') {
      closeDetailCard();
      setExplorerExpanded(false);
    } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      setViewMode(viewMode === '3d' ? '2d' : '3d');
    } else if (
      e.key.toLowerCase() === 'c' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      structures.corridorsOverlayGroup
    ) {
      setCorridorsVisible(!corridorsVisible);
    } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && cameraPresets[0]) {
      flyToPreset(cameraPresets[0]);
    } else if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (cameraPresets[idx]) flyToPreset(cameraPresets[idx]);
    }
  };
  window.addEventListener('keydown', onGlobalKeyDown);

  // ==================== Compass & Pop-Out Overview Radar ====================
  const compassBtn = root.querySelector('.hud-compass');
  const compassDial = root.querySelector('.hud-compass-dial');
  compassBtn.addEventListener('click', () => {
    flyToPreset(cameraPresets[0]);
  });

  const minimapBtn = root.querySelector('[data-action="minimap"]');
  const minimapPop = root.querySelector('.hud-minimap-pop');
  const minimapCanvas = minimapPop.querySelector('canvas');
  const minimapCtx = minimapCanvas.getContext('2d');
  const mmBounds = { minX: -720, maxX: 620, minZ: -740, maxZ: 520 };

  minimapBtn.addEventListener('click', () => {
    minimapOpen = !minimapOpen;
    minimapBtn.classList.toggle('active', minimapOpen);
    minimapPop.classList.toggle('open', minimapOpen);
    minimapPop.setAttribute('aria-hidden', minimapOpen ? 'false' : 'true');
  });

  function worldToMini(x, z) {
    const u = (x - mmBounds.minX) / (mmBounds.maxX - mmBounds.minX);
    const v = (z - mmBounds.minZ) / (mmBounds.maxZ - mmBounds.minZ);
    return { mx: u * minimapCanvas.width, my: v * minimapCanvas.height };
  }

  function miniToWorld(mx, my) {
    const u = mx / minimapCanvas.width;
    const v = my / minimapCanvas.height;
    return {
      x: mmBounds.minX + u * (mmBounds.maxX - mmBounds.minX),
      z: mmBounds.minZ + v * (mmBounds.maxZ - mmBounds.minZ),
    };
  }

  const staticMini = document.createElement('canvas');
  staticMini.width = minimapCanvas.width;
  staticMini.height = minimapCanvas.height;
  const smCtx = staticMini.getContext('2d');
  smCtx.fillStyle = isBP ? '#111417' : '#12151d';
  smCtx.fillRect(0, 0, staticMini.width, staticMini.height);

  // Draw Black Sea from official coastline (approximate from real surroundings bounds)
  smCtx.fillStyle = '#0d3654';
  smCtx.beginPath();
  const coastPts = [
    [873, -740], [873, -290], [720, -143], [561, 6], [448, 118],
    [354, 269], [289, 387], [158, 479], [56, 562],
  ];
  coastPts.forEach(([cx, cz], idx) => {
    const { mx, my } = worldToMini(cx, cz);
    if (idx === 0) smCtx.moveTo(mx, my);
    else smCtx.lineTo(mx, my);
  });
  smCtx.lineTo(staticMini.width, staticMini.height);
  smCtx.lineTo(staticMini.width, 0);
  smCtx.closePath();
  smCtx.fill();

  for (const f of geojson.features || []) {
    const k = f.properties?.kind;
    if (k !== 'surface' && k !== 'building') continue;
    if (isBP && k === 'building' && BP_EXCLUDED_POIS.has(f.properties.id)) continue;
    const rings = extractRings(f.geometry);
    if (!rings.length) continue;
    const ring = rings[0][0];
    smCtx.beginPath();
    ring.forEach((pt, idx) => {
      const { mx, my } = worldToMini(pt.x, pt.z);
      if (idx === 0) smCtx.moveTo(mx, my);
      else smCtx.lineTo(mx, my);
    });
    smCtx.closePath();
    if (k === 'surface') {
      const t = f.properties.type;
      smCtx.fillStyle =
        t === 'iarbă'
          ? 'rgba(62, 115, 68, 0.55)'
          : t === 'nisip'
          ? 'rgba(220, 195, 138, 0.5)'
          : 'rgba(155, 152, 145, 0.36)';
      smCtx.fill();
    } else {
      smCtx.fillStyle = isBP ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 160, 209, 0.52)';
      smCtx.fill();
    }
  }

  if (isBP) {
    // Highlight Beach, Please! SW Main Stage & West VIP Platform on minimap
    smCtx.fillStyle = '#00ff00';
    for (const [wx, wz, r] of [[-232, 86, 6], [-268, -26, 4.5]]) {
      const { mx, my } = worldToMini(wx, wz);
      smCtx.beginPath();
      smCtx.arc(mx, my, r, 0, Math.PI * 2);
      smCtx.fill();
    }
  }

  minimapCanvas.addEventListener('click', (e) => {
    const rect = minimapCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * minimapCanvas.width;
    const my = ((e.clientY - rect.top) / rect.height) * minimapCanvas.height;
    const { x, z } = miniToWorld(mx, my);
    stopTour();
    cameraController.focusPoint(x, 6, z, 115, 70, 0.95);
  });

  function drawMinimap() {
    if (!minimapOpen) return;
    minimapCtx.drawImage(staticMini, 0, 0);

    if (selectedPoiId && featureCenters[selectedPoiId]) {
      const c = featureCenters[selectedPoiId];
      const { mx, my } = worldToMini(c.x, c.z);
      minimapCtx.fillStyle = '#ffc94d';
      minimapCtx.beginPath();
      minimapCtx.arc(mx, my, 5, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    const camMini = worldToMini(camera.position.x, camera.position.z);
    const tgtMini = worldToMini(cameraController.controls.target.x, cameraController.controls.target.z);
    const angle = Math.atan2(tgtMini.my - camMini.my, tgtMini.mx - camMini.mx);

    minimapCtx.save();
    minimapCtx.translate(camMini.mx, camMini.my);
    minimapCtx.rotate(angle);
    minimapCtx.fillStyle = isBP ? 'rgba(0, 255, 0, 0.25)' : 'rgba(255, 160, 209, 0.28)';
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, 0);
    minimapCtx.arc(0, 0, 36, -0.45, 0.45);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.restore();

    minimapCtx.fillStyle = '#ffffff';
    minimapCtx.beginPath();
    minimapCtx.arc(camMini.mx, camMini.my, 4, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // ==================== Resize & Animation Loop ====================
  const onResize = () => {
    const w = canvasHost.clientWidth || window.innerWidth;
    const h = Math.max(1, canvasHost.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  rebuildPinElements();
  setProgress(100, 'Ready');
  requestAnimationFrame(() => {
    loaderEl.classList.add('hidden');
  });

  let rafId = 0;
  let disposed = false;
  const clock = new THREE.Clock();

  function animate() {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, clock.getDelta());
    const elapsed = clock.elapsedTime;

    cameraController.update(dt);
    atmosphere.update(dt, elapsed);
    terrain.update(dt, elapsed);
    structures.update(dt, elapsed);

    if (selRing.visible) {
      const pulse = 1 + 0.06 * Math.sin(elapsed * 4.0);
      const baseR = Math.max(8, Math.min(54, (featureCenters[selectedPoiId]?.radius || 14) * 1.05));
      selRing.scale.setScalar(baseR * pulse);
    }

    if (tourActive && cameraPresets.length > 1) {
      tourTimer += dt;
      if (tourTimer >= 7.5) {
        tourTimer = 0;
        tourIndex = (tourIndex + 1) % cameraPresets.length;
        flyToPreset(cameraPresets[tourIndex], true);
      }
    }

    if (viewMode === '3d') {
      renderer.render(scene, camera);
      updatePinsProjection();
    }

    const heading = cameraController.getHeadingDeg();
    compassDial.style.transform = `rotate(${(-heading).toFixed(1)}deg)`;
    drawMinimap();
  }

  animate();

  return {
    scene,
    camera,
    renderer,
    atmosphere,
    cameraController,
    geojson,
    catalog,
    poisById,
    featureCenters,
    selectPoi,
    flyToPreset,
    setAtmosphereMode,
    setViewMode,
    setCorridorsVisible,
    destroy() {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onGlobalKeyDown);
      cameraController.dispose();
      atmosphere.dispose();
      renderer.dispose();
    },
  };
}

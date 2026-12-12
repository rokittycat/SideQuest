import * as THREE from 'three';
import { xzToLonLat, extractRings } from './geo.js';
import { AtmosphereController } from './atmosphere.js';
import { buildTerrain } from './terrain-builder.js';
import { buildStructures } from './structures-builder.js';
import { CameraController } from './camera-controller.js';

const CATEGORY_ICONS = {
  events: '★',
  nightlife: '♪',
  entertainment: '🎡',
  activities: '⚡',
  food: '🍴',
  coffee: '☕',
  shopping: '🛍',
  beauty: '✦',
  entries: '↦',
  toilets: 'WC',
  medical: '+',
  government: 'i',
  landmark: '⚓',
};

const BUILTIN_POIS = {
  'epava-evanghelia': {
    name: 'Epava Evanghelia',
    category: 'landmark',
    badge: 'BLACK SEA ICON',
    subtitle: 'Costinești Coastal Shipwreck · Offshore SE',
    description:
      'Iconic 1968 Greek cargo shipwreck resting offshore in the Black Sea just southeast of the resort — the unmistakable silhouette of Costinești.',
    highlights: ['Black Sea Horizon', 'Sunrise & Sunset Viewpoint', '140m Offshore'],
  },
  heliport: {
    name: 'Heliport VIP',
    category: 'entries',
    badge: 'AIR ACCESS',
    subtitle: 'Private Helicopter Landing Pad · West Corridor',
    description:
      'Dedicated concrete helipad west of the railway line between Parking 1 and Bus Stop, equipped with perimeter amber navigation beacons.',
    highlights: ['VIP Air Transfers', 'Artist & Emergency Pad', 'West of Railway'],
  },
  'nib-407': {
    name: 'Trenuleț',
    category: 'activities',
    badge: 'INTERNAL SHUTTLE',
    subtitle: 'Resort Mini-Train Loop',
    description:
      'Open-air resort road train circulating along the internal promenade connecting southern gates, arena, and central attractions.',
    highlights: ['Hop-on Loop', 'Family Friendly'],
  },
  'nib-planet': {
    name: 'Muzeul Planetelor',
    category: 'entertainment',
    badge: 'OUTDOOR GALLERY',
    subtitle: '21 Illuminated Planetary Spheres',
    description:
      'Open-air astronomical sculpture park featuring 21 scaled glowing planetary spheres and a monumental ringed Nibiru centerpiece.',
    highlights: ['21 Illuminated Spheres', 'Night Bioluminescence', 'Photo Landmark'],
  },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Bootstrap a complete themed Three.js 3D Map application using real official GeoJSON & catalog data.
 *
 * @param {object} config
 */
export async function createMapApp(config = {}) {
  const edition = config.edition || 'nibiru';
  const title = config.title || (edition === 'beach-please' ? 'BEACH, PLEASE! 3D' : 'NIBIRU 3D MAP');
  const subtitle = config.subtitle || 'COSTINEȘTI · BLACK SEA 2026';
  const homeUrl = config.homeUrl || '../index.html';
  const map2dUrl = config.map2dUrl || '../assets/nibiru-harta-oficiala-2026.webp';
  const geojsonUrl = config.geojsonUrl || '../data/nibiru-official-geojson.json';
  const catalogUrl = config.catalogUrl || '../data/nibiru-official-catalog.json';

  const host =
    typeof config.container === 'string'
      ? document.querySelector(config.container)
      : config.container || document.body;

  // Build root DOM shell
  const root = document.createElement('div');
  root.className = `map-app-root edition-${edition}${config.tickerItems?.length ? ' has-ticker' : ''}`;
  root.innerHTML = `
    <div class="map-canvas-host"></div>

    <div class="map-2d-overlay" aria-hidden="true">
      <div class="map-2d-stage">
        <img src="${escapeHtml(map2dUrl)}" alt="Official 2026 Resort 2D Map" draggable="false" />
      </div>
      <div class="map-2d-controls">
        <button type="button" data-2d="zoom-out">− Zoom</button>
        <button type="button" data-2d="reset">Reset View</button>
        <button type="button" data-2d="zoom-in">+ Zoom</button>
        <button type="button" data-2d="back-3d">Back to 3D</button>
      </div>
    </div>

    <div class="hud-pins-layer"></div>

    <header class="hud-topbar">
      <div class="hud-brand">
        ${
          config.logoHtml
            ? config.logoHtml
            : `<div>
                 <div class="hud-brand-title">${escapeHtml(title)}</div>
                 <div class="hud-brand-sub">${escapeHtml(subtitle)}</div>
               </div>`
        }
      </div>
      <div class="hud-controls-row">
        <div class="hud-seg" role="group" aria-label="Map Dimension">
          <button type="button" class="hud-btn active" data-view="3d">3D World</button>
          <button type="button" class="hud-btn" data-view="2d">2D Map</button>
        </div>

        <div class="hud-seg" role="group" aria-label="Atmosphere">
          <button type="button" class="hud-btn" data-atmo="day">☀ Day</button>
          <button type="button" class="hud-btn" data-atmo="golden">🌅 Sunset</button>
          <button type="button" class="hud-btn" data-atmo="night">✦ Night</button>
        </div>

        <button type="button" class="hud-btn outline" data-action="tour">▶ Tour</button>
        <button type="button" class="hud-btn outline active" data-action="pins">📍 Pins</button>

        ${
          config.switchEdition
            ? `<a class="hud-btn switch-edition" data-action="switch-edition" href="${escapeHtml(config.switchEdition.url)}">⇄ ${escapeHtml(config.switchEdition.label)}</a>`
            : ''
        }

        <a class="hud-btn outline" href="${escapeHtml(homeUrl)}">⌂ Portal</a>
      </div>
    </header>

    ${
      config.tickerItems?.length
        ? `<div class="hud-ticker">
             <div class="hud-ticker-track">
               ${config.tickerItems.map((t) => `<span>● ${escapeHtml(t)}</span>`).join('')}
             </div>
           </div>`
        : ''
    }

    <aside class="hud-drawer-wrap">
      <div class="hud-drawer">
        <div class="hud-drawer-head">
          <div class="hud-search-row">
            <span>⌕</span>
            <input class="hud-search-input" type="search" placeholder="Search 180+ stages, food, bars, shops..." autocomplete="off" />
            <span class="hud-count-badge">0</span>
          </div>
          <div class="hud-cat-strip"></div>
        </div>
        <div class="hud-poi-list"></div>
      </div>
      <button type="button" class="hud-drawer-toggle" title="Toggle Explorer">☰</button>
    </aside>

    <section class="hud-detail-card" aria-live="polite">
      <div class="hud-detail-top">
        <div class="hud-detail-badges"></div>
        <button type="button" class="hud-close-btn" title="Close">×</button>
      </div>
      <h2 class="hud-detail-title"></h2>
      <div class="hud-detail-sub"></div>
      <p class="hud-detail-desc"></p>
      <div class="hud-detail-tags"></div>
      <div class="hud-detail-gps"></div>
      <div class="hud-detail-actions">
        <button type="button" class="hud-btn active" data-detail="street">Street-Level POV</button>
        <button type="button" class="hud-btn outline" data-detail="aerial">Aerial Focus</button>
      </div>
    </section>

    <nav class="hud-camera-dock" aria-label="Camera Presets"></nav>

    <div class="hud-radar-widget">
      <button type="button" class="hud-compass" title="Reset North Overview (R)">
        <div class="hud-compass-dial">
          <span class="hud-compass-n">N</span>
          <span class="hud-compass-needle"></span>
        </div>
      </button>
      <div class="hud-minimap-box" title="Click radar to fly camera">
        <canvas width="352" height="304"></canvas>
        <span class="hud-minimap-label">RADAR · CLICK TO FLY</span>
      </div>
    </div>

    <div class="hud-loader">
      <div class="hud-loader-title">${escapeHtml(title)}</div>
      <div class="hud-loader-bar-wrap"><div class="hud-loader-bar"></div></div>
      <div class="hud-loader-status">Loading official 2026 Costinești GPS dataset...</div>
    </div>
  `;

  host.innerHTML = '';
  host.appendChild(root);

  const topbarEl = root.querySelector('.hud-topbar');
  const syncTopbarHeight = () => {
    if (!topbarEl) return;
    const h = Math.ceil(topbarEl.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty('--topbar-h', `${h}px`);
  };
  syncTopbarHeight();
  requestAnimationFrame(syncTopbarHeight);
  let topbarObserver = null;
  if (typeof ResizeObserver !== 'undefined' && topbarEl) {
    topbarObserver = new ResizeObserver(syncTopbarHeight);
    topbarObserver.observe(topbarEl);
  }

  const canvasHost = root.querySelector('.map-canvas-host');
  const pinsLayer = root.querySelector('.hud-pins-layer');
  const loaderEl = root.querySelector('.hud-loader');
  const loaderBar = root.querySelector('.hud-loader-bar');
  const loaderStatus = root.querySelector('.hud-loader-status');

  const setProgress = (pct, text) => {
    loaderBar.style.width = `${pct}%`;
    loaderStatus.textContent = text;
  };

  // Fetch official GeoJSON + Catalog in parallel
  setProgress(22, 'Fetching 749-feature GeoJSON & 182-stand catalog...');
  const [geojson, catalog] = await Promise.all([
    fetch(geojsonUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${geojsonUrl}: ${r.status}`);
      return r.json();
    }),
    fetch(catalogUrl).then((r) => {
      if (!r.ok) throw new Error(`Failed to load ${catalogUrl}: ${r.status}`);
      return r.json();
    }),
  ]);

  setProgress(48, 'Initializing WebGL renderer & coastal atmosphere...');

  // Setup Three.js Renderer, Scene & Camera
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(canvasHost.clientWidth || window.innerWidth, canvasHost.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  canvasHost.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    48,
    (canvasHost.clientWidth || window.innerWidth) / Math.max(1, canvasHost.clientHeight || window.innerHeight),
    1.5,
    4500
  );

  const atmosphere = new AtmosphereController(scene, renderer, config);

  const defaultPreset = config.cameraPresets?.[0];
  const cameraController = new CameraController(camera, renderer.domElement, {
    defaultPos: defaultPreset?.pos || [210, 215, 315],
    defaultTarget: defaultPreset?.target || [-35, 10, -5],
  });

  // Build coastal terrain + all 159 official surfaces
  setProgress(68, 'Building Black Sea coastline, terrain & grounds...');
  const terrain = buildTerrain(geojson, config);
  scene.add(terrain.group);

  // Build all 221 buildings, 369 3D props, hero stages, rides, polylines, special objects
  setProgress(86, 'Constructing 3D stages, Ferris wheel, rides & 180+ venues...');
  const structures = buildStructures(geojson, catalog, config);
  scene.add(structures.group);

  // Register night emissive materials & volumetric beams with AtmosphereController
  for (const item of [...(terrain.nightMaterials || []), ...(structures.nightMaterials || [])]) {
    atmosphere.registerNightEmissive(item.mat, item.baseIntensity);
  }
  for (const bg of structures.beamGroups || []) {
    atmosphere.registerBeamGroup(bg);
  }
  // Re-apply initial atmosphere mode so registered emissives/beams immediately sync!
  atmosphere.setMode(config.defaultAtmosphere || 'golden');

  // Merge feature centers & pickable meshes
  const featureCenters = { ...(terrain.featureCenters || {}), ...(structures.featureCenters || {}) };
  const pickableMeshes = [...(terrain.pickableMeshes || []), ...(structures.pickableMeshes || [])];

  // Pulsing 3D ground selection beacon ring
  const selRingMat = new THREE.MeshBasicMaterial({
    color: config.palette?.accent || (edition === 'beach-please' ? '#00FF00' : '#ffa0d1'),
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const selRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.0, 36), selRingMat);
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.45;
  selRing.visible = false;
  scene.add(selRing);

  // Build category map
  const categoryMeta = {};
  for (const c of catalog.categories || []) {
    categoryMeta[c.key] = {
      key: c.key,
      label: c.label,
      color: config.palette?.categories?.[c.key] || c.color,
      icon: CATEGORY_ICONS[c.key] || '●',
    };
  }
  categoryMeta.landmark = {
    key: 'landmark',
    label: 'Landmarks',
    color: config.palette?.categories?.landmark || '#38bdf8',
    icon: '⚓',
  };

  // Build unified POI dictionary
  const poisById = {};

  // 1. Catalog stands
  for (const [fid, stand] of Object.entries(catalog.stands || {})) {
    poisById[fid] = {
      id: fid,
      name: stand.name || fid,
      category: stand.category || catalog.categoryById?.[fid] || 'government',
      description: stand.description || '',
      brands: catalog.brandsById?.[fid] || [],
      highlights: catalog.brandsById?.[fid] || [],
    };
  }

  // 2. Catalog facilities
  for (const [fid, fac] of Object.entries(catalog.facilities || {})) {
    poisById[fid] = {
      id: fid,
      name: fac.name || fid,
      category: catalog.categoryById?.[fid] || 'government',
      description:
        fid === 'nib-095'
          ? 'On-site medical assistance compound with emergency response team and first-aid station.'
          : fid === 'nib-156' || fid === 'nib-008'
          ? 'Main festival access gate with fast-lane wristband check-in and security screening.'
          : 'Dedicated sanitary facility block with high-capacity restroom stations.',
      highlights: [fac.name || fid],
    };
  }

  // 3. Any GeoJSON building that has a featureCenter but wasn't in catalog.stands/facilities
  for (const f of geojson.features || []) {
    const p = f.properties || {};
    if (p.kind !== 'building') continue;
    const fid = p.id;
    if (!poisById[fid] && featureCenters[fid]) {
      poisById[fid] = {
        id: fid,
        name: p.name || fid,
        category: catalog.categoryById?.[fid] || 'events',
        description: `${p.name || fid} inside the Costinești coastal venue.`,
        highlights: p.class ? [`Structure ${p.class}`] : [],
      };
    }
  }

  // 4. Built-in coastal/special POIs
  for (const [fid, info] of Object.entries(BUILTIN_POIS)) {
    if (featureCenters[fid]) {
      poisById[fid] = { id: fid, ...info };
    }
  }

  // 5. Edition-specific extraLandmarks
  for (const lm of config.extraLandmarks || []) {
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

  // 6. Apply config.poiOverrides (allows Beach, Please! / Nibiru rebranding & rich metadata)
  for (const [fid, ov] of Object.entries(config.poiOverrides || {})) {
    const prev = poisById[fid] || { id: fid, name: fid, category: 'events', description: '', highlights: [] };
    poisById[fid] = {
      ...prev,
      ...ov,
      id: fid,
      highlights: ov.highlights ?? prev.highlights ?? [],
    };
  }

  // Keep only POIs that have valid 3D world centers
  const allPois = Object.values(poisById)
    .filter((p) => Boolean(featureCenters[p.id]))
    .sort((a, b) => a.name.localeCompare(b.name, 'ro'));

  const featuredSet = new Set(
    config.featuredPinIds || [
      'nib-189',
      'nib-350',
      'nib-006',
      'nib-009',
      'nib-162',
      'nib-002',
      'nib-156',
      'nib-008',
      'nib-095',
      'nib-351',
      'epava-evanghelia',
    ]
  );

  // State
  let selectedPoiId = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let pinsVisible = true;
  let viewMode = '3d';
  let tourActive = false;
  let tourIndex = 0;
  let tourTimer = 0;
  let activePresetId = defaultPreset?.id || null;

  // ==================== Explorer Drawer ====================
  const drawerEl = root.querySelector('.hud-drawer');
  const drawerToggle = root.querySelector('.hud-drawer-toggle');
  const searchInput = root.querySelector('.hud-search-input');
  const countBadge = root.querySelector('.hud-count-badge');
  const catStrip = root.querySelector('.hud-cat-strip');
  const poiListEl = root.querySelector('.hud-poi-list');

  drawerToggle.addEventListener('click', () => {
    drawerEl.classList.toggle('collapsed');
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
          ${escapeHtml(meta.label)}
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
    countBadge.textContent = String(list.length);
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

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderPoiList();
    rebuildPinElements();
  });

  poiListEl.addEventListener('click', (e) => {
    const item = e.target.closest('.hud-poi-item');
    if (!item) return;
    selectPoi(item.dataset.poi, { fly: true });
  });

  renderCategoryChips();
  renderPoiList();

  // ==================== Floating 3D Category Pins ====================
  let activePinNodes = [];

  function rebuildPinElements() {
    pinsLayer.innerHTML = '';
    activePinNodes = [];
    if (!pinsVisible || viewMode !== '3d') return;

    let candidates;
    if (activeCategory === 'all' && !searchQuery.trim()) {
      candidates = allPois.filter((p) => featuredSet.has(p.id) || p.id === selectedPoiId);
    } else {
      candidates = getFilteredPois().slice(0, 36);
      if (selectedPoiId && poisById[selectedPoiId] && !candidates.some((c) => c.id === selectedPoiId)) {
        candidates.unshift(poisById[selectedPoiId]);
      }
    }

    for (const p of candidates) {
      const center = featureCenters[p.id];
      if (!center) continue;
      const meta = categoryMeta[p.category] || { color: '#ffffff', icon: '●' };
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `hud-pin${p.id === selectedPoiId ? ' selected' : ''}`;
      el.dataset.poi = p.id;
      el.innerHTML = `<span class="hud-pin-dot" style="background:${escapeHtml(meta.color)}">${escapeHtml(meta.icon)}</span><span>${escapeHtml(p.name)}</span>`;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectPoi(p.id, { fly: true });
      });
      pinsLayer.appendChild(el);
      activePinNodes.push({
        id: p.id,
        el,
        worldPos: new THREE.Vector3(center.x, Math.max(6, center.y + 3.5), center.z),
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
      if (sx < -120 || sx > w + 120 || sy < -60 || sy > h + 60) {
        pin.el.style.display = 'none';
        continue;
      }
      const dist = camPos.distanceTo(pin.worldPos);
      const isSelected = pin.id === selectedPoiId;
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
        placed.some((p) => Math.abs(entry.sx - p.sx) < 118 && Math.abs(entry.sy - p.sy) < 28)
      ) {
        entry.pin.el.style.display = 'none';
        continue;
      }
      const opacity = entry.isSelected ? 1 : THREE.MathUtils.clamp(1.25 - entry.dist / 850, 0.22, 1);
      entry.pin.el.style.display = 'inline-flex';
      entry.pin.el.style.transform = `translate(${entry.sx.toFixed(1)}px, ${entry.sy.toFixed(1)}px) translate(-50%, -100%)`;
      entry.pin.el.style.opacity = opacity.toFixed(2);
      placed.push({ sx: entry.sx, sy: entry.sy });
    }
  }

  // ==================== Detail Card ====================
  const detailCard = root.querySelector('.hud-detail-card');
  const detailBadges = root.querySelector('.hud-detail-badges');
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

  root.querySelector('.hud-close-btn').addEventListener('click', closeDetailCard);

  root.querySelector('[data-detail="street"]').addEventListener('click', () => {
    if (!selectedPoiId || !featureCenters[selectedPoiId]) return;
    const c = featureCenters[selectedPoiId];
    cameraController.focusPoint(c.x, c.y * 0.4, c.z, Math.max(26, (c.radius || 16) * 1.35), 11, 0.95);
  });

  root.querySelector('[data-detail="aerial"]').addEventListener('click', () => {
    if (!selectedPoiId || !featureCenters[selectedPoiId]) return;
    const c = featureCenters[selectedPoiId];
    cameraController.focusPoint(c.x, c.y, c.z, Math.max(70, (c.radius || 20) * 2.6), 55, 1.0);
  });

  function selectPoi(fid, { fly = true } = {}) {
    const poi = poisById[fid];
    const center = featureCenters[fid];
    if (!poi || !center) return;

    stopTour();
    selectedPoiId = fid;

    const meta = categoryMeta[poi.category] || { color: '#94a3b8', label: poi.category };
    const badges = [
      `<span class="hud-pill"><span class="hud-cat-dot" style="background:${escapeHtml(meta.color)}"></span>${escapeHtml(meta.label)}</span>`,
    ];
    if (poi.badge) badges.push(`<span class="hud-pill accent">${escapeHtml(poi.badge)}</span>`);
    if (poi.capacity) badges.push(`<span class="hud-pill gold">${escapeHtml(poi.capacity)}</span>`);
    detailBadges.innerHTML = badges.join('');

    detailTitle.textContent = poi.name;
    detailSub.textContent = poi.subtitle || '';
    detailSub.style.display = poi.subtitle ? 'block' : 'none';
    detailDesc.textContent = poi.description || 'Official 2026 Costinești coastal venue landmark.';

    const tags = (poi.highlights || []).filter(Boolean);
    detailTags.innerHTML = tags.map((t) => `<span class="hud-detail-tag">${escapeHtml(t)}</span>`).join('');
    detailTags.style.display = tags.length ? 'flex' : 'none';

    const gps = xzToLonLat(center.x, center.z);
    detailGps.textContent = `GPS: ${gps.lat.toFixed(6)}° N, ${gps.lon.toFixed(6)}° E  ·  ID: ${fid}`;

    detailCard.classList.add('visible');

    // Update 3D ground selection ring
    const ringRadius = Math.max(8, Math.min(52, (center.radius || 14) * 1.05));
    selRing.position.set(center.x, 0.48, center.z);
    selRing.scale.setScalar(ringRadius);
    selRing.visible = true;

    if (fly) {
      if (viewMode !== '3d') setViewMode('3d');
      cameraController.focusPoint(
        center.x,
        center.y,
        center.z,
        Math.max(58, Math.min(180, (center.radius || 18) * 2.5)),
        Math.max(26, Math.min(82, (center.radius || 18) * 1.15)),
        1.05
      );
    }

    renderPoiList();
    rebuildPinElements();
  }

  // ==================== Bottom Camera Presets Dock ====================
  const cameraPresets = config.cameraPresets?.length
    ? config.cameraPresets
    : [
        { id: 'overview', label: 'Coastal Overview', icon: '✦', pos: [210, 215, 315], target: [-35, 10, -5] },
        { id: 'main-stage', label: 'Main Stage', icon: '★', pos: [-115, 38, 72], target: [-75, 16, 160] },
        { id: 'ferris', label: 'Ferris Wheel', icon: '🎡', pos: [-95, 42, -55], target: [-154, 22, -99] },
        { id: 'center-stage', label: 'Center Stage', icon: '♪', pos: [95, 45, -10], target: [178, 12, -40] },
      ];

  const dockEl = root.querySelector('.hud-camera-dock');
  function renderCameraDock() {
    dockEl.innerHTML = cameraPresets
      .map(
        (p, idx) => `<button type="button" class="hud-cam-btn ${p.id === activePresetId ? 'active' : ''}" data-preset="${escapeHtml(p.id)}">
          ${idx < 9 ? `<span class="hud-cam-key">${idx + 1}</span>` : ''}
          <span>${escapeHtml(p.icon || '')} ${escapeHtml(p.shortLabel || p.label)}</span>
        </button>`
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
    cameraController.flyTo(preset.pos, preset.target, 1.25);
    if (preset.atmosphere && !fromTour) {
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

  // ==================== Topbar Controls (3D/2D, Atmosphere, Tour, Pins, Cross-Edition) ====================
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

  function setViewMode(mode) {
    viewMode = mode;
    overlay2d.classList.toggle('active', mode === '2d');
    overlay2d.setAttribute('aria-hidden', mode === '2d' ? 'false' : 'true');
    root.querySelectorAll('[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === mode);
    });
    pinsLayer.style.display = mode === '3d' && pinsVisible ? 'block' : 'none';
    if (mode === '3d') rebuildPinElements();
  }

  root.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => setViewMode(b.dataset.view));
  });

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
    tourBtn.textContent = '▶ Tour';
  }
  tourBtn.addEventListener('click', () => {
    if (tourActive) {
      stopTour();
    } else {
      tourActive = true;
      tourBtn.classList.add('active');
      tourBtn.textContent = '❚❚ Tour';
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

  // Cross-edition switcher preserving exact #cam=... POV!
  const switchLink = root.querySelector('[data-action="switch-edition"]');
  if (switchLink && config.switchEdition) {
    switchLink.addEventListener('click', (e) => {
      e.preventDefault();
      const baseUrl = config.switchEdition.url.split('#')[0];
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

  // Hotkeys 1-9 for Camera Presets & Escape for Detail Card
  const onGlobalKeyDown = (e) => {
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
    if (e.key === 'Escape') {
      closeDetailCard();
    } else if (e.key >= '1' && e.key <= '9') {
      const idx = Number(e.key) - 1;
      if (cameraPresets[idx]) flyToPreset(cameraPresets[idx]);
    }
  };
  window.addEventListener('keydown', onGlobalKeyDown);

  // ==================== Compass & Interactive 2D Minimap Radar ====================
  const compassBtn = root.querySelector('.hud-compass');
  const compassDial = root.querySelector('.hud-compass-dial');
  compassBtn.addEventListener('click', () => {
    flyToPreset(cameraPresets[0]);
  });

  const minimapCanvas = root.querySelector('.hud-minimap-box canvas');
  const minimapCtx = minimapCanvas.getContext('2d');
  const mmBounds = { minX: -720, maxX: 480, minZ: -740, maxZ: 340 };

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

  // Pre-render static minimap base layer once for crisp 60fps radar
  const staticMini = document.createElement('canvas');
  staticMini.width = minimapCanvas.width;
  staticMini.height = minimapCanvas.height;
  const smCtx = staticMini.getContext('2d');
  smCtx.fillStyle = edition === 'beach-please' ? '#0b0e10' : '#10101e';
  smCtx.fillRect(0, 0, staticMini.width, staticMini.height);

  // Draw Black Sea east of diagonal coastline
  smCtx.fillStyle = edition === 'beach-please' ? '#092b40' : '#0f3d63';
  smCtx.beginPath();
  const cTop = worldToMini(295 - 0.42 * mmBounds.minZ, mmBounds.minZ);
  const cBot = worldToMini(295 - 0.42 * mmBounds.maxZ, mmBounds.maxZ);
  smCtx.moveTo(cTop.mx, 0);
  smCtx.lineTo(staticMini.width, 0);
  smCtx.lineTo(staticMini.width, staticMini.height);
  smCtx.lineTo(cBot.mx, staticMini.height);
  smCtx.closePath();
  smCtx.fill();

  // Draw official GeoJSON surfaces & building footprints
  for (const f of geojson.features || []) {
    const k = f.properties?.kind;
    if (k !== 'surface' && k !== 'building') continue;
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
      smCtx.fillStyle = t === 'iarbă' ? 'rgba(46, 110, 62, 0.55)' : t === 'nisip' ? 'rgba(220, 190, 130, 0.55)' : 'rgba(130, 140, 165, 0.35)';
      smCtx.fill();
    } else {
      smCtx.fillStyle = edition === 'beach-please' ? 'rgba(0, 255, 0, 0.48)' : 'rgba(255, 160, 209, 0.52)';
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
    minimapCtx.drawImage(staticMini, 0, 0);

    // Selected POI beacon on radar
    if (selectedPoiId && featureCenters[selectedPoiId]) {
      const c = featureCenters[selectedPoiId];
      const { mx, my } = worldToMini(c.x, c.z);
      minimapCtx.fillStyle = '#ffc94d';
      minimapCtx.beginPath();
      minimapCtx.arc(mx, my, 5.5, 0, Math.PI * 2);
      minimapCtx.fill();
    }

    // Camera position & frustum cone
    const camMini = worldToMini(camera.position.x, camera.position.z);
    const tgtMini = worldToMini(cameraController.controls.target.x, cameraController.controls.target.z);
    const angle = Math.atan2(tgtMini.my - camMini.my, tgtMini.mx - camMini.mx);

    minimapCtx.save();
    minimapCtx.translate(camMini.mx, camMini.my);
    minimapCtx.rotate(angle);
    minimapCtx.fillStyle = edition === 'beach-please' ? 'rgba(0, 255, 0, 0.28)' : 'rgba(188, 231, 255, 0.3)';
    minimapCtx.beginPath();
    minimapCtx.moveTo(0, 0);
    minimapCtx.arc(0, 0, 40, -0.45, 0.45);
    minimapCtx.closePath();
    minimapCtx.fill();
    minimapCtx.restore();

    minimapCtx.fillStyle = '#ffffff';
    minimapCtx.beginPath();
    minimapCtx.arc(camMini.mx, camMini.my, 4.2, 0, Math.PI * 2);
    minimapCtx.fill();
  }

  // ==================== Resize & Animation Loop ====================
  const onResize = () => {
    syncTopbarHeight();
    const w = canvasHost.clientWidth || window.innerWidth;
    const h = Math.max(1, canvasHost.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  rebuildPinElements();
  setProgress(100, 'Ready — welcome to Costinești 2026');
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
      const pulse = 1 + 0.08 * Math.sin(elapsed * 4.5);
      const baseR = Math.max(8, Math.min(52, (featureCenters[selectedPoiId]?.radius || 14) * 1.05));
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

    // Update live compass rose & radar minimap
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
    destroy() {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (topbarObserver) topbarObserver.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onGlobalKeyDown);
      cameraController.dispose();
      renderer.dispose();
    },
  };
}

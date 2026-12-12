import * as THREE from 'three';

const DEFAULT_MODES = {
  day: {
    skyTop: '#1f78c8',
    skyMid: '#7bc6f6',
    skyHorizon: '#e8f4fc',
    fogColor: '#cfe8f8',
    fogDensity: 0.00042,
    sunColor: '#fff9eb',
    sunIntensity: 2.35,
    sunPos: [260, 420, 180],
    hemiSky: '#a8dcff',
    hemiGround: '#596b53',
    hemiIntensity: 1.05,
    fillColor: '#9ecbff',
    fillIntensity: 0.45,
    exposure: 1.08,
    starOpacity: 0.0,
    emissiveFactor: 0.14,
    beamOpacity: 0.0,
    fireworks: false,
    celestialColor: '#fffbe6',
    celestialGlow: 'rgba(255, 248, 210, 0.55)',
  },
  golden: {
    skyTop: '#2a225a',
    skyMid: '#c65a6e',
    skyHorizon: '#ffb870',
    fogColor: '#d98a6c',
    fogDensity: 0.00056,
    sunColor: '#ffaa5c',
    sunIntensity: 2.5,
    sunPos: [-460, 115, 110],
    hemiSky: '#ffba84',
    hemiGround: '#3d3048',
    hemiIntensity: 0.85,
    fillColor: '#a995ff',
    fillIntensity: 0.5,
    exposure: 1.05,
    starOpacity: 0.25,
    emissiveFactor: 0.62,
    beamOpacity: 0.42,
    fireworks: false,
    celestialColor: '#ffd485',
    celestialGlow: 'rgba(255, 165, 90, 0.72)',
  },
  night: {
    skyTop: '#040410',
    skyMid: '#130b2e',
    skyHorizon: '#2a1647',
    fogColor: '#0e0a22',
    fogDensity: 0.00068,
    sunColor: '#9ab4ff',
    sunIntensity: 0.95,
    sunPos: [280, 260, -240],
    hemiSky: '#504294',
    hemiGround: '#12101e',
    hemiIntensity: 0.72,
    fillColor: '#ff7ec8',
    fillIntensity: 0.45,
    exposure: 1.15,
    starOpacity: 1.0,
    emissiveFactor: 1.0,
    beamOpacity: 1.0,
    fireworks: true,
    celestialColor: '#dbe8ff',
    celestialGlow: 'rgba(188, 231, 255, 0.48)',
  },
};

export class AtmosphereController {
  /**
   * @param {THREE.Scene} scene
   * @param {THREE.WebGLRenderer} renderer
   * @param {object} [themeConfig={}]
   */
  constructor(scene, renderer, themeConfig = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.themeConfig = themeConfig || {};
    this.mode = 'golden';

    this.nightEmissives = [];
    this.beamGroups = [];
    this._fireworkBursts = [];
    this._fireworkCooldown = 1.6;
    this._skyTex = null;

    this._modes = this._mergeModes(this.themeConfig.atmosphere);

    this._initLights();
    this._initSkyDome();
    this._initStars();
    this._initFireworks();

    this.setMode(this.themeConfig.defaultAtmosphere || 'golden');
  }

  _mergeModes(overrides = {}) {
    const out = {};
    for (const key of ['day', 'golden', 'night']) {
      out[key] = { ...DEFAULT_MODES[key], ...(overrides?.[key] || {}) };
    }
    return out;
  }

  _initLights() {
    this.hemiLight = new THREE.HemisphereLight('#a8dcff', '#3a3448', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5e0', 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 1400;
    const d = 440;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.sunLight.target.position.set(-20, 0, -10);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#b496ff', 0.45);
    this.fillLight.position.set(220, 180, -280);
    this.scene.add(this.fillLight);

    this.fog = new THREE.FogExp2('#0e0a22', 0.0005);
    this.scene.fog = this.fog;
  }

  _initSkyDome() {
    this._skyCanvas = document.createElement('canvas');
    this._skyCanvas.width = 512;
    this._skyCanvas.height = 256;
    this._skyTex = new THREE.CanvasTexture(this._skyCanvas);
    this._skyTex.colorSpace = THREE.SRGBColorSpace;

    const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this._skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    // Sun / Moon billboard sphere
    const discGeo = new THREE.SphereGeometry(26, 20, 16);
    const discMat = new THREE.MeshBasicMaterial({
      color: '#fff6d8',
      fog: false,
      transparent: true,
      opacity: 0.95,
    });
    this.celestialDisc = new THREE.Mesh(discGeo, discMat);
    this.scene.add(this.celestialDisc);
  }

  _paintSky(cfg) {
    const canvas = this._skyCanvas;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, cfg.skyTop);
    grad.addColorStop(0.36, cfg.skyMid);
    grad.addColorStop(0.52, cfg.skyHorizon);
    grad.addColorStop(0.62, cfg.fogColor);
    grad.addColorStop(1.0, cfg.fogColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft horizon atmospheric glow (sunset or neon festival haze)
    if (this.mode === 'golden') {
      const sunGlow = ctx.createRadialGradient(w * 0.72, h * 0.49, 4, w * 0.72, h * 0.49, w * 0.28);
      sunGlow.addColorStop(0, 'rgba(255, 224, 150, 0.85)');
      sunGlow.addColorStop(0.35, 'rgba(255, 130, 82, 0.42)');
      sunGlow.addColorStop(1, 'rgba(255, 130, 82, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);
    } else if (this.mode === 'night') {
      const edition = this.themeConfig.edition;
      const glowA = edition === 'beach-please' ? 'rgba(0, 255, 0, 0.16)' : 'rgba(255, 160, 209, 0.22)';
      const glowB = edition === 'beach-please' ? 'rgba(226, 76, 248, 0.22)' : 'rgba(193, 165, 252, 0.22)';
      const g1 = ctx.createRadialGradient(w * 0.35, h * 0.49, 10, w * 0.35, h * 0.49, w * 0.35);
      g1.addColorStop(0, glowA);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const g2 = ctx.createRadialGradient(w * 0.68, h * 0.47, 10, w * 0.68, h * 0.47, w * 0.3);
      g2.addColorStop(0, glowB);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }

    this._skyTex.needsUpdate = true;
  }

  _initStars() {
    const count = 1100;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    const palette =
      this.themeConfig.edition === 'beach-please'
        ? [new THREE.Color('#ffffff'), new THREE.Color('#d8ffdf'), new THREE.Color('#f7c8ff'), new THREE.Color('#ffe8a6')]
        : [new THREE.Color('#ffffff'), new THREE.Color('#bce7ff'), new THREE.Color('#ffa0d1'), new THREE.Color('#c1a5fc')];

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92); // upper hemisphere above horizon
      const r = 1950 + Math.random() * 350;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const col = palette[i % palette.length];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this._starBaseColors = colors.slice();
    this._starPhases = phases;

    this.starMat = new THREE.PointsMaterial({
      size: 6.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });

    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  _initFireworks() {
    this.fireworksGroup = new THREE.Group();
    this.fireworksGroup.name = 'CoastalFireworks';
    this.scene.add(this.fireworksGroup);

    const isBP = this.themeConfig.edition === 'beach-please';
    this._fireworkPalette = isBP
      ? ['#00FF00', '#E24CF8', '#FFC94D', '#FF453A', '#00F0FF']
      : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#ffd68a', '#ffffff'];

    // Create 4 reusable burst pools (zero runtime allocations)
    const burstCount = 4;
    const ptsPerBurst = 72;
    for (let b = 0; b < burstCount; b++) {
      const positions = new Float32Array(ptsPerBurst * 3);
      const velocities = new Float32Array(ptsPerBurst * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const mat = new THREE.PointsMaterial({
        color: this._fireworkPalette[b % this._fireworkPalette.length],
        size: 5.5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      });

      const points = new THREE.Points(geo, mat);
      points.visible = false;
      points.frustumCulled = false;
      this.fireworksGroup.add(points);

      this._fireworkBursts.push({
        points,
        geo,
        mat,
        positions,
        velocities,
        active: false,
        age: 0,
        duration: 2.4,
        origin: new THREE.Vector3(),
      });
    }
  }

  _spawnFirework() {
    const slot = this._fireworkBursts.find((b) => !b.active);
    if (!slot) return;

    // Burst over the Black Sea offshore East
    const ox = 430 + Math.random() * 260;
    const oy = 75 + Math.random() * 75;
    const oz = -230 + Math.random() * 440;
    slot.origin.set(ox, oy, oz);
    slot.age = 0;
    slot.duration = 2.0 + Math.random() * 0.9;
    slot.active = true;
    slot.points.visible = true;

    const hex = this._fireworkPalette[Math.floor(Math.random() * this._fireworkPalette.length)];
    slot.mat.color.set(hex);
    slot.mat.opacity = 1.0;

    const n = slot.positions.length / 3;
    const speedBase = 24 + Math.random() * 16;
    for (let i = 0; i < n; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const spd = speedBase * (0.55 + Math.random() * 0.6);

      slot.positions[i * 3] = ox;
      slot.positions[i * 3 + 1] = oy;
      slot.positions[i * 3 + 2] = oz;

      slot.velocities[i * 3] = spd * Math.sin(phi) * Math.cos(theta);
      slot.velocities[i * 3 + 1] = spd * Math.cos(phi) + 8;
      slot.velocities[i * 3 + 2] = spd * Math.sin(phi) * Math.sin(theta);
    }
    slot.geo.attributes.position.needsUpdate = true;
  }

  /**
   * Register a material whose emissiveIntensity scales with day/golden/night mode.
   * @param {THREE.Material} mat
   * @param {number} [baseIntensity=1.0]
   */
  registerNightEmissive(mat, baseIntensity = 1.0) {
    if (!mat) return;
    this.nightEmissives.push({ mat, baseIntensity });
    const cfg = this._modes[this.mode];
    if (cfg && 'emissiveIntensity' in mat) {
      mat.emissiveIntensity = baseIntensity * cfg.emissiveFactor;
    }
  }

  /**
   * Register a stage volumetric beam/laser group that appears in golden & night modes.
   * @param {THREE.Object3D} group
   */
  registerBeamGroup(group) {
    if (!group) return;
    this.beamGroups.push(group);
    this._applyBeamVisibility(group, this._modes[this.mode].beamOpacity);
  }

  _applyBeamVisibility(group, factor) {
    group.visible = factor > 0.02;
    group.traverse((child) => {
      if (child.isMesh && child.material) {
        if (child.userData._baseOpacity === undefined) {
          child.userData._baseOpacity = child.material.opacity ?? 0.25;
        }
        child.material.opacity = child.userData._baseOpacity * factor;
      }
    });
  }

  /**
   * Switch atmosphere mode: 'day' | 'golden' | 'night'
   * @param {'day'|'golden'|'night'} mode
   */
  setMode(mode) {
    if (!this._modes[mode]) return;
    this.mode = mode;
    const cfg = this._modes[mode];

    this._paintSky(cfg);
    this.scene.background = new THREE.Color(cfg.fogColor);
    this.fog.color.set(cfg.fogColor);
    this.fog.density = cfg.fogDensity;

    this.sunLight.color.set(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.sunLight.position.set(...cfg.sunPos);

    this.hemiLight.color.set(cfg.hemiSky);
    this.hemiLight.groundColor.set(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;

    this.fillLight.color.set(cfg.fillColor);
    this.fillLight.intensity = cfg.fillIntensity;

    // Position sun/moon disc far along sun vector
    const dir = new THREE.Vector3(...cfg.sunPos).normalize().multiplyScalar(1750);
    this.celestialDisc.position.copy(dir);
    this.celestialDisc.material.color.set(cfg.celestialColor);
    this.celestialDisc.scale.setScalar(mode === 'golden' ? 1.55 : mode === 'night' ? 0.9 : 1.0);

    if (this.renderer) {
      this.renderer.toneMappingExposure = cfg.exposure;
    }

    this.starMat.opacity = cfg.starOpacity;
    this.stars.visible = cfg.starOpacity > 0.01;

    for (const entry of this.nightEmissives) {
      if ('emissiveIntensity' in entry.mat) {
        entry.mat.emissiveIntensity = entry.baseIntensity * cfg.emissiveFactor;
      }
    }

    for (const group of this.beamGroups) {
      this._applyBeamVisibility(group, cfg.beamOpacity);
    }

    if (!cfg.fireworks) {
      for (const b of this._fireworkBursts) {
        b.active = false;
        b.points.visible = false;
      }
    }
  }

  getMode() {
    return this.mode;
  }

  /**
   * Per-frame animation update for twinkling stars & coastal night fireworks.
   * @param {number} dt
   * @param {number} elapsed
   */
  update(dt, elapsed) {
    const cfg = this._modes[this.mode];

    // Gentle starfield twinkle + slow celestial drift
    if (this.stars.visible) {
      this.stars.rotation.y = elapsed * 0.0025;
      const colAttr = this.stars.geometry.attributes.color;
      const arr = colAttr.array;
      const base = this._starBaseColors;
      const phases = this._starPhases;
      for (let i = 0; i < phases.length; i++) {
        const twinkle = 0.65 + 0.35 * Math.sin(elapsed * 2.1 + phases[i]);
        arr[i * 3] = base[i * 3] * twinkle;
        arr[i * 3 + 1] = base[i * 3 + 1] * twinkle;
        arr[i * 3 + 2] = base[i * 3 + 2] * twinkle;
      }
      colAttr.needsUpdate = true;
    }

    // Coastal fireworks over the Black Sea in night mode
    if (cfg.fireworks) {
      this._fireworkCooldown -= dt;
      if (this._fireworkCooldown <= 0) {
        this._spawnFirework();
        this._fireworkCooldown = 1.9 + Math.random() * 2.4;
      }

      for (const b of this._fireworkBursts) {
        if (!b.active) continue;
        b.age += dt;
        const t = b.age / b.duration;
        if (t >= 1) {
          b.active = false;
          b.points.visible = false;
          continue;
        }
        const n = b.positions.length / 3;
        const drag = Math.max(0.92, 1 - dt * 1.45);
        for (let i = 0; i < n; i++) {
          b.velocities[i * 3] *= drag;
          b.velocities[i * 3 + 1] = b.velocities[i * 3 + 1] * drag - 14 * dt;
          b.velocities[i * 3 + 2] *= drag;

          b.positions[i * 3] += b.velocities[i * 3] * dt;
          b.positions[i * 3 + 1] += b.velocities[i * 3 + 1] * dt;
          b.positions[i * 3 + 2] += b.velocities[i * 3 + 2] * dt;
        }
        b.geo.attributes.position.needsUpdate = true;
        b.mat.opacity = Math.pow(1 - t, 1.35);
      }
    }
  }
}

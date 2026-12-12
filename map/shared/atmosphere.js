import * as THREE from 'three';

const DEFAULT_MODES = {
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
    envTint: '#9ac8ec',
  },
  golden: {
    skyTop: '#242b54',
    skyMid: '#b56a6c',
    skyHorizon: '#f2b876',
    fogColor: '#d49a74',
    fogDensity: 0.00032,
    sunColor: '#ffb76b',
    sunIntensity: 2.35,
    sunPos: [-480, 118, 120],
    hemiSky: '#ffc492',
    hemiGround: '#433749',
    hemiIntensity: 0.86,
    fillColor: '#8aa4d6',
    fillIntensity: 0.42,
    exposure: 1.02,
    starOpacity: 0.16,
    emissiveFactor: 0.46,
    beamOpacity: 0.24,
    fireworks: false,
    celestialColor: '#ffd485',
    envTint: '#c88e7a',
  },
  night: {
    skyTop: '#04060d',
    skyMid: '#0a1022',
    skyHorizon: '#161b33',
    fogColor: '#090c17',
    fogDensity: 0.00036,
    sunColor: '#9fbaff',
    sunIntensity: 0.88,
    sunPos: [260, 290, -220],
    hemiSky: '#3b4a7a',
    hemiGround: '#101218',
    hemiIntensity: 0.64,
    fillColor: '#8ba4d0',
    fillIntensity: 0.28,
    exposure: 1.04,
    starOpacity: 0.88,
    emissiveFactor: 0.95,
    beamOpacity: 0.62,
    fireworks: true,
    celestialColor: '#dce8ff',
    envTint: '#1a2340',
  },
};

export class AtmosphereController {
  /**
   * Coastal lighting, sky dome, procedural PMREM environment reflections, stars & offshore fireworks.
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
    this._fireworkCooldown = 2.1;
    this._skyTex = null;
    this._envRT = null;
    this._pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
    if (this._pmrem) {
      this._pmrem.compileEquirectangularShader();
    }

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
    this.hemiLight = new THREE.HemisphereLight('#c6e5ff', '#5b6157', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5e0', 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 1500;
    const d = 440;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.target.position.set(-40, 0, -20);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#8ea8d8', 0.35);
    this.fillLight.position.set(220, 180, -280);
    this.scene.add(this.fillLight);

    this.fog = new THREE.FogExp2('#090c17', 0.0003);
    this.scene.fog = this.fog;
  }

  _initSkyDome() {
    this._skyCanvas = document.createElement('canvas');
    this._skyCanvas.width = 512;
    this._skyCanvas.height = 256;
    this._skyTex = new THREE.CanvasTexture(this._skyCanvas);
    this._skyTex.colorSpace = THREE.SRGBColorSpace;
    this._skyTex.mapping = THREE.EquirectangularReflectionMapping;

    const skyGeo = new THREE.SphereGeometry(3600, 32, 20);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this._skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.scene.add(this.skyDome);

    const discGeo = new THREE.SphereGeometry(28, 20, 16);
    const discMat = new THREE.MeshBasicMaterial({
      color: '#fff6d8',
      fog: false,
      transparent: true,
      opacity: 0.94,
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
    grad.addColorStop(0.64, cfg.fogColor);
    grad.addColorStop(1.0, cfg.fogColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (this.mode === 'golden') {
      const sunGlow = ctx.createRadialGradient(w * 0.72, h * 0.49, 4, w * 0.72, h * 0.49, w * 0.28);
      sunGlow.addColorStop(0, 'rgba(255, 226, 160, 0.78)');
      sunGlow.addColorStop(0.35, 'rgba(255, 138, 92, 0.32)');
      sunGlow.addColorStop(1, 'rgba(255, 138, 92, 0)');
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);
    } else if (this.mode === 'night') {
      const edition = this.themeConfig.edition;
      const glowA = edition === 'beach-please' ? 'rgba(0, 255, 0, 0.05)' : 'rgba(255, 160, 209, 0.07)';
      const glowB = edition === 'beach-please' ? 'rgba(226, 76, 248, 0.06)' : 'rgba(188, 231, 255, 0.07)';
      const g1 = ctx.createRadialGradient(w * 0.35, h * 0.50, 8, w * 0.35, h * 0.50, w * 0.32);
      g1.addColorStop(0, glowA);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h);

      const g2 = ctx.createRadialGradient(w * 0.68, h * 0.49, 8, w * 0.68, h * 0.49, w * 0.28);
      g2.addColorStop(0, glowB);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }

    this._skyTex.needsUpdate = true;

    if (this._pmrem) {
      if (this._envRT) {
        this._envRT.dispose();
        this._envRT = null;
      }
      this._envRT = this._pmrem.fromEquirectangular(this._skyTex);
      this.scene.environment = this._envRT.texture;
      if ('environmentIntensity' in this.scene) {
        this.scene.environmentIntensity = this.mode === 'night' ? 0.32 : 0.45;
      }
    }
  }

  _initStars() {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#dce9ff'),
      new THREE.Color('#ffe9d6'),
      new THREE.Color('#d2dcff'),
    ];

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92);
      const r = 2400 + Math.random() * 450;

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
      size: 6.0,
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
      ? ['#00FF00', '#E24CF8', '#FFC94D', '#ffffff']
      : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#ffd68a'];

    const burstCount = 3;
    const ptsPerBurst = 64;
    for (let b = 0; b < burstCount; b++) {
      const positions = new Float32Array(ptsPerBurst * 3);
      const velocities = new Float32Array(ptsPerBurst * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const mat = new THREE.PointsMaterial({
        color: this._fireworkPalette[b % this._fireworkPalette.length],
        size: 4.8,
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
        duration: 2.3,
        origin: new THREE.Vector3(),
      });
    }
  }

  _spawnFirework() {
    const slot = this._fireworkBursts.find((b) => !b.active);
    if (!slot) return;

    const ox = 460 + Math.random() * 240;
    const oy = 85 + Math.random() * 65;
    const oz = -180 + Math.random() * 380;
    slot.origin.set(ox, oy, oz);
    slot.age = 0;
    slot.duration = 2.0 + Math.random() * 0.8;
    slot.active = true;
    slot.points.visible = true;

    const hex = this._fireworkPalette[Math.floor(Math.random() * this._fireworkPalette.length)];
    slot.mat.color.set(hex);
    slot.mat.opacity = 0.92;

    const n = slot.positions.length / 3;
    const speedBase = 22 + Math.random() * 14;
    for (let i = 0; i < n; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = 2 * Math.PI * u;
      const phi = Math.acos(2 * v - 1);
      const spd = speedBase * (0.55 + Math.random() * 0.55);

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
   * Register a stage beam group visible only in golden & night modes.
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
          child.userData._baseOpacity = child.material.opacity ?? 0.22;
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

    const dir = new THREE.Vector3(...cfg.sunPos).normalize().multiplyScalar(2200);
    this.celestialDisc.position.copy(dir);
    this.celestialDisc.material.color.set(cfg.celestialColor);
    this.celestialDisc.scale.setScalar(mode === 'golden' ? 1.45 : mode === 'night' ? 0.85 : 1.0);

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
   * Per-frame animation update for stars & coastal night fireworks.
   * @param {number} dt
   * @param {number} elapsed
   */
  update(dt, elapsed) {
    const cfg = this._modes[this.mode];

    if (this.stars.visible) {
      this.stars.rotation.y = elapsed * 0.002;
      const colAttr = this.stars.geometry.attributes.color;
      const arr = colAttr.array;
      const base = this._starBaseColors;
      const phases = this._starPhases;
      for (let i = 0; i < phases.length; i++) {
        const twinkle = 0.72 + 0.28 * Math.sin(elapsed * 1.9 + phases[i]);
        arr[i * 3] = base[i * 3] * twinkle;
        arr[i * 3 + 1] = base[i * 3 + 1] * twinkle;
        arr[i * 3 + 2] = base[i * 3 + 2] * twinkle;
      }
      colAttr.needsUpdate = true;
    }

    if (cfg.fireworks) {
      this._fireworkCooldown -= dt;
      if (this._fireworkCooldown <= 0) {
        this._spawnFirework();
        this._fireworkCooldown = 2.4 + Math.random() * 2.8;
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
        b.mat.opacity = Math.pow(1 - t, 1.4);
      }
    }
  }

  dispose() {
    if (this._envRT) this._envRT.dispose();
    if (this._pmrem) this._pmrem.dispose();
    if (this._skyTex) this._skyTex.dispose();
  }
}

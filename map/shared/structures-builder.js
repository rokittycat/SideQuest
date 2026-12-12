import * as THREE from 'three';
import {
  lonLatToXZ,
  omnisToThree,
  extractRings,
  createPolygonGeometry,
  polygonBoundsXZ,
} from './geo.js';

const SKIP_SOLID_BUILDING_IDS = new Set(['nib-351', 'nib-401', 'nib-402', 'nib-403']);

function makeSignTexture(text, subtext, bg, fg, accent) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 120);

  ctx.fillStyle = fg;
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, subtext ? 48 : 64);

  if (subtext) {
    ctx.fillStyle = accent;
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtext, 256, 94);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeAnimatedLED(title, subtitle, isBP, width = 512, height = 192) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(elapsed) {
    ctx.fillStyle = isBP ? '#050505' : '#080418';
    ctx.fillRect(0, 0, width, height);

    if (isBP) {
      // Acid green & electric magenta pulsing audio spectrum bars
      const bars = 28;
      const bw = width / bars;
      for (let i = 0; i < bars; i++) {
        const wave =
          0.35 +
          0.35 * Math.sin(elapsed * 5.2 + i * 0.55) +
          0.25 * Math.cos(elapsed * 3.1 - i * 0.9);
        const bh = Math.max(12, wave * height * 0.85);
        ctx.fillStyle = i % 3 === 0 ? '#E24CF8' : i % 5 === 0 ? '#FFC94D' : '#00FF00';
        ctx.fillRect(i * bw + 2, height - bh, bw - 4, bh);
      }
      // Subtle scanlines
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.fillRect(0, height * 0.22, width, height * 0.52);

      // Brutalist high-contrast typography
      ctx.strokeStyle = '#00FF00';
      ctx.lineWidth = 4;
      ctx.strokeRect(8, 8, width - 16, height - 16);

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(height * 0.27)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, width / 2, height * 0.44);

      ctx.fillStyle = '#00FF00';
      ctx.font = `800 ${Math.round(height * 0.13)}px system-ui, sans-serif`;
      ctx.fillText(subtitle, width / 2, height * 0.72);
    } else {
      // Cosmic Nibiru aurora gradient + rotating orbital rings
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, '#12052b');
      grad.addColorStop(0.5, '#2b0f4e');
      grad.addColorStop(1, '#081b38');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Pulsing cosmic rings
      for (let r = 0; r < 3; r++) {
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.rotate(elapsed * (0.35 + r * 0.18) * (r % 2 === 0 ? 1 : -1));
        ctx.strokeStyle = r === 0 ? 'rgba(255,160,209,0.55)' : r === 1 ? 'rgba(193,165,252,0.5)' : 'rgba(188,231,255,0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, width * (0.28 + r * 0.1), height * (0.22 + r * 0.08), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Luminous star accents
      for (let s = 0; s < 14; s++) {
        const sx = ((s * 97 + elapsed * 18) % width);
        const sy = ((s * 53) % height);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(sx, sy, 3, 3);
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(height * 0.25)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, width / 2, height * 0.44);

      ctx.fillStyle = '#ffa0d1';
      ctx.font = `700 ${Math.round(height * 0.125)}px system-ui, sans-serif`;
      ctx.fillText(subtitle, width / 2, height * 0.72);
    }

    tex.needsUpdate = true;
  }

  redraw(0);
  return { tex, redraw };
}

function makeCourtTexture(kind, isBP) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'basketball') {
    ctx.fillStyle = '#1b4f9c';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(20, 18, 472, 220);

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 5;
    ctx.strokeRect(20, 18, 472, 220);

    // Center line & circle
    ctx.beginPath();
    ctx.moveTo(256, 18);
    ctx.lineTo(256, 238);
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(256, 128, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Paint keys & 3pt arcs
    ctx.fillStyle = '#eab308';
    ctx.fillRect(20, 82, 86, 92);
    ctx.fillRect(406, 82, 86, 92);
    ctx.strokeRect(20, 82, 86, 92);
    ctx.strokeRect(406, 82, 86, 92);

    ctx.beginPath();
    ctx.arc(46, 128, 86, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(466, 128, 86, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.stroke();
  } else if (kind === 'padel') {
    ctx.fillStyle = '#0e7490';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(16, 16, 480, 224);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.strokeRect(16, 16, 480, 224);
    ctx.beginPath();
    ctx.moveTo(256, 16);
    ctx.lineTo(256, 240);
    ctx.moveTo(116, 16);
    ctx.lineTo(116, 240);
    ctx.moveTo(396, 16);
    ctx.lineTo(396, 240);
    ctx.moveTo(116, 128);
    ctx.lineTo(396, 128);
    ctx.stroke();
  } else {
    // Energy Games Roller Rink neon oval
    ctx.fillStyle = isBP ? '#111118' : '#18102e';
    ctx.fillRect(0, 0, 512, 256);
    const outerCol = isBP ? '#00FF00' : '#ffa0d1';
    const innerCol = isBP ? '#E24CF8' : '#bce7ff';

    ctx.strokeStyle = outerCol;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.roundRect(22, 22, 468, 212, 100);
    ctx.stroke();

    ctx.strokeStyle = innerCol;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(78, 66, 356, 124, 62);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ROLLER RINK', 256, 128);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlanetTexture(hexColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const base = new THREE.Color(hexColor || '#c1a5fc');

  ctx.fillStyle = `#${base.getHexString()}`;
  ctx.fillRect(0, 0, 256, 128);

  // Atmospheric latitude bands
  for (let i = 0; i < 9; i++) {
    const y = (i / 9) * 128;
    const h = 6 + (i % 3) * 6;
    const bright = i % 2 === 0 ? 1.25 : 0.72;
    const col = base.clone().multiplyScalar(bright);
    ctx.fillStyle = `rgba(${Math.min(255, Math.round(col.r * 255))},${Math.min(255, Math.round(col.g * 255))},${Math.min(255, Math.round(col.b * 255))},0.55)`;
    ctx.fillRect(0, y, 256, h);
  }

  // Subtle storm oval
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(145, 76, 22, 10, 0.1, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Compute Y rotation so local +Z faces toward (targetX, targetZ) while staying aligned
 * perpendicular to the polygon's longest edge.
 */
function stageFacingRotationY(bounds, targetX, targetZ) {
  let rotY = bounds.rotationY;
  // In Three.js, rotating local +Z (0, 0, 1) by rotY gives world (sin(rotY), 0, cos(rotY))
  const fwdX = Math.sin(rotY);
  const fwdZ = Math.cos(rotY);
  const toX = targetX - bounds.obbCenterX;
  const toZ = targetZ - bounds.obbCenterZ;
  if (fwdX * toX + fwdZ * toZ < 0) {
    rotY += Math.PI;
  }
  return rotY;
}

function registerPickable(obj, featureId, pickableMeshes) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.featureId = featureId;
      pickableMeshes.push(child);
    }
  });
}

function createBeamCones(count, spanWidth, height, colors, isBP) {
  const beamGroup = new THREE.Group();
  const beams = [];
  const coneGeo = new THREE.ConeGeometry(isBP ? 8.5 : 7.0, 95, 16, 1, true);
  coneGeo.translate(0, -47.5, 0);

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) - 0.5 : 0;
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: isBP ? 0.24 : 0.19,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pivot = new THREE.Group();
    pivot.position.set(t * spanWidth, height, 0);
    const cone = new THREE.Mesh(coneGeo, mat);
    // Point upward and slightly forward into the sky & crowd
    cone.rotation.x = Math.PI - 0.42;
    pivot.add(cone);
    beamGroup.add(pivot);
    beams.push({ pivot, phase: i * 1.15, dir: i % 2 === 0 ? 1 : -1 });
  }

  return { beamGroup, beams };
}

/**
 * Build Main Stage (nib-189) — 30m brutalist steel scaffolding mega-stage with
 * panoramic animated LED wall, dual IMAG screens, 3D marquee, Skylos beams & pyro glow!
 */
function buildMainStage(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  // Face toward Nibiru Arena crowd center (-87.7, 118.3)
  g.rotation.y = stageFacingRotationY(bounds, -87.7, 118.3);

  const stageW = Math.max(54, bounds.length * 0.96);
  const stageD = Math.max(18, bounds.width * 0.92);
  const stageH = 29;

  const darkSteel = new THREE.MeshStandardMaterial({ color: '#171920', roughness: 0.42, metalness: 0.82 });
  const trussSteel = new THREE.MeshStandardMaterial({ color: '#2b303c', roughness: 0.35, metalness: 0.85 });
  const accentCol = isBP ? '#00FF00' : '#ffa0d1';
  const accent2Col = isBP ? '#E24CF8' : '#c1a5fc';
  const neonMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    emissive: accentCol,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  const neon2Mat = new THREE.MeshStandardMaterial({
    color: accent2Col,
    emissive: accent2Col,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  ctx.nightMaterials.push({ mat: neonMat, baseIntensity: 1.9 }, { mat: neon2Mat, baseIntensity: 1.7 });

  // Raised concrete/steel stage deck + thrust catwalk
  const deck = new THREE.Mesh(new THREE.BoxGeometry(stageW, 3.0, stageD), darkSteel);
  deck.position.set(0, 1.5, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  const catwalk = new THREE.Mesh(new THREE.BoxGeometry(8, 2.4, 16), darkSteel);
  catwalk.position.set(0, 1.2, stageD * 0.5 + 8);
  catwalk.castShadow = true;
  g.add(catwalk);

  const catwalkTrim = new THREE.Mesh(new THREE.BoxGeometry(8.3, 0.28, 16.2), neonMat);
  catwalkTrim.position.set(0, 2.45, stageD * 0.5 + 8);
  g.add(catwalkTrim);

  // Rear brutalist steel tower scaffolding framing the outer edges of the panoramic LED wall
  const towerZ = -stageD * 0.28;
  const towerXs = [-stageW * 0.475, -stageW * 0.295, stageW * 0.295, stageW * 0.475];
  for (const tx of towerXs) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(2.6, stageH, 3.0), trussSteel);
    col.position.set(tx, stageH * 0.5, towerZ);
    col.castShadow = true;
    g.add(col);

    // Vertical neon accent strip on front of each framing truss tower (clear of LED wall)
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, stageH - 4, 0.42),
      Math.abs(tx) > stageW * 0.35 ? neon2Mat : neonMat
    );
    strip.position.set(tx, stageH * 0.5, towerZ + 1.6);
    g.add(strip);
  }

  // Overhead mega-truss roof & cantilevered lighting grid
  const roof = new THREE.Mesh(new THREE.BoxGeometry(stageW * 0.96, 2.4, stageD * 0.85), darkSteel);
  roof.position.set(0, stageH - 1.2, 0.5);
  roof.castShadow = true;
  g.add(roof);

  // Diagonal cross-bracing trusses across upper portal
  for (let i = -2; i <= 2; i++) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.45, 0.45), trussSteel);
    brace.position.set(i * 9.5, stageH - 3.6, stageD * 0.34);
    brace.rotation.z = i % 2 === 0 ? 0.38 : -0.38;
    g.add(brace);
  }

  // Panoramic Animated LED Wall
  const ledMain = makeAnimatedLED(
    isBP ? 'BEACH, PLEASE!' : 'NIBIRU ARENA',
    isBP ? 'MAIN STAGE · COSTINEȘTI 2026' : 'COSMIC RESORT · BLACK SEA',
    isBP,
    512,
    192
  );
  ctx.animatedTextures.push(ledMain);

  const ledMat = new THREE.MeshStandardMaterial({
    map: ledMain.tex,
    emissive: '#ffffff',
    emissiveMap: ledMain.tex,
    emissiveIntensity: 1.25,
    roughness: 0.25,
  });
  ctx.nightMaterials.push({ mat: ledMat, baseIntensity: 1.55 });

  const mainScreen = new THREE.Mesh(new THREE.PlaneGeometry(stageW * 0.52, 16.5), ledMat);
  mainScreen.position.set(0, 14.5, -stageD * 0.11);
  g.add(mainScreen);

  // Flanking IMAG wing screens (cleanly outside inner framing towers)
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(stageW * 0.175, 13.5), ledMat);
    wing.position.set(side * stageW * 0.39, 14.0, -stageD * 0.05);
    wing.rotation.y = -side * 0.22;
    g.add(wing);

    // Hanging speaker line arrays aligned with the framing towers (unobstructed center LED)
    const array = new THREE.Mesh(new THREE.BoxGeometry(1.8, 7.5, 1.8), darkSteel);
    array.position.set(side * stageW * 0.295, 18.5, stageD * 0.24);
    g.add(array);
  }

  // Illuminated 3D rooftop monument marquee
  const signTex = makeSignTexture(
    isBP ? 'BEACH, PLEASE!' : 'NIBIRU ARENA',
    isBP ? 'MAIN STAGE · 100,000+ CAPACITY' : 'MAIN STAGE · 50,000+ CAPACITY',
    isBP ? '#050505' : '#0a041a',
    '#ffffff',
    accentCol
  );
  const marquee = new THREE.Mesh(
    new THREE.BoxGeometry(stageW * 0.62, 5.2, 1.4),
    new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: '#ffffff',
      emissiveMap: signTex,
      emissiveIntensity: 1.3,
    })
  );
  ctx.nightMaterials.push({ mat: marquee.material, baseIntensity: 1.65 });
  marquee.position.set(0, stageH + 2.6, stageD * 0.28);
  g.add(marquee);

  // Stage-lip animated flame / pyro jets (low & forward along lip so center LED stays clear)
  const pyroMat = new THREE.MeshBasicMaterial({
    color: isBP ? '#ff5511' : '#ff88cc',
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const pyros = [];
  for (let i = -3; i <= 3; i++) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.95, 4.8, 8), pyroMat);
    flame.position.set(i * 6.8, 4.2, stageD * 0.5 + 0.9);
    g.add(flame);
    pyros.push({ mesh: flame, phase: i * 0.8 });
  }
  ctx.updaters.push((dt, elapsed) => {
    for (const p of pyros) {
      const burst = Math.max(0.05, Math.sin(elapsed * 2.4 + p.phase) * 0.5 + 0.5);
      const sharp = Math.pow(burst, isBP ? 3.2 : 4.5);
      p.mesh.scale.set(0.65 + sharp * 0.45, 0.14 + sharp * 0.95, 0.65 + sharp * 0.45);
      p.mesh.position.y = 2.6 + sharp * 2.2;
    }
  });

  // Sweeping Claypaky Skylos volumetric light cones
  const beamColors = isBP
    ? ['#00FF00', '#E24CF8', '#FFC94D', '#00FF00', '#E24CF8', '#00F0FF']
    : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#ffa0d1', '#c1a5fc', '#bce7ff'];
  const { beamGroup, beams } = createBeamCones(6, stageW * 0.85, stageH, beamColors, isBP);
  g.add(beamGroup);
  ctx.beamGroups.push(beamGroup);
  ctx.updaters.push((dt, elapsed) => {
    for (const b of beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 0.95 + b.phase) * 0.45 * b.dir;
      b.pivot.rotation.x = Math.cos(elapsed * 0.65 + b.phase) * 0.22;
    }
  });

  registerPickable(g, 'nib-189', ctx.pickableMeshes);
  ctx.featureCenters['nib-189'] = { x: bounds.obbCenterX, y: 18, z: bounds.obbCenterZ, radius: 42 };
  ctx.group.add(g);
}

/**
 * Build Arena Perimeter (nib-155) + Golden Circle barricade & ground zone
 */
function buildArenaPerimeter(ring, bounds, isBP, ctx) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: isBP ? '#14161a' : '#221c35',
    roughness: 0.75,
    metalness: 0.3,
  });
  const trimCol = isBP ? '#00FF00' : '#c1a5fc';
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimCol,
    emissive: trimCol,
    emissiveIntensity: 1.2,
  });
  ctx.nightMaterials.push({ mat: trimMat, baseIntensity: 1.5 });

  // Perimeter fence/wall segments along real GeoJSON polygon edges
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;

    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 3.2, 1.1), wallMat);
    wall.position.set((a.x + b.x) * 0.5, 1.6, (a.z + b.z) * 0.5);
    wall.rotation.y = -Math.atan2(dz, dx);
    wall.castShadow = true;
    g.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.25, 1.25), trimMat);
    rail.position.set((a.x + b.x) * 0.5, 3.3, (a.z + b.z) * 0.5);
    rail.rotation.y = -Math.atan2(dz, dx);
    g.add(rail);
  }

  // Golden Circle pit zone directly in front of Main Stage (-75.4, 161.6) facing NNW
  const gcGroup = new THREE.Group();
  gcGroup.position.set(-84.5, 0.29, 134);
  gcGroup.rotation.y = -0.35;

  const gcColor = isBP ? '#FFC94D' : '#ffa0d1';
  const gcFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(58, 28),
    new THREE.MeshStandardMaterial({
      color: isBP ? '#29220e' : '#261436',
      emissive: gcColor,
      emissiveIntensity: isBP ? 0.35 : 0.16,
      roughness: 0.7,
    })
  );
  gcFloor.rotation.x = -Math.PI / 2;
  ctx.nightMaterials.push({ mat: gcFloor.material, baseIntensity: isBP ? 0.55 : 0.28 });
  gcGroup.add(gcFloor);

  // Barricade border frame
  const barMat = new THREE.MeshStandardMaterial({
    color: gcColor,
    emissive: gcColor,
    emissiveIntensity: 1.0,
    metalness: 0.5,
  });
  ctx.nightMaterials.push({ mat: barMat, baseIntensity: 1.35 });
  const barFront = new THREE.Mesh(new THREE.BoxGeometry(58, 1.3, 0.5), barMat);
  barFront.position.set(0, 0.65, -14);
  const barL = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.3, 28), barMat);
  barL.position.set(-29, 0.65, 0);
  const barR = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.3, 28), barMat);
  barR.position.set(29, 0.65, 0);
  gcGroup.add(barFront, barL, barR);
  g.add(gcGroup);

  registerPickable(g, 'nib-155', ctx.pickableMeshes);
  ctx.featureCenters['nib-155'] = { x: bounds.cx, y: 8, z: bounds.cz, radius: 75 };
  ctx.group.add(g);
}

/**
 * Multi-tiered VIP Viewing Decks (nib-009 Ultra VIP, nib-010 VIP / BAR 16)
 */
function buildVIPDeck(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = stageFacingRotationY(bounds, -75.4, 161.6);

  const w = Math.max(16, bounds.length * 0.92);
  const d = Math.max(14, bounds.width * 0.9);
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#FFC94D',
    emissive: '#ffb703',
    emissiveIntensity: 1.1,
    metalness: 0.75,
    roughness: 0.25,
  });
  ctx.nightMaterials.push({ mat: goldMat, baseIntensity: 1.5 });

  const deckMat = new THREE.MeshStandardMaterial({
    color: isBP ? '#16161c' : '#241a38',
    roughness: 0.5,
    metalness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#bce7ff',
    transparent: true,
    opacity: 0.35,
    roughness: 0.15,
    metalness: 0.2,
  });

  // 3 stepped viewing tiers
  for (let tier = 0; tier < 3; tier++) {
    const th = 2.6 + tier * 2.6;
    const td = d * (1 - tier * 0.24);
    const zOff = -tier * (d * 0.12);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, td), deckMat);
    slab.position.set(0, th - 1.2, zOff);
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    // Gold glowing front fascia strip
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.32, 0.35), goldMat);
    trim.position.set(0, th, zOff + td * 0.5);
    g.add(trim);

    // Glass balcony railing
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, 0.16), glassMat);
    glass.position.set(0, th + 0.55, zOff + td * 0.5);
    g.add(glass);
  }

  // Rooftop VIP lounge canopy
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.92, 0.4, d * 0.55),
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
  );
  canopy.position.set(0, 11.4, -d * 0.15);
  canopy.castShadow = true;
  g.add(canopy);

  for (const sx of [-w * 0.42, w * 0.42]) {
    for (const sz of [-d * 0.36, d * 0.08]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.6, 8), goldMat);
      post.position.set(sx, 9.6, sz);
      g.add(post);
    }
  }

  // Side access staircase
  const stairs = new THREE.Mesh(new THREE.BoxGeometry(2.6, 6.2, 8.5), deckMat);
  stairs.position.set(w * 0.5 + 1.3, 3.1, -1);
  stairs.rotation.x = 0.52;
  g.add(stairs);

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 10, z: bounds.obbCenterZ, radius: 22 };
  ctx.group.add(g);
}

/**
 * Center Stage / Essence Stage (nib-350)
 */
function buildCenterStage(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  // Face WNW toward central resort promenade (40, -20)
  g.rotation.y = stageFacingRotationY(bounds, 40, -20);

  const w = Math.max(36, bounds.length * 0.92);
  const d = Math.max(16, bounds.width * 0.82);
  const h = 21;

  const darkSteel = new THREE.MeshStandardMaterial({ color: '#181a24', roughness: 0.4, metalness: 0.8 });
  const accent = isBP ? '#E24CF8' : '#bce7ff';
  const accentMat = new THREE.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 1.45,
  });
  ctx.nightMaterials.push({ mat: accentMat, baseIntensity: 1.75 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), darkSteel);
  deck.position.y = 1.2;
  deck.castShadow = true;
  g.add(deck);

  // Curved steel truss arch roof ribs
  for (let i = -2; i <= 2; i++) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(w * 0.46, 0.55, 8, 24, Math.PI), darkSteel);
    arch.position.set(0, 2.4, i * (d * 0.2));
    arch.scale.set(1, 0.92, 1);
    g.add(arch);
  }
  const frontNeonArch = new THREE.Mesh(new THREE.TorusGeometry(w * 0.46, 0.32, 8, 24, Math.PI), accentMat);
  frontNeonArch.position.set(0, 2.4, d * 0.42);
  frontNeonArch.scale.set(1, 0.92, 1);
  g.add(frontNeonArch);

  // Curved roof canopy shell
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(w * 0.46, w * 0.46, d * 0.88, 20, 1, true, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: isBP ? '#111118' : '#1b1434', side: THREE.DoubleSide, roughness: 0.55 })
  );
  shell.rotation.z = Math.PI / 2;
  shell.rotation.y = Math.PI / 2;
  shell.position.set(0, 2.4, 0);
  g.add(shell);

  // Animated LED backdrop
  const led = makeAnimatedLED(
    isBP ? 'ESSENCE STAGE' : 'NIBIRU CENTRAL',
    isBP ? 'TRAP · HIP-HOP · ELECTRONIC' : 'OPEN-AIR CONCERT ARENA',
    isBP,
    512,
    192
  );
  ctx.animatedTextures.push(led);
  const ledMat = new THREE.MeshStandardMaterial({
    map: led.tex,
    emissive: '#ffffff',
    emissiveMap: led.tex,
    emissiveIntensity: 1.2,
  });
  ctx.nightMaterials.push({ mat: ledMat, baseIntensity: 1.55 });

  const screen = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.65, 11.5), ledMat);
  screen.position.set(0, 9.6, -d * 0.25);
  g.add(screen);

  // Flanking speaker towers
  for (const side of [-1, 1]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 16, 3.2), darkSteel);
    tower.position.set(side * (w * 0.5 + 2.5), 8, d * 0.2);
    tower.castShadow = true;
    g.add(tower);
  }

  // Sweeping beams
  const beamCols = isBP ? ['#E24CF8', '#00FF00', '#FFC94D', '#E24CF8'] : ['#bce7ff', '#c1a5fc', '#ffa0d1', '#bce7ff'];
  const { beamGroup, beams } = createBeamCones(4, w * 0.75, h - 1, beamCols, isBP);
  g.add(beamGroup);
  ctx.beamGroups.push(beamGroup);
  ctx.updaters.push((dt, elapsed) => {
    for (const b of beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.42 * b.dir;
    }
  });

  registerPickable(g, 'nib-350', ctx.pickableMeshes);
  ctx.featureCenters['nib-350'] = { x: bounds.obbCenterX, y: 14, z: bounds.obbCenterZ, radius: 34 };
  ctx.group.add(g);
}

/**
 * Beer Garden (nib-162) & Scena 01 (nib-195)
 */
function buildBeerGardenAndStage(f162, f195, isBP, ctx) {
  if (f162) {
    const rings = extractRings(f162.geometry);
    if (rings.length) {
      const ring = rings[0][0];
      const b = polygonBoundsXZ(ring);
      const g = new THREE.Group();

      const woodMat = new THREE.MeshStandardMaterial({ color: '#7c4a26', roughness: 0.85 });
      const ursusRed = new THREE.MeshStandardMaterial({ color: '#c81d25', roughness: 0.4 });
      const warmBulb = new THREE.MeshStandardMaterial({
        color: '#ffe8a3',
        emissive: '#ffaa33',
        emissiveIntensity: 1.4,
      });
      ctx.nightMaterials.push({ mat: warmBulb, baseIntensity: 1.7 });

      // Timber perimeter fence & festoon poles
      for (let i = 0; i < ring.length - 1; i++) {
        const p = ring[i];
        const q = ring[i + 1];
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        if (len < 1) continue;
        const fence = new THREE.Mesh(new THREE.BoxGeometry(len, 1.5, 0.35), woodMat);
        fence.position.set((p.x + q.x) * 0.5, 0.85, (p.z + q.z) * 0.5);
        fence.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x);
        g.add(fence);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 5.4, 6), woodMat);
        pole.position.set(p.x, 2.7, p.z);
        g.add(pole);

        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), warmBulb);
        bulb.position.set(p.x, 5.5, p.z);
        g.add(bulb);
      }

      // Rows of communal beer tables
      const tableGeo = new THREE.BoxGeometry(4.2, 0.85, 1.7);
      const tables = new THREE.InstancedMesh(tableGeo, woodMat, 24);
      const dummy = new THREE.Object3D();
      const cosA = Math.cos(b.angle);
      const sinA = Math.sin(b.angle);
      let idx = 0;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          if (idx >= 24) break;
          const u = r * 9.5;
          const v = c * 8.2;
          dummy.position.set(b.obbCenterX + u * cosA - v * sinA, 0.72, b.obbCenterZ + u * sinA + v * cosA);
          dummy.rotation.set(0, b.rotationY, 0);
          dummy.updateMatrix();
          tables.setMatrixAt(idx++, dummy.matrix);
        }
      }
      tables.instanceMatrix.needsUpdate = true;
      g.add(tables);

      // Red Ursus central bar pavilion
      const bar = new THREE.Mesh(new THREE.BoxGeometry(16, 3.6, 5.5), ursusRed);
      bar.position.set(b.obbCenterX + cosA * 18, 2.0, b.obbCenterZ + sinA * 18);
      bar.rotation.y = b.rotationY;
      bar.castShadow = true;
      g.add(bar);

      const barRoof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.5, 7.5), woodMat);
      barRoof.position.set(b.obbCenterX + cosA * 18, 4.0, b.obbCenterZ + sinA * 18);
      barRoof.rotation.y = b.rotationY;
      g.add(barRoof);

      registerPickable(g, 'nib-162', ctx.pickableMeshes);
      ctx.featureCenters['nib-162'] = { x: b.cx, y: 6, z: b.cz, radius: 34 };
      ctx.group.add(g);
    }
  }

  if (f195) {
    const rings = extractRings(f195.geometry);
    if (rings.length) {
      const b = polygonBoundsXZ(rings[0][0]);
      const g = new THREE.Group();
      g.position.set(b.obbCenterX, 0, b.obbCenterZ);
      g.rotation.y = stageFacingRotationY(b, -195.3, -155.0);

      const w = Math.max(12, b.length);
      const d = Math.max(8, b.width);
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.5, d),
        new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.75 })
      );
      deck.position.y = 0.75;
      g.add(deck);

      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(w + 1, 0.6, d + 1),
        new THREE.MeshStandardMaterial({ color: '#c81d25', roughness: 0.45 })
      );
      roof.position.y = 7.4;
      roof.castShadow = true;
      g.add(roof);

      const neon = new THREE.MeshStandardMaterial({
        color: isBP ? '#FFC94D' : '#ffa0d1',
        emissive: isBP ? '#FFC94D' : '#ffa0d1',
        emissiveIntensity: 1.4,
      });
      ctx.nightMaterials.push({ mat: neon, baseIntensity: 1.7 });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, 0.4), neon);
      strip.position.set(0, 7.1, d * 0.5);
      g.add(strip);

      for (const sx of [-w * 0.45, w * 0.45]) {
        for (const sz of [-d * 0.42, d * 0.42]) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.18, 0.18, 6.2, 8),
            new THREE.MeshStandardMaterial({ color: '#27272a', metalness: 0.7 })
          );
          post.position.set(sx, 4.3, sz);
          g.add(post);
        }
      }

      registerPickable(g, 'nib-195', ctx.pickableMeshes);
      ctx.featureCenters['nib-195'] = { x: b.obbCenterX, y: 7, z: b.obbCenterZ, radius: 14 };
      ctx.group.add(g);
    }
  }
}

/**
 * Iconic ~40m Rotating Ferris Wheel (nib-006 Roata Panoramica)
 */
function buildFerrisWheel(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const hubY = 21.5;
  const radius = 17.5;
  const steelMat = new THREE.MeshStandardMaterial({ color: '#dbe4f0', roughness: 0.3, metalness: 0.75 });
  const rimCol = isBP ? '#00FF00' : '#ffa0d1';
  const hubCol = isBP ? '#E24CF8' : '#bce7ff';
  const rimGlow = new THREE.MeshStandardMaterial({
    color: rimCol,
    emissive: rimCol,
    emissiveIntensity: 1.35,
  });
  const hubGlow = new THREE.MeshStandardMaterial({
    color: hubCol,
    emissive: hubCol,
    emissiveIntensity: 1.5,
  });
  ctx.nightMaterials.push({ mat: rimGlow, baseIntensity: 1.85 }, { mat: hubGlow, baseIntensity: 1.9 });

  // Base platform
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(22, 1.4, 14),
    new THREE.MeshStandardMaterial({ color: '#2c3240', roughness: 0.8 })
  );
  base.position.y = 0.7;
  g.add(base);

  // Twin A-frame support legs (front & back of wheel plane Z = +-3.6)
  for (const sz of [-3.6, 3.6]) {
    for (const sx of [-1, 1]) {
      const legLen = Math.hypot(9.5, hubY);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, legLen, 8), steelMat);
      leg.position.set(sx * 4.8, hubY * 0.5, sz);
      leg.rotation.z = sx * Math.atan2(9.5, hubY);
      leg.castShadow = true;
      g.add(leg);
    }
  }

  // Central axle
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 8.2, 16), hubGlow);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = hubY;
  g.add(axle);

  // Rotating wheel assembly
  const wheel = new THREE.Group();
  wheel.position.y = hubY;

  // Dual rim rings
  for (const rz of [-1.7, 1.7]) {
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.36, 10, 48), rimGlow);
    outerRim.position.z = rz;
    wheel.add(outerRim);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.62, 0.22, 8, 36), steelMat);
    innerRim.position.z = rz;
    wheel.add(innerRim);
  }

  // 20 radiating spokes + 20 articulated colored gondolas that remain upright!
  const gondolaCount = 20;
  const gondolaPalette = isBP
    ? ['#00FF00', '#E24CF8', '#FFC94D', '#00F0FF', '#FF453A']
    : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#fde047', '#f472b6'];
  const gondolaPivots = [];
  const cabinGeo = new THREE.BoxGeometry(2.1, 2.2, 2.5);
  const spokeGeo = new THREE.CylinderGeometry(0.11, 0.11, radius * 2, 6);

  for (let i = 0; i < gondolaCount; i++) {
    const a = (i / gondolaCount) * Math.PI * 2;
    if (i < gondolaCount / 2) {
      for (const rz of [-1.65, 1.65]) {
        const spoke = new THREE.Mesh(spokeGeo, steelMat);
        spoke.rotation.z = a;
        spoke.position.z = rz;
        wheel.add(spoke);
      }
    }

    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);

    const col = gondolaPalette[i % gondolaPalette.length];
    const cabMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    ctx.nightMaterials.push({ mat: cabMat, baseIntensity: 0.9 });

    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.3, 6), steelMat);
    hanger.position.y = -0.65;
    pivot.add(hanger);

    const cabin = new THREE.Mesh(cabinGeo, cabMat);
    cabin.position.y = -2.1;
    cabin.castShadow = true;
    pivot.add(cabin);

    wheel.add(pivot);
    gondolaPivots.push(pivot);
  }

  g.add(wheel);

  ctx.updaters.push((dt, elapsed) => {
    const rot = elapsed * 0.22;
    wheel.rotation.z = rot;
    for (const p of gondolaPivots) {
      p.rotation.z = -rot; // Keeps every gondola upright!
    }
  });

  registerPickable(g, 'nib-006', ctx.pickableMeshes);
  ctx.featureCenters['nib-006'] = { x: bounds.obbCenterX, y: 24, z: bounds.obbCenterZ, radius: 26 };
  ctx.group.add(g);
}

/**
 * Amusement Park Rides: Pendul (nib-318), Fly Tower (nib-319), Enterprise (nib-320), Track (nib-157)
 */
function buildAmusementRide(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.72, roughness: 0.35 });
  const neonA = isBP ? '#00FF00' : '#ffa0d1';
  const neonB = isBP ? '#E24CF8' : '#bce7ff';
  const glowA = new THREE.MeshStandardMaterial({ color: neonA, emissive: neonA, emissiveIntensity: 1.4 });
  const glowB = new THREE.MeshStandardMaterial({ color: neonB, emissive: neonB, emissiveIntensity: 1.4 });
  ctx.nightMaterials.push({ mat: glowA, baseIntensity: 1.8 }, { mat: glowB, baseIntensity: 1.8 });

  if (fid === 'nib-318') {
    // Pendul: tall A-frame gantry + swinging pendulum arm + glowing ring gondola
    const topY = 23;
    for (const sx of [-5.2, 5.2]) {
      for (const sz of [-4.2, 4.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.45, topY + 2, 8), steelMat);
        leg.position.set(sx * 0.5, topY * 0.5, sz * 0.5);
        leg.rotation.z = (sx > 0 ? 1 : -1) * 0.2;
        leg.rotation.x = (sz > 0 ? -1 : 1) * 0.16;
        g.add(leg);
      }
    }
    const pivot = new THREE.Group();
    pivot.position.y = topY;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 18, 8), glowA);
    arm.position.y = -9;
    pivot.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.75, 10, 20), glowB);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -18.2;
    pivot.add(ring);
    g.add(pivot);

    ctx.updaters.push((dt, elapsed) => {
      pivot.rotation.x = Math.sin(elapsed * 1.4) * 1.15;
      ring.rotation.z = elapsed * 2.2;
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 15, z: bounds.obbCenterZ, radius: 16 };
  } else if (fid === 'nib-319') {
    // Fly Tower: towering 36m drop-tower mast + rising & dropping passenger ring + blinking beacon
    const towerH = 36;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, towerH, 8), steelMat);
    mast.position.y = towerH * 0.5;
    mast.castShadow = true;
    g.add(mast);

    const beaconMat = new THREE.MeshStandardMaterial({ color: '#ff3b30', emissive: '#ff3b30', emissiveIntensity: 2.0 });
    ctx.nightMaterials.push({ mat: beaconMat, baseIntensity: 2.2 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), beaconMat);
    beacon.position.y = towerH + 1.0;
    g.add(beacon);

    const carriage = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.9, 10, 20), glowA);
    carriage.rotation.x = Math.PI / 2;
    carriage.position.y = 8;
    g.add(carriage);

    ctx.updaters.push((dt, elapsed) => {
      const cycle = (elapsed * 0.22) % 1;
      let yNorm;
      if (cycle < 0.65) {
        yNorm = cycle / 0.65; // slow dramatic ascent
      } else if (cycle < 0.78) {
        yNorm = 1.0; // suspense pause at top
      } else {
        const dropT = (cycle - 0.78) / 0.22;
        yNorm = Math.max(0, 1 - dropT * dropT); // rapid free-fall drop!
      }
      carriage.position.y = 4 + yNorm * (towerH - 8);
      carriage.rotation.z = elapsed * 1.2;
      beaconMat.emissiveIntensity = Math.sin(elapsed * 6) > 0 ? 2.4 : 0.3;
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 20, z: bounds.obbCenterZ, radius: 16 };
  } else if (fid === 'nib-320') {
    // Enterprise: angled rotating wheel with spinning passenger pods
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.0, 6.5, 10), steelMat);
    ped.position.y = 3.25;
    g.add(ped);

    const tiltGroup = new THREE.Group();
    tiltGroup.position.y = 7.5;
    tiltGroup.rotation.x = 0.68;

    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(8.0, 0.35, 8, 28), glowB);
    rim.rotation.x = Math.PI / 2;
    wheel.add(rim);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 2.2), i % 2 === 0 ? glowA : steelMat);
      pod.position.set(Math.cos(a) * 8.0, 0, Math.sin(a) * 8.0);
      pod.rotation.y = -a;
      wheel.add(pod);
    }
    tiltGroup.add(wheel);
    g.add(tiltGroup);

    ctx.updaters.push((dt, elapsed) => {
      wheel.rotation.y = elapsed * 2.1;
      tiltGroup.rotation.x = 0.45 + 0.38 * Math.sin(elapsed * 0.45);
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 10, z: bounds.obbCenterZ, radius: 16 };
  } else {
    // nib-157: Amusement Park circuit track + carnival canopy tent
    const w = Math.max(22, bounds.length * 0.92);
    const d = Math.max(15, bounds.width * 0.9);
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.6, d),
      new THREE.MeshStandardMaterial({ color: '#262936', roughness: 0.75 })
    );
    track.position.y = 0.45;
    g.add(track);

    const border = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.35, d + 0.4), glowA);
    border.position.y = 0.8;
    g.add(border);

    const tent = new THREE.Mesh(
      new THREE.ConeGeometry(Math.min(w, d) * 0.44, 7.5, 10),
      new THREE.MeshStandardMaterial({ color: isBP ? '#E24CF8' : '#ffa0d1', roughness: 0.45 })
    );
    tent.position.y = 5.4;
    tent.castShadow = true;
    g.add(tent);

    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 8, z: bounds.obbCenterZ, radius: 20 };
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.group.add(g);
}

/**
 * LIDL Zipline Towers #1 (nib-003) & #2 (nib-005) + Suspended Catenary Cables + Animated Rider Trolley
 */
function buildZiplineTowers(b1, b2, ctx) {
  const lidlBlue = new THREE.MeshStandardMaterial({ color: '#0050AA', roughness: 0.35, metalness: 0.3 });
  const lidlYellow = new THREE.MeshStandardMaterial({
    color: '#FFF000',
    emissive: '#ffd700',
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  const lidlRed = new THREE.MeshStandardMaterial({ color: '#E60A14', roughness: 0.35 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.8, roughness: 0.3 });
  ctx.nightMaterials.push({ mat: lidlYellow, baseIntensity: 1.35 });

  function makeTower(fid, b, height) {
    const g = new THREE.Group();
    g.position.set(b.obbCenterX, 0, b.obbCenterZ);
    g.rotation.y = b.rotationY;

    const foot = Math.min(8, Math.max(5.5, b.width * 0.55));
    // 4 corner truss columns
    for (const sx of [-foot * 0.4, foot * 0.4]) {
      for (const sz of [-foot * 0.4, foot * 0.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, height, 6), steelMat);
        post.position.set(sx, height * 0.5, sz);
        post.castShadow = true;
        g.add(post);
      }
    }
    // Launch deck platform
    const deck = new THREE.Mesh(new THREE.BoxGeometry(foot + 2, 1.1, foot + 2), lidlBlue);
    deck.position.y = height;
    deck.castShadow = true;
    g.add(deck);

    // Yellow & red LIDL trim bands
    const band = new THREE.Mesh(new THREE.BoxGeometry(foot + 2.3, 0.45, foot + 2.3), lidlYellow);
    band.position.y = height + 0.7;
    g.add(band);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(foot + 1.5, 0.4, foot + 1.5), lidlRed);
    roof.position.y = height + 3.8;
    g.add(roof);

    registerPickable(g, fid, ctx.pickableMeshes);
    ctx.featureCenters[fid] = { x: b.obbCenterX, y: height, z: b.obbCenterZ, radius: 14 };
    ctx.group.add(g);
    return new THREE.Vector3(b.obbCenterX, height + 1.4, b.obbCenterZ);
  }

  const top1 = b1 ? makeTower('nib-003', b1, 18.5) : null;
  const top2 = b2 ? makeTower('nib-005', b2, 14.0) : null;

  if (top1 && top2) {
    const mid = top1.clone().lerp(top2, 0.5);
    mid.y -= 3.2; // natural catenary sag
    const catenary = new THREE.QuadraticBezierCurve3(top1, mid, top2);

    const cableMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.25 });
    const cable = new THREE.Mesh(new THREE.TubeGeometry(catenary, 32, 0.12, 6, false), cableMat);
    ctx.group.add(cable);

    // Animated glowing zipline rider trolley gliding smoothly back and forth
    const trolley = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), lidlYellow);
    ctx.group.add(trolley);

    ctx.updaters.push((dt, elapsed) => {
      const t = 0.5 + 0.48 * Math.sin(elapsed * 0.55);
      const pos = catenary.getPoint(t);
      trolley.position.set(pos.x, pos.y - 1.1, pos.z);
    });
  }
}

/**
 * Hype Play (nib-002), Mina Square (nib-004), Nibiru Space Theater (nib-405)
 */
function buildSignaturePavilion(fid, ring, bounds, isBP, ctx) {
  const g = new THREE.Group();

  if (fid === 'nib-002') {
    // Hype Play: colorful multi-zone adventure complex + climbing tower + ninja arch + HYPE sign
    const baseMesh = new THREE.Mesh(
      createPolygonGeometry(ring, 4.8),
      new THREE.MeshStandardMaterial({ color: '#272a3a', roughness: 0.65 })
    );
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    g.add(baseMesh);

    const accent1 = new THREE.MeshStandardMaterial({
      color: isBP ? '#00FF00' : '#ff6b9d',
      emissive: isBP ? '#00FF00' : '#ff6b9d',
      emissiveIntensity: 0.9,
    });
    const accent2 = new THREE.MeshStandardMaterial({
      color: isBP ? '#E24CF8' : '#38bdf8',
      emissive: isBP ? '#E24CF8' : '#38bdf8',
      emissiveIntensity: 0.9,
    });
    ctx.nightMaterials.push({ mat: accent1, baseIntensity: 1.35 }, { mat: accent2, baseIntensity: 1.35 });

    // Terraced colorful adventure volumes
    const vol1 = new THREE.Mesh(new THREE.BoxGeometry(24, 5.2, 28), accent1);
    vol1.position.set(bounds.cx - 8, 7.2, bounds.cz - 18);
    vol1.rotation.y = bounds.rotationY;
    vol1.castShadow = true;
    g.add(vol1);

    const climbTower = new THREE.Mesh(
      new THREE.BoxGeometry(10, 15.5, 10),
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.5 })
    );
    climbTower.position.set(bounds.cx + 6, 7.75, bounds.cz + 14);
    climbTower.castShadow = true;
    g.add(climbTower);

    const ninjaArch = new THREE.Mesh(new THREE.TorusGeometry(9, 0.85, 8, 20, Math.PI), accent2);
    ninjaArch.position.set(bounds.cx, 5.0, bounds.cz);
    ninjaArch.rotation.y = bounds.rotationY;
    g.add(ninjaArch);

    const signTex = makeSignTexture('HYPE PLAY', 'ADVENTURE PARK', '#111827', '#ffffff', isBP ? '#00FF00' : '#ffa0d1');
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(18, 4.2, 0.8),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.1 })
    );
    ctx.nightMaterials.push({ mat: sign.material, baseIntensity: 1.5 });
    sign.position.set(bounds.cx + 6, 17.5, bounds.cz + 14);
    sign.rotation.y = bounds.rotationY;
    g.add(sign);

    ctx.featureCenters[fid] = { x: bounds.cx, y: 12, z: bounds.cz, radius: 48 };
  } else if (fid === 'nib-004') {
    // Mina Square: sleek contemporary museum gallery with illuminated architectural fins
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 10.5),
      new THREE.MeshStandardMaterial({ color: '#e6eaf2', roughness: 0.35, metalness: 0.15 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const finGlow = new THREE.MeshStandardMaterial({
      color: isBP ? '#00FF00' : '#c1a5fc',
      emissive: isBP ? '#00FF00' : '#c1a5fc',
      emissiveIntensity: 1.3,
    });
    ctx.nightMaterials.push({ mat: finGlow, baseIntensity: 1.7 });

    const cap = new THREE.Mesh(createPolygonGeometry(ring, 0.6), finGlow);
    cap.position.y = 10.6;
    g.add(cap);

    ctx.featureCenters[fid] = { x: bounds.cx, y: 10, z: bounds.cz, radius: 24 };
  } else if (fid === 'nib-405') {
    // Nibiru Space Theater: futuristic dark monolith with animated cosmic projection frieze
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 9.2),
      new THREE.MeshStandardMaterial({ color: '#101222', roughness: 0.3, metalness: 0.65 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const led = makeAnimatedLED(
      isBP ? 'SPACE THEATER' : 'NIBIRU SPACE THEATER',
      '360° IMMERSIVE PROJECTION DOME',
      isBP,
      512,
      128
    );
    ctx.animatedTextures.push(led);
    const friezeMat = new THREE.MeshStandardMaterial({
      map: led.tex,
      emissive: '#ffffff',
      emissiveMap: led.tex,
      emissiveIntensity: 1.25,
    });
    ctx.nightMaterials.push({ mat: friezeMat, baseIntensity: 1.65 });

    const frieze = new THREE.Mesh(new THREE.BoxGeometry(bounds.length * 0.85, 5.2, bounds.width * 0.96 + 0.6), friezeMat);
    frieze.position.set(bounds.obbCenterX, 5.2, bounds.obbCenterZ);
    frieze.rotation.y = bounds.rotationY;
    g.add(frieze);

    ctx.featureCenters[fid] = { x: bounds.cx, y: 9, z: bounds.cz, radius: 24 };
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.group.add(g);
}

/**
 * Sports & Skating Courts: Basketball (nib-145), Padel (nib-146/147), Roller Rink (nib-140)
 */
function buildSportCourt(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0.32, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const w = Math.max(12, bounds.length * 0.94);
  const d = Math.max(10, bounds.width * 0.92);

  if (fid === 'nib-145') {
    const tex = makeCourtTexture('basketball', isBP);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.25, d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    );
    floor.receiveShadow = true;
    g.add(floor);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7 });
    const boardMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.2 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#f97316', metalness: 0.5 });

    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), poleMat);
      pole.position.set(sx * (w * 0.46), 2.1, 0);
      g.add(pole);

      const board = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.3, 2.0), boardMat);
      board.position.set(sx * (w * 0.43), 3.6, 0);
      g.add(board);

      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 14), rimMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(sx * (w * 0.405), 3.15, 0);
      g.add(hoop);
    }
  } else if (fid === 'nib-146' || fid === 'nib-147') {
    const tex = makeCourtTexture('padel', isBP);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.25, d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    );
    floor.receiveShadow = true;
    g.add(floor);

    // Translucent blue glass enclosure walls + center net
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.3,
      roughness: 0.15,
    });
    const wallLong = new THREE.Mesh(new THREE.BoxGeometry(w, 3.2, 0.15), glassMat);
    wallLong.position.set(0, 1.7, d * 0.5);
    const wallLong2 = wallLong.clone();
    wallLong2.position.z = -d * 0.5;
    const wallShort = new THREE.Mesh(new THREE.BoxGeometry(0.15, 3.2, d), glassMat);
    wallShort.position.set(w * 0.5, 1.7, 0);
    const wallShort2 = wallShort.clone();
    wallShort2.position.x = -w * 0.5;
    g.add(wallLong, wallLong2, wallShort, wallShort2);

    const net = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.1, d * 0.95),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', transparent: true, opacity: 0.7 })
    );
    net.position.set(0, 0.7, 0);
    g.add(net);
  } else {
    // nib-140 Energy Games Roller Rink
    const tex = makeCourtTexture('roller', isBP);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.35, d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 })
    );
    floor.receiveShadow = true;
    g.add(floor);

    const railCol = isBP ? '#00FF00' : '#ffa0d1';
    const railMat = new THREE.MeshStandardMaterial({ color: railCol, emissive: railCol, emissiveIntensity: 1.3 });
    ctx.nightMaterials.push({ mat: railMat, baseIntensity: 1.7 });

    for (const sz of [-d * 0.5, d * 0.5]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, 0.28), railMat);
      r.position.set(0, 0.75, sz);
      g.add(r);
    }
    // Corner disco light poles
    const discoMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: isBP ? '#E24CF8' : '#bce7ff',
      emissiveIntensity: 1.7,
    });
    ctx.nightMaterials.push({ mat: discoMat, baseIntensity: 2.0 });
    for (const sx of [-w * 0.45, w * 0.45]) {
      for (const sz of [-d * 0.45, d * 0.45]) {
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.18, 7.5, 6),
          new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7 })
        );
        pole.position.set(sx, 3.8, sz);
        g.add(pole);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 8), discoMat);
        orb.position.set(sx, 7.8, sz);
        g.add(orb);
      }
    }
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 5, z: bounds.obbCenterZ, radius: Math.max(w, d) * 0.6 };
  ctx.group.add(g);
}

/**
 * Entry Gates (nib-156 Poarta Acces 1, nib-008 Poarta Acces 2)
 */
function buildEntryGate(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const span = Math.max(18, bounds.length * 0.95);
  const gateH = 11.5;
  const darkMat = new THREE.MeshStandardMaterial({ color: '#14161e', roughness: 0.45, metalness: 0.65 });
  const accent = isBP ? '#00FF00' : '#ffa0d1';
  const glowMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.5 });
  ctx.nightMaterials.push({ mat: glowMat, baseIntensity: 1.9 });

  // Twin monumental pillars
  for (const sx of [-span * 0.46, span * 0.46]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, gateH, 3.4), darkMat);
    pillar.position.set(sx, gateH * 0.5, 0);
    pillar.castShadow = true;
    g.add(pillar);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.45, gateH, 3.6), glowMat);
    stripe.position.set(sx, gateH * 0.5, 0);
    g.add(stripe);
  }

  // Overhead marquee sign
  const gateLabel = fid === 'nib-156' ? 'POARTA ACCES 1 · NORD' : 'POARTA ACCES 2 · SUD';
  const signTex = makeSignTexture(
    isBP ? 'BEACH, PLEASE!' : 'NIBIRU',
    `${gateLabel} · ACCES RAPID`,
    isBP ? '#050505' : '#0b061d',
    '#ffffff',
    accent
  );
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(span, 3.8, 2.4),
    new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.3 })
  );
  ctx.nightMaterials.push({ mat: beam.material, baseIntensity: 1.7 });
  beam.position.set(0, gateH + 1.4, 0);
  beam.castShadow = true;
  g.add(beam);

  // Fast-lane dividers & check-in booths
  for (let i = -2; i <= 2; i++) {
    const divider = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.2, 6.2), glowMat);
    divider.position.set(i * (span * 0.16), 0.7, 0);
    g.add(divider);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 10, z: bounds.obbCenterZ, radius: 18 };
  ctx.group.add(g);
}

/**
 * Utility Landmarks: LIDL Supermarket (nib-053), Cort Medical (nib-095), WC Blocks (nib-117, nib-129)
 */
function buildUtilityBuilding(fid, ring, bounds, ctx) {
  const g = new THREE.Group();

  if (fid === 'nib-053') {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 6.8),
      new THREE.MeshStandardMaterial({ color: '#0050AA', roughness: 0.45 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const yellowTrim = new THREE.MeshStandardMaterial({
      color: '#FFF000',
      emissive: '#ffd700',
      emissiveIntensity: 0.9,
    });
    ctx.nightMaterials.push({ mat: yellowTrim, baseIntensity: 1.3 });
    const trim = new THREE.Mesh(createPolygonGeometry(ring, 0.7), yellowTrim);
    trim.position.y = 6.9;
    g.add(trim);

    const signTex = makeSignTexture('LIDL', 'FESTIVAL SUPERMARKET', '#0050AA', '#FFF000', '#E60A14');
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(14, 3.6, 0.8),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.1 })
    );
    ctx.nightMaterials.push({ mat: sign.material, baseIntensity: 1.5 });
    sign.position.set(bounds.cx, 9.6, bounds.cz);
    sign.rotation.y = bounds.rotationY;
    g.add(sign);
  } else if (fid === 'nib-095') {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 4.2),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Bold glowing red medical cross on roof
    const redCrossMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#ff2d2d',
      emissiveIntensity: 1.4,
    });
    ctx.nightMaterials.push({ mat: redCrossMat, baseIntensity: 1.9 });
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 3.6), redCrossMat);
    crossA.position.set(bounds.cx, 4.6, bounds.cz);
    crossA.rotation.y = bounds.rotationY;
    const crossB = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.6, 12), redCrossMat);
    crossB.position.set(bounds.cx, 4.6, bounds.cz);
    crossB.rotation.y = bounds.rotationY;
    g.add(crossA, crossB);
  } else {
    // nib-117 & nib-129 WC blocks
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 3.5),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.55 })
    );
    body.castShadow = true;
    g.add(body);

    const cyanTrim = new THREE.MeshStandardMaterial({
      color: '#12b6c9',
      emissive: '#06b6d4',
      emissiveIntensity: 1.1,
    });
    ctx.nightMaterials.push({ mat: cyanTrim, baseIntensity: 1.5 });
    const cap = new THREE.Mesh(createPolygonGeometry(ring, 0.45), cyanTrim);
    cap.position.y = 3.55;
    g.add(cap);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.cx, y: 6, z: bounds.cz, radius: Math.max(bounds.aabbWidth, bounds.aabbDepth) * 0.5 };
  ctx.group.add(g);
}

/**
 * Edition-specific extra landmarks (Tram Stage, Rapstalgia Stage, Backstage Artist Village, etc.)
 */
function buildExtraLandmarks(extraLandmarks, isBP, ctx) {
  for (const lm of extraLandmarks || []) {
    const g = new THREE.Group();
    g.position.set(lm.x || 0, 0, lm.z || 0);
    if (lm.rotationY) g.rotation.y = lm.rotationY;

    const w = lm.width || 16;
    const d = lm.depth || 10;
    const h = lm.height || 8;
    const accent = lm.color || (isBP ? '#00FF00' : '#ffa0d1');
    const glowMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 1.4,
    });
    ctx.nightMaterials.push({ mat: glowMat, baseIntensity: 1.8 });

    if (lm.kind === 'tram-stage') {
      // Vintage graffiti-painted tram car DJ booth + neon overhead catenary arch
      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(Math.max(w, d) * 0.65, Math.max(w, d) * 0.68, 0.4, 24),
        new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.7 })
      );
      floor.position.y = 0.22;
      g.add(floor);

      const tramBody = new THREE.Mesh(
        new THREE.BoxGeometry(15.5, 3.8, 3.4),
        new THREE.MeshStandardMaterial({ color: '#E24CF8', roughness: 0.4 })
      );
      tramBody.position.y = 2.5;
      tramBody.castShadow = true;
      g.add(tramBody);

      const tramStripe = new THREE.Mesh(new THREE.BoxGeometry(15.65, 1.1, 3.5), glowMat);
      tramStripe.position.y = 2.9;
      g.add(tramStripe);

      const pantograph = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 2.8, 6),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.8 })
      );
      pantograph.position.y = 5.6;
      pantograph.rotation.z = 0.35;
      g.add(pantograph);

      const signTex = makeSignTexture('TRAM STAGE', 'UNDERGROUND DJ BOOTH', '#050505', '#00FF00', '#E24CF8');
      const arch = new THREE.Mesh(
        new THREE.BoxGeometry(12, 2.4, 0.6),
        new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.2 })
      );
      ctx.nightMaterials.push({ mat: arch.material, baseIntensity: 1.6 });
      arch.position.set(0, 7.2, 0);
      g.add(arch);
    } else if (lm.kind === 'rapstalgia-stage') {
      // Throwback boombox-inspired Rapstalgia hip-hop stage
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w, 1.8, d),
        new THREE.MeshStandardMaterial({ color: '#18181f', roughness: 0.6 })
      );
      deck.position.y = 0.9;
      g.add(deck);

      const boombox = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.85, h * 0.72, 2.8),
        new THREE.MeshStandardMaterial({ color: '#1f162b', roughness: 0.45 })
      );
      boombox.position.set(0, h * 0.42 + 1.2, -d * 0.3);
      boombox.castShadow = true;
      g.add(boombox);

      // Dual oversized glowing speaker woofers
      for (const sx of [-w * 0.28, w * 0.28]) {
        const woofer = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.38, 10, 20), glowMat);
        woofer.position.set(sx, h * 0.45 + 1.2, -d * 0.3 + 1.5);
        g.add(woofer);
      }

      const signTex = makeSignTexture('RAPSTALGIA', 'CLASSIC HIP-HOP THROWBACK', '#0a0514', '#FFC94D', '#E24CF8');
      const banner = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.72, 3.0, 0.7),
        new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 1.2 })
      );
      ctx.nightMaterials.push({ mat: banner.material, baseIntensity: 1.6 });
      banner.position.set(0, h + 1.4, -d * 0.25);
      g.add(banner);
    } else if (lm.kind === 'backstage-village') {
      // Fenced Artist Village compound with luxury hospitality trailers & VIP lounge
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.3, d),
        new THREE.MeshStandardMaterial({ color: '#1c1f28', roughness: 0.85 })
      );
      pad.position.y = 0.2;
      g.add(pad);

      const trailerMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.2 });
      for (let i = -1; i <= 1; i++) {
        const trailer = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.4, 3.6), trailerMat);
        trailer.position.set(i * 13, 2.0, -d * 0.22);
        trailer.castShadow = true;
        g.add(trailer);
      }
      const lounge = new THREE.Mesh(new THREE.BoxGeometry(16, 4.2, 8), new THREE.MeshStandardMaterial({ color: '#14141c' }));
      lounge.position.set(0, 2.3, d * 0.18);
      g.add(lounge);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.35, 8.4), glowMat);
      trim.position.set(0, 4.5, d * 0.18);
      g.add(trim);
    } else {
      // Generic stage / pavilion / landmark fallback
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: '#1e2230', roughness: 0.5 })
      );
      box.position.y = h * 0.5;
      box.castShadow = true;
      g.add(box);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), glowMat);
      cap.position.y = h + 0.25;
      g.add(cap);
    }

    registerPickable(g, lm.id, ctx.pickableMeshes);
    ctx.featureCenters[lm.id] = { x: lm.x || 0, y: h + 2, z: lm.z || 0, radius: Math.max(w, d) * 0.7 };
    ctx.group.add(g);
  }
}

/**
 * Build remaining 170+ resort stands & buildings with category-coordinated colors,
 * roof trims, and night shopfront illumination!
 */
function buildGenericStand(f, ring, bounds, catalog, isBP, pal, ctx) {
  const fid = f.properties.id;
  const h = Math.max(2.6, Number(f.properties.height_m) || 3.6);
  const cat = catalog?.categoryById?.[fid] || 'government';
  const style = catalog?.standStyleById?.[fid];
  const facade = catalog?.facadeStyleById?.[fid]?.style;

  const defaultCatColors = isBP
    ? {
        food: '#d97736',
        coffee: '#8f5a38',
        shopping: '#7c3aed',
        nightlife: '#c026d3',
        entertainment: '#0284c7',
        activities: '#16a34a',
        beauty: '#db2777',
        events: '#eab308',
        medical: '#ef4444',
        toilets: '#0891b2',
        entries: '#f59e0b',
        government: '#475569',
      }
    : {
        food: '#e88b5a',
        coffee: '#a8703f',
        shopping: '#9b7cf6',
        nightlife: '#ec6eb4',
        entertainment: '#5ea8f0',
        activities: '#34c47c',
        beauty: '#f090c8',
        events: '#f6c53c',
        medical: '#ef4646',
        toilets: '#12b6c9',
        entries: '#f2a133',
        government: '#6b7a90',
      };

  const accentHex = pal.categories?.[cat] || defaultCatColors[cat] || '#6b7a90';
  const baseCol = new THREE.Color(isBP ? '#22242d' : '#d8d5e4').lerp(new THREE.Color(accentHex), isBP ? 0.34 : 0.28);

  const g = new THREE.Group();
  const bodyGeom = createPolygonGeometry(ring, h);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: baseCol,
    roughness: facade === 'glass' ? 0.25 : 0.72,
    metalness: facade === 'glass' ? 0.35 : 0.08,
  });
  const body = new THREE.Mesh(bodyGeom, bodyMat);
  body.position.y = 0.22;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Colored roof parapet / category accent band
  const trimGeom = createPolygonGeometry(ring, 0.38);
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.75,
    roughness: 0.4,
  });
  ctx.nightMaterials.push({ mat: trimMat, baseIntensity: 1.15 });
  const trim = new THREE.Mesh(trimGeom, trimMat);
  trim.position.y = 0.22 + h;
  g.add(trim);

  // Warm or neon glowing shopfront window strip for medium/large stands
  if (bounds.length >= 5 && bounds.width >= 3) {
    const glowHex =
      cat === 'nightlife' || cat === 'entertainment'
        ? isBP
          ? '#E24CF8'
          : '#ffa0d1'
        : style === 'l'
        ? '#bce7ff'
        : '#ffe29a';
    const winMat = new THREE.MeshStandardMaterial({
      color: glowHex,
      emissive: glowHex,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    ctx.nightMaterials.push({ mat: winMat, baseIntensity: 1.3 });
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(bounds.length * 0.76, Math.min(1.6, h * 0.42), bounds.width * 0.96 + 0.28),
      winMat
    );
    win.position.set(bounds.obbCenterX, 0.22 + h * 0.48, bounds.obbCenterZ);
    win.rotation.y = bounds.rotationY;
    g.add(win);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = {
    x: bounds.cx,
    y: h + 1.5,
    z: bounds.cz,
    radius: Math.max(8, Math.max(bounds.aabbWidth, bounds.aabbDepth) * 0.55),
  };
  ctx.group.add(g);
}

/**
 * Build all 369 official 3D props: 346 Instanced Trees + 21 Planets Museum Spheres + 2 Geodesic Domes
 */
function buildProps3D(geojson, isBP, ctx) {
  const tree1Pts = [];
  const tree2Pts = [];
  const spheres = [];
  const domes = [];

  for (const f of geojson.features || []) {
    const p = f.properties || {};
    if (p.kind !== 'prop3d' || f.geometry?.type !== 'Point') continue;
    const { x, z } = lonLatToXZ(f.geometry.coordinates[0], f.geometry.coordinates[1]);
    if (p.type === 'tree') tree1Pts.push({ x, z, h: p.height_m || 6, rot: p.rotation || 0 });
    else if (p.type === 'tree2') tree2Pts.push({ x, z, h: p.height_m || 6.5, rot: p.rotation || 0 });
    else if (p.type === 'sphere') spheres.push({ id: p.id, x, z, d: p.height_m || 3, color: p.color || '#c1a5fc' });
    else if (p.type === 'dome') domes.push({ id: p.id, x, z, h: p.height_m || 6, color: p.color || '#f353e6' });
  }

  // Instanced Trees (trunk + layered stylized foliage)
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: isBP ? '#1e522c' : '#2d7a42', roughness: 0.85 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: isBP ? '#296b38' : '#3d9954', roughness: 0.82 });
  const dummy = new THREE.Object3D();

  const allTrees = [...tree1Pts, ...tree2Pts];
  if (allTrees.length) {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.36, 1, 6), trunkMat, allTrees.length);
    trunks.castShadow = true;
    allTrees.forEach((t, i) => {
      const th = t.h * 0.48;
      dummy.position.set(t.x, th * 0.5, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(1, th, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    ctx.group.add(trunks);
  }

  if (tree1Pts.length) {
    const crowns = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), leafMat1, tree1Pts.length);
    crowns.castShadow = true;
    tree1Pts.forEach((t, i) => {
      const r = t.h * 0.36;
      dummy.position.set(t.x, t.h * 0.68, t.z);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(r, r * 1.15, r);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    crowns.instanceMatrix.needsUpdate = true;
    ctx.group.add(crowns);
  }

  if (tree2Pts.length) {
    // Stylized coastal umbrella pine / palm canopy for tree2
    const crowns2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1.35, 7), leafMat2, tree2Pts.length);
    crowns2.castShadow = true;
    tree2Pts.forEach((t, i) => {
      const r = t.h * 0.42;
      dummy.position.set(t.x, t.h * 0.74, t.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(r, r * 0.85, r);
      dummy.updateMatrix();
      crowns2.setMatrixAt(i, dummy.matrix);
    });
    crowns2.instanceMatrix.needsUpdate = true;
    ctx.group.add(crowns2);
  }

  // 21 Planets Museum Spheres with banded canvas textures, tilted rings on largest, slow spin & night glow
  const spinningPlanets = [];
  for (const s of spheres) {
    const r = Math.max(1.0, s.d * 0.5);
    const planetGroup = new THREE.Group();
    planetGroup.position.set(s.x, r + 1.2, s.z);

    const pTex = makePlanetTexture(s.color);
    const pMat = new THREE.MeshStandardMaterial({
      map: pTex,
      emissive: s.color,
      emissiveIntensity: 0.48,
      roughness: 0.4,
      metalness: 0.15,
    });
    ctx.nightMaterials.push({ mat: pMat, baseIntensity: 1.05 });

    const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), pMat);
    sphere.castShadow = true;
    planetGroup.add(sphere);

    // Pedestal stand
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.22, r * 0.35, 1.4, 8),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.6 })
    );
    ped.position.y = -(r + 0.5);
    planetGroup.add(ped);

    // Tilted planetary rings on the largest planets
    if (s.d >= 5.0) {
      const ringMat = new THREE.MeshStandardMaterial({
        color: isBP ? '#00FF00' : '#ffa0d1',
        emissive: isBP ? '#00FF00' : '#c1a5fc',
        emissiveIntensity: 0.9,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      });
      ctx.nightMaterials.push({ mat: ringMat, baseIntensity: 1.4 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.32, r * 1.9, 28), ringMat);
      ring.rotation.x = Math.PI / 2 + 0.35;
      ring.rotation.y = 0.25;
      planetGroup.add(ring);
    }

    registerPickable(planetGroup, 'nib-planet', ctx.pickableMeshes);
    ctx.group.add(planetGroup);
    spinningPlanets.push({ mesh: sphere, speed: 0.2 + (r % 3) * 0.08 });
  }

  // 2 Geodesic Domes (p3-020, p3-021)
  for (const d of domes) {
    const r = Math.max(3.5, d.h * 0.95);
    const domeGroup = new THREE.Group();
    domeGroup.position.set(d.x, 0.25, d.z);

    const shellMat = new THREE.MeshStandardMaterial({
      color: isBP ? '#E24CF8' : d.color,
      emissive: isBP ? '#E24CF8' : d.color,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.65,
      roughness: 0.25,
    });
    ctx.nightMaterials.push({ mat: shellMat, baseIntensity: 1.25 });

    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), shellMat);
    shell.scale.set(1, 0.75, 1);
    shell.position.y = r * 0.22;
    domeGroup.add(shell);

    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * 1.02, 1),
      new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.45 })
    );
    wire.scale.set(1, 0.75, 1);
    wire.position.y = r * 0.22;
    domeGroup.add(wire);

    ctx.group.add(domeGroup);
  }

  ctx.updaters.push((dt) => {
    for (const sp of spinningPlanets) {
      sp.mesh.rotation.y += dt * sp.speed;
    }
  });
}

/**
 * Build festive overhead promenade garlands for all polylines (l5, l7, l8, sn)
 */
function buildPolylines(geojson, isBP, ctx) {
  const polylines = geojson.polylines || {};
  const colors = isBP ? ['#00FF00', '#E24CF8', '#FFC94D', '#00F0FF'] : ['#ffa0d1', '#c1a5fc', '#bce7ff', '#ffd68a'];
  let ci = 0;

  for (const [key, coords] of Object.entries(polylines)) {
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const pts = coords.map((c) => {
      const { x, z } = lonLatToXZ(c[0], c[1]);
      return new THREE.Vector3(x, 5.2, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    const col = colors[ci++ % colors.length];
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.3,
    });
    ctx.nightMaterials.push({ mat, baseIntensity: 1.7 });

    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(60, pts.length * 2), 0.14, 5, false), mat);
    tube.name = `Polyline_${key}`;
    ctx.group.add(tube);
  }
}

/**
 * Build specialObjects: nib-407 (Animated Trenolet / Festival Train) & nib-planet (Central Monument)
 */
function buildSpecialObjects(geojson, isBP, ctx) {
  for (const obj of geojson.specialObjects || []) {
    const pos = omnisToThree(obj.position[0], obj.position[1], obj.position[2] || 0);

    if (obj.id === 'nib-407') {
      // Miniature festival road-train locomotive + 2 open carriages gliding along a smooth local loop
      const trainRoot = new THREE.Group();
      const accent = isBP ? '#00FF00' : '#ffa0d1';
      const bodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.35 });
      const trimMat = new THREE.MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 1.2 });
      const carMat = new THREE.MeshStandardMaterial({ color: isBP ? '#E24CF8' : '#c1a5fc', roughness: 0.45 });
      ctx.nightMaterials.push({ mat: trimMat, baseIntensity: 1.6 });

      // Locomotive + 2 carriages
      const loco = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.5, 4.8), bodyMat);
      loco.position.set(0, 1.5, 5.2);
      loco.castShadow = true;
      trainRoot.add(loco);

      const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), trimMat);
      headlight.position.set(0, 1.6, 7.6);
      trainRoot.add(headlight);

      for (const cz of [0, -5.2]) {
        const car = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 4.2), carMat);
        car.position.set(0, 1.35, cz);
        car.castShadow = true;
        trainRoot.add(car);
      }

      registerPickable(trainRoot, 'nib-407', ctx.pickableMeshes);
      ctx.group.add(trainRoot);

      // Smooth figure-oval loop around real OMNIS location
      const cx = pos.x;
      const cz = pos.z;
      const rx = 22;
      const rz = 12;
      ctx.updaters.push((dt, elapsed) => {
        const a = elapsed * 0.28;
        const nx = cx + Math.cos(a) * rx;
        const nz = cz + Math.sin(a) * rz;
        const tx = -Math.sin(a) * rx;
        const tz = Math.cos(a) * rz;
        trainRoot.position.set(nx, 0.25, nz);
        trainRoot.rotation.y = Math.atan2(tx, tz);
      });

      ctx.featureCenters['nib-407'] = { x: cx, y: 4, z: cz, radius: 18 };
    } else if (obj.id === 'nib-planet') {
      // Monumental central Planet Nibiru centerpiece sculpture
      const mon = new THREE.Group();
      mon.position.set(pos.x, 0, pos.z);

      const tex = makePlanetTexture(isBP ? '#E24CF8' : '#c1a5fc');
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: isBP ? '#00FF00' : '#ffa0d1',
        emissiveIntensity: 0.7,
        roughness: 0.3,
      });
      ctx.nightMaterials.push({ mat, baseIntensity: 1.35 });

      const orb = new THREE.Mesh(new THREE.SphereGeometry(5.5, 24, 18), mat);
      orb.position.y = 7.2;
      orb.castShadow = true;
      mon.add(orb);

      const ringMat = new THREE.MeshStandardMaterial({
        color: isBP ? '#00FF00' : '#bce7ff',
        emissive: isBP ? '#00FF00' : '#bce7ff',
        emissiveIntensity: 1.3,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      });
      ctx.nightMaterials.push({ mat: ringMat, baseIntensity: 1.8 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(7.2, 10.6, 36), ringMat);
      ring.position.y = 7.2;
      ring.rotation.x = Math.PI / 2 + 0.32;
      mon.add(ring);

      ctx.updaters.push((dt) => {
        orb.rotation.y += dt * 0.25;
        ring.rotation.z -= dt * 0.12;
      });

      registerPickable(mon, 'nib-planet', ctx.pickableMeshes);
      ctx.featureCenters['nib-planet'] = { x: pos.x, y: 9, z: pos.z, radius: 18 };
      ctx.group.add(mon);
    }
  }
}

/**
 * Build ALL 221 official buildings, ALL 369 3D props, ALL polylines, ALL specialObjects,
 * and edition-specific extra landmarks!
 *
 * @param {object} geojson
 * @param {object} catalog
 * @param {object} [themeConfig={}]
 */
export function buildStructures(geojson, catalog, themeConfig = {}) {
  const group = new THREE.Group();
  group.name = 'StructuresGroup';

  const pickableMeshes = [];
  const featureCenters = {};
  const animatedTextures = [];
  const nightMaterials = [];
  const beamGroups = [];
  const updaters = [];

  const isBP = themeConfig.edition === 'beach-please';
  const pal = themeConfig.palette || {};
  const ctx = {
    group,
    pickableMeshes,
    featureCenters,
    animatedTextures,
    nightMaterials,
    beamGroups,
    updaters,
  };

  // Index building features for coordinated pairs (Zipline towers, Beer Garden + Stage)
  const byId = {};
  const buildings = [];
  for (const f of geojson.features || []) {
    if (f.properties?.kind === 'building') {
      byId[f.properties.id] = f;
      buildings.push(f);
    }
  }

  // Paired custom landmarks
  const bZip1 = byId['nib-003'] ? polygonBoundsXZ(extractRings(byId['nib-003'].geometry)[0]?.[0]) : null;
  const bZip2 = byId['nib-005'] ? polygonBoundsXZ(extractRings(byId['nib-005'].geometry)[0]?.[0]) : null;
  buildZiplineTowers(bZip1, bZip2, ctx);
  buildBeerGardenAndStage(byId['nib-162'], byId['nib-195'], isBP, ctx);

  const handledPaired = new Set(['nib-003', 'nib-005', 'nib-162', 'nib-195']);

  for (const f of buildings) {
    const fid = f.properties.id;
    if (SKIP_SOLID_BUILDING_IDS.has(fid) || handledPaired.has(fid)) continue;

    const rings = extractRings(f.geometry);
    if (!rings.length) continue;
    const ring = rings[0][0];
    const bounds = polygonBoundsXZ(ring);

    if (fid === 'nib-189') {
      buildMainStage(bounds, isBP, ctx);
    } else if (fid === 'nib-155') {
      buildArenaPerimeter(ring, bounds, isBP, ctx);
    } else if (fid === 'nib-009' || fid === 'nib-010') {
      buildVIPDeck(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-350') {
      buildCenterStage(bounds, isBP, ctx);
    } else if (fid === 'nib-006') {
      buildFerrisWheel(bounds, isBP, ctx);
    } else if (fid === 'nib-318' || fid === 'nib-319' || fid === 'nib-320' || fid === 'nib-157') {
      buildAmusementRide(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-002' || fid === 'nib-004' || fid === 'nib-405') {
      buildSignaturePavilion(fid, ring, bounds, isBP, ctx);
    } else if (fid === 'nib-145' || fid === 'nib-146' || fid === 'nib-147' || fid === 'nib-140') {
      buildSportCourt(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-156' || fid === 'nib-008') {
      buildEntryGate(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-053' || fid === 'nib-095' || fid === 'nib-117' || fid === 'nib-129') {
      buildUtilityBuilding(fid, ring, bounds, ctx);
    } else {
      buildGenericStand(f, ring, bounds, catalog, isBP, pal, ctx);
    }
  }

  // Edition-specific extra landmarks (Tram Stage, Rapstalgia Stage, Backstage Artist Village, etc.)
  buildExtraLandmarks(themeConfig.extraLandmarks, isBP, ctx);

  // All 369 official 3D props (trees, planets museum spheres, geodesic domes)
  buildProps3D(geojson, isBP, ctx);

  // Overhead festive polylines & special objects
  buildPolylines(geojson, isBP, ctx);
  buildSpecialObjects(geojson, isBP, ctx);

  let ledAccum = 0;
  function update(dt, elapsed) {
    // Redraw animated canvas LEDs at ~12 fps for crisp visuals & silky 60fps overall performance
    ledAccum += dt;
    if (ledAccum >= 0.08) {
      ledAccum = 0;
      for (const led of animatedTextures) {
        led.redraw(elapsed);
      }
    }
    for (const fn of updaters) {
      fn(dt, elapsed);
    }
  }

  return {
    group,
    pickableMeshes,
    featureCenters,
    animatedTextures,
    nightMaterials,
    beamGroups,
    update,
  };
}

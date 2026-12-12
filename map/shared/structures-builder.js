import * as THREE from 'three';
import {
  lonLatToXZ,
  omnisToThree,
  extractRings,
  createPolygonGeometry,
  polygonBoundsXZ,
} from './geo.js';
import {
  buildNibiruFaithfulExtras,
  buildFaithfulGate,
  buildFaithfulRollerRink,
  buildFaithfulAltosPergola,
  buildFaithfulSportsCourtFences,
  buildFaithfulTirolianaRocket,
  getFaithfulBuildingMeta,
} from './nibiru-faithful.js';
import { buildBeachPlease2026Infrastructure } from './bp-2026-builder.js';

const SKIP_SOLID_BUILDING_IDS = new Set(['nib-351', 'nib-401', 'nib-402', 'nib-403']);

// Buildings belonging to NIBIRU's NW Ursus Beer Garden complex that are absent on Beach, Please! 2026 grounds
const BP_HIDDEN_IDS = new Set([
  'nib-162', 'nib-195', 'nib-163', 'nib-164', 'nib-165', 'nib-166', 'nib-167', 'nib-168',
  'nib-169', 'nib-170', 'nib-171', 'nib-172', 'nib-173', 'nib-174', 'nib-175', 'nib-176',
  'nib-177', 'nib-178', 'nib-306', 'nib-321', 'nib-322', 'nib-323', 'nib-324', 'nib-325',
]);

function applyOfficialRotation(bounds, fid, orientations) {
  const rotDeg = orientations?.rotDeg?.[fid];
  if (typeof rotDeg !== 'number' || Number.isNaN(rotDeg)) return bounds;
  const delta = (rotDeg * Math.PI) / 180;
  return {
    ...bounds,
    rotationY: bounds.rotationY + delta,
    angle: bounds.angle - delta,
  };
}

/**
 * Orient local +Z toward (targetX, targetZ) while staying aligned to the polygon's OBB axes.
 */
function stageFacingRotationY(bounds, targetX, targetZ) {
  let rotY = bounds.rotationY;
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

function makeSignTexture(text, subtext, bg, fg, accent) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 116);

  ctx.fillStyle = fg;
  ctx.font = '800 50px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, subtext ? 48 : 64);

  if (subtext) {
    ctx.fillStyle = accent;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtext, 256, 94);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let _claddingBumpTex = null;
function getCladdingBumpTexture() {
  if (_claddingBumpTex) return _claddingBumpTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4d8df';
  ctx.fillRect(0, 0, 256, 256);

  // Fine vertical corrugated container ribs
  const cols = 16;
  const colW = 256 / cols;
  for (let i = 0; i < cols; i++) {
    const x = i * colW;
    ctx.fillStyle = '#eef1f6';
    ctx.fillRect(x + 2, 0, colW * 0.48, 256);
    ctx.fillStyle = '#9aa2b1';
    ctx.fillRect(x + colW * 0.62, 0, colW * 0.28, 256);
  }
  // Horizontal modular architectural joint reveals
  ctx.fillStyle = '#7b8291';
  ctx.fillRect(0, 0, 256, 4);
  ctx.fillRect(0, 126, 256, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.5, 0.35);
  _claddingBumpTex = tex;
  return tex;
}

function liftArchitectureAlbedo(hex) {
  if (typeof hex !== 'string' || !hex.startsWith('#') || (hex.length !== 7 && hex.length !== 4)) {
    return hex;
  }
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const r = parseInt(full.slice(1, 3), 16);
  const g = parseInt(full.slice(3, 5), 16);
  const b = parseInt(full.slice(5, 7), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (lum >= 58) return hex;
  // Blend crushed obsidian/charcoal albedos gently toward cool architectural slate (#525b6e)
  const mix = 0.34;
  const nr = Math.round(r * (1 - mix) + 0x52 * mix);
  const ng = Math.round(g * (1 - mix) + 0x5b * mix);
  const nb = Math.round(b * (1 - mix) + 0x6e * mix);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

function makeAnimatedLED(title, subtitle, mode, width = 512, height = 192) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  function redraw(elapsed) {
    ctx.fillStyle = mode === 'bp' ? '#07080a' : '#0b0a18';
    ctx.fillRect(0, 0, width, height);

    if (mode === 'bp-bars') {
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#07090e');
      grad.addColorStop(0.55, '#120c22');
      grad.addColorStop(1, '#06140c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      const cols = 10;
      const cw = width / cols;
      for (let i = 0; i < cols; i++) {
        const lvl = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(elapsed * 3.1 + i * 0.7));
        const bh = Math.round(lvl * height * 0.82);
        ctx.fillStyle =
          i % 3 === 0 ? 'rgba(0, 255, 0, 0.52)' : i % 3 === 1 ? 'rgba(226, 76, 248, 0.48)' : 'rgba(92, 165, 255, 0.42)';
        ctx.fillRect(i * cw + 3, height - bh, cw - 6, bh);
      }
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      for (let y = 16; y < height; y += 22) {
        ctx.fillRect(0, y, width, 2);
      }
    } else if (mode === 'bp-main' || mode === 'bp-essence') {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      if (mode === 'bp-essence') {
        grad.addColorStop(0, '#100a24');
        grad.addColorStop(0.5, '#2b1046');
        grad.addColorStop(1, '#08182e');
      } else {
        grad.addColorStop(0, '#07120c');
        grad.addColorStop(0.5, '#121826');
        grad.addColorStop(1, '#1a0b24');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural wave bars
      const bars = 24;
      const bw = width / bars;
      for (let i = 0; i < bars; i++) {
        const wave = 0.25 + 0.35 * Math.abs(Math.sin(elapsed * 2.6 + i * 0.45));
        const bh = Math.max(8, wave * height * 0.65);
        ctx.fillStyle =
          mode === 'bp-essence'
            ? i % 2 === 0
              ? 'rgba(226, 76, 248, 0.38)'
              : 'rgba(130, 180, 255, 0.32)'
            : i % 3 === 0
            ? 'rgba(0, 255, 0, 0.28)'
            : 'rgba(226, 76, 248, 0.28)';
        ctx.fillRect(i * bw + 3, height - bh, bw - 6, bh);
      }

      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(height * 0.25)}px Impact, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, width / 2, height * 0.44);

      if (subtitle) {
        ctx.fillStyle = mode === 'bp-essence' ? '#e2a8ff' : '#96ff96';
        ctx.font = `700 ${Math.round(height * 0.12)}px system-ui, sans-serif`;
        ctx.fillText(subtitle, width / 2, height * 0.72);
      }
    } else {
      // NIBIRU warm cosmic gradient (matching real arena ring & center stage)
      const grad = ctx.createRadialGradient(
        width * (0.5 + 0.08 * Math.sin(elapsed * 0.6)),
        height * 0.5,
        8,
        width * 0.5,
        height * 0.5,
        width * 0.6
      );
      grad.addColorStop(0, '#ffd4e6');
      grad.addColorStop(0.28, '#9d4edd');
      grad.addColorStop(0.65, '#1d1145');
      grad.addColorStop(1, '#080b1c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(255, 224, 178, 0.38)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(width / 2, height / 2, width * 0.32, height * 0.26, elapsed * 0.15, 0, Math.PI * 2);
      ctx.stroke();

      const isSquare = width === height;
      const titlePx = Math.round(height * (isSquare ? 0.145 : 0.22));
      const subPx = Math.round(height * (isSquare ? 0.068 : 0.11));

      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${titlePx}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, width / 2, height * 0.44, width * 0.78);

      if (subtitle) {
        ctx.fillStyle = '#f8cfe4';
        ctx.font = `600 ${subPx}px system-ui, sans-serif`;
        ctx.fillText(subtitle, width / 2, height * (isSquare ? 0.61 : 0.72), width * 0.72);
      }
    }

    tex.needsUpdate = true;
  }

  redraw(0);
  return { tex, redraw };
}

function makePalmGoldFasciaTex() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, '#8a6a30');
  g.addColorStop(0.5, '#e8c878');
  g.addColorStop(1, '#7a5a28');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#d8b860';
  ctx.fillRect(0, 26, 256, 4);
  ctx.fillRect(0, 40, 256, 2);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 ? '#2e5a30' : '#4a8a3c';
    ctx.beginPath();
    ctx.ellipse(((37 * i + 11) % 246) + 5, ((23 * i) % 44) + 10, 11, 5, (i % 5) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCourtTexture(kind, isBP) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'basketball') {
    ctx.fillStyle = '#1d4d8f';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#2560ad';
    ctx.fillRect(20, 18, 472, 220);
    ctx.strokeStyle = '#f5c451';
    ctx.lineWidth = 5;
    ctx.strokeRect(20, 18, 472, 220);
    ctx.beginPath();
    ctx.moveTo(256, 18);
    ctx.lineTo(256, 238);
    ctx.stroke();
    ctx.fillStyle = '#d98a26';
    ctx.beginPath();
    ctx.arc(256, 128, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(20, 82, 86, 92);
    ctx.fillRect(406, 82, 86, 92);
    ctx.strokeRect(20, 82, 86, 92);
    ctx.strokeRect(406, 82, 86, 92);
  } else if (kind === 'padel') {
    ctx.fillStyle = '#0f6a84';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#157d9e';
    ctx.fillRect(16, 16, 480, 224);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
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
    ctx.fillStyle = isBP ? '#1c2026' : '#232836';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = isBP ? '#d1d5db' : '#f1d4e6';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(24, 24, 464, 208, 96);
    ctx.stroke();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(82, 68, 348, 120, 58);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 28px system-ui, sans-serif';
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

  for (let i = 0; i < 8; i++) {
    const y = (i / 8) * 128;
    const h = 7 + (i % 3) * 5;
    const bright = i % 2 === 0 ? 1.18 : 0.78;
    const col = base.clone().multiplyScalar(bright);
    ctx.fillStyle = `rgba(${Math.min(255, Math.round(col.r * 255))},${Math.min(255, Math.round(col.g * 255))},${Math.min(255, Math.round(col.b * 255))},0.55)`;
    ctx.fillRect(0, y, 256, h);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBeamAlphaTex() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0.0, '#000000');
  g.addColorStop(0.28, '#2b2b2b');
  g.addColorStop(0.74, '#9a9a9a');
  g.addColorStop(0.95, '#ffffff');
  g.addColorStop(1.0, '#000000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

let sharedBeamAlphaTex = null;

function createBeamCones(count, spanWidth, height, colors) {
  const beamGroup = new THREE.Group();
  const beams = [];
  if (!sharedBeamAlphaTex) sharedBeamAlphaTex = makeBeamAlphaTex();
  const coneGeo = new THREE.CylinderGeometry(2.8, 0.42, 78, 16, 1, true);
  coneGeo.translate(0, -39, 0);

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) - 0.5 : 0;
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      alphaMap: sharedBeamAlphaTex,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pivot = new THREE.Group();
    pivot.position.set(t * spanWidth, height, 0);
    const cone = new THREE.Mesh(coneGeo, mat);
    cone.rotation.x = Math.PI - 0.34;
    pivot.add(cone);
    beamGroup.add(pivot);
    beams.push({ pivot, phase: i * 1.15, dir: i % 2 === 0 ? 1 : -1 });
  }

  return { beamGroup, beams };
}

/**
 * 1. NIBIRU ARENA STAGE (nib-189) — Faithful 2026 architecture (nibiru-arena-real-2026.webp + map-bundle.js):
 * Monumental concentric ivory & champagne-gold circular portal ring + circular LED disc +
 * 3-tier stepped flanking LED wings + twin lattice speaker towers + gold/palm stage apron.
 */
function buildNibiruArenaStage(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  // Face NNW toward Nibiru Arena courtyard (-85.5, 125.5)
  g.rotation.y = stageFacingRotationY(bounds, -85.5, 125.5);

  const halfL = Math.max(26, bounds.length * 0.5);
  const halfS = Math.max(12, bounds.width * 0.5);
  const rearZ = -(halfS - 6.2); // backdrop plane inside stage bounds

  const deckMat = new THREE.MeshStandardMaterial({ color: '#14151a', roughness: 0.65, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#17181f', roughness: 0.5, metalness: 0.6 });
  const trussMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.35, metalness: 0.78 });
  const fasciaTex = makePalmGoldFasciaTex();
  const fasciaMat = new THREE.MeshStandardMaterial({ map: fasciaTex, roughness: 0.45, metalness: 0.25 });

  // Main raised stage deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(halfL * 2 - 2, 2.2, halfS * 2 - 4), deckMat);
  deck.position.set(0, 1.1, 0.5);
  deck.castShadow = true;
  deck.receiveShadow = true;
  g.add(deck);

  // Palm & gold decorative stage apron fascia
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(halfL * 2 - 1.6, 3.4, 0.35), fasciaMat);
  fascia.position.set(0, 1.7, halfS - 2.6);
  g.add(fascia);

  // 9 subwoofer cabinets + 13 crowd barricade segments along front lip
  const subMat = new THREE.MeshStandardMaterial({ color: '#121318', roughness: 0.7 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6, roughness: 0.35 });
  for (let i = 0; i < 9; i++) {
    const x = -halfL + 4.5 + (i * (halfL * 2 - 9)) / 8;
    const sub = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.15, 1.1), subMat);
    sub.position.set(x, 0.58, halfS - 1.7);
    g.add(sub);
  }
  for (let i = 0; i < 13; i++) {
    const x = -halfL + 3.5 + (i * (halfL * 2 - 7)) / 12;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.15, 0.14), railMat);
    bar.position.set(x, 0.6, halfS - 0.35);
    g.add(bar);
  }

  // Iconic monumental concentric circular portal ring centered at (0, 11.6, rearZ)
  const ringY = 11.6;
  const centerLED = makeAnimatedLED(
    isBP ? 'NIBIRU ARENA' : 'NIBIRU',
    isBP ? 'ELECTRONIC · AFTERHOURS' : 'ARENA · COSTINEȘTI',
    'nibiru',
    512,
    512
  );
  ctx.animatedTextures.push(centerLED);
  const discMat = new THREE.MeshStandardMaterial({
    map: centerLED.tex,
    emissive: '#ffffff',
    emissiveMap: centerLED.tex,
    emissiveIntensity: 0.95,
    roughness: 0.25,
  });
  ctx.nightMaterials.push({ mat: discMat, baseIntensity: 1.35 });

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(7.85, 7.85, 0.5, 40), darkMat);
  drum.rotation.x = Math.PI / 2;
  drum.position.set(0, ringY, rearZ);
  g.add(drum);

  const discFront = new THREE.Mesh(new THREE.CircleGeometry(7.78, 48), discMat);
  discFront.position.set(0, ringY, rearZ + 0.27);
  g.add(discFront);

  const discBack = new THREE.Mesh(new THREE.CircleGeometry(7.78, 48), discMat);
  discBack.rotation.y = Math.PI;
  discBack.position.set(0, ringY, rearZ - 0.27);
  g.add(discBack);

  // 4 concentric sculpted champagne-gold & warm-ivory portal rings
  const ringSpecs = [
    [8.26, 0.5, '#d6d0c2', 0.45, 0.25],
    [8.84, 0.42, '#b08a3e', 0.35, 0.72],
    [9.5, 0.55, '#d8d2c4', 0.45, 0.22],
    [10.18, 0.38, '#8a5a28', 0.4, 0.65],
  ];
  for (const [rad, tube, col, rough, metal] of ringSpecs) {
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(rad, tube, 12, 48),
      new THREE.MeshStandardMaterial({ color: col, roughness: rough, metalness: metal })
    );
    torus.position.set(0, ringY, rearZ);
    torus.castShadow = true;
    g.add(torus);
  }

  // 8 radial architectural keystone blocks around the ring
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#e4e0d6', roughness: 0.45 });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const key = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.8, 0.55), stoneMat);
    key.position.set(9.6 * Math.cos(a) * 1.05, ringY + 9.6 * Math.sin(a) * 1.05, rearZ);
    key.rotation.z = a - Math.PI / 2;
    g.add(key);
  }

  // 15 moving-head fixture pods crowning the upper arc
  const headBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe8b8',
    emissive: '#ffd280',
    emissiveIntensity: 0.85,
  });
  ctx.nightMaterials.push({ mat: headBulbMat, baseIntensity: 1.5 });
  for (let i = 0; i < 15; i++) {
    const a = Math.PI * (0.08 + (0.84 * i) / 14);
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.36), headBulbMat);
    pod.position.set(9.6 * Math.cos(a) * 1.13, ringY + 9.6 * Math.sin(a) * 1.13, rearZ + 0.15);
    g.add(pod);
  }

  // DJ Booth riser + silver curved arch in front of portal
  const djBooth = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.0, 2.0), darkMat);
  djBooth.position.set(0, 2.8, rearZ + 2.2);
  g.add(djBooth);
  const djArch = new THREE.Mesh(
    new THREE.TorusGeometry(3.4, 0.14, 8, 20, Math.PI),
    new THREE.MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.7, roughness: 0.3 })
  );
  djArch.position.set(0, 3.3, rearZ + 2.5);
  g.add(djArch);

  // 3-Tier stepped horizontal LED wings flanking the portal (per nibiru-arena-real-2026.webp & map-bundle.js)
  const wingLED = makeAnimatedLED(
    isBP ? 'NIBIRU ARENA' : 'NIBIRU',
    isBP ? 'LIVE DJ SETS' : 'MAIN ARENA',
    'nibiru',
    512,
    128
  );
  ctx.animatedTextures.push(wingLED);
  const wingLedMat = new THREE.MeshStandardMaterial({
    map: wingLED.tex,
    emissive: '#ffffff',
    emissiveMap: wingLED.tex,
    emissiveIntensity: 0.85,
    roughness: 0.3,
  });
  ctx.nightMaterials.push({ mat: wingLedMat, baseIntensity: 1.25 });

  const buildSteppedWing = (side, w1, w2, w3) => {
    const startX = 14.02 * side;
    const tiers = [
      [w1, 3.6, 4.0, 6.1, 0.8],
      [w2, 3.2, 8.2, 10.2, 0.75],
      [w3, 3.0, 12.1, null, 0],
    ];
    for (const [w, h, yCenter, divY, divH] of tiers) {
      if (w < 3) continue;
      const cxWing = startX + (side * w) / 2;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(w, h, 3.8), wingLedMat);
      panel.position.set(cxWing, yCenter, rearZ);
      panel.castShadow = true;
      g.add(panel);
      if (divY) {
        const div = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, divH, 3.9), fasciaMat);
        div.position.set(cxWing, divY, rearZ);
        g.add(div);
      }
    }
  };
  buildSteppedWing(1, Math.min(16.5, halfL - 14.5), Math.min(13.5, halfL - 17.5), Math.min(9.0, halfL - 21.5));
  buildSteppedWing(-1, Math.min(14.0, halfL - 14.5), Math.min(11.5, halfL - 17.5), Math.min(8.0, halfL - 21.5));

  // Twin flanking open-lattice lighting towers + curved line-array hangs
  for (const side of [-1, 1]) {
    const tx = 12.42 * side;
    for (const [lx, lz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 15.6, 0.16), trussMat);
      leg.position.set(tx + lx, 7.8, rearZ + lz);
      g.add(leg);
    }
    for (const fy of [4, 8, 12, 15.4]) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 1.9), darkMat);
      brace.position.set(tx, fy, rearZ);
      g.add(brace);
    }
    for (let k = 0; k < 8; k++) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.85), subMat);
      box.position.set(tx + side * (0.2 + Math.pow(k / 8, 2) * 0.9), 13.2 - k * 0.68, rearZ + 1.5);
      box.rotation.x = -k * 0.045;
      g.add(box);
    }
  }

  // Subtle stage beams (active only at Sunset & Night)
  const { beamGroup, beams } = createBeamCones(
    4,
    28,
    16,
    isBP ? ['#ffffff', '#00FF00', '#E24CF8', '#ffffff'] : ['#ffe2f0', '#bce7ff', '#ffd699', '#c1a5fc']
  );
  beamGroup.position.z = rearZ + 1.2;
  g.add(beamGroup);
  ctx.beamGroups.push(beamGroup);
  ctx.updaters.push((dt, elapsed) => {
    for (const b of beams) {
      b.pivot.rotation.z = Math.sin(elapsed * 0.85 + b.phase) * 0.34 * b.dir;
    }
  });

  registerPickable(g, 'nib-189', ctx.pickableMeshes);
  ctx.featureCenters['nib-189'] = { x: bounds.obbCenterX, y: 15, z: bounds.obbCenterZ, radius: 36 };
  ctx.group.add(g);
}

/**
 * 2. NIBIRU ARENA FLANKING VIP DECKS (nib-009 Ultra VIP, nib-010 VIP)
 */
function buildArenaVIPDeck(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = stageFacingRotationY(bounds, -75, 160);

  const w = Math.max(16, bounds.length * 0.92);
  const d = Math.max(12, bounds.width * 0.9);
  const deckMat = new THREE.MeshStandardMaterial({ color: isBP ? '#151820' : '#211c2e', roughness: 0.52, metalness: 0.35 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#c89b44', roughness: 0.32, metalness: 0.65 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#dbeafe',
    transparent: true,
    opacity: 0.28,
    roughness: 0.15,
    metalness: 0.2,
  });

  for (let tier = 0; tier < 3; tier++) {
    const th = 2.4 + tier * 2.2;
    const td = d * (1 - tier * 0.24);
    const zOff = -tier * (d * 0.12);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, td), deckMat);
    slab.position.set(0, th - 1.1, zOff);
    slab.castShadow = true;
    slab.receiveShadow = true;
    g.add(slab);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.24, 0.28), goldMat);
    trim.position.set(0, th, zOff + td * 0.5);
    g.add(trim);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, 0.12), glassMat);
    glass.position.set(0, th + 0.5, zOff + td * 0.5);
    g.add(glass);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 9, z: bounds.obbCenterZ, radius: 22 };
  ctx.group.add(g);
}

/**
 * 3. CENTER STAGE (NIBIRU) vs THE ESSENCE STAGE (BEACH, PLEASE! fallback) on nib-350
 * (Note: nib-155 has ZERO solid perimeter wall on both editions — NIBIRU uses
 * sn_arenaWestGlassRail in nibiru-faithful.js and BP uses open-front plaza in bp-2026-builder.js.)
 */
function buildCenterOrEssenceStage(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  // Face WNW toward central resort promenade (60, -35)
  g.rotation.y = stageFacingRotationY(bounds, 60, -35);

  const deckMat = new THREE.MeshStandardMaterial({ color: '#1a1b20', roughness: 0.65, metalness: 0.35 });
  const silverMat = new THREE.MeshStandardMaterial({ color: '#cfd3db', roughness: 0.32, metalness: 0.7 });
  const darkTruss = new THREE.MeshStandardMaterial({ color: '#3b414d', roughness: 0.4, metalness: 0.8 });

  if (isBP) {
    // BEACH, PLEASE! 2026 — THE ESSENCE STAGE (verified from bp-essence.jpg)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(34, 2.2, 14), deckMat);
    deck.position.set(0, 1.1, 0);
    deck.castShadow = true;
    g.add(deck);

    const led = makeAnimatedLED('ESSENCE', 'STAGE · BEACH, PLEASE! 2026', 'bp-essence', 512, 256);
    ctx.animatedTextures.push(led);
    const ledMat = new THREE.MeshStandardMaterial({
      map: led.tex,
      emissive: '#ffffff',
      emissiveMap: led.tex,
      emissiveIntensity: 0.95,
    });
    ctx.nightMaterials.push({ mat: ledMat, baseIntensity: 1.45 });

    // Stacked modular offset glowing LED cube blocks (characteristic Essence Stage aesthetic)
    const cubes = [
      [-6.5, 4.8, -2.2, 6.2, 4.4, 3.6],
      [0, 5.2, -2.8, 6.8, 5.0, 4.0],
      [6.5, 4.8, -2.2, 6.2, 4.4, 3.6],
      [-4.2, 9.8, -2.0, 5.8, 4.6, 3.8],
      [3.8, 10.2, -2.4, 6.4, 5.2, 4.0],
      [-0.5, 14.5, -2.2, 7.0, 4.2, 3.6],
    ];
    for (const [cx, cy, cz, cw, ch, cd] of cubes) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, cd), deckMat);
      box.position.set(cx, cy, cz);
      box.castShadow = true;
      g.add(box);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.92, ch * 0.86), ledMat);
      face.position.set(cx, cy, cz + cd * 0.5 + 0.08);
      g.add(face);
    }

    // Twin tall open-lattice steel lighting towers (21m) flanking the cubes
    for (const side of [-1, 1]) {
      const tx = side * 14.5;
      for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 21, 0.2), darkTruss);
        leg.position.set(tx + lx, 10.5, lz);
        g.add(leg);
      }
      for (const fy of [5, 10, 15, 20.5]) {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.22, 2.5), darkTruss);
        ring.position.set(tx, fy, 0);
        g.add(ring);
      }
      const spk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.5, 1.1), deckMat);
      spk.position.set(tx - side * 1.4, 15.5, 1.2);
      g.add(spk);
    }

    const { beamGroup, beams } = createBeamCones(4, 24, 19.5, ['#ffffff', '#e24cf8', '#a5d8ff', '#ffffff']);
    g.add(beamGroup);
    ctx.beamGroups.push(beamGroup);
    ctx.updaters.push((dt, elapsed) => {
      for (const b of beams) {
        b.pivot.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.4 * b.dir;
      }
    });
  } else {
    // NIBIRU 2026 — NIBIRU CENTER STAGE (exact geometry from map-bundle.js nib-350)
    const rearZ = -4.5;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(30, 1.6, 12), deckMat);
    deck.position.set(0, 0.8, 0);
    deck.castShadow = true;
    g.add(deck);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(36, 12, 1.2), new THREE.MeshStandardMaterial({ color: '#241c38', roughness: 0.5 }));
    wall.position.set(0, 6, rearZ);
    wall.castShadow = true;
    g.add(wall);

    const led = makeAnimatedLED('CENTER STAGE', 'NIBIRU PROMENADE', 'nibiru', 512, 192);
    ctx.animatedTextures.push(led);
    const screenMat = new THREE.MeshStandardMaterial({
      map: led.tex,
      emissive: '#ffffff',
      emissiveMap: led.tex,
      emissiveIntensity: 0.9,
    });
    ctx.nightMaterials.push({ mat: screenMat, baseIntensity: 1.3 });

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), screenMat);
    screen.position.set(0, 6.2, rearZ + 0.72);
    g.add(screen);

    // Twin 20m sculptural silver towers + purple/pink vertical LED accents
    const magAccent = new THREE.MeshStandardMaterial({
      color: '#d24ae0',
      emissive: '#c440d4',
      emissiveIntensity: 0.75,
    });
    ctx.nightMaterials.push({ mat: magAccent, baseIntensity: 1.2 });

    for (const side of [-1, 1]) {
      const tx = 13.5 * side;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(4.6, 20, 6.0), silverMat);
      tower.position.set(tx, 10, 1.2);
      tower.castShadow = true;
      g.add(tower);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.2, 6.2), new THREE.MeshStandardMaterial({ color: '#aab0ba', roughness: 0.35 }));
      cap.position.set(tx, 20.6, 1.2);
      g.add(cap);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.75, 15.5, 0.3), magAccent);
      strip.position.set(tx - 1, 8.5, 4.3);
      const strip2 = strip.clone();
      strip2.position.x = tx + 1;
      g.add(strip, strip2);
    }

    // 9-segment curved silver crown arch spanning the top (y = 7.5 .. 18.3)
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) * Math.PI) / 9;
      const segW = 21.6 * Math.sin(Math.PI / 18) + 0.3;
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(segW, 2.2, 2.6),
        i % 2 ? silverMat : new THREE.MeshStandardMaterial({ color: '#e8e9ec', roughness: 0.3 })
      );
      seg.position.set(10.8 * Math.cos(a), 7.5 + 10.8 * Math.sin(a), rearZ + 4.0);
      seg.rotation.z = a - Math.PI / 2;
      g.add(seg);
    }

    // Outer flanking PA wing towers
    for (const side of [-1, 1]) {
      const wx = 18.6 * side;
      const wing = new THREE.Mesh(new THREE.BoxGeometry(6.4, 12.5, 5.4), new THREE.MeshStandardMaterial({ color: '#aab0ba', roughness: 0.4 }));
      wing.position.set(wx, 6.25, -0.8);
      wing.castShadow = true;
      g.add(wing);
    }

    const { beamGroup, beams } = createBeamCones(4, 24, 16.5, ['#bce7ff', '#c1a5fc', '#ffa0d1', '#bce7ff']);
    g.add(beamGroup);
    ctx.beamGroups.push(beamGroup);
    ctx.updaters.push((dt, elapsed) => {
      for (const b of beams) {
        b.pivot.rotation.z = Math.sin(elapsed * 0.9 + b.phase) * 0.35 * b.dir;
      }
    });
  }

  registerPickable(g, 'nib-350', ctx.pickableMeshes);
  ctx.featureCenters['nib-350'] = { x: bounds.obbCenterX, y: 14, z: bounds.obbCenterZ, radius: 32 };
  ctx.group.add(g);
}

/**
 * 4. BERARIA NIBIRU by URSUS — Scena 01 Live Bandstand (nib-195) — NIBIRU Edition only!
 * (Note: nib-162 has ZERO solid perimeter fence wall; its flat slab, 131 instanced wooden
 * picnic tables, planters & 6.4m light poles are built inside buildNibiruFaithfulExtras.)
 */
function buildBeerGardenStage(f195, ctx) {
  if (!f195) return;
  const rings = extractRings(f195.geometry);
  if (rings.length) {
    const b = polygonBoundsXZ(rings[0][0]);
    const g = new THREE.Group();
    g.position.set(b.obbCenterX, 0, b.obbCenterZ);
    g.rotation.y = stageFacingRotationY(b, -182, -148);

    const w = Math.max(13, b.length);
    const d = Math.max(8, b.width);
    const trussMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 0.75, roughness: 0.35 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), new THREE.MeshStandardMaterial({ color: '#1c1d22', roughness: 0.7 }));
    deck.position.y = 0.7;
    g.add(deck);

    // Pitched tent roof (per beer-garden-real-2026.webp)
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(w * 0.62, 2.8, 4),
      new THREE.MeshStandardMaterial({ color: '#e2e5ea', roughness: 0.55 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 8.4;
    g.add(roof);

    const led = makeAnimatedLED('BERĂRIA NIBIRU', 'LIVE STAGE · URSUS', 'nibiru', 256, 128);
    ctx.animatedTextures.push(led);
    const ledMat = new THREE.MeshStandardMaterial({
      map: led.tex,
      emissive: '#ffffff',
      emissiveMap: led.tex,
      emissiveIntensity: 0.85,
    });
    ctx.nightMaterials.push({ mat: ledMat, baseIntensity: 1.25 });
    const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.68, 4.6), ledMat);
    backdrop.position.set(0, 4.4, -d * 0.35);
    g.add(backdrop);

    for (const side of [-1, 1]) {
      const totem = new THREE.Mesh(new THREE.BoxGeometry(1.1, 6.2, 0.8), ledMat);
      totem.position.set(side * (w * 0.44), 4.1, d * 0.3);
      g.add(totem);

      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.6, 0.45), trussMat);
      tower.position.set(side * (w * 0.48), 3.8, -d * 0.35);
      g.add(tower);
    }

    registerPickable(g, 'nib-195', ctx.pickableMeshes);
    ctx.featureCenters['nib-195'] = { x: b.obbCenterX, y: 7, z: b.obbCenterZ, radius: 14 };
    ctx.group.add(g);
  }
}

/**
 * 8. ROATA PANORAMICĂ (nib-006) — Sleek white 40m Ferris Wheel (per bp-roata-noapte.jpg & map-bundle.js)
 */
function buildFerrisWheel(bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const hubY = 21.5;
  const radius = 17.5;
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#eef1f6', roughness: 0.32, metalness: 0.45 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6e0', roughness: 0.3, metalness: 0.72 });
  const rimCol = isBP ? '#d4ffe0' : '#ffdce8';
  const rimGlow = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: rimCol,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  ctx.nightMaterials.push({ mat: rimGlow, baseIntensity: 1.35 });

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(22, 1.3, 14),
    new THREE.MeshStandardMaterial({ color: '#272c35', roughness: 0.82 })
  );
  base.position.y = 0.65;
  g.add(base);

  for (const sz of [-3.6, 3.6]) {
    for (const sx of [-1, 1]) {
      const legLen = Math.hypot(9.5, hubY);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, legLen, 8), whiteMat);
      leg.position.set(sx * 4.8, hubY * 0.5, sz);
      leg.rotation.z = sx * Math.atan2(9.5, hubY);
      leg.castShadow = true;
      g.add(leg);
    }
  }

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 8.2, 16), steelMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = hubY;
  g.add(axle);

  const wheel = new THREE.Group();
  wheel.position.y = hubY;

  for (const rz of [-1.7, 1.7]) {
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.34, 10, 48), rimGlow);
    outerRim.position.z = rz;
    wheel.add(outerRim);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.62, 0.2, 8, 36), whiteMat);
    innerRim.position.z = rz;
    wheel.add(innerRim);
  }

  const gondolaCount = 18;
  const gondolaPivots = [];
  const cabinGeo = new THREE.BoxGeometry(2.0, 2.1, 2.4);
  const spokeGeo = new THREE.CylinderGeometry(0.1, 0.1, radius * 2, 6);
  const cabMatLight = new THREE.MeshStandardMaterial({ color: '#f3f5f8', roughness: 0.35, metalness: 0.15 });
  const cabMatTint = new THREE.MeshStandardMaterial({ color: '#dce2eb', roughness: 0.4, metalness: 0.2 });

  for (let i = 0; i < gondolaCount; i++) {
    const a = (i / gondolaCount) * Math.PI * 2;
    if (i < gondolaCount / 2) {
      for (const rz of [-1.65, 1.65]) {
        const spoke = new THREE.Mesh(spokeGeo, whiteMat);
        spoke.rotation.z = a;
        spoke.position.z = rz;
        wheel.add(spoke);
      }
    }

    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);

    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 6), steelMat);
    hanger.position.y = -0.65;
    pivot.add(hanger);

    const cabin = new THREE.Mesh(cabinGeo, i % 2 === 0 ? cabMatLight : cabMatTint);
    cabin.position.y = -2.1;
    cabin.castShadow = true;
    pivot.add(cabin);

    wheel.add(pivot);
    gondolaPivots.push(pivot);
  }

  g.add(wheel);

  ctx.updaters.push((dt, elapsed) => {
    const rot = elapsed * 0.18;
    wheel.rotation.z = rot;
    for (const p of gondolaPivots) {
      p.rotation.z = -rot;
    }
  });

  registerPickable(g, 'nib-006', ctx.pickableMeshes);
  ctx.featureCenters['nib-006'] = { x: bounds.obbCenterX, y: 24, z: bounds.obbCenterZ, radius: 26 };
  ctx.group.add(g);
}

/**
 * 9. Amusement Rides: Pendul (nib-318), Fly Tower (nib-319), Enterprise (nib-320), Track (nib-157)
 */
function buildAmusementRide(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6e0', metalness: 0.72, roughness: 0.34 });
  const redSteel = new THREE.MeshStandardMaterial({ color: '#b83232', metalness: 0.45, roughness: 0.4 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isBP ? '#d0ffd6' : '#ffd8ea',
    emissive: isBP ? '#4ade80' : '#f472b6',
    emissiveIntensity: 0.55,
  });
  ctx.nightMaterials.push({ mat: accentMat, baseIntensity: 1.2 });

  if (fid === 'nib-318') {
    const topY = 23;
    for (const sx of [-5.2, 5.2]) {
      for (const sz of [-4.2, 4.2]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.44, topY + 2, 8), steelMat);
        leg.position.set(sx * 0.5, topY * 0.5, sz * 0.5);
        leg.rotation.z = (sx > 0 ? 1 : -1) * 0.2;
        leg.rotation.x = (sz > 0 ? -1 : 1) * 0.16;
        g.add(leg);
      }
    }
    const pivot = new THREE.Group();
    pivot.position.y = topY;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 18, 8), redSteel);
    arm.position.y = -9;
    pivot.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.8, 0.7, 10, 20), accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -18.2;
    pivot.add(ring);
    g.add(pivot);

    ctx.updaters.push((dt, elapsed) => {
      pivot.rotation.x = Math.sin(elapsed * 1.25) * 1.05;
      ring.rotation.z = elapsed * 1.8;
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 15, z: bounds.obbCenterZ, radius: 16 };
  } else if (fid === 'nib-319') {
    const towerH = 36;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.7, towerH, 8), steelMat);
    mast.position.y = towerH * 0.5;
    mast.castShadow = true;
    g.add(mast);

    const beaconMat = new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#ef4444', emissiveIntensity: 1.1 });
    ctx.nightMaterials.push({ mat: beaconMat, baseIntensity: 1.8 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), beaconMat);
    beacon.position.y = towerH + 0.9;
    g.add(beacon);

    const carriage = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.85, 10, 20), accentMat);
    carriage.rotation.x = Math.PI / 2;
    carriage.position.y = 8;
    g.add(carriage);

    ctx.updaters.push((dt, elapsed) => {
      const cycle = (elapsed * 0.2) % 1;
      const yNorm = cycle < 0.65 ? cycle / 0.65 : cycle < 0.78 ? 1.0 : Math.max(0, 1 - Math.pow((cycle - 0.78) / 0.22, 2));
      carriage.position.y = 4 + yNorm * (towerH - 8);
      carriage.rotation.z = elapsed * 1.1;
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 20, z: bounds.obbCenterZ, radius: 16 };
  } else if (fid === 'nib-320') {
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.8, 6.2, 10), steelMat);
    ped.position.y = 3.1;
    g.add(ped);

    const tiltGroup = new THREE.Group();
    tiltGroup.position.y = 7.4;
    tiltGroup.rotation.x = 0.62;

    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(new THREE.TorusGeometry(8.0, 0.32, 8, 28), accentMat);
    rim.rotation.x = Math.PI / 2;
    wheel.add(rim);

    const podCols = ['#eab308', '#dc2626', '#2563eb', '#e5e7eb'];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 1.2, 2.1),
        new THREE.MeshStandardMaterial({ color: podCols[i % podCols.length], roughness: 0.4 })
      );
      pod.position.set(Math.cos(a) * 8.0, 0, Math.sin(a) * 8.0);
      pod.rotation.y = -a;
      wheel.add(pod);
    }
    tiltGroup.add(wheel);
    g.add(tiltGroup);

    ctx.updaters.push((dt, elapsed) => {
      wheel.rotation.y = elapsed * 1.8;
      tiltGroup.rotation.x = 0.42 + 0.35 * Math.sin(elapsed * 0.42);
    });
    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 10, z: bounds.obbCenterZ, radius: 16 };
  } else {
    // nib-157: VMax karting / amusement pavilion (per map-bundle.js)
    const w = Math.max(22, bounds.length * 0.92);
    const d = Math.max(15, bounds.width * 0.9);
    const track = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.6, d),
      new THREE.MeshStandardMaterial({ color: '#262932', roughness: 0.75 })
    );
    track.position.y = 0.4;
    g.add(track);

    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.9, 0.45, d * 0.9),
      new THREE.MeshStandardMaterial({ color: '#272a36', roughness: 0.55 })
    );
    canopy.position.y = 5.0;
    canopy.castShadow = true;
    g.add(canopy);

    const signTex = makeSignTexture('VMax', 'AMUSEMENT & KARTING', '#12121c', '#f2c31d', '#2fd8c8');
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.65, 1.8, 0.3),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.6 })
    );
    ctx.nightMaterials.push({ mat: sign.material, baseIntensity: 1.1 });
    sign.position.set(0, 6.2, d * 0.42);
    g.add(sign);

    ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 8, z: bounds.obbCenterZ, radius: 20 };
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.group.add(g);
}

/**
 * 10. LIDL Zipline Towers #1 (nib-003) & #2 (nib-005)
 */
function buildZiplineTowers(b1, b2, ctx) {
  const lidlBlue = new THREE.MeshStandardMaterial({ color: '#0050AA', roughness: 0.42, metalness: 0.25 });
  const lidlYellow = new THREE.MeshStandardMaterial({ color: '#f5dc00', roughness: 0.38 });
  const lidlRed = new THREE.MeshStandardMaterial({ color: '#d9161f', roughness: 0.4 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.78, roughness: 0.3 });

  function makeTower(fid, b, height) {
    const g = new THREE.Group();
    g.position.set(b.obbCenterX, 0, b.obbCenterZ);
    g.rotation.y = b.rotationY;

    const foot = Math.min(8, Math.max(5.5, b.width * 0.55));
    for (const sx of [-foot * 0.4, foot * 0.4]) {
      for (const sz of [-foot * 0.4, foot * 0.4]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, height, 6), steelMat);
        post.position.set(sx, height * 0.5, sz);
        post.castShadow = true;
        g.add(post);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(foot + 2, 1.0, foot + 2), lidlBlue);
    deck.position.y = height;
    deck.castShadow = true;
    g.add(deck);

    const band = new THREE.Mesh(new THREE.BoxGeometry(foot + 2.2, 0.4, foot + 2.2), lidlYellow);
    band.position.y = height + 0.65;
    g.add(band);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(foot + 1.4, 0.35, foot + 1.4), lidlRed);
    roof.position.y = height + 3.6;
    g.add(roof);

    registerPickable(g, fid, ctx.pickableMeshes);
    ctx.featureCenters[fid] = { x: b.obbCenterX, y: height, z: b.obbCenterZ, radius: 14 };
    ctx.group.add(g);
    return new THREE.Vector3(b.obbCenterX, height + 1.3, b.obbCenterZ);
  }

  const top1 = b1 ? makeTower('nib-003', b1, 18.5) : null;
  const top2 = b2 ? makeTower('nib-005', b2, 14.0) : null;

  if (top1 && top2) {
    const rocketSpan = buildFaithfulTirolianaRocket(top1, top2, ctx);
    if (rocketSpan) ctx.group.add(rocketSpan);
  }
}

/**
 * 11. HYPE PLAY (nib-002) — Faithful 2026 architecture (map-bundle.js + nibiru-hype-play-2026.webp):
 * White flat-shaded geodesic igloo dome (r=9.7m) with glazed lower ring, arched entrance vestibule,
 * "hyPe play" graphic banner, plus activity pavilion & climbing structure.
 */
function buildSignaturePavilion(fid, ring, bounds, isBP, ctx) {
  const g = new THREE.Group();

  if (fid === 'nib-002') {
    // Architectural base platform (sleek obsidian-navy terrace deck vs clean charcoal NIBIRU base)
    const baseMesh = new THREE.Mesh(
      createPolygonGeometry(ring, 3.62),
      new THREE.MeshStandardMaterial({
        color: isBP ? '#1e2434' : '#323744',
        roughness: isBP ? 0.64 : 0.68,
        metalness: isBP ? 0.16 : 0.08,
        bumpMap: getCladdingBumpTexture(),
        bumpScale: 0.08,
      })
    );
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    g.add(baseMesh);

    if (isBP && ring.length >= 2) {
      // Crisp thin perimeter fascia trim along outer polygon edges (no solid glowing slab across deck)
      const rimMat = new THREE.MeshStandardMaterial({
        color: '#20b548',
        emissive: '#168735',
        emissiveIntensity: 0.24,
        roughness: 0.36,
      });
      ctx.nightMaterials.push({ mat: rimMat, baseIntensity: 0.62 });

      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.8) continue;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(len + 0.14, 0.22, 0.24), rimMat);
        strip.position.set((a.x + b.x) * 0.5, 3.56, (a.z + b.z) * 0.5);
        strip.rotation.y = Math.atan2(-dz, dx);
        g.add(strip);
      }
    }

    // Geodesic igloo dome (r=9.7m) at exact southern end of Hype Play complex
    const domeCenter = new THREE.Group();
    const domePos = new THREE.Vector3(bounds.cx - 8, 3.6, bounds.cz + 14);
    domeCenter.position.copy(domePos);

    const iglooMat = new THREE.MeshStandardMaterial({
      color: isBP ? '#1d2138' : '#f2f3f5',
      flatShading: true,
      roughness: isBP ? 0.38 : 0.35,
      metalness: isBP ? 0.28 : 0.08,
    });
    const domeShell = new THREE.Mesh(
      new THREE.SphereGeometry(9.6, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.46),
      iglooMat
    );
    domeShell.scale.set(1, 0.74, 1);
    domeShell.position.y = 1.6;
    domeShell.castShadow = true;
    domeCenter.add(domeShell);

    const glassSkirt = new THREE.Mesh(
      new THREE.CylinderGeometry(9.55, 9.65, 2.2, 20, 1, true),
      new THREE.MeshStandardMaterial({
        color: isBP ? '#a855f7' : '#b8d8e8',
        emissive: isBP ? '#7e22ce' : '#000000',
        emissiveIntensity: isBP ? 0.32 : 0.0,
        transparent: true,
        opacity: isBP ? 0.42 : 0.35,
        side: THREE.DoubleSide,
        roughness: 0.15,
      })
    );
    if (isBP) ctx.nightMaterials.push({ mat: glassSkirt.material, baseIntensity: 0.9 });
    glassSkirt.position.y = 1.1;
    domeCenter.add(glassSkirt);

    // Arched entrance vestibule
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.0, 2.8, 12, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: isBP ? '#292242' : '#d0d3d8', roughness: 0.45 })
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.set(0, 1.4, 9.4);
    domeCenter.add(arch);

    const signTex = isBP
      ? makeSignTexture('hyPe play', 'BEACH, PLEASE! ARENA', '#0e101c', '#ffffff', '#00FF00')
      : makeSignTexture('hyPe play', 'GEODESIC ARENA · GAMES', '#181a22', '#ffffff', '#38bdf8');
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.8, 0.35),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.55 })
    );
    ctx.nightMaterials.push({ mat: sign.material, baseIntensity: 1.1 });
    sign.position.set(0, 5.4, 7.6);
    sign.rotation.x = -0.35;
    domeCenter.add(sign);
    g.add(domeCenter);

    // Adjacent climbing wall & glowing floor box
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(10, 11.5, 4.5),
      new THREE.MeshStandardMaterial({ color: isBP ? '#3a1a5e' : '#3b245e', roughness: 0.62 })
    );
    wall.position.set(bounds.cx + 10, 9.2, bounds.cz - 14);
    wall.rotation.y = bounds.rotationY;
    wall.castShadow = true;
    g.add(wall);

    if (isBP) {
      const wallCap = new THREE.Mesh(
        new THREE.BoxGeometry(10.2, 0.36, 4.7),
        new THREE.MeshStandardMaterial({
          color: '#00FF00',
          emissive: '#00FF00',
          emissiveIntensity: 0.55,
          roughness: 0.3,
        })
      );
      wallCap.position.set(bounds.cx + 10, 15.1, bounds.cz - 14);
      wallCap.rotation.y = bounds.rotationY;
      ctx.nightMaterials.push({ mat: wallCap.material, baseIntensity: 1.15 });
      g.add(wallCap);
    }

    ctx.featureCenters[fid] = { x: bounds.cx, y: 12, z: bounds.cz, radius: 44 };
  } else if (fid === 'nib-004') {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 10.0),
      new THREE.MeshStandardMaterial({ color: '#e6e8ec', roughness: 0.42, metalness: 0.12 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const cap = new THREE.Mesh(
      createPolygonGeometry(ring, 0.45),
      new THREE.MeshStandardMaterial({ color: '#2b2e38', roughness: 0.45 })
    );
    cap.position.y = 10.0;
    g.add(cap);

    ctx.featureCenters[fid] = { x: bounds.cx, y: 10, z: bounds.cz, radius: 24 };
  } else if (fid === 'nib-405') {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 8.8),
      new THREE.MeshStandardMaterial({ color: '#171923', roughness: 0.38, metalness: 0.45 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const led = makeAnimatedLED(
      'SPACE THEATER',
      isBP ? 'IMMERSIVE DOME' : 'NIBIRU 360° PROJECTION',
      'nibiru',
      512,
      128
    );
    ctx.animatedTextures.push(led);
    const friezeMat = new THREE.MeshStandardMaterial({
      map: led.tex,
      emissive: '#ffffff',
      emissiveMap: led.tex,
      emissiveIntensity: 0.75,
    });
    ctx.nightMaterials.push({ mat: friezeMat, baseIntensity: 1.2 });

    const frieze = new THREE.Mesh(
      new THREE.BoxGeometry(bounds.length * 0.85, 4.6, bounds.width * 0.96 + 0.4),
      friezeMat
    );
    frieze.position.set(bounds.obbCenterX, 4.8, bounds.obbCenterZ);
    frieze.rotation.y = bounds.rotationY;
    g.add(frieze);

    ctx.featureCenters[fid] = { x: bounds.cx, y: 9, z: bounds.cz, radius: 24 };
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.group.add(g);
}

/**
 * 12. Sports Court Surfaces: Basketball (nib-145) & Padel (nib-146/147)
 * Enclosures, open entry gaps, padel inner glass walls & nets are delegated to buildFaithfulSportsCourtFences.
 */
function buildSportCourtFloor(fid, bounds, isBP, ctx) {
  const g = new THREE.Group();
  g.position.set(bounds.obbCenterX, 0.24, bounds.obbCenterZ);
  g.rotation.y = bounds.rotationY;

  const w = Math.max(12, bounds.length * 0.94);
  const d = Math.max(10, bounds.width * 0.92);

  if (fid === 'nib-145') {
    const tex = makeCourtTexture('basketball', isBP);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    );
    floor.receiveShadow = true;
    g.add(floor);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7 });
    const boardMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#ea580c', metalness: 0.5 });

    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8), poleMat);
      pole.position.set(sx * (w * 0.44), 2.1, 0);
      g.add(pole);

      const board = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.3, 2.0), boardMat);
      board.position.set(sx * (w * 0.41), 3.6, 0);
      g.add(board);

      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 14), rimMat);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(sx * (w * 0.385), 3.15, 0);
      g.add(hoop);
    }
  } else if (fid === 'nib-146' || fid === 'nib-147') {
    const tex = makeCourtTexture('padel', isBP);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.16, d),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    );
    floor.receiveShadow = true;
    g.add(floor);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.obbCenterX, y: 5, z: bounds.obbCenterZ, radius: Math.max(w, d) * 0.6 };
  ctx.group.add(g);
}

/**
 * 14. Utility Landmarks: LIDL Supermarket (nib-053), Cort Medical (nib-095), WC Blocks (nib-117, nib-129)
 */
function buildUtilityBuilding(fid, ring, bounds, ctx) {
  const g = new THREE.Group();

  if (fid === 'nib-053') {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 6.6),
      new THREE.MeshStandardMaterial({ color: '#0b4f9c', roughness: 0.48 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const trim = new THREE.Mesh(
      createPolygonGeometry(ring, 0.55),
      new THREE.MeshStandardMaterial({ color: '#f5dc00', roughness: 0.42 })
    );
    trim.position.y = 6.65;
    g.add(trim);

    const signTex = makeSignTexture('LIDL', 'SUPERMARKET', '#0b4f9c', '#f5dc00', '#d9161f');
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(13, 3.2, 0.7),
      new THREE.MeshStandardMaterial({ map: signTex, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.55 })
    );
    ctx.nightMaterials.push({ mat: sign.material, baseIntensity: 1.1 });
    sign.position.set(bounds.cx, 9.0, bounds.cz);
    sign.rotation.y = bounds.rotationY;
    g.add(sign);
  } else if (fid === 'nib-095') {
    const plinth = new THREE.Mesh(
      createPolygonGeometry(ring, 0.38),
      new THREE.MeshStandardMaterial({ color: '#2b313e', roughness: 0.72, metalness: 0.12 })
    );
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 3.62),
      new THREE.MeshStandardMaterial({
        color: '#f1f5f9',
        roughness: 0.52,
        bumpMap: getCladdingBumpTexture(),
        bumpScale: 0.07,
      })
    );
    body.position.y = 0.38;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const parapet = new THREE.Mesh(
      createPolygonGeometry(ring, 0.22),
      new THREE.MeshStandardMaterial({ color: '#333b49', roughness: 0.55, metalness: 0.16 })
    );
    parapet.position.y = 4.0;
    g.add(parapet);

    const crossMat = new THREE.MeshStandardMaterial({
      color: '#dc2626',
      emissive: '#ef4444',
      emissiveIntensity: 0.45,
    });
    ctx.nightMaterials.push({ mat: crossMat, baseIntensity: 1.15 });
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(11, 0.45, 3.4), crossMat);
    crossA.position.set(bounds.cx, 4.46, bounds.cz);
    crossA.rotation.y = bounds.rotationY;
    const crossB = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 11), crossMat);
    crossB.position.set(bounds.cx, 4.46, bounds.cz);
    crossB.rotation.y = bounds.rotationY;
    g.add(crossA, crossB);
  } else {
    const body = new THREE.Mesh(
      createPolygonGeometry(ring, 3.4),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.58 })
    );
    body.castShadow = true;
    g.add(body);

    const cap = new THREE.Mesh(
      createPolygonGeometry(ring, 0.35),
      new THREE.MeshStandardMaterial({ color: '#0e7490', roughness: 0.48 })
    );
    cap.position.y = 3.45;
    g.add(cap);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = { x: bounds.cx, y: 6, z: bounds.cz, radius: Math.max(bounds.aabbWidth, bounds.aabbDepth) * 0.5 };
  ctx.group.add(g);
}

/**
 * 15. Promenade Shipping-Container & Architectural Pavilions (all remaining ~180 nib-* venues)
 * Uses faithful 2026 NIBIRU architectural metadata from getFaithfulBuildingMeta (limestone, cedar,
 * slate, dark container steel & upper stacked levels) — ZERO cartoon neon clutter!
 */
function buildGenericStand(f, ring, bounds, catalog, orientations, isBP, pal, bundleData, ctx) {
  const fid = f.properties.id;
  const meta = getFaithfulBuildingMeta(fid, bundleData);
  if (!isBP && meta.hideInNibiru) return;

  const baseH = Math.max(2.6, Number(f.properties.height_m) || 3.6);
  const h = !isBP && typeof meta.heightOverride === 'number' ? meta.heightOverride : baseH;
  const isUpperStack = meta.isStacked && meta.stackLevel >= 1;
  const baseY = isUpperStack ? 0.22 + 3.4 * meta.stackLevel : 0.0;
  const bodyGeomHeight = isUpperStack ? h : h + 0.22;
  const roofBaseY = isUpperStack ? baseY + h : h + 0.22;
  const cat = catalog?.categoryById?.[fid] || 'government';

  const bpContainerPalette = {
    food: '#2b2f36',
    coffee: '#38302a',
    shopping: '#2a2b35',
    nightlife: '#24222c',
    entertainment: '#252c36',
    activities: '#28322c',
    beauty: '#332830',
    events: '#2e2d24',
    medical: '#e5e7eb',
    toilets: '#cbd5e1',
    entries: '#272b33',
    government: '#383d47',
  };

  const fasciaColors = {
    food: '#c46f45',
    coffee: '#8f5f3b',
    shopping: '#7866b8',
    nightlife: '#b84b86',
    entertainment: '#467eb8',
    activities: '#388e5e',
    beauty: '#b86292',
    events: '#c29938',
    medical: '#dc2626',
    toilets: '#0891b2',
    entries: '#d97706',
    government: '#64748b',
  };

  const hasBundleStyle = Boolean(bundleData && meta.categoryTag !== 'generic');
  const rawBodyHex = isBP
    ? meta.isDark
      ? meta.wallColor
      : bpContainerPalette[cat] || '#343944'
    : meta.wallColor || '#d9d0c9';
  const bodyHex = liftArchitectureAlbedo(rawBodyHex);
  const roofHex = liftArchitectureAlbedo(
    isBP ? (meta.isDark ? meta.roofColor : '#252a34') : meta.roofColor || '#b8b0a8'
  );
  const fasciaHex = !isBP
    ? hasBundleStyle
      ? meta.trimColor
      : fasciaColors[cat] || meta.trimColor || '#7a756f'
    : fasciaColors[cat] || pal.categories?.[cat] || '#64748b';

  const g = new THREE.Group();
  const bodyGeom = createPolygonGeometry(ring, bodyGeomHeight);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyHex,
    roughness: meta.isDark ? 0.58 : 0.74,
    metalness: meta.isDark ? 0.22 : 0.06,
    bumpMap: getCladdingBumpTexture(),
    bumpScale: meta.isDark ? 0.16 : 0.1,
  });
  const body = new THREE.Mesh(bodyGeom, bodyMat);
  body.position.y = baseY;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Subtle architectural roof cap & cornice trim (matte, zero neon emission)
  const roofGeom = createPolygonGeometry(ring, 0.16);
  const roofMat = new THREE.MeshStandardMaterial({
    color: roofHex,
    roughness: 0.72,
    metalness: 0.12,
  });
  const roof = new THREE.Mesh(roofGeom, roofMat);
  roof.position.y = roofBaseY;
  roof.receiveShadow = true;
  g.add(roof);

  const trimGeom = createPolygonGeometry(ring, 0.22);
  const trimMat = new THREE.MeshStandardMaterial({
    color: fasciaHex,
    roughness: 0.52,
    metalness: 0.18,
  });
  const trim = new THREE.Mesh(trimGeom, trimMat);
  trim.position.y = roofBaseY + 0.14;
  g.add(trim);

  // 2-story container terrace pergola canopy (like Taco Bell / KFC / Porc in promenada-nibiru.jpg)
  if ((h >= 5.8 || meta.facadeStyle === 'terrace_louvre') && bounds.length >= 5 && bounds.width >= 3) {
    const pergola = new THREE.Mesh(
      new THREE.BoxGeometry(bounds.length * 0.9, 0.18, bounds.width * 0.9),
      new THREE.MeshStandardMaterial({ color: '#272c36', roughness: 0.65 })
    );
    pergola.position.set(bounds.obbCenterX, roofBaseY + 1.8, bounds.obbCenterZ);
    pergola.rotation.y = bounds.rotationY;
    g.add(pergola);
  }

  // Soft recessed glass storefront facing official `face` direction (warm interior glow ONLY at night)
  if (bounds.length >= 4.2 && bounds.width >= 2.6) {
    const winMat = new THREE.MeshStandardMaterial({
      color: '#232832',
      emissive: '#ffdfaa',
      emissiveIntensity: 0.0,
      roughness: 0.18,
      metalness: 0.45,
    });
    ctx.nightMaterials.push({ mat: winMat, baseIntensity: 0.48 });

    // Determine side offset if face/facingVec is specified
    const fVec = orientations?.facingVec?.[fid];
    const fDir = orientations?.face?.[fid];
    let offsetDist = 0;
    if (fVec || fDir) {
      let fx = 0;
      let fz = 0;
      if (fVec) {
        fx = fVec[0];
        fz = -fVec[1];
      } else {
        if (fDir === 'N') fz = -1;
        else if (fDir === 'S') fz = 1;
        else if (fDir === 'E') fx = 1;
        else if (fDir === 'W') fx = -1;
      }
      // Local +Z world vector is (sin(ry), cos(ry))
      const dotZ = fx * Math.sin(bounds.rotationY) + fz * Math.cos(bounds.rotationY);
      offsetDist = dotZ >= 0 ? bounds.width * 0.49 : -bounds.width * 0.49;
    }

    const win = new THREE.Mesh(
      new THREE.BoxGeometry(
        bounds.length * 0.72,
        Math.min(1.65, h * 0.44),
        offsetDist === 0 ? bounds.width * 0.98 + 0.12 : 0.16
      ),
      winMat
    );
    const sinR = Math.sin(bounds.rotationY);
    const cosR = Math.cos(bounds.rotationY);
    win.position.set(
      bounds.obbCenterX + sinR * offsetDist,
      (isUpperStack ? baseY : 0.22) + Math.min(1.6, h * 0.36),
      bounds.obbCenterZ + cosR * offsetDist
    );
    win.rotation.y = bounds.rotationY;
    g.add(win);
  }

  registerPickable(g, fid, ctx.pickableMeshes);
  ctx.featureCenters[fid] = {
    x: bounds.cx,
    y: roofBaseY + 1.2,
    z: bounds.cz,
    radius: Math.max(8, Math.max(bounds.aabbWidth, bounds.aabbDepth) * 0.55),
  };
  ctx.group.add(g);
}

/**
 * 16. Official 369 3D Props:
 * - 346 Apple-Maps-style sculptural multi-crown foliage trees (skipping BP Main Stage & VIP footprint)
 * - 21 Planets Museum spheres (NIBIRU edition ONLY) + 2 Geodesic Domes (p3-020, p3-021, BOTH editions!)
 */
function buildProps3D(geojson, isBP, hiddenSet, ctx) {
  const tree1Pts = [];
  const tree2Pts = [];
  const spheres = [];
  const domes = [];

  for (const f of geojson.features || []) {
    const p = f.properties || {};
    if (p.kind !== 'prop3d' || f.geometry?.type !== 'Point') continue;
    if (isBP && p.id && hiddenSet.has(p.id)) continue;

    const { x, z } = lonLatToXZ(f.geometry.coordinates[0], f.geometry.coordinates[1]);

    // In Beach, Please! 2026, skip spheres & any tree inside the SW Main Stage / Golden Circle / West VIP footprint
    if (isBP) {
      if (p.type === 'sphere') continue;
      if ((p.type === 'tree' || p.type === 'tree2') && x < -145 && z > -65 && z < 145) continue;
    }

    if (p.type === 'tree') tree1Pts.push({ x, z, h: p.height_m || 6, rot: p.rotation || 0 });
    else if (p.type === 'tree2') tree2Pts.push({ x, z, h: p.height_m || 6.5, rot: p.rotation || 0 });
    else if (p.type === 'sphere') spheres.push({ id: p.id, x, z, d: p.height_m || 3, color: p.color || '#c1a5fc' });
    else if (p.type === 'dome') domes.push({ id: p.id, x, z, h: p.height_m || 6, color: p.color || '#e5e7eb' });
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4f3d', roughness: 0.92 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: isBP ? '#355c38' : '#3d6e43', roughness: 0.88 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: isBP ? '#436e46' : '#4d8251', roughness: 0.86 });
  const dummy = new THREE.Object3D();

  const allTrees = [...tree1Pts, ...tree2Pts];
  if (allTrees.length) {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 1, 6), trunkMat, allTrees.length);
    trunks.castShadow = true;
    allTrees.forEach((t, i) => {
      const th = t.h * 0.44;
      dummy.position.set(t.x, th * 0.5, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(1, th, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
    });
    trunks.instanceMatrix.needsUpdate = true;
    ctx.group.add(trunks);
  }

  // Smooth Apple Maps-inspired organic crowns (clean Icosahedron spheres)
  if (tree1Pts.length) {
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leafMat1, tree1Pts.length);
    crowns.castShadow = true;
    crowns.receiveShadow = true;
    tree1Pts.forEach((t, i) => {
      const r = t.h * 0.34;
      dummy.position.set(t.x, t.h * 0.65, t.z);
      dummy.rotation.set(0, i * 0.6, 0);
      dummy.scale.set(r, r * 0.92, r);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    crowns.instanceMatrix.needsUpdate = true;
    ctx.group.add(crowns);
  }

  if (tree2Pts.length) {
    const crowns2 = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leafMat2, tree2Pts.length);
    crowns2.castShadow = true;
    crowns2.receiveShadow = true;
    tree2Pts.forEach((t, i) => {
      const r = t.h * 0.38;
      dummy.position.set(t.x, t.h * 0.68, t.z);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.scale.set(r * 1.08, r * 0.78, r * 1.08);
      dummy.updateMatrix();
      crowns2.setMatrixAt(i, dummy.matrix);
    });
    crowns2.instanceMatrix.needsUpdate = true;
    ctx.group.add(crowns2);
  }

  // 21 Planets Museum spheres (NIBIRU resort only)
  const spinningPlanets = [];
  if (!isBP) {
    for (const s of spheres) {
      const r = Math.max(1.0, s.d * 0.5);
      const planetGroup = new THREE.Group();
      planetGroup.position.set(s.x, r + 1.1, s.z);

      const pTex = makePlanetTexture(s.color);
      const pMat = new THREE.MeshStandardMaterial({
        map: pTex,
        emissive: s.color,
        emissiveIntensity: 0.28,
        roughness: 0.42,
        metalness: 0.12,
      });
      ctx.nightMaterials.push({ mat: pMat, baseIntensity: 0.85 });

      const sphere = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), pMat);
      sphere.castShadow = true;
      planetGroup.add(sphere);

      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.2, r * 0.32, 1.3, 8),
        new THREE.MeshStandardMaterial({ color: '#272b33', metalness: 0.5 })
      );
      ped.position.y = -(r + 0.45);
      planetGroup.add(ped);

      if (s.d >= 5.0) {
        const ringMat = new THREE.MeshStandardMaterial({
          color: '#e5d4eb',
          emissive: '#ffa0d1',
          emissiveIntensity: 0.35,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        });
        ctx.nightMaterials.push({ mat: ringMat, baseIntensity: 0.95 });
        const ring = new THREE.Mesh(new THREE.RingGeometry(r * 1.32, r * 1.85, 28), ringMat);
        ring.rotation.x = Math.PI / 2 + 0.35;
        ring.rotation.y = 0.25;
        planetGroup.add(ring);
      }

      registerPickable(planetGroup, 'nib-planet', ctx.pickableMeshes);
      ctx.group.add(planetGroup);
      spinningPlanets.push({ mesh: sphere, speed: 0.16 + (r % 3) * 0.06 });
    }
  }

  // 2 Geodesic Domes along Promenade (p3-020, p3-021)
  for (const d of domes) {
    const r = Math.max(3.5, d.h * 0.92);
    const domeGroup = new THREE.Group();
    domeGroup.position.set(d.x, 0.25, d.z);

    const shellMat = new THREE.MeshStandardMaterial({
      color: isBP ? '#e2e8f0' : '#f3e8f5',
      emissive: isBP ? '#93c5fd' : '#f472b6',
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.48,
      roughness: 0.22,
    });
    ctx.nightMaterials.push({ mat: shellMat, baseIntensity: 0.8 });

    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), shellMat);
    shell.scale.set(1, 0.74, 1);
    shell.position.y = r * 0.22;
    domeGroup.add(shell);

    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r * 1.015, 1),
      new THREE.MeshBasicMaterial({ color: '#475569', wireframe: true, transparent: true, opacity: 0.38 })
    );
    wire.scale.set(1, 0.74, 1);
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
 * 17. Delicate Promenade Festoon String Lights (ghirlande along official promenade alee surfaces)
 */
function buildPromenadeGhirlande(geojson, ctx) {
  const poleMat = new THREE.MeshStandardMaterial({ color: '#272b33', roughness: 0.7, metalness: 0.5 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fff2cc',
    emissive: '#ffbe55',
    emissiveIntensity: 0.85,
  });
  ctx.nightMaterials.push({ mat: bulbMat, baseIntensity: 1.5 });

  const polePositions = [];
  const bulbPositions = [];

  for (const f of geojson.features || []) {
    if (f.properties?.kind !== 'surface' || f.properties?.type !== 'alee') continue;
    const rings = extractRings(f.geometry);
    if (!rings.length) continue;
    const pts = rings[0][0];
    for (let i = 0; i < pts.length - 1 && polePositions.length < 260; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist < 11) continue;
      const segs = Math.min(4, Math.max(1, Math.round(dist / 16)));
      for (let s = 0; s < segs && polePositions.length < 260; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const ax = a.x + (b.x - a.x) * t0;
        const az = a.z + (b.z - a.z) * t0;
        const bx = a.x + (b.x - a.x) * t1;
        const bz = a.z + (b.z - a.z) * t1;
        polePositions.push({ x: ax, z: az });
        for (let k = 1; k <= 4; k++) {
          const u = k / 5;
          const y = 3.9 - 0.5 * Math.sin(Math.PI * u);
          bulbPositions.push({ x: ax + (bx - ax) * u, y, z: az + (bz - az) * u });
        }
      }
    }
  }

  const dummy = new THREE.Object3D();
  if (polePositions.length) {
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.08, 4.0, 5), poleMat, polePositions.length);
    polePositions.forEach((p, idx) => {
      dummy.position.set(p.x, 2.0, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);
    });
    poles.instanceMatrix.needsUpdate = true;
    ctx.group.add(poles);
  }
  if (bulbPositions.length) {
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 6, 5), bulbMat, bulbPositions.length);
    bulbPositions.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });
    bulbs.instanceMatrix.needsUpdate = true;
    ctx.group.add(bulbs);
  }
}

/**
 * 18. SpecialObjects: nib-407 (Trenolet Mini-Train) & nib-planet (Centerpiece Planet, NIBIRU only)
 */
function buildSpecialObjects(geojson, isBP, ctx) {
  for (const obj of geojson.specialObjects || []) {
    const pos = omnisToThree(obj.position[0], obj.position[1], obj.position[2] || 0);

    if (obj.id === 'nib-407') {
      const trainRoot = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.3 });
      const carMat = new THREE.MeshStandardMaterial({ color: isBP ? '#334155' : '#9f87d9', roughness: 0.5 });
      const headMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 0.9 });
      ctx.nightMaterials.push({ mat: headMat, baseIntensity: 1.5 });

      const loco = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.4, 4.6), bodyMat);
      loco.position.set(0, 1.45, 5.0);
      loco.castShadow = true;
      trainRoot.add(loco);

      const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6), headMat);
      headlight.position.set(0, 1.5, 7.3);
      trainRoot.add(headlight);

      for (const cz of [0, -5.0]) {
        const car = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.1, 4.0), carMat);
        car.position.set(0, 1.3, cz);
        car.castShadow = true;
        trainRoot.add(car);
      }

      registerPickable(trainRoot, 'nib-407', ctx.pickableMeshes);
      ctx.group.add(trainRoot);

      const cx = pos.x;
      const cz = pos.z;
      const rx = 20;
      const rz = 11;
      ctx.updaters.push((dt, elapsed) => {
        const a = elapsed * 0.24;
        const nx = cx + Math.cos(a) * rx;
        const nz = cz + Math.sin(a) * rz;
        const tx = -Math.sin(a) * rx;
        const tz = Math.cos(a) * rz;
        trainRoot.position.set(nx, 0.25, nz);
        trainRoot.rotation.y = Math.atan2(tx, tz);
      });

      ctx.featureCenters['nib-407'] = { x: cx, y: 4, z: cz, radius: 18 };
    } else if (obj.id === 'nib-planet' && !isBP) {
      const mon = new THREE.Group();
      mon.position.set(pos.x, 0, pos.z);

      const tex = makePlanetTexture('#c1a5fc');
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: '#ffa0d1',
        emissiveIntensity: 0.35,
        roughness: 0.35,
      });
      ctx.nightMaterials.push({ mat, baseIntensity: 0.95 });

      const orb = new THREE.Mesh(new THREE.SphereGeometry(5.5, 24, 18), mat);
      orb.position.y = 7.2;
      orb.castShadow = true;
      mon.add(orb);

      const ringMat = new THREE.MeshStandardMaterial({
        color: '#e0f2fe',
        emissive: '#bce7ff',
        emissiveIntensity: 0.55,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      });
      ctx.nightMaterials.push({ mat: ringMat, baseIntensity: 1.15 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(7.2, 10.6, 36), ringMat);
      ring.position.y = 7.2;
      ring.rotation.x = Math.PI / 2 + 0.32;
      mon.add(ring);

      ctx.updaters.push((dt) => {
        orb.rotation.y += dt * 0.22;
        ring.rotation.z -= dt * 0.1;
      });

      registerPickable(mon, 'nib-planet', ctx.pickableMeshes);
      ctx.featureCenters['nib-planet'] = { x: pos.x, y: 9, z: pos.z, radius: 18 };
      ctx.group.add(mon);
    }
  }
}

/**
 * Build ALL official 2026 buildings, stages, rides, props, string lights, and
 * edition-specific 2026 Beach, Please! festival infrastructure when edition === 'beach-please'.
 *
 * @param {object} geojson
 * @param {object} catalog
 * @param {object} [themeConfig={}]
 * @param {object} [orientations=null]
 * @param {object} [bundleData=null]
 * @param {object} [bpLayout=null]
 */
export function buildStructures(
  geojson,
  catalog,
  themeConfig = {},
  orientations = null,
  bundleData = null,
  bpLayout = null
) {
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
    makeAnimatedLED,
    makeSignTexture,
    createBeamCones,
  };

  const byId = {};
  const buildings = [];
  for (const f of geojson.features || []) {
    if (f.properties?.kind === 'building') {
      byId[f.properties.id] = f;
      buildings.push(f);
    }
  }

  // Build unified hidden set for BEACH, PLEASE! 2026 (merged with fallback excluded IDs)
  const hiddenSet = new Set();
  if (isBP) {
    hiddenSet.add('nib-planet');
    for (const id of BP_HIDDEN_IDS) hiddenSet.add(id);
    const layoutHidden = bpLayout?.removedOrReplacedNibiruIds?.hiddenIds;
    if (Array.isArray(layoutHidden)) {
      for (const id of layoutHidden) hiddenSet.add(id);
    }
  }

  // 1. Faithful NIBIRU 2026 Extras (sn_arenaWestGlassRail & l5_beerGardenPicnicTables in NIBIRU only;
  //    l8 cafe tables, nib-404 Kent Lounge, nib-298 Vending Kiosks & arena grass circles; nib-157 skipped in BP)
  const extrasFeatureIds = new Set();
  if (bundleData) {
    const extras = buildNibiruFaithfulExtras(bundleData, geojson, isBP, ctx);
    if (extras?.group) {
      // Elevate arenaFloorGrassCircles slightly so turf sits cleanly above alee (0.215..0.231) with zero z-fighting
      const grassCircles = extras.group.getObjectByName('arenaFloorGrassCircles');
      if (grassCircles) {
        grassCircles.position.y = 0.13;
      }
      group.add(extras.group);
    }
    for (const id of extras?.featureIds || []) {
      extrasFeatureIds.add(id);
    }
  }

  // 2. BEACH, PLEASE! 2026 Precision Infrastructure & Toggleable Corridors Overlay
  let corridorsOverlayGroup = null;
  const hasBPLayout = Boolean(isBP && bpLayout);
  if (hasBPLayout) {
    const bpResult = buildBeachPlease2026Infrastructure(bpLayout, geojson, ctx);
    if (bpResult?.group) {
      group.add(bpResult.group);
    }
    if (bpResult?.corridorsOverlayGroup) {
      corridorsOverlayGroup = bpResult.corridorsOverlayGroup;
      corridorsOverlayGroup.visible = false;
      group.add(corridorsOverlayGroup);
    }
  }

  // 3. NIBIRU-only paired structures:
  //    - Tiroliana LIDL launch/landing towers (nib-003, nib-005) + faithful animated rocket glider span
  //    - Beraria Nibiru Scena 01 live bandstand (nib-195)
  if (!hasBPLayout) {
    const bZip1Raw = byId['nib-003'] ? polygonBoundsXZ(extractRings(byId['nib-003'].geometry)[0]?.[0]) : null;
    const bZip2Raw = byId['nib-005'] ? polygonBoundsXZ(extractRings(byId['nib-005'].geometry)[0]?.[0]) : null;
    buildZiplineTowers(
      bZip1Raw ? applyOfficialRotation(bZip1Raw, 'nib-003', orientations) : null,
      bZip2Raw ? applyOfficialRotation(bZip2Raw, 'nib-005', orientations) : null,
      ctx
    );
  }
  if (!isBP) {
    buildBeerGardenStage(byId['nib-195'], ctx);
  }

  // Ensure featureCenters for nib-155 & nib-162 in NIBIRU mode without EVER building solid perimeter walls!
  if (!isBP) {
    if (!featureCenters['nib-155'] && byId['nib-155']) {
      const r155 = extractRings(byId['nib-155'].geometry);
      if (r155.length) {
        const b155 = polygonBoundsXZ(r155[0][0]);
        featureCenters['nib-155'] = { x: b155.cx, y: 8, z: b155.cz, radius: 75 };
      }
    }
    if (!featureCenters['nib-162'] && byId['nib-162']) {
      const r162 = extractRings(byId['nib-162'].geometry);
      if (r162.length) {
        const b162 = polygonBoundsXZ(r162[0][0]);
        featureCenters['nib-162'] = { x: b162.cx, y: 6, z: b162.cz, radius: 34 };
      }
    }
  }

  // IDs cleanly delegated to bp-2026-builder.js when bpLayout is active (ZERO duplicate meshes!)
  // Note: nib-008 overlaps bp-se-gate-2 screening/fastLane & nib-156 overlaps bp-nw-funfair entry bridge ramp.
  const bpDelegatedIds = new Set([
    'nib-189',
    'nib-155',
    'nib-350',
    'nib-003',
    'nib-005',
    'nib-157',
    'nib-140',
    'nib-009',
    'nib-010',
    'nib-011',
    'nib-008',
    'nib-156',
  ]);
  const handledPaired = new Set(['nib-003', 'nib-005', 'nib-155', 'nib-162', 'nib-195']);

  for (const f of buildings) {
    const fid = f.properties.id;
    if (SKIP_SOLID_BUILDING_IDS.has(fid) || handledPaired.has(fid)) continue;
    if (isBP && hiddenSet.has(fid)) continue;

    const rings = extractRings(f.geometry);
    if (!rings.length) continue;
    const ring = rings[0][0];
    const bounds = applyOfficialRotation(polygonBoundsXZ(ring), fid, orientations);

    if (hasBPLayout && bpDelegatedIds.has(fid)) {
      // Preserve POI lookup centers for flanking VIP/Glo zones built inside bp-2026-builder.js
      if ((fid === 'nib-009' || fid === 'nib-010' || fid === 'nib-011') && !featureCenters[fid]) {
        featureCenters[fid] = { x: bounds.obbCenterX, y: 8, z: bounds.obbCenterZ, radius: 20 };
      }
      continue;
    }

    // Avoid double-building structures already constructed by buildNibiruFaithfulExtras (nib-404, nib-157, nib-298)
    if (extrasFeatureIds.has(fid)) continue;

    if (fid === 'nib-189') {
      buildNibiruArenaStage(bounds, isBP, ctx);
    } else if (fid === 'nib-009' || fid === 'nib-010') {
      buildArenaVIPDeck(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-350') {
      buildCenterOrEssenceStage(bounds, isBP, ctx);
    } else if (fid === 'nib-006') {
      buildFerrisWheel(bounds, isBP, ctx);
    } else if (fid === 'nib-046') {
      group.add(buildFaithfulAltosPergola(bounds, ctx));
    } else if (fid === 'nib-140') {
      group.add(buildFaithfulRollerRink(bounds, ctx));
    } else if (fid === 'nib-145' || fid === 'nib-146' || fid === 'nib-147') {
      buildSportCourtFloor(fid, bounds, isBP, ctx);
      group.add(buildFaithfulSportsCourtFences(fid, bounds, ctx));
    } else if (fid === 'nib-156' || fid === 'nib-008') {
      group.add(buildFaithfulGate(fid, bounds, isBP, ctx));
    } else if (fid === 'nib-318' || fid === 'nib-319' || fid === 'nib-320' || fid === 'nib-157') {
      buildAmusementRide(fid, bounds, isBP, ctx);
    } else if (fid === 'nib-002' || fid === 'nib-004' || fid === 'nib-405') {
      buildSignaturePavilion(fid, ring, bounds, isBP, ctx);
    } else if (fid === 'nib-053' || fid === 'nib-095' || fid === 'nib-117' || fid === 'nib-129') {
      buildUtilityBuilding(fid, ring, bounds, ctx);
    } else {
      buildGenericStand(f, ring, bounds, catalog, orientations, isBP, pal, bundleData, ctx);
    }
  }

  // Alias replaced NIBIRU IDs to BP 2026 featureCenters so existing POI lookups, pins & search work seamlessly
  if (hasBPLayout) {
    if (featureCenters['bp-essence-stage']) {
      featureCenters['nib-350'] = featureCenters['bp-essence-stage'];
    }
    if (featureCenters['bp-nibiru-arena-stage']) {
      featureCenters['nib-189'] = featureCenters['bp-nibiru-arena-stage'];
      featureCenters['nib-155'] = featureCenters['bp-nibiru-arena-stage'];
    }
    if (featureCenters['bp-nw-funfair']) {
      featureCenters['nib-157'] = featureCenters['bp-nw-funfair'];
    }
    if (featureCenters['bp-west-circular-zone']) {
      featureCenters['nib-140'] = featureCenters['bp-west-circular-zone'];
    }
    if (featureCenters['bp-se-gate-2']) {
      featureCenters['nib-008'] = featureCenters['bp-se-gate-2'];
    }
    if (featureCenters['bp-nw-gate-1']) {
      featureCenters['nib-156'] = featureCenters['bp-nw-gate-1'];
    }
    if (featureCenters['bp-zipline-central']) {
      featureCenters['nib-003'] = featureCenters['bp-zipline-central'];
      featureCenters['nib-005'] = featureCenters['bp-zipline-central'];
    }
  }

  buildProps3D(geojson, isBP, hiddenSet, ctx);
  buildPromenadeGhirlande(geojson, ctx);
  buildSpecialObjects(geojson, isBP, ctx);

  let ledAccum = 0;
  function update(dt, elapsed) {
    ledAccum += dt;
    if (ledAccum >= 0.085) {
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
    corridorsOverlayGroup,
    featureCenters,
    pickableMeshes,
    animatedTextures,
    nightMaterials,
    beamGroups,
    update,
  };
}

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const PAN_LIMITS = {
  minX: -850,
  maxX: 650,
  minZ: -800,
  maxZ: 560,
};

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class CameraController {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {HTMLElement} domElement
   * @param {{ defaultPos?: number[], defaultTarget?: number[] }} [options={}]
   */
  constructor(camera, domElement, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.defaultPos = options.defaultPos || [180, 220, 320];
    this.defaultTarget = options.defaultTarget || [-30, 8, -10];

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minPolarAngle = 0.08;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 950;
    this.controls.screenSpacePanning = false;
    this.controls.panSpeed = 0.9;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 1.05;

    this._flight = null;
    this._keys = new Set();
    this._onUserInteract = () => {
      this._flight = null;
    };

    this.controls.addEventListener('start', this._onUserInteract);

    // Apply initial camera pose (URL hash if present, else default)
    const parsed = this.parseHash();
    if (parsed) {
      this.camera.position.set(...parsed.pos);
      this.controls.target.set(...parsed.target);
    } else {
      this.camera.position.set(...this.defaultPos);
      this.controls.target.set(...this.defaultTarget);
    }
    this.controls.update();

    this._bindKeyboard();
  }

  _isTypingInInput(e) {
    const tag = e.target?.tagName?.toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(e.target?.isContentEditable);
  }

  _bindKeyboard() {
    this._onKeyDown = (e) => {
      if (this._isTypingInInput(e)) return;
      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        this._flight = null;
        this._keys.add(key);
      } else if (key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        this.flyTo(this.defaultPos, this.defaultTarget, 1.0);
      }
    };

    this._onKeyUp = (e) => {
      this._keys.delete(e.key.toLowerCase());
    };

    this._onBlur = () => {
      this._keys.clear();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  /**
   * Smoothly animate camera position and OrbitControls target with cubic ease-in-out.
   * @param {number[]|THREE.Vector3} pos
   * @param {number[]|THREE.Vector3} target
   * @param {number} [duration=1.1]
   */
  flyTo(pos, target, duration = 1.1) {
    const toPos = Array.isArray(pos) ? new THREE.Vector3(...pos) : pos.clone();
    const toTarget = Array.isArray(target) ? new THREE.Vector3(...target) : target.clone();
    toTarget.x = THREE.MathUtils.clamp(toTarget.x, PAN_LIMITS.minX, PAN_LIMITS.maxX);
    toTarget.z = THREE.MathUtils.clamp(toTarget.z, PAN_LIMITS.minZ, PAN_LIMITS.maxZ);
    toTarget.y = Math.max(0, toTarget.y);

    if (duration <= 0.01) {
      this._flight = null;
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.controls.update();
      return;
    }

    this._flight = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget,
      elapsed: 0,
      duration,
    };
  }

  /**
   * Fly smoothly to a pleasing oblique vantage point focused on (x, y, z).
   * @param {number} x
   * @param {number} y
   * @param {number} z
   * @param {number} [dist=75]
   * @param {number} [elev=35]
   * @param {number} [duration=1.05]
   */
  focusPoint(x, y, z, dist = 75, elev = 35, duration = 1.05) {
    // Keep roughly the user's current horizontal azimuth (or fallback to SE coastal view)
    const dx = this.camera.position.x - this.controls.target.x;
    const dz = this.camera.position.z - this.controls.target.z;
    let horizLen = Math.hypot(dx, dz);
    let ux = 0.55;
    let uz = 0.83;
    if (horizLen > 1) {
      ux = dx / horizLen;
      uz = dz / horizLen;
    }

    const pos = [x + ux * dist, Math.max(8, y + elev), z + uz * dist];
    const target = [x, Math.max(2, y * 0.65), z];
    this.flyTo(pos, target, duration);
  }

  /**
   * Compass heading in degrees: 0 = North (-Z), 90 = East (+X), 180 = South (+Z), 270 = West (-X).
   * @returns {number}
   */
  getHeadingDeg() {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    // North is -Z, East is +X
    const rad = Math.atan2(dir.x, -dir.z);
    return ((rad * 180) / Math.PI + 360) % 360;
  }

  /**
   * Serialize current camera POV to URL hash string: `#cam=px,py,pz,tx,ty,tz`
   * @returns {string}
   */
  serializeHash() {
    const p = this.camera.position;
    const t = this.controls.target;
    const vals = [p.x, p.y, p.z, t.x, t.y, t.z].map((v) => Math.round(v * 10) / 10);
    return `#cam=${vals.join(',')}`;
  }

  /**
   * Parse camera POV from current window.location.hash (or passed string).
   * @param {string} [hashStr=window.location.hash]
   * @returns {{ pos: number[], target: number[] } | null}
   */
  parseHash(hashStr = window.location.hash) {
    if (!hashStr) return null;
    const match = hashStr.match(/cam=([-\d.,]+)/);
    if (!match) return null;
    const nums = match[1].split(',').map(Number);
    if (nums.length !== 6 || nums.some((n) => Number.isNaN(n))) return null;
    return {
      pos: [nums[0], Math.max(4, nums[1]), nums[2]],
      target: [
        THREE.MathUtils.clamp(nums[3], PAN_LIMITS.minX, PAN_LIMITS.maxX),
        Math.max(0, nums[4]),
        THREE.MathUtils.clamp(nums[5], PAN_LIMITS.minZ, PAN_LIMITS.maxZ),
      ],
    };
  }

  /**
   * Per-frame camera flight, keyboard pan/zoom, clamp, and OrbitControls update.
   * @param {number} dt
   */
  update(dt) {
    if (this._flight) {
      this._flight.elapsed += dt;
      const rawT = Math.min(1, this._flight.elapsed / this._flight.duration);
      const t = easeInOutCubic(rawT);
      this.camera.position.lerpVectors(this._flight.fromPos, this._flight.toPos, t);
      this.controls.target.lerpVectors(this._flight.fromTarget, this._flight.toTarget, t);
      if (rawT >= 1) {
        this._flight = null;
      }
    } else if (this._keys.size > 0) {
      const dist = this.camera.position.distanceTo(this.controls.target);
      const panSpeed = Math.max(35, dist * 0.85) * dt;

      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() > 1e-6) forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

      const move = new THREE.Vector3();
      if (this._keys.has('w') || this._keys.has('arrowup')) move.add(forward);
      if (this._keys.has('s') || this._keys.has('arrowdown')) move.sub(forward);
      if (this._keys.has('d') || this._keys.has('arrowright')) move.add(right);
      if (this._keys.has('a') || this._keys.has('arrowleft')) move.sub(right);

      if (move.lengthSq() > 0) {
        move.normalize().multiplyScalar(panSpeed);
        this.camera.position.add(move);
        this.controls.target.add(move);
      }

      // Q/E zoom/elevate
      if (this._keys.has('q') || this._keys.has('e')) {
        const dir = new THREE.Vector3().subVectors(this.camera.position, this.controls.target);
        const factor = this._keys.has('e') ? Math.max(0.85, 1 - dt * 0.9) : 1 + dt * 0.9;
        dir.multiplyScalar(factor);
        const newDist = THREE.MathUtils.clamp(dir.length(), this.controls.minDistance, this.controls.maxDistance);
        dir.setLength(newDist);
        this.camera.position.copy(this.controls.target).add(dir);
      }
    }

    this.controls.update();

    // Clamp pan target inside coastal resort bounds
    const clampedX = THREE.MathUtils.clamp(this.controls.target.x, PAN_LIMITS.minX, PAN_LIMITS.maxX);
    const clampedZ = THREE.MathUtils.clamp(this.controls.target.z, PAN_LIMITS.minZ, PAN_LIMITS.maxZ);
    const dx = clampedX - this.controls.target.x;
    const dz = clampedZ - this.controls.target.z;
    if (dx !== 0 || dz !== 0) {
      this.controls.target.x = clampedX;
      this.controls.target.z = clampedZ;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
    }
    if (this.camera.position.y < 3.5) {
      this.camera.position.y = 3.5;
    }
  }

  dispose() {
    this.controls.removeEventListener('start', this._onUserInteract);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.controls.dispose();
  }
}

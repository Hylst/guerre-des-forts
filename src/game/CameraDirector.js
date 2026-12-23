// ============================================================================
//  CameraDirector — caméra tactique libre (orbite / zoom / déplacement) qui
//  bascule en caméra d'action derrière l'épaule, suit le projectile en vol,
//  puis revient en douceur (lerp exponentiel) sur l'impact.
// ============================================================================
import * as THREE from 'three';
import { GRID_W, GRID_D, clamp } from './constants.js';

export class CameraDirector {
  constructor(camera, arena) {
    this.camera = camera;
    this.arena = arena;
    this.mode = 'title';
    this.time = 0;
    this.orbit = {
      target: new THREE.Vector3(0, 0.5, 0),
      goal: new THREE.Vector3(0, 0.5, 0),
      yaw: 0,
      pitch: 0.62,
      dist: 31,
    };
    this.aim = { unit: null, az: 0, el: 0.6, wide: false };
    this.followTarget = null;
    this.lastDir = new THREE.Vector3(1, 0, 0);
    this.shakeAmt = 0;
    this.reducedMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.viewShift = 0;
    this._vo = false;
    this.cur = new THREE.Vector3(0, 24, 34);
    this.look = new THREE.Vector3(0, 0.5, 0);
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this.camera.position.copy(this.cur);
  }

  setMode(mode) {
    this.mode = mode;
  }

  /** Recentre la caméra tactique sur un point. */
  focusOn(x, y, z, opts = {}) {
    const o = this.orbit;
    o.goal.set(x, y, z);
    if (opts.dist !== undefined) o.dist = opts.dist;
    if (opts.yaw !== undefined) o.yaw = opts.yaw;
    if (opts.pitch !== undefined) o.pitch = opts.pitch;
    this.mode = opts.mode || 'tactical';
  }

  orbitBy(dyaw, dpitch) {
    const o = this.orbit;
    o.yaw += dyaw;
    o.pitch = clamp(o.pitch + dpitch, 0.2, 1.42);
  }

  zoom(factor) {
    this.orbit.dist = clamp(this.orbit.dist * factor, 6.5, 50);
  }

  /** Déplace le point visé (axes relatifs à l'écran). */
  pan(dx, dz) {
    const o = this.orbit;
    const sy = Math.sin(o.yaw);
    const cy = Math.cos(o.yaw);
    const rx = cy;
    const rz = -sy;
    const fx = -sy;
    const fz = -cy;
    o.goal.x = clamp(o.goal.x + rx * dx + fx * dz, -GRID_W / 2 - 3, GRID_W / 2 + 3);
    o.goal.z = clamp(o.goal.z + rz * dx + fz * dz, -GRID_D / 2 - 3, GRID_D / 2 + 3);
    if (this.mode !== 'tactical') this.mode = 'tactical';
  }

  setAim(unit, az, el, landing = null) {
    this.aim.landing = landing;
    this.aim.unit = unit;
    this.aim.az = az;
    this.aim.el = el;
    this.mode = 'aim';
  }

  toggleWide() {
    this.aim.wide = !this.aim.wide;
    return this.aim.wide;
  }

  follow(projectile) {
    this.followTarget = projectile;
    this.mode = 'follow';
  }

  /** Reste sur le point d'impact, sans à-coup (le yaw est repris depuis la caméra). */
  impact(x, y, z) {
    const o = this.orbit;
    o.yaw = Math.atan2(this.cur.x - x, this.cur.z - z);
    o.pitch = 0.5;
    o.dist = 15;
    o.goal.set(x, y, z);
    o.target.set(x, y, z);
    this.mode = 'impact';
  }

  shake(a) {
    if (this.reducedMotion) return;
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  update(dt) {
    this.time += dt;
    const o = this.orbit;
    let lam = 8;
    const pos = this._pos;
    const look = this._look;

    if (this.mode === 'aim' && this.aim.unit) {
      lam = 5.5;
      const u = this.aim.unit;
      const sc = u.cls.scale;
      const ex = u.base.x;
      const ey = u.base.y + 1.55 * sc;
      const ez = u.base.z;
      const az = this.aim.az;
      const el = this.aim.el;
      const dx = Math.sin(az);
      const dz = Math.cos(az);
      const rx = -Math.cos(az);
      const rz = Math.sin(az);
      if (this.aim.wide) {
        pos.set(ex - dx * 7 + rx * 6, ey + 7.5, ez - dz * 7 + rz * 6);
        look.set(ex + dx * 8, ey - 0.5, ez + dz * 8);
      } else {
        const back = 4.0 + el * 1.0;
        pos.set(ex - dx * back + rx * 1.0, ey + 1.3 + el * 1.6, ez - dz * back + rz * 1.0);
        const land = this.aim.landing;
        if (land) {
          look.set(ex + (land[0] - ex) * 0.6 - rx * 0.3, ey + (land[1] - ey) * 0.45 - 0.4, ez + (land[2] - ez) * 0.6 - rz * 0.3);
        } else {
          look.set(ex + dx * 12 - rx * 0.3, ey + Math.sin(el) * 5.8 - 0.2, ez + dz * 12 - rz * 0.3);
        }
      }
      this._avoidWalls(ex, ey, ez, pos);
    } else if (this.mode === 'follow' && this.followTarget) {
      lam = 9;
      const p = this.followTarget;
      const vx = p.s.vx;
      const vz = p.s.vz;
      const hl = Math.hypot(vx, vz);
      if (hl > 0.5) this.lastDir.set(vx / hl, 0, vz / hl);
      const d = this.lastDir;
      const back = p.ammoKey === 'giant' ? 7 : 5.2;
      pos.set(p.s.x - d.x * back - d.z * 1.6, p.s.y + 1.9 + back * 0.12, p.s.z - d.z * back + d.x * 1.6);
      look.set(p.s.x + p.s.vx * 0.14, p.s.y + p.s.vy * 0.1, p.s.z + p.s.vz * 0.14);
    } else {
      // tactique / impact / titre / victoire : orbite
      if (this.mode === 'title') {
        lam = 2.2;
        o.yaw = Math.sin(this.time * 0.11) * 0.8 + 0.05;
        o.pitch = 0.55 + Math.sin(this.time * 0.17) * 0.04;
        o.dist = 33 + Math.sin(this.time * 0.13) * 2.5;
        const sh = 8.5;
        o.target.set(-Math.cos(o.yaw) * sh, 1.2, Math.sin(o.yaw) * sh);
        o.goal.copy(o.target);
      } else if (this.mode === 'victory') {
        lam = 2.5;
        o.yaw += dt * 0.38;
        o.pitch = 0.27;
        o.dist = 11;
        o.target.lerp(o.goal, 1 - Math.exp(-3 * dt));
      } else {
        lam = this.mode === 'impact' ? 4.5 : 8;
        o.target.lerp(o.goal, 1 - Math.exp(-6 * dt));
      }
      const cp = Math.cos(o.pitch);
      pos.set(
        o.target.x + Math.sin(o.yaw) * cp * o.dist,
        o.target.y + Math.sin(o.pitch) * o.dist,
        o.target.z + Math.cos(o.yaw) * cp * o.dist,
      );
      look.copy(o.target);
    }

    // ne jamais passer sous le sol
    const cx = Math.floor(pos.x + GRID_W / 2);
    const cz = Math.floor(pos.z + GRID_D / 2);
    let floor = 0.6;
    if (cx >= 0 && cz >= 0 && cx < GRID_W && cz < GRID_D) floor = this.arena.surfaceH(cx, cz) + 0.7;
    if (pos.y < floor) pos.y = floor;

    const k = 1 - Math.exp(-lam * dt);
    this.cur.lerp(pos, k);
    this.look.lerp(look, 1 - Math.exp(-(lam + 2) * dt));

    this.camera.position.copy(this.cur);
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-5 * dt);
    }
    this.camera.lookAt(this.look);

    // en visée, décale le cadrage vers le haut : le lanceur reste visible au-dessus du panneau
    const tShift = this.mode === 'aim' ? 0.2 : 0;
    this.viewShift += (tShift - this.viewShift) * (1 - Math.exp(-6 * dt));
    if (this.viewShift > 0.003) {
      const a = this.camera.aspect;
      this.camera.setViewOffset(1000 * a, 1000, 0, this.viewShift * 1000, 1000 * a, 1000);
      this._vo = true;
    } else if (this._vo) {
      this.camera.clearViewOffset();
      this._vo = false;
    }
  }

  /** Raccourcit la caméra d'épaule si un bloc se trouve entre elle et le lanceur. */
  _avoidWalls(ex, ey, ez, pos) {
    const steps = 16;
    let last = 1;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = ex + (pos.x - ex) * t;
      const y = ey + (pos.y - ey) * t;
      const z = ez + (pos.z - ez) * t;
      if (this.arena.isSolidAt(x, y, z)) {
        last = (s - 1) / steps;
        break;
      }
    }
    if (last < 1) {
      const f = Math.max(0.28, last * 0.88);
      pos.x = ex + (pos.x - ex) * f;
      pos.z = ez + (pos.z - ez) * f;
      pos.y = ey + (pos.y - ey) * f + (1 - f) * 1.5;
    }
  }
}

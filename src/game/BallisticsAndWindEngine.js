// ============================================================================
//  BallisticsAndWindEngine — gravité + vent dynamique, projectiles à pas fixe
//  (5 sous-étapes / frame à 60 FPS), solveur de tir, arc prédictif lumineux.
// ============================================================================
import * as THREE from 'three';
import {
  AMMO,
  GRAVITY,
  WIND_ACCEL,
  MAX_WIND,
  GRID_W,
  GRID_D,
  clamp,
  bearingName,
} from './constants.js';

const SUB_H = 1 / 300; // 5 sous-étapes par frame à 60 FPS
const MAX_DOTS = 70;

let glowTex = null;
export function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.3, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

export class BallisticsAndWindEngine {
  constructor(scene, arena) {
    this.scene = scene;
    this.arena = arena;
    this.units = [];
    this.audio = null;
    this.onTrail = null;
    this.live = [];

    this.wind = { speed: 8, bearing: Math.PI * 0.25, dx: 0, dz: 0, strength: 0, name: '' };
    this.setWind(8, Math.PI * 0.25);

    this.sphereGeo = new THREE.SphereGeometry(1, 22, 16);
    this.mats = {
      classic: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
      ice: new THREE.MeshStandardMaterial({
        color: 0x9defff,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.82,
        emissive: 0x2aa6d8,
        emissiveIntensity: 0.6,
      }),
      giant: new THREE.MeshStandardMaterial({ color: 0xeef3ff, roughness: 1 }),
      avalanche: new THREE.MeshBasicMaterial({ color: 0xff3a2a }),
    };
    this.glowMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xff4a30,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // --- aperçu de trajectoire (sphères lumineuses) -------------------------
    this.dotGeo = new THREE.SphereGeometry(0.075, 10, 8);
    this.dotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      toneMapped: false,
    });
    this.dots = new THREE.InstancedMesh(this.dotGeo, this.dotMat, MAX_DOTS);
    this.dots.setColorAt(0, new THREE.Color(1, 1, 1));
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 20;
    this.dots.visible = false;
    scene.add(this.dots);

    this.ringGeo = new THREE.RingGeometry(0.9, 1, 56);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.discGeo = new THREE.CircleGeometry(0.9, 40);
    this.discGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.discMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.landing = new THREE.Group();
    this.ring = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.disc = new THREE.Mesh(this.discGeo, this.discMat);
    this.ring.renderOrder = 21;
    this.disc.renderOrder = 21;
    this.landing.add(this.ring, this.disc);
    this.landing.visible = false;
    scene.add(this.landing);
    this._d = new THREE.Object3D();
    this._c = new THREE.Color();
  }

  // ------------------------------------------------------------------ vent
  setWind(speed, bearing) {
    const w = this.wind;
    w.speed = speed;
    w.bearing = bearing;
    // le vent vient de `bearing` (0 = Nord = -z, π/2 = Est = +x) : il souffle vers l'opposé
    w.dx = -Math.sin(bearing);
    w.dz = Math.cos(bearing);
    w.strength = clamp(speed / MAX_WIND, 0, 1);
    w.name = bearingName(bearing);
  }

  rollWind(rng = Math.random) {
    const speed = Math.round(2 + rng() * (MAX_WIND - 2));
    const bearing = Math.floor(rng() * 8) * (Math.PI / 4);
    this.setWind(speed, bearing);
  }

  get windKmh() {
    return [this.wind.dx * this.wind.speed, this.wind.dz * this.wind.speed];
  }

  accelFor(ammo, windKmh) {
    const k = WIND_ACCEL * ammo.windFactor;
    return [windKmh[0] * k, windKmh[1] * k];
  }

  // ------------------------------------------------------------------ physique
  speedFor(power, ammo, speedMul = 1) {
    return ammo.speedMax * speedMul * (0.18 + 0.82 * power);
  }

  launchVelocity(az, el, power, ammoKey, speedMul = 1) {
    const v = this.speedFor(power, AMMO[ammoKey], speedMul);
    const ce = Math.cos(el);
    return [v * ce * Math.sin(az), v * Math.sin(el), v * ce * Math.cos(az)];
  }

  /** Un pas d'intégration exact (accélération constante) + collisions. */
  _step(s, h, ax, g, az, ammo, units, shooter) {
    const px = s.x;
    const py = s.y;
    const pz = s.z;
    s.x += s.vx * h + 0.5 * ax * h * h;
    s.y += s.vy * h - 0.5 * g * h * h;
    s.z += s.vz * h + 0.5 * az * h * h;
    s.vx += ax * h;
    s.vy -= g * h;
    s.vz += az * h;
    s.t += h;

    // --- unités ---
    for (let i = 0; i < units.length; i++) {
      const u = units[i];
      if (!u.alive) continue;
      if (u === shooter && s.t < 0.35) continue;
      const p = u.group.position;
      const hr = u.hitRadius + ammo.radius;
      const dx = s.x - p.x;
      const dz = s.z - p.z;
      if (dx * dx + dz * dz > hr * hr) continue;
      const y0 = p.y + 0.05;
      const y1 = p.y + u.hitHeight;
      if (s.y >= y0 - ammo.radius && s.y <= y1 + ammo.radius) {
        return { kind: 'unit', unit: u, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, t: s.t };
      }
    }

    // --- terrain ---
    const a = this.arena;
    if (a.isSolidAt(s.x, s.y, s.z)) {
      const cx = Math.floor(s.x + GRID_W / 2);
      const cz = Math.floor(s.z + GRID_D / 2);
      const hit = {
        kind: 'ground',
        x: (px + s.x) / 2,
        y: (py + s.y) / 2,
        z: (pz + s.z) / 2,
        vx: s.vx,
        vy: s.vy,
        vz: s.vz,
        t: s.t,
        cx,
        cz,
      };
      if (cx < 0 || cz < 0 || cx >= GRID_W || cz >= GRID_D) {
        hit.kind = 'out';
        hit.y = Math.max(0, s.y);
        return hit;
      }
      const i = cz * GRID_W + cx;
      if (a.obstacle[i]) {
        hit.kind = 'obstacle';
        return hit;
      }
      const base = a.base[i];
      const len = a.stacks[i].length;
      const k = Math.floor(s.y - base);
      if (len > 0 && k >= 0) {
        hit.kind = 'block';
        hit.blockIndex = clamp(k, 0, len - 1);
      } else {
        hit.y = a.surfaceH(cx, cz);
      }
      return hit;
    }
    return null;
  }

  /**
   * Simule une trajectoire complète.
   * opts: { units, shooter, windKmh, record, step, maxTime }
   */
  simulate(origin, vel, ammoKey, opts = {}) {
    const ammo = AMMO[ammoKey];
    const g = GRAVITY * ammo.gravMul;
    const wk = opts.windKmh || this.windKmh;
    const [ax, az] = this.accelFor(ammo, wk);
    const units = opts.units || this.units;
    const shooter = opts.shooter || null;
    const h = opts.step || 0.01;
    const maxT = opts.maxTime || 7;
    const s = { x: origin[0], y: origin[1], z: origin[2], vx: vel[0], vy: vel[1], vz: vel[2], t: 0 };
    const pts = opts.record ? [s.x, s.y, s.z] : null;
    let hit = null;
    let n = 0;
    while (s.t < maxT) {
      hit = this._step(s, h, ax, g, az, ammo, units, shooter);
      if (pts && n++ % 2 === 0) pts.push(s.x, s.y, s.z);
      if (hit) break;
      if (s.y < -3) break;
    }
    if (!hit) {
      hit = { kind: 'out', x: s.x, y: Math.max(0, s.y), z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, t: s.t };
    }
    if (pts) pts.push(hit.x, hit.y, hit.z);
    return { hit, points: pts };
  }

  /** Atterrissage analytique à la hauteur targetY (sans collisions). */
  landingAt(origin, vel, ammoKey, targetY, windKmh) {
    const ammo = AMMO[ammoKey];
    const g = GRAVITY * ammo.gravMul;
    const [ax, az] = this.accelFor(ammo, windKmh || this.windKmh);
    const disc = vel[1] * vel[1] - 2 * g * (targetY - origin[1]);
    if (disc < 0) return null;
    const t = (vel[1] + Math.sqrt(disc)) / g;
    return {
      x: origin[0] + vel[0] * t + 0.5 * ax * t * t,
      z: origin[2] + vel[2] * t + 0.5 * az * t * t,
      t,
    };
  }

  /** Résout azimut + puissance pour toucher `target` avec une élévation donnée. */
  solve(origin, target, ammoKey, elevation, windKmh, speedMul = 1) {
    const ammo = AMMO[ammoKey];
    const g = GRAVITY * ammo.gravMul;
    const dx = target[0] - origin[0];
    const dz = target[2] - origin[2];
    const dist = Math.hypot(dx, dz);
    let az = Math.atan2(dx, dz);
    const sin2 = Math.max(0.05, Math.sin(2 * elevation));
    let v = Math.sqrt((g * Math.max(dist, 0.5)) / sin2);
    const vMax = ammo.speedMax * speedMul;
    let power = clamp((v / vMax - 0.18) / 0.82, 0.02, 1.3);
    let ok = false;
    for (let it = 0; it < 18; it++) {
      const vel = this.launchVelocity(az, elevation, power, ammoKey, speedMul);
      const L = this.landingAt(origin, vel, ammoKey, target[1], windKmh);
      if (!L) {
        power *= 1.08;
        continue;
      }
      const ex = target[0] - L.x;
      const ez = target[2] - L.z;
      if (Math.abs(ex) < 0.02 && Math.abs(ez) < 0.02) {
        ok = true;
        break;
      }
      const Lr = Math.max(0.3, Math.hypot(L.x - origin[0], L.z - origin[2]));
      const Tr = Math.max(0.3, Math.hypot(target[0] - origin[0], target[2] - origin[2]));
      const lat = ex * Math.cos(az) - ez * Math.sin(az);
      az += lat / Lr;
      v = this.speedFor(power, ammo, speedMul) * Math.pow(Tr / Lr, 0.46);
      power = (v / vMax - 0.18) / 0.82;
      if (power > 1.4) break;
    }
    if (!ok) {
      const vel = this.launchVelocity(az, elevation, power, ammoKey, speedMul);
      const L = this.landingAt(origin, vel, ammoKey, target[1], windKmh);
      ok = !!L && Math.hypot(target[0] - L.x, target[2] - L.z) < 0.25;
    }
    if (power > 1.0001 || power < 0.0) ok = false;
    return { ok, az, el: elevation, power: clamp(power, 0, 1) };
  }

  // ------------------------------------------------------------------ projectiles vivants
  launch({ origin, vel, ammoKey, shooter }) {
    const ammo = AMMO[ammoKey];
    const mesh = new THREE.Mesh(this.sphereGeo, this.mats[ammoKey]);
    mesh.scale.setScalar(ammo.radius * (ammoKey === 'giant' ? 1 : 1.15));
    mesh.castShadow = true;
    mesh.position.set(origin[0], origin[1], origin[2]);
    if (ammoKey === 'avalanche') {
      const glow = new THREE.Sprite(this.glowMat);
      glow.scale.setScalar(5);
      mesh.add(glow);
    }
    this.scene.add(mesh);
    const [ax, az] = this.accelFor(ammo, this.windKmh);
    const p = {
      ammoKey,
      ammo,
      shooter,
      mesh,
      alive: true,
      s: { x: origin[0], y: origin[1], z: origin[2], vx: vel[0], vy: vel[1], vz: vel[2], t: 0 },
      ax,
      az,
      g: GRAVITY * ammo.gravMul,
      acc: 0,
      trailT: 0,
      spin: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      whoosh: this.audio ? this.audio.startWhoosh(ammoKey === 'giant') : null,
      pos: mesh.position,
      resolve: null,
      result: null,
    };
    p.promise = new Promise((res) => (p.resolve = res));
    this.live.push(p);
    return p;
  }

  _finish(p, hit) {
    if (!p.alive) return;
    p.alive = false;
    p.result = hit;
    this.scene.remove(p.mesh);
    p.mesh.traverse((o) => {
      if (o.isSprite) o.removeFromParent();
    });
    if (p.whoosh) p.whoosh.stop();
    const i = this.live.indexOf(p);
    if (i >= 0) this.live.splice(i, 1);
    p.resolve(hit);
  }

  firstLive() {
    return this.live.length ? this.live[0] : null;
  }

  update(dt) {
    const step = Math.min(dt, 0.05);
    for (let k = this.live.length - 1; k >= 0; k--) {
      const p = this.live[k];
      if (!p) continue;
      p.acc += step;
      while (p.acc >= SUB_H && p.alive) {
        p.acc -= SUB_H;
        const hit = this._step(p.s, SUB_H, p.ax, p.g, p.az, p.ammo, this.units, p.shooter);
        if (hit) {
          this._finish(p, hit);
          break;
        }
        if (p.s.t > 9 || p.s.y < -4) {
          this._finish(p, {
            kind: 'out',
            x: p.s.x,
            y: Math.max(0, p.s.y),
            z: p.s.z,
            vx: p.s.vx,
            vy: p.s.vy,
            vz: p.s.vz,
            t: p.s.t,
          });
          break;
        }
      }
      if (!p.alive) continue;
      p.mesh.position.set(p.s.x, p.s.y, p.s.z);
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      const speed = Math.hypot(p.s.vx, p.s.vy, p.s.vz);
      if (p.whoosh) p.whoosh.update(p.s.y, speed);
      p.trailT += dt;
      if (p.trailT > 0.035) {
        p.trailT = 0;
        if (this.onTrail) this.onTrail(p);
      }
    }
  }

  // ------------------------------------------------------------------ aperçu
  /** points: tableau plat [x,y,z,...] ; kind: 'enemy' | 'ally' | 'block' | 'ground' */
  showPreview(points, hit, radius, kind, time) {
    const dots = this.dots;
    const d = this._d;
    let n = 0;
    let acc = 0.0;
    const spacing = 0.62;
    let px = points[0];
    let py = points[1];
    let pz = points[2];
    const total = points.length / 3;
    for (let i = 1; i < total && n < MAX_DOTS; i++) {
      const x = points[i * 3];
      const y = points[i * 3 + 1];
      const z = points[i * 3 + 2];
      acc += Math.hypot(x - px, y - py, z - pz);
      px = x;
      py = y;
      pz = z;
      if (acc >= spacing) {
        acc = 0;
        const pulse = 1 + 0.35 * Math.sin(time * 9 - n * 0.55);
        d.position.set(x, y, z);
        d.scale.setScalar(pulse);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        dots.setMatrixAt(n, d.matrix);
        const f = Math.min(1, n / 28);
        this._c.setRGB(1, 0.86 + 0.14 * f, 0.35 + 0.65 * f);
        dots.setColorAt(n, this._c);
        n++;
      }
    }
    dots.count = n;
    dots.instanceMatrix.needsUpdate = true;
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
    dots.visible = true;

    const L = this.landing;
    L.visible = true;
    L.position.set(hit.x, hit.y + 0.06, hit.z);
    L.scale.set(radius, 1, radius);
    const col = kind === 'enemy' ? 0xff4a3a : kind === 'ally' ? 0x4aff88 : kind === 'block' ? 0xffd04a : 0xffffff;
    this.ringMat.color.setHex(col);
    this.discMat.color.setHex(col);
  }

  hidePreview() {
    this.dots.visible = false;
    this.landing.visible = false;
  }

  dispose() {
    this.live.forEach((p) => {
      this.scene.remove(p.mesh);
      if (p.whoosh) p.whoosh.stop();
    });
    this.live = [];
    this.scene.remove(this.dots);
    this.scene.remove(this.landing);
    this.dots.dispose();
    this.sphereGeo.dispose();
    this.dotGeo.dispose();
    this.dotMat.dispose();
    this.ringGeo.dispose();
    this.discGeo.dispose();
    this.ringMat.dispose();
    this.discMat.dispose();
    this.glowMat.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}

// ============================================================================
//  VoxelSnowGrid — rendu 100 % InstancedMesh des blocs de neige / glace,
//  des reliefs et des débris physiques (cubes qui rebondissent puis fondent).
// ============================================================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GRID_W, GRID_D, MAX_STACK, cellToWorldX, cellToWorldZ } from './constants.js';

const SNOW_CAP = GRID_W * GRID_D * MAX_STACK + 128;
const ICE_CAP = 900;
const HILL_CAP = GRID_W * GRID_D;
const DEBRIS_CAP = 900;

export class VoxelSnowGrid {
  constructor(scene, arena) {
    this.scene = scene;
    this.arena = arena;
    this.dirty = true;

    this._dummy = new THREE.Object3D();
    this._col = new THREE.Color();

    // --- blocs ---------------------------------------------------------------
    const geo = new RoundedBoxGeometry(1, 1, 1, 2, 0.09);
    this.blockGeo = geo;
    this.snowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    this.iceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.84,
      emissive: 0x1d5e86,
      emissiveIntensity: 0.4,
    });
    this.snow = this._makeInstanced(geo, this.snowMat, SNOW_CAP);
    this.ice = this._makeInstanced(geo, this.iceMat, ICE_CAP);

    // --- reliefs (sol surélevé) ---------------------------------------------
    this.hillGeo = new THREE.BoxGeometry(1, 1, 1);
    this.hillMat = new THREE.MeshStandardMaterial({ color: 0xf6f9ff, roughness: 0.97 });
    this.hills = this._makeInstanced(this.hillGeo, this.hillMat, HILL_CAP);

    // --- débris --------------------------------------------------------------
    this.debrisGeo = new THREE.BoxGeometry(1, 1, 1);
    this.debrisMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
    this.debris = this._makeInstanced(this.debrisGeo, this.debrisMat, DEBRIS_CAP);
    this.debris.count = DEBRIS_CAP;
    const N = DEBRIS_CAP;
    this.d = {
      x: new Float32Array(N),
      y: new Float32Array(N),
      z: new Float32Array(N),
      vx: new Float32Array(N),
      vy: new Float32Array(N),
      vz: new Float32Array(N),
      rx: new Float32Array(N),
      ry: new Float32Array(N),
      rz: new Float32Array(N),
      sp: new Float32Array(N),
      life: new Float32Array(N),
      max: new Float32Array(N),
      size: new Float32Array(N),
    };
    this.debrisHead = 0;
    this.debrisActive = 0;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < N; i++) {
      this.debris.setMatrixAt(i, zero);
      this.debris.setColorAt(i, this._col.setRGB(1, 1, 1));
    }
    this.debris.instanceMatrix.needsUpdate = true;
    this.debris.instanceColor.needsUpdate = true;
  }

  _makeInstanced(geo, mat, cap) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, this._col.setRGB(1, 1, 1));
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    this.scene.add(m);
    return m;
  }

  markDirty() {
    this.dirty = true;
  }

  /** Reconstruit les reliefs (sol surélevé), appelé au chargement de carte. */
  rebuildStatic() {
    const a = this.arena;
    const d = this._dummy;
    let n = 0;
    for (let cz = 0; cz < GRID_D; cz++) {
      for (let cx = 0; cx < GRID_W; cx++) {
        const h = a.base[cz * GRID_W + cx];
        if (h <= 0) continue;
        d.position.set(cellToWorldX(cx), h / 2 - 0.001, cellToWorldZ(cz));
        d.scale.set(1.0, h, 1.0);
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        this.hills.setMatrixAt(n, d.matrix);
        const v = 0.95 + ((cx * 7 + cz * 13) % 5) * 0.012;
        this.hills.setColorAt(n, this._col.setRGB(v, v, 1));
        n++;
      }
    }
    this.hills.count = n;
    this.hills.instanceMatrix.needsUpdate = true;
    if (this.hills.instanceColor) this.hills.instanceColor.needsUpdate = true;
    this.dirty = true;
  }

  // ------------------------------------------------------------------ debris
  spawnDebris(x, y, z, count = 8, opts = {}) {
    const { ice = false, power = 1, spread = 0.35 } = opts;
    const d = this.d;
    for (let k = 0; k < count; k++) {
      const i = this.debrisHead;
      this.debrisHead = (this.debrisHead + 1) % DEBRIS_CAP;
      d.x[i] = x + (Math.random() - 0.5) * spread * 2;
      d.y[i] = y + (Math.random() - 0.5) * spread;
      d.z[i] = z + (Math.random() - 0.5) * spread * 2;
      const ang = Math.random() * Math.PI * 2;
      const sp = (1.2 + Math.random() * 3.2) * power;
      d.vx[i] = Math.cos(ang) * sp;
      d.vz[i] = Math.sin(ang) * sp;
      d.vy[i] = (2.2 + Math.random() * 4.2) * power;
      d.rx[i] = Math.random() * 6;
      d.ry[i] = Math.random() * 6;
      d.rz[i] = Math.random() * 6;
      d.sp[i] = (Math.random() - 0.5) * 14;
      d.max[i] = 1.4 + Math.random() * 1.6;
      d.life[i] = d.max[i];
      d.size[i] = 0.1 + Math.random() * 0.13;
      if (ice) this.debris.setColorAt(i, this._col.setRGB(0.55, 0.9, 1));
      else {
        const v = 0.9 + Math.random() * 0.1;
        this.debris.setColorAt(i, this._col.setRGB(v, v, 1));
      }
    }
    this.debrisActive = DEBRIS_CAP; // forcer une passe complète
    this.debris.instanceColor.needsUpdate = true;
  }

  _updateDebris(dt) {
    if (this.debrisActive <= 0) return;
    const d = this.d;
    const a = this.arena;
    const dum = this._dummy;
    let alive = 0;
    for (let i = 0; i < DEBRIS_CAP; i++) {
      if (d.life[i] <= 0) {
        if (d.size[i] !== 0) {
          d.size[i] = 0;
          dum.position.set(0, -50, 0);
          dum.scale.set(0, 0, 0);
          dum.updateMatrix();
          this.debris.setMatrixAt(i, dum.matrix);
        }
        continue;
      }
      alive++;
      d.life[i] -= dt;
      d.vy[i] -= 18 * dt;
      d.x[i] += d.vx[i] * dt;
      d.y[i] += d.vy[i] * dt;
      d.z[i] += d.vz[i] * dt;
      d.rx[i] += d.sp[i] * dt;
      d.rz[i] += d.sp[i] * 0.7 * dt;
      const cx = Math.floor(d.x[i] + GRID_W / 2);
      const cz = Math.floor(d.z[i] + GRID_D / 2);
      const inB = cx >= 0 && cz >= 0 && cx < GRID_W && cz < GRID_D;
      const gy = inB ? a.surfaceH(cx, cz) : 0;
      const half = d.size[i] * 0.5;
      if (d.y[i] - half < gy) {
        d.y[i] = gy + half;
        if (Math.abs(d.vy[i]) > 1.2) {
          d.vy[i] = -d.vy[i] * 0.4;
          d.vx[i] *= 0.7;
          d.vz[i] *= 0.7;
          d.sp[i] *= 0.6;
        } else {
          d.vy[i] = 0;
          d.vx[i] *= 0.85;
          d.vz[i] *= 0.85;
          d.sp[i] *= 0.8;
        }
      }
      const melt = Math.min(1, d.life[i] / 0.55);
      const s = d.size[i] * melt;
      dum.position.set(d.x[i], d.y[i], d.z[i]);
      dum.rotation.set(d.rx[i], d.ry[i], d.rz[i]);
      dum.scale.set(s, s, s);
      dum.updateMatrix();
      this.debris.setMatrixAt(i, dum.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
    this.debrisActive = alive;
  }

  // ------------------------------------------------------------------ blocs
  _rebuildBlocks(dt) {
    const a = this.arena;
    const d = this._dummy;
    d.rotation.set(0, 0, 0);
    let ns = 0;
    let ni = 0;
    let active = false;
    for (let cz = 0; cz < GRID_D; cz++) {
      for (let cx = 0; cx < GRID_W; cx++) {
        const i = cz * GRID_W + cx;
        const st = a.stacks[i];
        if (!st.length) continue;
        const base = a.base[i];
        const wx = cellToWorldX(cx);
        const wz = cellToWorldZ(cz);
        for (let k = 0; k < st.length; k++) {
          const b = st[k];
          if (b.pop > 0) {
            b.pop = Math.max(0, b.pop - dt * 3.2);
            active = true;
          }
          let dy = 0;
          if (b.drop > 0) {
            b.dv += 28 * dt;
            b.drop -= b.dv * dt;
            if (b.drop <= 0) {
              b.drop = 0;
              b.dv = 0;
            } else {
              active = true;
              dy = b.drop;
            }
          }
          const s = 0.988 * (1 - 0.45 * b.pop * b.pop);
          d.position.set(wx, base + k + 0.5 + dy, wz);
          d.scale.set(s, s, s);
          d.updateMatrix();
          if (b.t === 1) {
            if (ni >= ICE_CAP) continue;
            this.ice.setMatrixAt(ni, d.matrix);
            if (b.hp < b.max) this._col.setRGB(0.55, 0.72, 0.82);
            else {
              const v = 0.82 + b.v * 0.18;
              this._col.setRGB(v * 0.85, v, 1);
            }
            this.ice.setColorAt(ni, this._col);
            ni++;
          } else {
            if (ns >= SNOW_CAP) continue;
            this.snow.setMatrixAt(ns, d.matrix);
            const v = 0.93 + b.v * 0.07;
            this._col.setRGB(v, v, Math.min(1, v + 0.03));
            this.snow.setColorAt(ns, this._col);
            ns++;
          }
        }
      }
    }
    this.snow.count = ns;
    this.ice.count = ni;
    this.snow.instanceMatrix.needsUpdate = true;
    this.ice.instanceMatrix.needsUpdate = true;
    if (this.snow.instanceColor) this.snow.instanceColor.needsUpdate = true;
    if (this.ice.instanceColor) this.ice.instanceColor.needsUpdate = true;
    this.dirty = active;
  }

  update(dt) {
    if (this.dirty) this._rebuildBlocks(dt);
    this._updateDebris(dt);
  }

  dispose() {
    [this.snow, this.ice, this.hills, this.debris].forEach((m) => {
      this.scene.remove(m);
      m.dispose();
    });
    this.blockGeo.dispose();
    this.hillGeo.dispose();
    this.debrisGeo.dispose();
    this.snowMat.dispose();
    this.iceMat.dispose();
    this.hillMat.dispose();
    this.debrisMat.dispose();
  }
}

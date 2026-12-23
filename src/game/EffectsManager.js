// ============================================================================
//  EffectsManager — particules instanciées (nuages de neige, éclats de glace,
//  fumée de fusée, confettis). Pool circulaire : zéro allocation en jeu.
// ============================================================================
import * as THREE from 'three';

const CAP = 700;

export class EffectsManager {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.IcosahedronGeometry(0.5, 1);
    this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, CAP);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._col = new THREE.Color();
    this._d = new THREE.Object3D();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < CAP; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, this._col.setRGB(1, 1, 1));
    }
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
    this.p = {
      x: new Float32Array(CAP),
      y: new Float32Array(CAP),
      z: new Float32Array(CAP),
      vx: new Float32Array(CAP),
      vy: new Float32Array(CAP),
      vz: new Float32Array(CAP),
      life: new Float32Array(CAP),
      max: new Float32Array(CAP),
      size: new Float32Array(CAP),
      grav: new Float32Array(CAP),
      drag: new Float32Array(CAP),
      grow: new Float32Array(CAP),
    };
    this.head = 0;
    this.active = 0;
  }

  _emit(x, y, z, vx, vy, vz, size, life, grav, drag, grow, r, g, b) {
    const p = this.p;
    const i = this.head;
    this.head = (this.head + 1) % CAP;
    p.x[i] = x;
    p.y[i] = y;
    p.z[i] = z;
    p.vx[i] = vx;
    p.vy[i] = vy;
    p.vz[i] = vz;
    p.size[i] = size;
    p.life[i] = life;
    p.max[i] = life;
    p.grav[i] = grav;
    p.drag[i] = drag;
    p.grow[i] = grow;
    this.mesh.setColorAt(i, this._col.setRGB(r, g, b));
    this.active = CAP;
  }

  /** Nuage de neige à l'impact. */
  puff(x, y, z, { count = 10, speed = 2.2, size = 0.28, life = 0.7, up = 1.8, color = [1, 1, 1] } = {}) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.8);
      this._emit(
        x,
        y,
        z,
        Math.cos(a) * s,
        Math.random() * up + 0.4,
        Math.sin(a) * s,
        size * (0.6 + Math.random() * 0.8),
        life * (0.7 + Math.random() * 0.6),
        5,
        2.2,
        1.4,
        color[0],
        color[1],
        color[2],
      );
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  shards(x, y, z, count = 14) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 2 + Math.random() * 4;
      this._emit(
        x,
        y,
        z,
        Math.cos(a) * s,
        2 + Math.random() * 4,
        Math.sin(a) * s,
        0.12 + Math.random() * 0.1,
        0.8 + Math.random() * 0.5,
        16,
        0.6,
        0.4,
        0.55,
        0.92,
        1,
      );
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  smoke(x, y, z, color = [1, 0.25, 0.18], size = 0.32) {
    this._emit(
      x + (Math.random() - 0.5) * 0.2,
      y,
      z + (Math.random() - 0.5) * 0.2,
      (Math.random() - 0.5) * 0.5,
      0.4 + Math.random() * 0.5,
      (Math.random() - 0.5) * 0.5,
      size,
      1.3 + Math.random() * 0.6,
      -0.3,
      0.8,
      1.8,
      color[0],
      color[1],
      color[2],
    );
    this.mesh.instanceColor.needsUpdate = true;
  }

  sparkle(x, y, z, color = [0.7, 0.95, 1]) {
    this._emit(
      x,
      y,
      z,
      (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 0.8,
      (Math.random() - 0.5) * 0.8,
      0.1,
      0.45,
      0,
      1,
      -0.6,
      color[0],
      color[1],
      color[2],
    );
    this.mesh.instanceColor.needsUpdate = true;
  }

  confetti(x, y, z, count = 40, palette = [[1, 0.2, 0.2], [1, 0.85, 0.2], [0.3, 0.8, 1], [1, 1, 1]]) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1 + Math.random() * 4.5;
      const c = palette[Math.floor(Math.random() * palette.length)];
      this._emit(
        x,
        y,
        z,
        Math.cos(a) * s,
        5 + Math.random() * 6,
        Math.sin(a) * s,
        0.13 + Math.random() * 0.1,
        2.4 + Math.random() * 1.4,
        9,
        0.25,
        0,
        c[0],
        c[1],
        c[2],
      );
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  /** Pluie de neige de l'avalanche : gros cubes qui tombent du ciel. */
  avalancheRain(x0, z0, w, d, count = 70) {
    for (let k = 0; k < count; k++) {
      const x = x0 + Math.random() * w;
      const z = z0 + Math.random() * d;
      this._emit(
        x,
        10 + Math.random() * 9,
        z,
        (Math.random() - 0.5) * 0.6,
        -6 - Math.random() * 6,
        (Math.random() - 0.5) * 0.6,
        0.5 + Math.random() * 0.7,
        1.6 + Math.random() * 0.5,
        6,
        0.1,
        0,
        0.95,
        0.97,
        1,
      );
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    if (this.active <= 0) return;
    const p = this.p;
    const d = this._d;
    let alive = 0;
    for (let i = 0; i < CAP; i++) {
      if (p.life[i] <= 0) {
        if (p.size[i] > 0) {
          p.size[i] = 0;
          d.position.set(0, -50, 0);
          d.scale.set(0, 0, 0);
          d.updateMatrix();
          this.mesh.setMatrixAt(i, d.matrix);
        }
        continue;
      }
      alive++;
      p.life[i] -= dt;
      const dr = Math.exp(-p.drag[i] * dt);
      p.vx[i] *= dr;
      p.vz[i] *= dr;
      p.vy[i] = p.vy[i] * (p.grav[i] < 0 ? dr : 1) - p.grav[i] * dt;
      p.x[i] += p.vx[i] * dt;
      p.y[i] += p.vy[i] * dt;
      p.z[i] += p.vz[i] * dt;
      if (p.y[i] < 0.02 && p.grav[i] > 0) {
        p.y[i] = 0.02;
        p.vy[i] = 0;
      }
      const t = 1 - p.life[i] / p.max[i];
      let s;
      if (p.grow[i] >= 0) s = p.size[i] * (1 + p.grow[i] * t) * (1 - t * t);
      else s = p.size[i] * (1 + p.grow[i] * t) * (1 - t);
      d.position.set(p.x[i], p.y[i], p.z[i]);
      d.scale.setScalar(Math.max(0.0001, s));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.active = alive;
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ============================================================================
//  VoxelArenaManager — grille 3D logique : reliefs, blocs destructibles,
//  couverts façon XCOM, construction, effondrement, pathfinding A*.
// ============================================================================
import {
  GRID_W,
  GRID_D,
  MAX_STACK,
  DIRS8,
  cellToWorldX,
  cellToWorldZ,
  inBounds,
  dirIndex,
  mulberry32,
} from './constants.js';
import { VoxelSnowGrid } from './VoxelSnowGrid.js';

const TREE_HEIGHT = 6.5;

const makeBlock = (t) => ({
  t,
  hp: t === 1 ? 2 : 1,
  max: t === 1 ? 2 : 1,
  v: Math.random(),
  pop: 0,
  drop: 0,
  dv: 0,
});

export class VoxelArenaManager {
  constructor(scene) {
    this.W = GRID_W;
    this.D = GRID_D;
    const n = this.W * this.D;
    this.base = new Uint8Array(n);
    this.stacks = Array.from({ length: n }, () => []);
    this.obstacle = new Uint8Array(n);
    this.navBlocked = new Uint8Array(n);
    this.occupant = new Array(n).fill(null);
    this.treeCells = [];
    this.flagCells = [];
    this.sock = { cx: 11, cz: 8, y: 0 };
    this.spawns = {};
    this.mapId = null;
    this.onBlockDestroyed = null;
    this.grid = new VoxelSnowGrid(scene, this);
  }

  // ------------------------------------------------------------------ accès
  idx(cx, cz) {
    return cz * this.W + cx;
  }

  inBounds(cx, cz) {
    return inBounds(cx, cz);
  }

  surfaceH(cx, cz) {
    const i = cz * this.W + cx;
    return this.base[i] + this.stacks[i].length;
  }

  isObstacle(cx, cz) {
    return !!this.obstacle[cz * this.W + cx];
  }

  getStack(cx, cz) {
    return this.stacks[cz * this.W + cx];
  }

  setOccupant(cx, cz, u) {
    this.occupant[cz * this.W + cx] = u;
  }

  getOccupant(cx, cz) {
    return this.occupant[cz * this.W + cx];
  }

  isSolidAt(x, y, z) {
    const cx = Math.floor(x + this.W / 2);
    const cz = Math.floor(z + this.D / 2);
    if (cx < 0 || cz < 0 || cx >= this.W || cz >= this.D) return y < 0;
    const i = cz * this.W + cx;
    if (this.obstacle[i]) return y < TREE_HEIGHT;
    return y < this.base[i] + this.stacks[i].length;
  }

  // ------------------------------------------------------------------ cartes
  reset() {
    this.base.fill(0);
    this.obstacle.fill(0);
    this.navBlocked.fill(0);
    this.occupant.fill(null);
    for (let i = 0; i < this.stacks.length; i++) this.stacks[i].length = 0;
    this.treeCells = [];
    this.flagCells = [];
    this.grid.debrisHead = 0;
    this.grid.d.life.fill(0);
    this.grid.d.size.fill(1);
    this.grid.debrisActive = 1;
  }

  _push(cx, cz, type = 0) {
    if (!inBounds(cx, cz)) return false;
    const st = this.stacks[cz * this.W + cx];
    if (st.length >= MAX_STACK) return false;
    st.push(makeBlock(type));
    return true;
  }

  loadMap(mapId) {
    this.reset();
    this.mapId = mapId;
    const W = this.W;
    const put = (cx, cz, h, type = 0) => {
      for (let i = 0; i < h; i++) this._push(cx, cz, type);
    };
    const both = (cx, cz, h, type = 0) => {
      put(cx, cz, h, type);
      put(W - 1 - cx, cz, h, type);
    };
    const bothIce = (cx, cz, h) => {
      for (let i = 0; i < h; i++) {
        const t = i === h - 1 && h >= 2 ? 0 : 1;
        this._push(cx, cz, t);
        this._push(W - 1 - cx, cz, t);
      }
    };
    const fortList = (list, fn) => list.forEach(([cx, cz, h]) => fn(cx, cz, h));

    // flags : poteaux plantés près des forts
    this.flagCells = [
      { cx: 6, cz: 1, team: 0 },
      { cx: 6, cz: 16, team: 0 },
      { cx: W - 1 - 6, cz: 1, team: 1 },
      { cx: W - 1 - 6, cz: 16, team: 1 },
    ];

    const centerCells = [
      [11, 8],
      [12, 8],
      [11, 9],
      [12, 9],
    ];

    if (mapId === 'schoolyard') {
      fortList(
        [
          [7, 2, 2], [7, 3, 2], [7, 4, 3], [7, 5, 2], [7, 6, 1],
          [6, 2, 2], [5, 2, 2], [6, 6, 1], [5, 6, 1], [4, 2, 3], [6, 3, 1],
          [7, 11, 1], [7, 12, 2], [7, 13, 2], [7, 14, 2], [7, 15, 2],
          [6, 11, 1], [5, 11, 1], [6, 15, 2], [5, 15, 2], [4, 15, 3], [6, 14, 1],
        ],
        both,
      );
      fortList(
        [
          [9, 7, 1], [9, 8, 2], [9, 9, 2], [9, 10, 1], [10, 4, 1], [10, 13, 1],
          [8, 1, 1], [8, 16, 1], [10, 6, 2], [10, 11, 2], [11, 2, 1], [11, 15, 1],
          [13 - 3, 3, 1],
        ],
        both,
      );
      centerCells.forEach(([cx, cz]) => put(cx, cz, 1));
      this.spawns = {
        tank: { cx: 5, cz: 4 },
        sniper: { cx: 4, cz: 12 },
        builder: { cx: 5, cz: 13 },
        scout: { cx: 4, cz: 8 },
      };
    } else if (mapId === 'pines') {
      fortList(
        [
          [7, 3, 2], [7, 4, 2], [7, 5, 2], [6, 3, 2], [5, 3, 2], [6, 5, 1], [5, 5, 1], [4, 3, 1],
          [7, 12, 2], [7, 13, 2], [7, 14, 2], [6, 14, 2], [5, 14, 2], [6, 12, 1], [5, 12, 1], [4, 14, 1],
        ],
        both,
      );
      const trees = [[10, 1], [9, 4], [11, 6], [10, 10], [9, 13], [11, 15], [8, 7], [8, 10]];
      trees.forEach(([cx, cz]) => {
        [cx, W - 1 - cx].forEach((x) => {
          const i = cz * W + x;
          this.obstacle[i] = 1;
          this.treeCells.push({ cx: x, cz });
        });
      });
      centerCells.forEach(([cx, cz]) => put(cx, cz, 1));
      const rng = mulberry32(7);
      for (let n = 0; n < 9; n++) {
        const cx = 8 + Math.floor(rng() * 4);
        const cz = 1 + Math.floor(rng() * 16);
        const h = 1 + (rng() < 0.4 ? 1 : 0);
        const c2 = W - 1 - cx;
        const free = (x) =>
          !this.obstacle[cz * W + x] && !this.stacks[cz * W + x].length && !(cz >= 8 && cz <= 9 && (x === 11 || x === 12));
        if (free(cx) && free(c2)) both(cx, cz, h);
      }
      this.spawns = {
        tank: { cx: 5, cz: 4 },
        sniper: { cx: 5, cz: 13 },
        builder: { cx: 4, cz: 12 },
        scout: { cx: 4, cz: 8 },
      };
    } else {
      // glacier : colline centrale + forts de glace
      for (let cz = 0; cz < this.D; cz++) {
        for (let cx = 0; cx < W; cx++) {
          const ex = (cx - 11.5) / 4.3;
          const ez = (cz - 8.5) / 5.2;
          if (ex * ex + ez * ez < 1) this.base[cz * W + cx] = 1;
        }
      }
      [[8, 1], [9, 1], [8, 2], [8, 16], [9, 16], [8, 15]].forEach(([cx, cz]) => {
        this.base[cz * W + cx] = 1;
        this.base[cz * W + (W - 1 - cx)] = 1;
      });
      fortList(
        [
          [7, 2, 2], [7, 3, 2], [7, 4, 3], [7, 5, 2], [7, 6, 2],
          [6, 2, 2], [5, 2, 2], [6, 6, 1], [5, 6, 1], [4, 2, 3],
          [7, 11, 2], [7, 12, 2], [7, 13, 3], [7, 14, 2], [7, 15, 2],
          [6, 11, 1], [5, 11, 1], [6, 15, 2], [5, 15, 2], [4, 15, 3],
        ],
        bothIce,
      );
      [[6, 3, 1], [6, 14, 1]].forEach(([cx, cz, h]) => both(cx, cz, h));
      fortList([[9, 6, 1], [9, 11, 1], [10, 7, 2], [10, 10, 2], [8, 8, 1], [8, 9, 1]], bothIce);
      centerCells.forEach(([cx, cz]) => put(cx, cz, 1, 1));
      this.spawns = {
        tank: { cx: 5, cz: 4 },
        sniper: { cx: 4, cz: 12 },
        builder: { cx: 5, cz: 13 },
        scout: { cx: 4, cz: 8 },
      };
    }

    // cases non praticables : poteaux (drapeaux, manche à air)
    this.flagCells.forEach((f) => (this.navBlocked[f.cz * W + f.cx] = 1));
    centerCells.forEach(([cx, cz]) => (this.navBlocked[cz * W + cx] = 1));
    this.sock = { cx: 11, cz: 8, y: this.base[8 * W + 11] };

    this.grid.rebuildStatic();
    this.grid.markDirty();
  }

  // ------------------------------------------------------------------ blocs
  addBlock(cx, cz, type = 0, animate = true) {
    if (!inBounds(cx, cz)) return false;
    const st = this.stacks[cz * this.W + cx];
    if (st.length >= MAX_STACK) return false;
    const b = makeBlock(type);
    if (animate) b.pop = 1;
    st.push(b);
    this.grid.markDirty();
    return true;
  }

  removeBlock(cx, cz, k, opts = {}) {
    const { debris = 8, power = 1 } = opts;
    const i = cz * this.W + cx;
    const st = this.stacks[i];
    const b = st[k];
    if (!b) return false;
    const wx = cellToWorldX(cx);
    const wz = cellToWorldZ(cz);
    const wy = this.base[i] + k + 0.5;
    st.splice(k, 1);
    // effondrement vertical : les blocs situés au-dessus tombent d'un cran
    for (let j = k; j < st.length; j++) st[j].drop += 1;
    this.grid.spawnDebris(wx, wy, wz, debris, { ice: b.t === 1, power });
    this.grid.markDirty();
    if (this.onBlockDestroyed) this.onBlockDestroyed(cx, cz, b.t);
    return true;
  }

  /** Inflige des dégâts à un bloc (la glace résiste, se fissure). */
  damageBlock(cx, cz, k, dmg = 1) {
    const st = this.stacks[cz * this.W + cx];
    const b = st[k];
    if (!b) return { destroyed: false, hit: false };
    b.hp -= dmg;
    if (b.hp <= 0) {
      this.removeBlock(cx, cz, k, { debris: 9, power: 0.9 });
      return { destroyed: true, hit: true, ice: b.t === 1 };
    }
    b.pop = 0.45;
    this.grid.spawnDebris(cellToWorldX(cx), this.base[cz * this.W + cx] + k + 0.5, cellToWorldZ(cz), 4, {
      ice: true,
      power: 0.6,
    });
    this.grid.markDirty();
    return { destroyed: false, hit: true, ice: b.t === 1 };
  }

  /** Détruit tous les blocs dont la colonne est à moins de r cases (explosion). */
  destroyInRadius(x, y, z, r) {
    let count = 0;
    const cx0 = Math.floor(x + this.W / 2);
    const cz0 = Math.floor(z + this.D / 2);
    const R = Math.ceil(r) + 1;
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const cx = cx0 + dx;
        const cz = cz0 + dz;
        if (!inBounds(cx, cz)) continue;
        const d = Math.hypot(cellToWorldX(cx) - x, cellToWorldZ(cz) - z);
        if (d > r + 0.2) continue;
        const st = this.stacks[cz * this.W + cx];
        for (let k = st.length - 1; k >= 0; k--) {
          this.removeBlock(cx, cz, k, { debris: 6, power: 1.5 });
          count++;
        }
      }
    }
    return count;
  }

  clearZone(x0, z0, w, d) {
    let count = 0;
    for (let cz = z0; cz < z0 + d; cz++) {
      for (let cx = x0; cx < x0 + w; cx++) {
        if (!inBounds(cx, cz)) continue;
        const st = this.stacks[cz * this.W + cx];
        for (let k = st.length - 1; k >= 0; k--) {
          this.removeBlock(cx, cz, k, { debris: 5, power: 1.2 });
          count++;
        }
      }
    }
    return count;
  }

  /** Cases concernées par un mur de 3 de large, orienté face à la direction (dx,dz). */
  wallCells(cx, cz, dx, dz, height = 2) {
    const d = DIRS8[dirIndex(dx, dz)];
    const px = -d[1];
    const pz = d[0];
    const cells = [];
    for (let k = -1; k <= 1; k++) {
      const x = cx + px * k;
      const z = cz + pz * k;
      if (!inBounds(x, z)) continue;
      const i = z * this.W + x;
      if (this.obstacle[i] || this.navBlocked[i] || this.occupant[i]) continue;
      const len = this.stacks[i].length;
      if (len >= height || this.base[i] + len >= 4) continue;
      cells.push({ cx: x, cz: z, add: height - len });
    }
    return cells;
  }

  buildWall(cx, cz, dx, dz, height = 2, type = 0) {
    const cells = this.wallCells(cx, cz, dx, dz, height);
    let n = 0;
    cells.forEach((c) => {
      for (let k = 0; k < c.add; k++) {
        if (this.addBlock(c.cx, c.cz, type, true)) n++;
      }
      this.grid.spawnDebris(cellToWorldX(c.cx), this.surfaceH(c.cx, c.cz), cellToWorldZ(c.cz), 5, {
        power: 0.35,
        spread: 0.4,
      });
    });
    return { count: n, cells };
  }

  // ------------------------------------------------------------------ couverts
  /**
   * Niveau de couvert d'une unité en (cx,cz) face à un tireur en (fx,fz).
   * 0 = aucun, 1 = demi-couvert (bloc de 1), 2 = couvert total (mur de 2+).
   */
  getCover(cx, cz, fx, fz) {
    const dx = fx - cx;
    const dz = fz - cz;
    if (dx === 0 && dz === 0) return { level: 0, cell: null };
    const d = DIRS8[dirIndex(dx, dz)];
    const nx = cx + d[0];
    const nz = cz + d[1];
    if (!inBounds(nx, nz)) return { level: 0, cell: null };
    const i = nz * this.W + nx;
    const h = this.obstacle[i] ? 2 : this.surfaceH(nx, nz) - this.surfaceH(cx, cz);
    const level = h >= 2 ? 2 : h >= 1 ? 1 : 0;
    return { level, cell: level > 0 ? [nx, nz] : null };
  }

  lineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    const n = Math.max(2, Math.ceil(len / 0.25));
    for (let s = 1; s < n; s++) {
      const t = s / n;
      if (this.isSolidAt(ax + dx * t, ay + dy * t, az + dz * t)) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ navigation
  stepCost(fx, fz, tx, tz) {
    if (!inBounds(tx, tz)) return Infinity;
    const ti = tz * this.W + tx;
    if (this.obstacle[ti] || this.navBlocked[ti] || this.occupant[ti]) return Infinity;
    const dh = this.surfaceH(tx, tz) - this.surfaceH(fx, fz);
    if (dh > 1) return Infinity;
    const dx = tx - fx;
    const dz = tz - fz;
    if (dx !== 0 && dz !== 0) {
      // pas de coupe-coin à travers un mur
      const a = this._blocksCorner(fx, fz, fx + dx, fz);
      const b = this._blocksCorner(fx, fz, fx, fz + dz);
      if (a || b) return Infinity;
    }
    return 1 + (dh === 1 ? 1 : 0);
  }

  _blocksCorner(fx, fz, nx, nz) {
    if (!inBounds(nx, nz)) return true;
    const i = nz * this.W + nx;
    if (this.obstacle[i]) return true;
    return this.surfaceH(nx, nz) - this.surfaceH(fx, fz) > 1;
  }

  /** A* (ou Dijkstra si aucun but) — retourne la table des noeuds explorés. */
  _search(sx, sz, gx, gz, maxCost) {
    const W = this.W;
    const start = sz * W + sx;
    const goal = gx >= 0 ? gz * W + gx : -1;
    const hf = (x, z) => (goal >= 0 ? Math.max(Math.abs(x - gx), Math.abs(z - gz)) : 0);
    const nodes = new Map();
    nodes.set(start, { cx: sx, cz: sz, g: 0, f: hf(sx, sz), prev: -1, closed: false });
    const open = [start];
    while (open.length) {
      let bi = 0;
      let bf = Infinity;
      for (let k = 0; k < open.length; k++) {
        const f = nodes.get(open[k]).f;
        if (f < bf) {
          bf = f;
          bi = k;
        }
      }
      const cur = open[bi];
      open[bi] = open[open.length - 1];
      open.pop();
      const n = nodes.get(cur);
      if (n.closed) continue;
      n.closed = true;
      if (cur === goal) break;
      for (let d = 0; d < 8; d++) {
        const nx = n.cx + DIRS8[d][0];
        const nz = n.cz + DIRS8[d][1];
        const sc = this.stepCost(n.cx, n.cz, nx, nz);
        if (sc === Infinity) continue;
        const g = n.g + sc;
        if (g > maxCost) continue;
        const ni = nz * W + nx;
        const m = nodes.get(ni);
        if (!m) {
          nodes.set(ni, { cx: nx, cz: nz, g, f: g + hf(nx, nz), prev: cur, closed: false });
          open.push(ni);
        } else if (!m.closed && g < m.g) {
          m.g = g;
          m.f = g + hf(nx, nz);
          m.prev = cur;
          open.push(ni);
        }
      }
    }
    return nodes;
  }

  /** Cases atteignables avec un budget de déplacement. */
  reachable(sx, sz, maxCost) {
    const nodes = this._search(sx, sz, -1, -1, maxCost);
    const out = [];
    const start = sz * this.W + sx;
    nodes.forEach((n, i) => {
      if (i !== start) out.push({ cx: n.cx, cz: n.cz, cost: n.g });
    });
    return out;
  }

  /** Chemin A* (cases à parcourir, départ exclu) ou null. */
  findPath(from, to, maxCost) {
    if (from.cx === to.cx && from.cz === to.cz) return null;
    const nodes = this._search(from.cx, from.cz, to.cx, to.cz, maxCost);
    const goal = to.cz * this.W + to.cx;
    const g = nodes.get(goal);
    if (!g || !g.closed) return null;
    const path = [];
    let cur = goal;
    while (cur !== -1) {
      const n = nodes.get(cur);
      path.push({ cx: n.cx, cz: n.cz });
      cur = n.prev;
    }
    path.reverse();
    path.shift();
    return path;
  }

  // ------------------------------------------------------------------ sélection
  /** Lance un rayon à travers les voxels ; retourne la case touchée. */
  pickCell(ox, oy, oz, dx, dy, dz, maxDist = 140) {
    const step = 0.12;
    for (let t = 0; t < maxDist; t += step) {
      const x = ox + dx * t;
      const y = oy + dy * t;
      const z = oz + dz * t;
      if (this.isSolidAt(x, y, z)) {
        const cx = Math.floor(x + this.W / 2);
        const cz = Math.floor(z + this.D / 2);
        if (!inBounds(cx, cz)) return null;
        return { cx, cz, x, y, z, t };
      }
    }
    return null;
  }

  update(dt) {
    this.grid.update(dt);
  }

  dispose() {
    this.grid.dispose();
  }
}

// ============================================================================
//  TacticalEnemyAI — IA heuristique des Écharpes Bleues.
//  Évalue : couvert, hauteur, ligne de vue, portée idéale par classe, puis
//  résout de vrais tirs balistiques (vent inclus) et choisit la meilleure
//  munition. Un joueur retranché derrière un mur de 2 → Boule Géante.
// ============================================================================
import {
  AMMO,
  CLASSES,
  DIFFICULTIES,
  DIRS8,
  dirIndex,
  gauss,
  clamp,
  inBounds,
  cellToWorldX,
  cellToWorldZ,
  GRID_W,
  GRID_D,
} from './constants.js';

const IDEAL = { sniper: [11, 19], scout: [6, 12], tank: [7, 15], builder: [6, 13] };
const ELEV = {
  classic: [0.22, 0.45, 0.7, 0.96, 1.22, 1.38],
  ice: [0.3, 0.55, 0.8, 1.1],
  giant: [0.75, 0.96, 1.22, 1.38],
  avalanche: [0.6, 0.85, 1.1, 1.32],
};

export class TacticalEnemyAI {
  constructor(game, team = 1) {
    this.game = game;
    this.team = team;
    this.windEst = [0, 0];
    this.setDifficulty(game?.difficulty || 'normal');
  }

  setDifficulty(id) {
    this.difficulty = DIFFICULTIES[id] ? id : 'normal';
    this.cfg = DIFFICULTIES[this.difficulty];
  }

  get arena() {
    return this.game.arena;
  }

  get bal() {
    return this.game.ballistics;
  }

  foes() {
    return this.game.liveUnits(1 - this.team);
  }

  mine() {
    return this.game.liveUnits(this.team);
  }

  // ------------------------------------------------------------------ tour
  async playTurn() {
    const g = this.game;
    // estimation du vent : l'IA se trompe légèrement, comme un joueur
    const w = this.bal.windKmh;
    this.windEst = [w[0] * (1 + gauss() * this.cfg.windErr), w[1] * (1 + gauss() * this.cfg.windErr)];
    await g.delay(0.5);
    let guard = 0;
    while (guard++ < 22 && !g.isOver()) {
      const action = this.chooseAction();
      if (!action) break;
      await this.execute(action);
      if (g.isOver()) break;
      await g.delay(0.35);
    }
  }

  chooseAction() {
    const g = this.game;
    const mine = this.mine().filter((u) => u.pa > 0);
    const foes = this.foes();
    if (!mine.length || !foes.length) return null;
    const wind = this.windEst;

    // Règle de siège : adversaire retranché + Boule Géante dispo → l'Artilleur d'abord
    const tank = mine.find((u) => u.classId === 'tank');
    if (tank && g.charges[this.team].giant > 0) {
      const buried = foes.filter((f) => this.isBuried(f));
      if (buried.length) {
        const shot = this.bestShot(tank, buried, wind, ['giant']);
        if (shot) return { type: 'shoot', unit: tank, score: 999, shot };
      }
    }

    let best = null;
    for (const u of mine) {
      for (const c of this.candidatesFor(u, foes, wind)) {
        if (!best || c.score > best.score) best = c;
      }
    }
    if (!best || best.score < this.cfg.minScore) return null;
    return best;
  }

  candidatesFor(u, foes, wind) {
    const out = [];
    const a = this.arena;
    const posNow = this.positionScore(u, u.cell.cx, u.cell.cz, foes);
    const shot = this.bestShot(u, foes, wind);
    if (shot) out.push({ type: 'shoot', unit: u, score: shot.score, shot });

    if (u.pa >= 1) {
      const mv = this.bestMove(u, foes, posNow);
      if (mv && (u.pa >= 2 || !shot)) {
        out.push({ type: 'move', unit: u, score: mv.gain * 2.0 + (shot ? 0 : 10), move: mv });
      }
    }
    const b = this.bestBuild(u, foes);
    if (b) out.push({ type: 'build', unit: u, score: b.score, build: b });

    if (u.pa >= 1 && !u.crouched) {
      const near = this.nearest(u, foes);
      const cov = near ? a.getCover(u.cell.cx, u.cell.cz, near.cell.cx, near.cell.cz).level : 0;
      if (cov > 0) {
        if (shot && u.pa >= 2) out.push({ type: 'cover', unit: u, score: shot.score * 1.04 + 0.5 });
        else if (!shot) out.push({ type: 'cover', unit: u, score: 4 + (u.hp < u.maxHp * 0.5 ? 4 : 0) });
      }
    }
    return out;
  }

  nearest(u, list) {
    let best = null;
    let bd = Infinity;
    list.forEach((f) => {
      const d = Math.hypot(f.cell.cx - u.cell.cx, f.cell.cz - u.cell.cz);
      if (d < bd) {
        bd = d;
        best = f;
      }
    });
    return best;
  }

  /** Cible à couvert total face à la majorité de nos unités. */
  isBuried(f) {
    const mine = this.mine();
    if (!mine.length) return false;
    let sum = 0;
    mine.forEach((u) => {
      sum += this.arena.getCover(f.cell.cx, f.cell.cz, u.cell.cx, u.cell.cz).level;
    });
    return sum / mine.length >= 1.6;
  }

  // ------------------------------------------------------------------ positions
  positionScore(u, cx, cz, foes) {
    const a = this.arena;
    const surf = a.surfaceH(cx, cz);
    const ex = cellToWorldX(cx);
    const ey = surf + 1.35 * u.cls.scale;
    const ez = cellToWorldZ(cz);
    let cover = 0;
    let wsum = 0;
    let vis = 0;
    let expose = 0;
    let dmin = 99;
    let avgH = 0;
    for (const f of foes) {
      const d = Math.hypot(f.cell.cx - cx, f.cell.cz - cz);
      dmin = Math.min(dmin, d);
      const w = 1 / (1 + d * 0.07);
      wsum += w;
      const cv = a.getCover(cx, cz, f.cell.cx, f.cell.cz).level;
      cover += (cv === 2 ? 6.5 : cv === 1 ? 3.4 : 0) * w;
      const fp = f.chestPos();
      if (d <= 22 && a.lineOfSight(ex, ey, ez, fp[0], fp[1], fp[2])) {
        vis += 1;
        if (cv === 0) expose += w;
      }
      avgH += a.surfaceH(f.cell.cx, f.cell.cz);
    }
    cover /= wsum || 1;
    avgH /= foes.length || 1;
    let s = cover + vis * 1.6 - (3.5 * expose) / (wsum || 1);
    s += (surf - avgH) * 1.5;
    const [lo, hi] = IDEAL[u.classId] || [6, 14];
    if (dmin < lo) s -= (lo - dmin) * 0.5;
    else if (dmin > hi) s -= (dmin - hi) * 0.35;
    else s += 2;
    return s;
  }

  bestMove(u, foes, posNow) {
    const cells = this.arena.reachable(u.cell.cx, u.cell.cz, u.moveRange);
    let best = null;
    for (const c of cells) {
      const s = this.positionScore(u, c.cx, c.cz, foes) - c.cost * 0.18;
      if (!best || s > best.score) best = { cx: c.cx, cz: c.cz, score: s, cost: c.cost };
    }
    if (!best) return null;
    const gain = best.score - posNow;
    if (gain < 2.2) return null;
    best.gain = gain;
    return best;
  }

  // ------------------------------------------------------------------ tirs
  bestShot(u, foes, wind, only = null) {
    const g = this.game;
    const charges = g.charges[this.team];
    let ammos = ['classic'];
    if (charges.ice > 0) ammos.push('ice');
    if (u.classId === 'tank' && charges.giant > 0) ammos.push('giant');
    if (charges.avalanche > 0) ammos.push('avalanche');
    if (only) ammos = ammos.filter((k) => only.includes(k));
    let best = null;
    for (const ammoKey of ammos) {
      for (const f of foes) {
        const fp = f.chestPos();
        const tgt = ammoKey === 'giant' || ammoKey === 'avalanche' ? [fp[0], f.base.y + 0.45, fp[2]] : fp;
        const dist = Math.hypot(tgt[0] - u.base.x, tgt[2] - u.base.z);
        if (dist < 1.8) continue;
        for (const el of ELEV[ammoKey]) {
          let origin = u.releasePoint(Math.atan2(tgt[0] - u.base.x, tgt[2] - u.base.z));
          const sol = this.bal.solve(origin, tgt, ammoKey, el, wind, u.cls.speedMul);
          if (!sol.ok) continue;
          origin = u.releasePoint(sol.az);
          const vel = this.bal.launchVelocity(sol.az, el, sol.power, ammoKey, u.cls.speedMul);
          const sim = this.bal.simulate(origin, vel, ammoKey, {
            units: g.units,
            shooter: u,
            windKmh: wind,
            step: 0.016,
          });
          const ev = this.evaluate(u, ammoKey, f, sim.hit, dist);
          if (!ev) continue;
          const score = ev.score - (el > 1.0 ? 1.2 : 0);
          if (!best || score > best.score) {
            best = { score, ammoKey, az: sol.az, el, power: sol.power, target: f, hit: sim.hit };
          }
        }
      }
    }
    return best;
  }

  evaluate(u, ammoKey, tf, hit, dist) {
    const g = this.game;
    const a = this.arena;
    const team = this.team;
    if (ammoKey === 'classic' || ammoKey === 'ice') {
      if (hit.kind !== 'unit') return null;
      const v = hit.unit;
      if (v.team === team) return null;
      const cov = g.coverResult(v, u, hit);
      if (cov.absorbed) return null;
      const dmg = g.damageFor(u, ammoKey, dist, v);
      let score = dmg;
      if (dmg >= v.hp) score += 34;
      if (v.classId === 'sniper' || v.classId === 'tank') score += 5;
      if (ammoKey === 'ice') {
        score += 13 - 7;
        if (v.status.frozen) score -= 25;
      }
      score *= 1 - clamp(dist * 0.012, 0, 0.3);
      return { score };
    }
    if (ammoKey === 'giant') {
      const R = AMMO.giant.blastRadius + 0.35;
      let foeDmg = 0;
      let allyDmg = 0;
      let kills = 0;
      for (const v of g.units) {
        if (!v.alive) continue;
        const c = v.chestPos();
        const d = Math.hypot(c[0] - hit.x, c[1] - hit.y, c[2] - hit.z);
        if (d > R) continue;
        const dmg = g.blastDamage(d);
        if (v.team === team) allyDmg += dmg;
        else {
          foeDmg += dmg;
          if (dmg >= v.hp) kills++;
        }
      }
      if (foeDmg === 0) return null;
      let walls = 0;
      const cx0 = Math.floor(hit.x + GRID_W / 2);
      const cz0 = Math.floor(hit.z + GRID_D / 2);
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          const cx = cx0 + dx;
          const cz = cz0 + dz;
          if (!inBounds(cx, cz)) continue;
          if (Math.hypot(cellToWorldX(cx) - hit.x, cellToWorldZ(cz) - hit.z) <= 2.7) walls += a.getStack(cx, cz).length;
        }
      }
      const buried = this.isBuried(tf) ? 16 : 0;
      const score = foeDmg - allyDmg * 1.8 + kills * 30 + Math.min(walls, 10) * 1.2 + buried - 4;
      if (allyDmg > 0 && score < 25) return null;
      return { score };
    }
    if (ammoKey === 'avalanche') {
      const zone = g.zoneAt(hit.x, hit.z);
      let foes = 0;
      let allies = 0;
      for (const v of g.units) {
        if (!v.alive) continue;
        if (v.cell.cx >= zone.x0 && v.cell.cx < zone.x0 + 4 && v.cell.cz >= zone.z0 && v.cell.cz < zone.z0 + 4) {
          if (v.team === team) allies++;
          else foes++;
        }
      }
      if (allies > 0) return null;
      const buried = this.isBuried(tf);
      if (foes < 2 && !(foes === 1 && buried)) return null;
      return { score: foes * 28 + (buried ? 10 : 0) - 8 };
    }
    return null;
  }

  // ------------------------------------------------------------------ construction
  bestBuild(u, foes) {
    if (u.pa < 1) return null;
    const a = this.arena;
    const isBuilder = u.classId === 'builder';
    const range = isBuilder ? CLASSES.builder.buildRange : 1;
    const allies = isBuilder ? this.mine() : [u];
    let best = null;
    for (const ally of allies) {
      const near = this.nearest(ally, foes);
      if (!near) continue;
      const cv = a.getCover(ally.cell.cx, ally.cell.cz, near.cell.cx, near.cell.cz);
      if (cv.level >= 2) continue;
      const d = DIRS8[dirIndex(near.cell.cx - ally.cell.cx, near.cell.cz - ally.cell.cz)];
      const nx = ally.cell.cx + d[0];
      const nz = ally.cell.cz + d[1];
      if (!inBounds(nx, nz)) continue;
      if (Math.max(Math.abs(nx - u.cell.cx), Math.abs(nz - u.cell.cz)) > range) continue;
      const cells = a.wallCells(nx, nz, d[0], d[1], 2);
      if (!cells.some((c) => c.cx === nx && c.cz === nz)) continue;
      const exposure = cv.level === 0 ? 1 : 0.5;
      let score = 9 + 13 * exposure + (ally.hp < ally.maxHp * 0.6 ? 5 : 0);
      if (!isBuilder) score -= 3;
      if (!best || score > best.score) best = { score, cx: nx, cz: nz, ally };
    }
    return best;
  }

  // ------------------------------------------------------------------ exécution
  async execute(act) {
    const g = this.game;
    const u = act.unit;
    await g.aiFocus(u);
    if (g.isOver()) return;
    switch (act.type) {
      case 'move': {
        const path = this.arena.findPath(u.cell, { cx: act.move.cx, cz: act.move.cz }, u.moveRange);
        if (path) await g.performMove(u, path);
        else u.pa = 0;
        break;
      }
      case 'shoot': {
        const s = act.shot;
        const na = (u.classId === 'sniper' ? 0.006 : 0.019) * this.cfg.aimMul;
        await g.performShot(u, {
          az: s.az + gauss() * na,
          el: s.el,
          power: clamp(s.power * (1 + gauss() * this.cfg.powerErr), 0.05, 1),
          ammoKey: s.ammoKey,
          target: s.target,
        });
        break;
      }
      case 'build':
        await g.performBuild(u, act.build.cx, act.build.cz);
        break;
      case 'cover':
        await g.performCover(u);
        break;
      default:
        u.pa = 0;
    }
  }
}

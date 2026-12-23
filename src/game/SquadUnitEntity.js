// ============================================================================
//  SquadUnitEntity — enfant de l'escouade : modèle 3D 100 % procédural,
//  PA / PV / statuts (Étourdi, Gelé, Motivés) et animations expressives.
// ============================================================================
import * as THREE from 'three';
import {
  CLASSES,
  TEAMS,
  PA_PER_TURN,
  cellToWorldX,
  cellToWorldZ,
  angleDiff,
  easeOutCubic,
} from './constants.js';

const SKINS = [0xffd7b5, 0xf1b48c, 0xd99a70, 0xa8714d, 0xffe2cc, 0x8a5a3c];

const G = {};
function geo(name, make) {
  if (!G[name]) G[name] = make();
  return G[name];
}

export class SquadUnitEntity {
  constructor({ scene, arena, team, classId, cell, name, skinIndex = 0 }) {
    this.scene = scene;
    this.arena = arena;
    this.team = team;
    this.classId = classId;
    this.cls = CLASSES[classId];
    this.teamInfo = TEAMS[team];
    this.name = name;
    this.id = `${team}-${classId}`;
    this.maxHp = this.cls.hp;
    this.hp = this.maxHp;
    this.pa = PA_PER_TURN;
    this.alive = true;
    this.crouched = false;
    this.status = { frozen: false, frozenApplied: false, stunned: false, stunnedApplied: false, motivated: false };
    this.cell = { cx: cell.cx, cz: cell.cz };
    this.coverLevel = 0;
    this.stats = { shots: 0, hits: 0, damage: 0, kills: 0 };
    this.onStep = null;

    // état d'animation
    this.base = new THREE.Vector3(cellToWorldX(cell.cx), arena.surfaceH(cell.cx, cell.cz), cellToWorldZ(cell.cz));
    this.slide = new THREE.Vector3();
    this.hop = 0;
    this.yaw = team === 0 ? Math.PI / 2 : -Math.PI / 2;
    this.targetYaw = this.yaw;
    this.crouchT = 0;
    this.walkPhase = 0;
    this.moving = false;
    this.walk = null;
    this.throwAnim = null;
    this.buildAnim = null;
    this.dizzy = 0;
    this.tilt = 0;
    this.tiltDir = new THREE.Vector2();
    this.flash = 0;
    this.victory = false;
    this.victoryPhase = Math.random() * 3;
    this.hatToss = 0;
    this.frozenSolid = false;
    this.selected = false;
    this.animT = Math.random() * 10;
    this.mouthOpen = 0;

    this.group = new THREE.Group();
    this.mats = [];
    this._build(skinIndex);
    this.group.position.copy(this.base);
    this.group.rotation.y = this.yaw;
    scene.add(this.group);
  }

  // ------------------------------------------------------------------ modèle
  _mat(color, rough = 0.8, extra = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
    m.userData.orig = m.color.clone();
    this.mats.push(m);
    return m;
  }

  _mesh(g, m, parent, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = false;
    parent.add(mesh);
    return mesh;
  }

  _build(skinIndex) {
    const T = this.teamInfo;
    const cid = this.classId;
    const skinColor = SKINS[(skinIndex + this.team * 2) % SKINS.length];
    const M = {
      jacket: this._mat(T.color, 0.65),
      jacketDark: this._mat(T.dark, 0.75),
      skin: this._mat(skinColor, 0.55),
      pants: this._mat(0x2b3552, 0.85),
      boots: this._mat(0x3a2a22, 0.8),
      mitten: this._mat(cid === 'builder' ? 0xffd21f : 0xf4f1ea, 0.85),
      white: this._mat(0xffffff, 0.9),
      eye: this._mat(0x101018, 0.25),
      cheek: this._mat(0xff8896, 0.9),
      scarf: this._mat(this.team === 0 ? 0xfff0e0 : T.color, 0.9),
    };
    this.M = M;

    const root = new THREE.Group();
    this.rig = root;
    root.scale.setScalar(this.cls.scale);
    this.group.add(root);

    // --- jambes
    this.legs = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 0.125, 0.37, 0);
      root.add(pivot);
      const w = cid === 'tank' ? 1.3 : 1;
      this._mesh(geo('leg', () => new THREE.CylinderGeometry(0.085, 0.095, 0.37, 10)), M.pants, pivot, 0, -0.18, 0).scale.set(w, 1, w);
      this._mesh(geo('boot', () => new THREE.BoxGeometry(0.17, 0.12, 0.27)), M.boots, pivot, 0, -0.35, 0.045).scale.set(w, 1, w);
      this.legs.push(pivot);
    }

    // --- torse
    if (cid === 'tank') {
      const puff = geo('puff', () => new THREE.CylinderGeometry(0.36, 0.38, 0.22, 18));
      [0.5, 0.7, 0.9].forEach((y, i) => {
        const m = this._mesh(puff, i % 2 ? M.jacketDark : M.jacket, root, 0, y, 0);
        m.scale.set(1 - i * 0.04, 1, 1 - i * 0.04);
      });
    } else {
      this._mesh(geo('torso', () => new THREE.CylinderGeometry(0.22, 0.28, 0.54, 16)), M.jacket, root, 0, 0.64, 0);
      this._mesh(geo('belt', () => new THREE.CylinderGeometry(0.285, 0.285, 0.06, 16)), M.jacketDark, root, 0, 0.47, 0);
      // fermeture éclair blanche
      this._mesh(geo('zip', () => new THREE.BoxGeometry(0.035, 0.46, 0.02)), M.white, root, 0, 0.66, 0.255 - 0.02).scale.set(1, 1, 1);
    }

    // --- écharpe
    const scarfT = this.team === 1 ? 0.085 : 0.065;
    const scarfMesh = this._mesh(
      geo('scarf' + this.team, () => new THREE.TorusGeometry(0.205, scarfT, 10, 20)),
      M.scarf,
      root,
      0,
      cid === 'tank' ? 1.0 : 0.92,
      0,
    );
    scarfMesh.rotation.x = Math.PI / 2;
    // queue d'écharpe qui flotte au vent
    this.tail = new THREE.Group();
    this.tail.position.set(0.09, cid === 'tank' ? 1.0 : 0.92, -0.2);
    root.add(this.tail);
    const tailLen = cid === 'sniper' ? 1.05 : cid === 'scout' ? 0.55 : 0.42;
    const tailMesh = this._mesh(new THREE.BoxGeometry(0.14, tailLen, 0.035), M.scarf, this.tail, 0, -tailLen / 2, 0);
    tailMesh.geometry.userData.own = true;
    this.tailStripe = this._mesh(new THREE.BoxGeometry(0.145, 0.05, 0.04), M.jacketDark, this.tail, 0, -tailLen + 0.08, 0);

    // --- tête
    const headY = cid === 'tank' ? 1.2 : 1.13;
    this.head = new THREE.Group();
    this.head.position.set(0, headY, 0);
    root.add(this.head);
    this._mesh(geo('head', () => new THREE.SphereGeometry(0.25, 22, 16)), M.skin, this.head, 0, 0, 0);
    const eyeG = geo('eye', () => new THREE.SphereGeometry(0.037, 10, 8));
    this._mesh(eyeG, M.eye, this.head, -0.09, 0.04, 0.225);
    this._mesh(eyeG, M.eye, this.head, 0.09, 0.04, 0.225);
    const hl = geo('eyeHL', () => new THREE.SphereGeometry(0.012, 6, 5));
    this._mesh(hl, M.white, this.head, -0.083, 0.055, 0.258);
    this._mesh(hl, M.white, this.head, 0.097, 0.055, 0.258);
    const cheekG = geo('cheek', () => new THREE.SphereGeometry(0.045, 8, 6));
    this._mesh(cheekG, M.cheek, this.head, -0.155, -0.04, 0.185).scale.set(1, 0.7, 0.5);
    this._mesh(cheekG, M.cheek, this.head, 0.155, -0.04, 0.185).scale.set(1, 0.7, 0.5);
    this._mesh(geo('nose', () => new THREE.SphereGeometry(0.04, 8, 6)), M.cheek, this.head, 0, -0.02, 0.255);
    this.mouth = this._mesh(geo('mouth', () => new THREE.TorusGeometry(0.055, 0.012, 6, 14, Math.PI)), M.eye, this.head, 0, -0.065, 0.237);
    this.mouth.rotation.z = Math.PI;
    this.mouthO = this._mesh(geo('mouthO', () => new THREE.SphereGeometry(0.04, 8, 6)), M.eye, this.head, 0, -0.085, 0.238);
    this.mouthO.scale.set(1, 1.25, 0.5);
    this.mouthO.visible = false;

    // --- couvre-chef / accessoires par classe
    this._buildHeadgear(M);

    // --- bras
    this.arms = [];
    const armW = cid === 'tank' ? 1.35 : 1;
    const shoulderY = cid === 'tank' ? 0.98 : 0.88;
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * (cid === 'tank' ? 0.4 : 0.285), shoulderY, 0);
      root.add(pivot);
      this._mesh(geo('arm', () => new THREE.CylinderGeometry(0.068, 0.062, 0.34, 10)), M.jacket, pivot, 0, -0.17, 0).scale.set(armW, 1, armW);
      this._mesh(geo('mitt', () => new THREE.SphereGeometry(0.078, 10, 8)), M.mitten, pivot, 0, -0.36, 0).scale.set(armW, 1, armW);
      this.arms.push(pivot);
    }
    this.armL = this.arms[0];
    this.armR = this.arms[1];
    this.hand = new THREE.Object3D();
    this.hand.position.set(0, -0.4, 0);
    this.armR.add(this.hand);
    if (cid === 'builder') this._addShovel();

    // boule tenue en main (lancer)
    this.ballMat = this._mat(0xffffff, 0.9);
    this.heldSmall = new THREE.Mesh(geo('ballS', () => new THREE.SphereGeometry(1, 14, 10)), this.ballMat);
    this.heldSmall.castShadow = true;
    this.heldSmall.visible = false;
    this.hand.add(this.heldSmall);
    this.heldGiant = new THREE.Mesh(geo('ballS', () => new THREE.SphereGeometry(1, 14, 10)), this.ballMat);
    this.heldGiant.scale.setScalar(0.4);
    this.heldGiant.position.set(0, cid === 'tank' ? 1.78 : 1.7, 0.08);
    this.heldGiant.castShadow = true;
    this.heldGiant.visible = false;
    root.add(this.heldGiant);

    // --- éléments hors rig : anneaux, flèche, étoiles, coque de glace
    const ringMat = new THREE.MeshBasicMaterial({
      color: T.color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.teamRing = new THREE.Mesh(geo('ringT', () => new THREE.RingGeometry(0.44, 0.54, 32)), ringMat);
    this.teamRing.rotation.x = -Math.PI / 2;
    this.teamRing.position.y = 0.045;
    this.group.add(this.teamRing);
    this.selMat = new THREE.MeshBasicMaterial({ color: 0xffe36a, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
    this.selRing = new THREE.Mesh(geo('ringS', () => new THREE.RingGeometry(0.6, 0.72, 40)), this.selMat);
    this.selRing.rotation.x = -Math.PI / 2;
    this.selRing.position.y = 0.05;
    this.selRing.visible = false;
    this.group.add(this.selRing);
    this.arrow = new THREE.Mesh(
      geo('arrow', () => new THREE.ConeGeometry(0.17, 0.36, 4)),
      new THREE.MeshBasicMaterial({ color: 0xffe36a }),
    );
    this.arrow.rotation.x = Math.PI;
    this.arrow.visible = false;
    this.group.add(this.arrow);

    this.stars = new THREE.Group();
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffe14a });
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(geo('star', () => new THREE.OctahedronGeometry(0.075, 0)), starMat);
      const a = (i / 4) * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
      this.stars.add(s);
    }
    this.stars.visible = false;
    this.group.add(this.stars);

    this.iceShell = new THREE.Mesh(
      geo('shell', () => new THREE.BoxGeometry(1, 1, 1)),
      new THREE.MeshStandardMaterial({
        color: 0xa8ecff,
        roughness: 0.1,
        metalness: 0.1,
        transparent: true,
        opacity: 0.55,
        emissive: 0x2a8fbf,
        emissiveIntensity: 0.45,
      }),
    );
    this.iceShell.scale.set(0.95 * this.cls.scale + 0.1, 1.7 * this.cls.scale, 0.95 * this.cls.scale + 0.1);
    this.iceShell.position.y = 0.82 * this.cls.scale;
    this.iceShell.castShadow = true;
    this.iceShell.visible = false;
    this.group.add(this.iceShell);
  }

  _buildHeadgear(M) {
    const cid = this.classId;
    const head = this.head;
    const T = this.teamInfo;
    if (cid === 'tank') {
      // casque de ski
      const helmetMat = this._mat(0x2c3a52, 0.45, { metalness: 0.2 });
      const hel = this._mesh(
        geo('helmet', () => new THREE.SphereGeometry(0.295, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.58)),
        helmetMat,
        head,
        0,
        0.02,
        0,
      );
      hel.rotation.x = -0.1;
      const band = this._mesh(geo('helBand', () => new THREE.TorusGeometry(0.262, 0.03, 8, 22)), M.jacket, head, 0, 0.14, 0);
      band.rotation.x = Math.PI / 2 - 0.1;
      band.scale.set(1, 1, 1);
      const gogMat = this._mat(0x35d4ff, 0.15, { metalness: 0.6, emissive: 0x0e6a88, emissiveIntensity: 0.5 });
      this._mesh(geo('gogT', () => new THREE.BoxGeometry(0.36, 0.095, 0.07)), gogMat, head, 0, 0.115, 0.235).rotation.x = -0.25;
      const muffG = geo('muff', () => new THREE.CylinderGeometry(0.1, 0.1, 0.07, 14));
      [-1, 1].forEach((sx) => {
        const m = this._mesh(muffG, M.jacketDark, head, sx * 0.265, -0.01, 0);
        m.rotation.z = Math.PI / 2;
      });
      this.hat = new THREE.Group();
      this.hat.position.set(0, 0, 0);
      head.add(this.hat);
      const knob = this._mesh(geo('knob', () => new THREE.SphereGeometry(0.045, 8, 6)), M.jacket, this.hat, 0, 0.3, 0);
      void knob;
      return;
    }

    this.hat = new THREE.Group();
    this.hat.position.set(0, 0.07, 0);
    this.hat.rotation.x = -0.16;
    head.add(this.hat);
    const dome = this._mesh(
      geo('dome', () => new THREE.SphereGeometry(0.275, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
      M.jacket,
      this.hat,
      0,
      0,
      0,
    );
    dome.scale.set(1, 1.0, 1);
    const brim = this._mesh(geo('brim', () => new THREE.TorusGeometry(0.268, 0.05, 8, 22)), M.jacketDark, this.hat, 0, 0.0, 0);
    brim.rotation.x = Math.PI / 2;
    const pomR = cid === 'scout' ? 0.105 : 0.07;
    this._mesh(geo('pom' + cid, () => new THREE.SphereGeometry(pomR, 12, 10)), M.white, this.hat, 0, 0.275 + pomR * 0.4, 0);

    if (cid === 'sniper') {
      // lunettes de protection
      const lensMat = this._mat(0x44e0ff, 0.1, { metalness: 0.7, emissive: 0x0b6f8d, emissiveIntensity: 0.55 });
      const strapMat = this._mat(0x1c1f2a, 0.7);
      const strap = this._mesh(geo('strap', () => new THREE.TorusGeometry(0.256, 0.025, 6, 24)), strapMat, head, 0, 0.04, 0);
      strap.rotation.x = Math.PI / 2;
      const lensG = geo('lens', () => new THREE.CylinderGeometry(0.085, 0.085, 0.06, 16));
      [-1, 1].forEach((sx) => {
        const l = this._mesh(lensG, lensMat, head, sx * 0.1, 0.045, 0.235);
        l.rotation.x = Math.PI / 2;
        const rim = this._mesh(geo('lensRim', () => new THREE.TorusGeometry(0.087, 0.018, 6, 16)), strapMat, head, sx * 0.1, 0.045, 0.26);
        void rim;
      });
      this._mesh(geo('bridge', () => new THREE.BoxGeometry(0.06, 0.03, 0.04)), strapMat, head, 0, 0.045, 0.255);
    }
  }

  _addShovel() {
    // pelle en plastique jaune (Bâtisseur) tenue dans la main gauche
    const yellow = this._mat(0xffd21f, 0.35);
    const shovel = new THREE.Group();
    shovel.position.set(0, -0.36, 0.05);
    shovel.rotation.x = 0.0;
    this._mesh(geo('shHandle', () => new THREE.CylinderGeometry(0.022, 0.022, 1.15, 8)), yellow, shovel, 0, 0.25, 0);
    this._mesh(geo('shGrip', () => new THREE.TorusGeometry(0.06, 0.018, 6, 12)), yellow, shovel, 0, 0.82, 0);
    const blade = this._mesh(geo('shBlade', () => new THREE.BoxGeometry(0.3, 0.34, 0.035)), yellow, shovel, 0, -0.5, 0.02);
    blade.rotation.x = -0.12;
    this.armL.add(shovel);
    this.shovel = shovel;
  }

  // ------------------------------------------------------------------ propriétés
  get hitRadius() {
    return 0.38 * this.cls.scale;
  }

  get hitHeight() {
    return (this.crouched ? 0.95 : 1.5) * this.cls.scale;
  }

  get moveRange() {
    const s = this.status;
    return Math.max(1, Math.floor(this.cls.moveRange * (s.stunned && s.stunnedApplied ? 0.5 : 1)));
  }

  get pos() {
    return this.base;
  }

  chestPos() {
    return [this.base.x, this.base.y + this.hitHeight * 0.58, this.base.z];
  }

  eyePos() {
    return [this.base.x, this.base.y + this.hitHeight * 0.92, this.base.z];
  }

  releasePoint(az) {
    return [
      this.base.x + Math.sin(az) * 0.35,
      this.base.y + 1.6 * this.cls.scale,
      this.base.z + Math.cos(az) * 0.35,
    ];
  }

  headWorld() {
    return new THREE.Vector3(this.group.position.x, this.group.position.y + 1.95 * this.cls.scale, this.group.position.z);
  }

  // ------------------------------------------------------------------ tour
  startTurn() {
    this.pa = PA_PER_TURN;
    const s = this.status;
    if (s.frozen && !s.frozenApplied) {
      this.pa = Math.max(0, this.pa - 1);
      s.frozenApplied = true;
    }
    if (s.stunned && !s.stunnedApplied) s.stunnedApplied = true;
  }

  endTurn() {
    const s = this.status;
    if (s.frozenApplied) {
      s.frozen = false;
      s.frozenApplied = false;
    }
    if (s.stunnedApplied) {
      s.stunned = false;
      s.stunnedApplied = false;
    }
  }

  setSelected(v) {
    this.selected = v;
    this.selRing.visible = v;
    this.arrow.visible = v;
  }

  // ------------------------------------------------------------------ actions animées
  faceYaw(yaw) {
    this.targetYaw = yaw;
  }

  faceToward(x, z) {
    this.targetYaw = Math.atan2(x - this.base.x, z - this.base.z);
  }

  setCellInstant(cx, cz) {
    this.cell = { cx, cz };
    this.base.set(cellToWorldX(cx), this.arena.surfaceH(cx, cz), cellToWorldZ(cz));
    this.slide.set(0, 0, 0);
    this.group.position.copy(this.base);
  }

  /** Change de case avec une transition douce (glissade / saut). */
  teleportTo(cx, cz) {
    const old = this.group.position.clone();
    this.cell = { cx, cz };
    this.base.set(cellToWorldX(cx), this.arena.surfaceH(cx, cz), cellToWorldZ(cz));
    this.slide.copy(old).sub(this.base);
  }

  /** Recalcule la hauteur du sol (si le bloc sous ses pieds a été détruit). */
  settleOnGround() {
    const y = this.arena.surfaceH(this.cell.cx, this.cell.cz);
    if (Math.abs(this.base.y - y) > 0.001) {
      this.slide.y += this.base.y - y;
      this.base.y = y;
    }
  }

  moveAlong(path) {
    return new Promise((resolve) => {
      const pts = path.map((c) => ({
        x: cellToWorldX(c.cx),
        z: cellToWorldZ(c.cz),
        y: this.arena.surfaceH(c.cx, c.cz),
        cx: c.cx,
        cz: c.cz,
      }));
      this.walk = { pts, i: 0, t: 0, from: this.base.clone(), resolve };
      this.moving = true;
      this.crouched = false;
      const p = pts[0];
      this.targetYaw = Math.atan2(p.x - this.base.x, p.z - this.base.z);
    });
  }

  playThrow(ammoKey) {
    return new Promise((resolve) => {
      this.throwAnim = { t: 0, key: ammoKey, released: false, resolve, giant: ammoKey === 'giant' };
      this.crouched = false;
      const colors = { classic: 0xffffff, ice: 0x9defff, giant: 0xf0f5ff, avalanche: 0xff3a2a };
      this.ballMat.color.setHex(colors[ammoKey] || 0xffffff);
      if (ammoKey === 'giant') {
        this.heldGiant.visible = true;
        this.heldGiant.scale.setScalar(0.1);
      } else {
        this.heldSmall.visible = true;
        this.heldSmall.scale.setScalar(ammoKey === 'ice' ? 0.19 : ammoKey === 'avalanche' ? 0.15 : 0.17);
      }
      this.mouthOpen = 1;
    });
  }

  playBuild() {
    return new Promise((resolve) => {
      this.buildAnim = { t: 0, resolved: false, resolve };
      this.crouched = false;
    });
  }

  // ------------------------------------------------------------------ dégâts
  /** dir : direction (monde) de la poussée. */
  hitReact(dirX, dirZ, strength = 1) {
    const l = Math.hypot(dirX, dirZ) || 1;
    this.slide.x += (dirX / l) * 0.42 * strength;
    this.slide.z += (dirZ / l) * 0.42 * strength;
    this.tilt = 0.55 * strength;
    this.tiltDir.set(dirX / l, dirZ / l);
    this.dizzy = 1.9;
    this.flash = 1;
    this.mouthOpen = 1;
  }

  freezeSolid() {
    this.alive = false;
    this.frozenSolid = true;
    this.hp = 0;
    this.iceShell.visible = true;
    this.stars.visible = false;
    this.selRing.visible = false;
    this.arrow.visible = false;
    this.teamRing.visible = false;
    this.throwAnim = null;
    this.buildAnim = null;
    this.walk = null;
    this.moving = false;
    const ice = new THREE.Color(0xc2ecff);
    this.mats.forEach((m) => m.color.copy(m.userData.orig).lerp(ice, 0.62));
    this.mouthOpen = 1;
    this.crouched = false;
  }

  celebrate() {
    if (!this.alive) return;
    this.victory = true;
    this.crouched = false;
    this.selRing.visible = false;
    this.arrow.visible = false;
  }

  // ------------------------------------------------------------------ update
  update(dt, time, wind) {
    this.animT += dt;
    const sc = this.cls.scale;

    // --- déplacement
    if (this.walk) {
      const w = this.walk;
      const target = w.pts[w.i];
      const dx = target.x - w.from.x;
      const dz = target.z - w.from.z;
      const len = Math.hypot(dx, dz) || 1;
      const dy = target.y - w.from.y;
      w.t += (dt * this.cls.walk) / len;
      const t = Math.min(1, w.t);
      this.base.x = w.from.x + dx * t;
      this.base.z = w.from.z + dz * t;
      this.base.y = w.from.y + dy * Math.min(1, t * 1.6);
      this.hop = Math.sin(Math.PI * t) * (dy > 0.5 ? 0.4 : 0.14);
      this.targetYaw = Math.atan2(dx, dz);
      this.walkPhase += dt * (6 + this.cls.walk * 1.4);
      if (w.t >= 1) {
        this.base.set(target.x, target.y, target.z);
        this.cell = { cx: target.cx, cz: target.cz };
        if (this.onStep) this.onStep(this);
        w.i++;
        w.from = this.base.clone();
        w.t = 0;
        if (w.i >= w.pts.length) {
          const r = w.resolve;
          this.walk = null;
          this.moving = false;
          this.hop = 0;
          r();
        }
      }
    }

    // glissade résiduelle (recul, poussée)
    const sd = Math.exp(-(this.slide.length() > 0.8 ? 5 : 7) * dt);
    this.slide.multiplyScalar(sd);
    const slideHop = Math.min(0.5, Math.hypot(this.slide.x, this.slide.z) * 0.25);
    this.group.position.set(
      this.base.x + this.slide.x,
      this.base.y + this.slide.y + this.hop + (this.walk ? 0 : slideHop),
      this.base.z + this.slide.z,
    );

    // --- orientation
    const dyaw = angleDiff(this.yaw, this.targetYaw);
    this.yaw += dyaw * (1 - Math.exp(-14 * dt));
    this.group.rotation.y = this.yaw;

    if (this.frozenSolid) {
      this.iceShell.rotation.y = 0;
      this.rig.rotation.set(0, 0, 0);
      this.legs.forEach((l) => (l.rotation.x = 0));
      this.armL.rotation.x = 0;
      this.armR.rotation.x = 0;
      this._setFace();
      return;
    }

    // --- accroupi
    const ct = this.crouched ? 1 : 0;
    this.crouchT += (ct - this.crouchT) * (1 - Math.exp(-10 * dt));
    const c = this.crouchT;

    // --- poses de base
    let armL = 0;
    let armR = 0;
    let lean = 0;
    let twist = 0;
    let bob = Math.sin(this.animT * 2.2) * 0.012;
    const moving = this.moving;
    const swing = moving ? Math.sin(this.walkPhase) : 0;
    this.legs[0].rotation.x += ((swing * 0.75) - this.legs[0].rotation.x) * (1 - Math.exp(-18 * dt));
    this.legs[1].rotation.x += ((-swing * 0.75) - this.legs[1].rotation.x) * (1 - Math.exp(-18 * dt));
    armL = -swing * 0.6;
    armR = swing * 0.6;
    if (moving) bob = Math.abs(Math.sin(this.walkPhase)) * 0.04;
    if (this.classId === 'builder' && !moving) armL = -0.5; // tient sa pelle
    if (this.classId === 'builder' && moving) armL = -0.6;

    // --- lancer
    if (this.throwAnim) {
      const T = this.throwAnim;
      T.t += dt;
      const t = T.t;
      let a;
      if (T.giant) {
        if (t < 0.42) a = easeOutCubic(t / 0.42) * Math.PI;
        else if (t < 0.56) a = Math.PI + (4.35 - Math.PI) * ((t - 0.42) / 0.14);
        else a = 4.35 + (Math.PI * 2 - 4.35) * easeOutCubic(Math.min(1, (t - 0.56) / 0.5));
        if (t < 0.42) this.heldGiant.scale.setScalar(0.1 + 0.3 * easeOutCubic(t / 0.42));
        lean = t < 0.42 ? -0.25 * (t / 0.42) : 0.4;
        armL = a;
        armR = a;
        if (!T.released && t >= 0.52) this._release(T);
        if (t > 1.1) this._endThrow();
      } else {
        if (t < 0.28) a = easeOutCubic(t / 0.28) * 2.5;
        else if (t < 0.4) a = 2.5 + (4.5 - 2.5) * ((t - 0.28) / 0.12);
        else a = 4.5 + (Math.PI * 2 - 4.5) * easeOutCubic(Math.min(1, (t - 0.4) / 0.45));
        armR = a;
        armL = t < 0.4 ? -0.6 : -0.2;
        twist = t < 0.28 ? 0.5 * (t / 0.28) : 0.5 - Math.min(1, (t - 0.28) / 0.15) * 0.9;
        lean = t < 0.28 ? -0.18 : 0.3;
        if (!T.released && t >= 0.36) this._release(T);
        if (t > 0.9) this._endThrow();
      }
    }

    // --- construction
    if (this.buildAnim && !this.throwAnim) {
      const B = this.buildAnim;
      B.t += dt;
      const p = Math.sin(B.t * 15);
      armL = -0.9 + p * 0.75;
      armR = -0.9 - p * 0.75;
      lean = 0.3 + 0.12 * p;
      if (!B.resolved && B.t >= 0.55) {
        B.resolved = true;
        B.resolve();
      }
      if (B.t > 0.95) this.buildAnim = null;
    }

    // --- victoire
    let jump = 0;
    if (this.victory) {
      const vt = this.animT * 5.2 + this.victoryPhase;
      jump = Math.abs(Math.sin(vt)) * 0.65;
      armL = Math.PI + Math.sin(vt * 1.5) * 0.35;
      armR = Math.PI - Math.sin(vt * 1.5) * 0.35;
      this.hatToss -= dt;
      if (this.hatToss < -1.2) this.hatToss = 1.1 + Math.random() * 0.4;
    }

    // --- recul / tilt
    if (this.tilt > 0.001) {
      this.tilt *= Math.exp(-3.2 * dt);
      const yaw = this.yaw;
      const lx = this.tiltDir.x * Math.cos(yaw) - this.tiltDir.y * Math.sin(yaw);
      const lz = this.tiltDir.x * Math.sin(yaw) + this.tiltDir.y * Math.cos(yaw);
      lean += this.tilt * lz;
      this.rig.rotation.z = -this.tilt * lx;
    } else {
      this.rig.rotation.z *= 0.8;
    }

    // --- application sur le rig
    this.arms[0].rotation.x += (armL - this.arms[0].rotation.x) * (this.throwAnim || this.buildAnim || this.victory ? 1 : 1 - Math.exp(-16 * dt));
    this.arms[1].rotation.x += (armR - this.arms[1].rotation.x) * (this.throwAnim || this.buildAnim || this.victory ? 1 : 1 - Math.exp(-16 * dt));
    if (!this.throwAnim && !this.buildAnim && !this.victory && !moving) {
      // retour fluide proche de 2π -> 0
      this.arms[0].rotation.x = this._wrapNear(this.arms[0].rotation.x, armL);
      this.arms[1].rotation.x = this._wrapNear(this.arms[1].rotation.x, armR);
    }
    this.rig.rotation.x = lean + c * 0.28;
    this.rig.rotation.y = twist;
    this.rig.position.y = bob + jump - c * 0.0;
    this.rig.scale.set(sc * (1 + 0.1 * c), sc * (1 - 0.34 * c), sc * (1 + 0.1 * c));
    this.group.position.y += this.victory ? 0 : 0;

    // --- visage
    this._setFace();

    // --- écharpe au vent
    if (wind) {
      const yaw = this.yaw;
      const lx = wind.dx * Math.cos(yaw) - wind.dz * Math.sin(yaw);
      const lz = wind.dx * Math.sin(yaw) + wind.dz * Math.cos(yaw);
      const s = wind.strength;
      const fl = Math.sin(time * 9 + this.victoryPhase * 3);
      this.tail.rotation.x = 0.12 + s * 1.25 * Math.max(0, -lz) - 0.12 * Math.max(0, lz) + fl * 0.09 * (0.3 + s);
      this.tail.rotation.z = lx * s * 0.9 + Math.sin(time * 7 + 1.3) * 0.1 * s;
    }
    if (this.moving) this.tail.rotation.x += 0.35;

    // --- étoiles d'étourdissement
    const showStars = this.dizzy > 0 || (this.status.stunned && this.status.stunnedApplied);
    this.stars.visible = showStars;
    if (showStars) {
      this.stars.rotation.y += dt * 6;
      this.stars.position.y = 1.9 * sc + Math.sin(this.animT * 5) * 0.04 - c * 0.2;
      this.stars.children.forEach((s, i) => (s.rotation.y += dt * 4 + i));
    }
    if (this.dizzy > 0) this.dizzy -= dt;

    // --- flash de dégât
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      const f = this.flash * 0.65;
      this.mats.forEach((m) => m.emissive.setRGB(f, f * 0.25, f * 0.25));
    }

    // --- sélection
    if (this.selected) {
      const p = 0.5 + 0.5 * Math.sin(this.animT * 4.5);
      this.selMat.opacity = 0.6 + 0.4 * p;
      this.selRing.scale.setScalar(1 + 0.08 * p);
      this.arrow.position.y = 2.35 * sc + Math.sin(this.animT * 4) * 0.12;
      this.arrow.rotation.y += dt * 2;
    }

    // --- lancer de bonnet
    if (this.hat) {
      if (this.victory && this.hatToss > 0) {
        const t = 1 - this.hatToss / 1.2;
        const tt = Math.min(1, Math.max(0, t));
        this.hat.position.y = 0.07 + Math.sin(Math.PI * tt) * 2.2;
        this.hat.rotation.y = tt * Math.PI * 6;
        this.hat.rotation.z = Math.sin(tt * 9) * 0.5;
      } else {
        this.hat.position.y = this.classId === 'tank' ? 0 : 0.07;
        this.hat.rotation.y = 0;
        this.hat.rotation.z = 0;
      }
    }
  }

  _wrapNear(cur, target) {
    // ramène un angle proche de 2π vers 0 pour éviter un tour complet visible
    if (cur > Math.PI * 1.5 && target < 1) return cur - Math.PI * 2;
    return cur;
  }

  _setFace() {
    const open = this.mouthOpen > 0 || this.dizzy > 0 || this.frozenSolid;
    this.mouthO.visible = open;
    this.mouth.visible = !open;
    if (this.mouthOpen > 0) this.mouthOpen = Math.max(0, this.mouthOpen - 0.02);
  }

  _release(T) {
    T.released = true;
    this.heldSmall.visible = false;
    this.heldGiant.visible = false;
    if (T.resolve) {
      const r = T.resolve;
      T.resolve = null;
      r();
    }
  }

  _endThrow() {
    if (this.throwAnim && !this.throwAnim.released) this._release(this.throwAnim);
    this.throwAnim = null;
    this.arms[0].rotation.x = this._wrapNear(this.arms[0].rotation.x, 0);
    this.arms[1].rotation.x = this._wrapNear(this.arms[1].rotation.x, 0);
  }

  dispose() {
    this.scene.remove(this.group);
    this.mats.forEach((m) => m.dispose());
    this.ballMat.dispose();
    this.selMat.dispose();
    this.teamRing.material.dispose();
    this.arrow.material.dispose();
    this.iceShell.material.dispose();
    this.stars.children.forEach((s) => s.material && s.material.dispose && 0);
  }
}


// ============================================================================
//  GameEngine — boucle principale, machine à états du tour par tour,
//  entrées joueur, résolution des tirs / impacts / avalanche / victoire.
// ============================================================================
import * as THREE from 'three';
import {
  AMMO,
  AMMO_KEYS,
  CLASSES,
  CLASS_ORDER,
  DIRS8,
  GRID_W,
  GRID_D,
  STATE,
  TEAMS,
  MAPS,
  DIFFICULTY_ORDER,
  clamp,
  lerp,
  gauss,
  dirIndex,
  inBounds,
  cellToWorldX,
  cellToWorldZ,
} from './constants.js';
import { ProceduralAudioSynth } from './ProceduralAudioSynth.js';
import { VoxelArenaManager } from './VoxelArenaManager.js';
import { BallisticsAndWindEngine } from './BallisticsAndWindEngine.js';
import { SquadUnitEntity } from './SquadUnitEntity.js';
import { TacticalEnemyAI } from './TacticalEnemyAI.js';
import { CameraDirector } from './CameraDirector.js';
import { Environment } from './Environment.js';
import { EffectsManager } from './EffectsManager.js';
import { TacticalOverlay } from './TacticalOverlay.js';
import { UIManager } from './UIManager.js';
import { readSave, recordResult, writeSave } from './storage.js';
import { resolveQuality } from './quality.js';

const PLAYER_STATES = [STATE.PLAYER_SELECT, STATE.PLAYER_MOVE, STATE.PLAYER_BUILD, STATE.PLAYER_AIM];
const freshCharges = () => [
  { ice: AMMO.ice.charges, giant: AMMO.giant.charges, avalanche: AMMO.avalanche.charges },
  { ice: AMMO.ice.charges, giant: AMMO.giant.charges, avalanche: AMMO.avalanche.charges },
];
const freshStats = () => ({ shots: [0, 0], hits: [0, 0], blocks: [0, 0], damage: [0, 0] });

export class GameEngine {
  constructor(host) {
    this.host = host;
    this.disposed = false;
    this.state = STATE.TITLE;
    this.currentTeam = 0;
    this.turn = 0;
    this.over = false;
    this.units = [];
    this.selected = null;
    this.aim = null;
    this.charges = freshCharges();
    this.stats = freshStats();
    this.pendingAvalanche = null;
    this.tasks = [];
    this.keys = new Set();
    this.time = 0;
    this.save = readSave();
    this.difficulty = this.save.difficulty;
    this.mapId = this.save.mapId;
    this.moveCells = new Map();
    this.buildSet = new Map();
    this.coverDirty = true;
    this.uiDirty = true;
    this.creditTeam = 0;
    this.followUnit = null;
    this.aiActive = null;
    this.turnEnding = false;
    this.flareTimer = 0;
    this.confettiTimer = 0;
    this.pointer = { x: 0, y: 0, down: -1, sx: 0, sy: 0, moved: false, lx: 0, ly: 0, shift: false };
    this.raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();

    // --- rendu
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.canvas = this.renderer.domElement;
    host.appendChild(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 700);

    // --- modules
    this.audio = new ProceduralAudioSynth();
    this.arena = new VoxelArenaManager(this.scene);
    this.env = new Environment(this.scene, this.arena);
    this.ballistics = new BallisticsAndWindEngine(this.scene, this.arena);
    this.ballistics.audio = this.audio;
    this.ballistics.onTrail = (p) => this._trail(p);
    this.fx = new EffectsManager(this.scene);
    this.overlay = new TacticalOverlay(this.scene, this.arena);
    this.cam = new CameraDirector(this.camera, this.arena);
    this.ai = new TacticalEnemyAI(this, 1);
    this.ai.setDifficulty(this.difficulty);
    this.arena.onBlockDestroyed = () => {
      this.stats.blocks[this.creditTeam]++;
    };

    const uiRoot = document.createElement('div');
    host.appendChild(uiRoot);
    this.uiRoot = uiRoot;
    this.ui = new UIManager(uiRoot, {
      onStart: (id) => this.startMatch(id),
      onMapSelect: (id) => this.selectMap(id),
      onDifficultySelect: (id) => this.setDifficulty(id),
      onAction: (id) => this.onAction(id),
      onEndTurn: () => this.onEndTurnPressed(),
      onMute: () => this.toggleMute(),
      onSelectUnit: (id) => this.onSelectUnitById(id),
      onPowerChange: (v) => {
        if (this.aim) this.aim.power = clamp(v, 0.05, 1);
      },
      onAimButton: (k) => this.onAimButton(k),
      onCamera: (action) => {
        if (this.state === STATE.TITLE) return;
        if (action === 'left') this.cam.orbitBy(0.35, 0);
        else if (action === 'right') this.cam.orbitBy(-0.35, 0);
        else if (action === 'in') this.cam.zoom(0.85);
        else if (action === 'out') this.cam.zoom(1.18);
        if (this.cam.mode !== 'tactical' && this.state !== STATE.PLAYER_AIM && this.state !== STATE.PROJECTILE_FLIGHT) this.cam.mode = 'tactical';
      },
      onReplay: () => this.startMatch(this.mapId),
      onMenu: () => this.backToMenu(),
      onSettings: (patch) => this.applySettings(patch),
    });
    this.audio.setVolumes(this.save.music, this.save.sfx, this.save.muted);
    this.ui.setDifficultySelected(this.difficulty);
    this.ui.setRecord(this.save.stats);
    this.applyQuality(this.save.quality);
    this.ui.setSettings({ music: this.save.music, sfx: this.save.sfx, muted: this.save.muted, quality: this.save.quality });

    // --- événements
    this._on = [];
    this._listen(window, 'resize', () => this.onResize());
    this._listen(window, 'keydown', (e) => this.onKeyDown(e));
    this._listen(window, 'keyup', (e) => this.keys.delete(e.code));
    this._listen(window, 'blur', () => {
      this.keys.clear();
      this.pointer.down = -1;
    });
    this._listen(this.canvas, 'pointerdown', (e) => this.onPointerDown(e));
    this._listen(window, 'pointermove', (e) => this.onPointerMove(e));
    this._listen(window, 'pointerup', (e) => this.onPointerUp(e));
    this._listen(window, 'pointercancel', (e) => this.onPointerUp(e));
    this._listen(this.canvas, 'wheel', (e) => this.onWheel(e), { passive: false });
    this._listen(this.canvas, 'contextmenu', (e) => e.preventDefault());
    const unlock = () => this.audio.init();
    this._listen(window, 'pointerup', unlock, { once: true });
    this._listen(window, 'keydown', unlock, { once: true });

    this.onResize();
    this.lastT = performance.now();
    this.ballistics.rollWind();
    this.loadMap(this.mapId);
    this.showTitle();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  _listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    this._on.push([target, type, fn, opts]);
  }

  // ------------------------------------------------------------------ utilitaires
  delay(sec) {
    // Minuterie en temps reel : sur une machine lente, les pauses de jeu ne
    // doivent pas s'etirer parce que le rendu tourne a 10 images par seconde.
    return new Promise((res) => this.tasks.push({ until: performance.now() + sec * 1000, res }));
  }

  setState(s) {
    this.state = s;
    this.uiDirty = true;
    this.canvas.style.cursor = '';
  }

  isOver() {
    return this.over || this.disposed;
  }

  liveUnits(team = -1) {
    return this.units.filter((u) => u.alive && (team < 0 || u.team === team));
  }

  isPlayerState() {
    return this.currentTeam === 0 && PLAYER_STATES.includes(this.state) && !this.over;
  }

  toggleMute() {
    const m = this.audio.toggleMute();
    this.ui.setMuted(m);
    this.save.muted = m;
    this.save = writeSave(this.save);
  }

  applySettings(patch = {}) {
    const next = {};
    if (typeof patch.music === 'number' && Number.isFinite(patch.music)) next.music = Math.min(1, Math.max(0, patch.music));
    if (typeof patch.sfx === 'number' && Number.isFinite(patch.sfx)) next.sfx = Math.min(1, Math.max(0, patch.sfx));
    if (typeof patch.muted === 'boolean') next.muted = patch.muted;
    if (['auto', 'low', 'high'].includes(patch.quality)) next.quality = patch.quality;
    this.save = writeSave({ ...this.save, ...next });
    this.audio.setVolumes(this.save.music, this.save.sfx, this.save.muted);
    this.ui.setSettings({ music: this.save.music, sfx: this.save.sfx, muted: this.save.muted, quality: this.save.quality });
    if (next.quality) this.applyQuality(this.save.quality);
  }

  applyQuality(choice) {
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const connection = nav.connection || {};
    const preset = resolveQuality(choice, {
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemory: nav.deviceMemory,
      saveData: connection.saveData,
    });
    this.quality = preset;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap));
    this.renderer.shadowMap.enabled = preset.shadows;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.w && this.h) this.onResize();
  }

  selectMap(id) {
    if (!MAPS.some((m) => m.id === id)) return;
    this.audio.init();
    this.audio.click();
    this.loadMap(id);
    this.save.mapId = id;
    this.save = writeSave(this.save);
  }

  setDifficulty(id) {
    if (!DIFFICULTY_ORDER.includes(id)) return;
    this.difficulty = id;
    this.ai.setDifficulty(id);
    this.save.difficulty = id;
    this.save = writeSave(this.save);
    this.ui.setDifficultySelected(id);
    this.audio.click();
  }

  onResize() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  teamCenter(team) {
    const us = this.liveUnits(team);
    const c = new THREE.Vector3();
    if (!us.length) return c;
    us.forEach((u) => c.add(u.base));
    return c.multiplyScalar(1 / us.length);
  }

  // ------------------------------------------------------------------ cartes / unités
  loadMap(mapId) {
    this.mapId = mapId;
    this.units.forEach((u) => u.dispose());
    this.units = [];
    this.arena.loadMap(mapId);
    this.env.applyMap();
    this.spawnUnits();
    this.ballistics.units = this.units;
    this.ui.buildUnits(this.units);
    this.ui.setMapSelected(mapId);
    this.selected = null;
    this.coverDirty = true;
    this.uiDirty = true;
  }

  spawnUnits() {
    const sp = this.arena.spawns;
    CLASS_ORDER.forEach((cid, i) => {
      [0, 1].forEach((team) => {
        const s = sp[cid];
        const cx = team === 0 ? s.cx : GRID_W - 1 - s.cx;
        const u = new SquadUnitEntity({
          scene: this.scene,
          arena: this.arena,
          team,
          classId: cid,
          cell: { cx, cz: s.cz },
          name: CLASSES[cid].names[team],
          skinIndex: i,
        });
        u.onStep = () => this.audio.step();
        this.arena.setOccupant(cx, s.cz, u);
        this.units.push(u);
      });
    });
  }

  // ------------------------------------------------------------------ titre / partie
  showTitle() {
    this.setState(STATE.TITLE);
    this.over = false;
    this.cam.setMode('title');
    this.ui.showTitle(true);
    this.ui.showHUD(false);
    this.ui.hideVictory();
    this.ui.setMapSelected(this.mapId);
    this.ui.setDifficultySelected(this.difficulty);
    this.ui.setRecord(this.save.stats);
    this.ui.setWind(this.ballistics.wind);
    this.audio.setWind(this.ballistics.wind.strength);
  }

  backToMenu() {
    this.audio.click();
    this.resetMatchState();
    this.loadMap(this.mapId);
    this.showTitle();
  }

  resetMatchState() {
    this.tasks.length = 0;
    this.selected = null;
    this.aim = null;
    this.aiActive = null;
    this.followUnit = null;
    this.pendingAvalanche = null;
    this.charges = freshCharges();
    this.stats = freshStats();
    this.turn = 0;
    this.over = false;
    this.turnEnding = false;
    this.overlay.clearAll();
    this.overlay.hideAvalancheZone();
    this.ballistics.hidePreview();
    this.ballistics.live.forEach((p) => {
      this.scene.remove(p.mesh);
      if (p.whoosh) p.whoosh.stop();
    });
    this.ballistics.live = [];
    this.ui.showAim(false);
  }

  startMatch(mapId) {
    this.audio.init();
    this.audio.click();
    this.resetMatchState();
    this.loadMap(mapId);
    this.save.mapId = mapId;
    this.save = writeSave(this.save);
    this.ui.showTitle(false);
    this.ui.hideVictory();
    this.ui.showHUD(true);
    this.currentTeam = 1;
    this.ui.log('La bataille commence ! Que la récré soit glorieuse.', -1);
    this.beginTurn(0);
  }

  // ------------------------------------------------------------------ tours
  async beginTurn(team) {
    if (this.disposed) return;
    this.currentTeam = team;
    if (team === 0) this.turn++;
    this.turnEnding = false;
    this.setState(STATE.ANIMATING);
    this._clearSelection();
    const wr = this.ballistics;
    wr.rollWind();
    const wind = wr.wind;
    this.ui.setWind(wind);
    this.audio.setWind(wind.strength);
    this.ui.setTurn(this.turn, team);
    this.ui.showBanner(TEAMS[team].banner, team, `Vent ${wind.name} · ${Math.round(wind.speed)} km/h`);
    this.audio.chimeTurn(team);
    this.ui.log(`${TEAMS[team].banner} — Vent ${wind.name}, ${Math.round(wind.speed)} km/h`, team);
    const c = this.teamCenter(team);
    this.cam.focusOn(c.x, 0.6, c.z, { dist: 25, pitch: 0.82 });
    this.uiDirty = true;
    await this.delay(1.5);
    if (this.disposed || this.over) return;
    await this.resolveAvalanche();
    if (this.disposed || this.over) return;
    if (this.checkVictory()) return;
    this.liveUnits(team).forEach((u) => u.startTurn());
    this.coverDirty = true;
    this.uiDirty = true;
    if (team === 0) {
      this.setState(STATE.PLAYER_SELECT);
      const first = this.nextReadyUnit(null);
      if (first) this.selectUnit(first, true);
      else this.ui.toast('Aucune unité ne peut agir — Espace pour finir le tour');
    } else {
      this.setState(STATE.AI_TURN);
      await this.ai.playTurn();
      if (this.disposed || this.over) return;
      this._setAiActive(null);
      await this.delay(0.6);
      if (this.disposed || this.over) return;
      this.endTurn(true);
    }
  }

  onEndTurnPressed() {
    if (this.state === STATE.TITLE || this.over) return;
    if (!this.isPlayerState()) {
      this.audio.deny();
      return;
    }
    this.audio.click();
    this.endTurn();
  }

  endTurn(fromAI = false) {
    if (this.turnEnding || this.over || this.disposed) return;
    if (!fromAI && !this.isPlayerState()) return;
    this.turnEnding = true;
    const team = this.currentTeam;
    this.liveUnits(team).forEach((u) => u.endTurn());
    this._clearSelection();
    this.overlay.clearAll();
    this.beginTurn(1 - team);
  }

  _clearSelection() {
    if (this.selected) this.selected.setSelected(false);
    this.selected = null;
    this.aim = null;
    this.ballistics.hidePreview();
    this.ui.showAim(false);
    this.overlay.clearAll();
    this.moveCells.clear();
    this.buildSet.clear();
    this.uiDirty = true;
  }

  _setAiActive(u) {
    if (this.aiActive && this.aiActive !== u) this.aiActive.setSelected(false);
    this.aiActive = u;
    if (u) u.setSelected(true);
    this.selected = u;
    this.uiDirty = true;
  }

  nextReadyUnit(after, dir = 1) {
    const list = this.liveUnits(0).filter((u) => u.pa > 0);
    if (!list.length) return null;
    if (!after) return list[0];
    const i = list.indexOf(after);
    if (i < 0) return list[0];
    return list[(i + dir + list.length) % list.length];
  }

  // ------------------------------------------------------------------ sélection
  selectUnit(u, silent = false) {
    if (this.selected && this.selected !== u) this.selected.setSelected(false);
    this.overlay.clearAll();
    this.moveCells.clear();
    this.buildSet.clear();
    this.aim = null;
    this.ballistics.hidePreview();
    this.ui.showAim(false);
    this.selected = u;
    if (u) {
      u.setSelected(u.alive && u.team === 0);
      if (!silent) this.audio.select();
      this.cam.focusOn(u.base.x, u.base.y + 0.5, u.base.z, { mode: 'tactical' });
    }
    if (this.currentTeam === 0 && !this.over && PLAYER_STATES.includes(this.state) || this.state === STATE.ANIMATING) {
      if (this.currentTeam === 0 && !this.over) {
        if (u && u.team === 0 && u.alive && u.pa > 0) {
          this.setState(STATE.PLAYER_MOVE);
          this.showMoveGrid(u);
        } else {
          this.setState(STATE.PLAYER_SELECT);
        }
      }
    }
    this.coverDirty = true;
    this.uiDirty = true;
  }

  showMoveGrid(u) {
    const cells = this.arena.reachable(u.cell.cx, u.cell.cz, u.moveRange);
    this.moveCells = new Map(cells.map((c) => [c.cz * GRID_W + c.cx, c]));
    this.overlay.showMoveGrid(cells);
  }

  onSelectUnitById(id) {
    const u = this.units.find((x) => x.id === id);
    if (!u || !this.isPlayerState()) return;
    if (this.state === STATE.PLAYER_AIM) this.aim = null;
    this.selectUnit(u);
  }

  onTab(shift) {
    if (this.state === STATE.PLAYER_AIM && this.aim) {
      this.cycleTarget(shift ? -1 : 1);
      return;
    }
    if (!this.isPlayerState()) return;
    const cur = this.selected && this.selected.team === 0 ? this.selected : null;
    const next = this.nextReadyUnit(cur, shift ? -1 : 1);
    if (next) this.selectUnit(next);
  }

  onCancel() {
    if (this.state === STATE.PLAYER_AIM || this.state === STATE.PLAYER_BUILD) {
      this.audio.click();
      this.selectUnit(this.selected, true);
    } else if (this.isPlayerState() && this.selected) {
      this.selectUnit(null, true);
      this.setState(STATE.PLAYER_SELECT);
    }
  }

  // ------------------------------------------------------------------ actions du joueur
  onAction(id) {
    if (!this.isPlayerState()) return;
    const u = this.selected;
    if (!u || u.team !== 0 || !u.alive) {
      this.ui.toast('Sélectionnez d’abord un enfant de votre équipe');
      this.audio.deny();
      return;
    }
    if (u.pa <= 0) {
      this.ui.toast(`${u.name} n’a plus de points d’action`);
      this.audio.deny();
      return;
    }
    if (AMMO[id]) {
      const a = AMMO[id];
      if (a.tankOnly && u.classId !== 'tank') {
        this.ui.toast('Seul l’Artilleur Lourd peut lancer une Boule Géante');
        this.audio.deny();
        return;
      }
      if (a.charges !== Infinity && this.charges[0][id] <= 0) {
        this.ui.toast(`Plus de charges : ${a.name}`);
        this.audio.deny();
        return;
      }
      if (this.state === STATE.PLAYER_AIM && this.aim && this.aim.ammoKey === id) {
        this.onCancel();
        return;
      }
      this.audio.click();
      this.beginAim(u, id);
    } else if (id === 'build') {
      if (this.state === STATE.PLAYER_BUILD) {
        this.onCancel();
        return;
      }
      this.audio.click();
      this.beginBuild(u);
    } else if (id === 'cover') {
      if (u.crouched) {
        this.ui.toast(`${u.name} est déjà à couvert`);
        this.audio.deny();
        return;
      }
      this.actCover(u);
    }
  }

  async actMove(unit, cell) {
    const path = this.arena.findPath(unit.cell, cell, unit.moveRange);
    if (!path) {
      this.audio.deny();
      return;
    }
    this.setState(STATE.ANIMATING);
    this.overlay.clearAll();
    await this.performMove(unit, path);
    this.afterPlayerAction(unit);
  }

  async actBuild(unit, cell) {
    this.setState(STATE.ANIMATING);
    this.overlay.clearAll();
    await this.performBuild(unit, cell.cx, cell.cz);
    this.afterPlayerAction(unit);
  }

  async actCover(unit) {
    this.setState(STATE.ANIMATING);
    this.overlay.clearAll();
    await this.performCover(unit);
    this.afterPlayerAction(unit);
  }

  afterPlayerAction(unit) {
    if (this.disposed || this.over) return;
    if (this.checkVictory()) return;
    if (this.currentTeam !== 0) return;
    this.followUnit = null;
    if (unit && unit.alive && unit.pa > 0) {
      this.selectUnit(unit, true);
      return;
    }
    const next = this.nextReadyUnit(null);
    if (next) {
      this.selectUnit(next, true);
    } else {
      this._clearSelection();
      this.setState(STATE.PLAYER_SELECT);
      this.ui.toast('Tous les PA sont utilisés — fin du tour automatique');
      this.delay(1.4).then(() => {
        if (
          !this.disposed &&
          !this.over &&
          this.currentTeam === 0 &&
          this.state === STATE.PLAYER_SELECT &&
          !this.liveUnits(0).some((u) => u.pa > 0)
        ) {
          this.endTurn();
        }
      });
    }
  }

  // ------------------------------------------------------------------ actions (joueur + IA)
  async aiFocus(u) {
    this._setAiActive(u);
    this.cam.focusOn(u.base.x, u.base.y + 0.6, u.base.z, { dist: 17, pitch: 0.62 });
    await this.delay(0.75);
  }

  async performMove(unit, path) {
    unit.pa = Math.max(0, unit.pa - 1);
    const dest = path[path.length - 1];
    this.arena.setOccupant(unit.cell.cx, unit.cell.cz, null);
    this.arena.setOccupant(dest.cx, dest.cz, unit);
    this.followUnit = unit;
    this.uiDirty = true;
    await unit.moveAlong(path);
    this.followUnit = null;
    this.coverDirty = true;
    this.uiDirty = true;
    await this.delay(0.15);
  }

  async performBuild(unit, cx, cz) {
    unit.pa = Math.max(0, unit.pa - 1);
    const dx = cx - unit.cell.cx;
    const dz = cz - unit.cell.cz;
    unit.faceToward(cellToWorldX(cx), cellToWorldZ(cz));
    this.cam.focusOn(cellToWorldX(cx), this.arena.surfaceH(cx, cz) + 0.5, cellToWorldZ(cz), { dist: 14, pitch: 0.7 });
    this.uiDirty = true;
    await unit.playBuild();
    const res = this.arena.buildWall(cx, cz, dx, dz, 2, 0);
    this.audio.pack(0);
    this.audio.pack(0.12);
    this.audio.pack(0.26);
    res.cells.forEach((c) => {
      this.fx.puff(cellToWorldX(c.cx), this.arena.surfaceH(c.cx, c.cz), cellToWorldZ(c.cz), {
        count: 7,
        speed: 1.4,
        size: 0.25,
        life: 0.6,
      });
    });
    this.popupAt(new THREE.Vector3(cellToWorldX(cx), this.arena.surfaceH(cx, cz) + 1.4, cellToWorldZ(cz)), 'MUR !', 'info');
    this.ui.log(`${unit.name} érige un mur de neige.`, unit.team);
    this.coverDirty = true;
    this.uiDirty = true;
    await this.delay(0.55);
  }

  async performCover(unit) {
    if (unit.pa < 1 || unit.crouched) return;
    unit.pa -= 1;
    unit.crouched = true;
    unit.status.motivated = true;
    this.audio.pack();
    this.fx.puff(unit.base.x, unit.base.y + 0.1, unit.base.z, { count: 8, speed: 1.4, size: 0.22 });
    this.popupAt(unit.headWorld(), 'À COUVERT ! 🔥', 'info');
    this.ui.log(`${unit.name} se met à couvert et compacte une boule renforcée.`, unit.team);
    this.coverDirty = true;
    this.uiDirty = true;
    await this.delay(0.6);
  }

  // ------------------------------------------------------------------ visée
  beginBuild(u) {
    this.overlay.clearAll();
    this.buildSet.clear();
    const range = u.classId === 'builder' ? CLASSES.builder.buildRange : 1;
    const cells = [];
    for (let dz = -range; dz <= range; dz++) {
      for (let dx = -range; dx <= range; dx++) {
        if (!dx && !dz) continue;
        const cx = u.cell.cx + dx;
        const cz = u.cell.cz + dz;
        if (!inBounds(cx, cz)) continue;
        const wc = this.arena.wallCells(cx, cz, dx, dz, 2);
        if (wc.some((c) => c.cx === cx && c.cz === cz)) {
          cells.push({ cx, cz });
          this.buildSet.set(cz * GRID_W + cx, { cx, cz, dx, dz });
        }
      }
    }
    if (!cells.length) {
      this.ui.toast('Aucun emplacement disponible pour un mur');
      this.audio.deny();
      this.selectUnit(u, true);
      return;
    }
    this.overlay.showBuildCells(cells);
    this.setState(STATE.PLAYER_BUILD);
    this.ui.toast('Choisissez où ériger le mur (3 de large, 2 de haut)');
    this.uiDirty = true;
  }

  beginAim(u, ammoKey) {
    this.overlay.clearAll();
    const foes = this.liveUnits(1 - u.team);
    let nearest = null;
    let bd = Infinity;
    foes.forEach((f) => {
      const d = Math.hypot(f.base.x - u.base.x, f.base.z - u.base.z);
      if (d < bd) {
        bd = d;
        nearest = f;
      }
    });
    const az0 = nearest ? Math.atan2(nearest.base.x - u.base.x, nearest.base.z - u.base.z) : Math.PI / 2;
    this.aim = {
      unit: u,
      ammoKey,
      az: az0,
      el: 0.7,
      power: 0.7,
      target: nearest,
      bias: [gauss() * u.cls.windErr, gauss() * u.cls.windErr],
    };
    if (nearest) this.autoAim(nearest);
    u.faceYaw(this.aim.az);
    this.cam.aim.wide = false;
    this.cam.setAim(u, this.aim.az, this.aim.el);
    this.setState(STATE.PLAYER_AIM);
    this.ui.showAim(true);
    this.uiDirty = true;
    this.coverDirty = true;
  }

  estWind() {
    const w = this.ballistics.windKmh;
    return this.aim ? [w[0] + this.aim.bias[0], w[1] + this.aim.bias[1]] : w;
  }

  /** Suggestion de tir vers une cible (basée sur le vent estimé). */
  autoAim(target) {
    const A = this.aim;
    const u = A.unit;
    const key = A.ammoKey;
    const wind = this.estWind();
    A.target = target;
    const p = target.chestPos();
    const tgt = key === 'giant' || key === 'avalanche' ? [p[0], target.base.y + 0.45, p[2]] : p;
    const els =
      key === 'giant'
        ? [0.96, 0.75, 1.2, 1.38]
        : key === 'avalanche'
          ? [0.85, 0.6, 1.1, 1.32]
          : [0.7, 0.96, 0.45, 1.2, 0.3, 1.38];
    let fallback = null;
    let bestD = Infinity;
    for (const el of els) {
      let origin = u.releasePoint(Math.atan2(tgt[0] - u.base.x, tgt[2] - u.base.z));
      const sol = this.ballistics.solve(origin, tgt, key, el, wind, u.cls.speedMul);
      if (!sol.ok) continue;
      origin = u.releasePoint(sol.az);
      const vel = this.ballistics.launchVelocity(sol.az, el, sol.power, key, u.cls.speedMul);
      const sim = this.ballistics.simulate(origin, vel, key, { units: this.units, shooter: u, windKmh: wind, step: 0.02 });
      const h = sim.hit;
      let d = Math.hypot(h.x - p[0], h.z - p[2]);
      if (key !== 'giant' && key !== 'avalanche') {
        if (h.kind === 'unit' && h.unit === target) d = 0;
        else d += 3;
      } else if (h.kind === 'block' || h.kind === 'obstacle') d += 1.5;
      if (d < bestD) {
        bestD = d;
        fallback = sol;
      }
      if (d < 0.05) break;
    }
    if (fallback) {
      A.az = fallback.az;
      A.el = fallback.el;
      A.power = fallback.power;
    } else {
      A.az = Math.atan2(tgt[0] - u.base.x, tgt[2] - u.base.z);
      A.el = 0.78;
      A.power = 1;
    }
    u.faceYaw(A.az);
  }

  cycleTarget(dir) {
    const A = this.aim;
    const foes = this.liveUnits(1 - A.unit.team);
    if (!foes.length) return;
    const i = Math.max(0, foes.indexOf(A.target));
    const next = foes[(i + dir + foes.length) % foes.length];
    this.audio.click();
    this.autoAim(next);
  }

  onAimButton(k) {
    if (k === 'cancel') this.onCancel();
    else if (k === 'target') this.cycleTarget(1);
    else if (k === 'view') this.cam.toggleWide();
    else if (k === 'fire') this.fireAim();
  }

  fireAim() {
    if (this.state !== STATE.PLAYER_AIM || !this.aim) return;
    const A = this.aim;
    this.aim = null;
    this.ballistics.hidePreview();
    this.ui.showAim(false);
    this.setState(STATE.ANIMATING);
    this.audio.click();
    this.performShot(A.unit, { az: A.az, el: A.el, power: A.power, ammoKey: A.ammoKey }).then(() =>
      this.afterPlayerAction(A.unit),
    );
  }

  updateAim(dt) {
    const A = this.aim;
    if (!A) return;
    const u = A.unit;
    const ammo = AMMO[A.ammoKey];
    const k = this.keys;
    const fine = k.has('ShiftLeft') || k.has('ShiftRight') ? 0.25 : 1;
    if (k.has('ArrowLeft') || k.has('KeyA')) A.az += dt * 0.7 * fine;
    if (k.has('ArrowRight') || k.has('KeyD')) A.az -= dt * 0.7 * fine;
    if (k.has('ArrowUp') || k.has('KeyW')) A.el += dt * 0.55 * fine;
    if (k.has('ArrowDown') || k.has('KeyS')) A.el -= dt * 0.55 * fine;
    if (k.has('KeyE') || k.has('PageUp') || k.has('Equal') || k.has('NumpadAdd')) A.power += dt * 0.35 * fine;
    if (k.has('KeyQ') || k.has('PageDown') || k.has('Minus') || k.has('NumpadSubtract')) A.power -= dt * 0.35 * fine;
    A.el = clamp(A.el, 0.05, 1.43);
    A.power = clamp(A.power, 0.05, 1);
    u.faceYaw(A.az);

    const origin = u.releasePoint(A.az);
    const vel = this.ballistics.launchVelocity(A.az, A.el, A.power, A.ammoKey, u.cls.speedMul);
    const sim = this.ballistics.simulate(origin, vel, A.ammoKey, {
      units: this.units,
      shooter: u,
      windKmh: this.estWind(),
      record: true,
      step: 0.01,
    });
    const hit = sim.hit;
    const dist = Math.hypot(hit.x - origin[0], hit.z - origin[2]);
    const radius = Math.max(0.15, dist * u.cls.scatter * 1.6 + 0.07 * u.cls.windErr * hit.t * hit.t * ammo.windFactor);
    let kind = 'ground';
    let targetText = '—';
    let targetClass = '';
    let targetSub = '';
    if (hit.kind === 'unit') {
      const v = hit.unit;
      kind = v.team !== u.team ? 'enemy' : 'ally';
      targetText = v.name;
      targetClass = kind;
      const cov = this.coverResult(v, u, hit);
      targetSub = cov.absorbed ? 'bloqué par le couvert' : `${v.hp} PV`;
    } else if (hit.kind === 'block') {
      kind = 'block';
      targetText = 'BLOC';
      targetSub = 'mur de neige';
    } else if (hit.kind === 'obstacle') {
      targetText = 'SAPIN';
    } else {
      targetSub = hit.kind === 'out' ? 'hors terrain' : 'sol';
    }
    this.ballistics.showPreview(sim.points, hit, radius, kind, this.time);
    this.cam.setAim(u, A.az, A.el, [hit.x, hit.y, hit.z]);
    this.ui.updateAim({
      ammo,
      azDeg: ((((A.az * 180) / Math.PI) % 360) + 360) % 360,
      elDeg: (A.el * 180) / Math.PI,
      dist,
      power: A.power,
      radius,
      targetText,
      targetClass,
      targetSub,
    });
  }

  // ------------------------------------------------------------------ tirs
  damageFor(shooter, ammoKey, dist, target) {
    let base = AMMO[ammoKey].damage;
    if (ammoKey === 'classic' && shooter.classId === 'scout') base = 18;
    if (ammoKey === 'classic' && shooter.classId === 'sniper' && dist >= 9) base *= 1.6;
    if (shooter.status.motivated) base *= 1.3;
    if (target && target.crouched) base *= 0.7;
    return Math.round(base);
  }

  blastDamage(d) {
    return Math.round(lerp(40, 14, clamp(d / (AMMO.giant.blastRadius + 0.35), 0, 1)));
  }

  zoneAt(x, z) {
    const cx = Math.floor(x + GRID_W / 2);
    const cz = Math.floor(z + GRID_D / 2);
    return { x0: clamp(cx - 1, 0, GRID_W - 4), z0: clamp(cz - 1, 0, GRID_D - 4) };
  }

  /** Les tirs rasants frappent le bloc de couvert au lieu de l'enfant. */
  coverResult(target, shooter, hit) {
    const cov = this.arena.getCover(target.cell.cx, target.cell.cz, shooter.cell.cx, shooter.cell.cz);
    let level = cov.level;
    if (target.crouched && level > 0) level = 2;
    const descent = (Math.atan2(-hit.vy, Math.hypot(hit.vx, hit.vz)) * 180) / Math.PI;
    const thr = level === 2 ? 48 : level === 1 ? 26 : 0;
    return { level, absorbed: level > 0 && descent < thr, cell: cov.cell, descent };
  }

  async performShot(unit, aim) {
    const key = aim.ammoKey;
    const ammo = AMMO[key];
    const team = unit.team;
    const prevState = this.state;
    unit.pa = 0;
    unit.crouched = false;
    if (ammo.charges !== Infinity) this.charges[team][key] = Math.max(0, this.charges[team][key] - 1);
    unit.faceYaw(aim.az);
    this.overlay.clearAll();
    const o0 = unit.releasePoint(aim.az);
    const v0 = this.ballistics.launchVelocity(aim.az, aim.el, aim.power, key, unit.cls.speedMul);
    const s0 = this.ballistics.simulate(o0, v0, key, { units: this.units, shooter: unit, step: 0.02 });
    this.cam.setAim(unit, aim.az, aim.el, [s0.hit.x, s0.hit.y, s0.hit.z]);
    this.uiDirty = true;
    this.ui.log(`${unit.name} lance : ${ammo.name} !`, team);
    await this.delay(team === 1 ? 0.8 : 0.25);
    const count = unit.classId === 'scout' && key === 'classic' ? 2 : 1;
    const flights = [];
    for (let i = 0; i < count; i++) {
      await unit.playThrow(key);
      if (this.disposed) return;
      this.audio.throwSound();
      const sc = unit.cls.scatter;
      const az = aim.az + gauss() * sc;
      const el = aim.el + gauss() * sc * 0.5;
      const pow = clamp(aim.power * (1 + gauss() * sc * 0.8), 0.02, 1);
      const origin = unit.releasePoint(az);
      const vel = this.ballistics.launchVelocity(az, el, pow, key, unit.cls.speedMul);
      this.stats.shots[team]++;
      unit.stats.shots++;
      const p = this.ballistics.launch({ origin, vel, ammoKey: key, shooter: unit });
      this.setState(STATE.PROJECTILE_FLIGHT);
      flights.push(p.promise.then((hit) => this.resolveImpact(unit, key, hit)));
      if (i < count - 1) await this.delay(0.12);
    }
    await Promise.all(flights);
    await this.delay(key === 'giant' ? 1.7 : 1.2);
    unit.status.motivated = false;
    this.coverDirty = true;
    this.uiDirty = true;
    if (this.state === STATE.PROJECTILE_FLIGHT) this.setState(prevState === STATE.AI_TURN ? STATE.AI_TURN : STATE.ANIMATING);
  }

  _trail(p) {
    if (p.ammoKey === 'avalanche') this.fx.smoke(p.s.x, p.s.y, p.s.z);
    else if (p.ammoKey === 'ice') this.fx.sparkle(p.s.x, p.s.y, p.s.z);
    else if (p.ammoKey === 'giant') this.fx.puff(p.s.x, p.s.y, p.s.z, { count: 1, speed: 0.3, size: 0.3, life: 0.5, up: 0.1 });
  }

  popupAt(v, text, kind) {
    this.ui.popup(v, text, kind);
  }

  resolveImpact(shooter, key, hit) {
    this.creditTeam = shooter.team;
    this.cam.impact(hit.x, hit.y, hit.z);
    if (key === 'classic' || key === 'ice') this.directImpact(shooter, key, hit);
    else if (key === 'giant') this.giantImpact(shooter, hit);
    else this.flareImpact(shooter, hit);
    this.coverDirty = true;
    this.uiDirty = true;
  }

  directImpact(shooter, key, hit) {
    const ice = key === 'ice';
    const fx = this.fx;
    if (hit.kind === 'unit') {
      const v = hit.unit;
      const dist = Math.hypot(v.base.x - shooter.base.x, v.base.z - shooter.base.z);
      const cov = this.coverResult(v, shooter, hit);
      if (cov.absorbed) {
        this.popupAt(v.headWorld(), 'COUVERT !', 'miss');
        if (cov.cell) this.chipTop(cov.cell[0], cov.cell[1]);
        fx.puff(hit.x, hit.y, hit.z, { count: 10, speed: 2.4 });
        this.audio.splat(1);
        this.ui.log(`Le couvert de ${v.name} encaisse le tir !`, v.team);
        return;
      }
      const dmg = this.damageFor(shooter, key, dist, v);
      const crit = shooter.classId === 'sniper' && key === 'classic' && dist >= 9;
      if (v.team !== shooter.team) {
        shooter.stats.hits++;
        this.stats.hits[shooter.team]++;
      }
      fx.puff(hit.x, hit.y, hit.z, { count: 14, speed: 3, size: 0.3 });
      if (ice) {
        fx.shards(hit.x, hit.y, hit.z, 16);
        this.audio.iceHit();
      } else this.audio.thud();
      this.applyDamage(v, dmg, { source: shooter, dir: [hit.vx, hit.vz], status: ice ? 'frozen' : null, crit });
    } else if (hit.kind === 'block') {
      const r = this.arena.damageBlock(hit.cx, hit.cz, hit.blockIndex, 1);
      fx.puff(hit.x, hit.y, hit.z, { count: 12, speed: 2.6, size: 0.3 });
      if (r.destroyed) {
        this.audio.blockBreak();
        if (r.ice) this.audio.shatter();
      } else if (r.ice) {
        this.audio.iceHit();
        this.popupAt(new THREE.Vector3(hit.x, hit.y + 0.5, hit.z), 'FISSURE !', 'ice');
      } else this.audio.splat(1);
      if (ice) fx.shards(hit.x, hit.y, hit.z, 10);
    } else {
      fx.puff(hit.x, hit.y + 0.05, hit.z, { count: 9, speed: 2, size: 0.26 });
      this.audio.splat(0.8);
      if (ice) {
        fx.shards(hit.x, hit.y + 0.1, hit.z, 8);
        this.audio.chime(2);
      }
      this.popupAt(new THREE.Vector3(hit.x, hit.y + 0.7, hit.z), 'RATÉ !', 'miss');
    }
  }

  chipTop(cx, cz) {
    const st = this.arena.getStack(cx, cz);
    if (st.length) {
      const r = this.arena.damageBlock(cx, cz, st.length - 1, 1);
      if (r.destroyed) this.audio.blockBreak();
    }
  }

  applyDamage(v, dmg, { source, dir, status, crit = false } = {}) {
    v.hp = Math.max(0, v.hp - dmg);
    const enemy = source && source.team !== v.team;
    if (enemy) {
      source.stats.damage += dmg;
      this.stats.damage[source.team] += dmg;
    }
    v.hitReact(dir ? dir[0] : 0, dir ? dir[1] : 1, crit ? 1.5 : 1);
    const head = v.headWorld();
    this.popupAt(head, crit ? `CRITIQUE ! -${dmg}` : `-${dmg} !`, crit ? 'crit' : 'dmg');
    if (crit) this.audio.crit();
    if (status === 'frozen') {
      v.status.frozen = true;
      this.popupAt(head.clone().add(new THREE.Vector3(0, 0.55, 0)), 'GELÉ !', 'ice');
    } else if (status === 'stunned') {
      v.status.stunned = true;
      this.popupAt(head.clone().add(new THREE.Vector3(0, 0.55, 0)), 'ÉTOURDI !', 'warn');
    }
    this.ui.log(`${v.name} perd ${dmg} PV${status === 'frozen' ? ' et est gelé' : ''}.`, v.team);
    if (v.hp <= 0) {
      v.freezeSolid();
      this.arena.setOccupant(v.cell.cx, v.cell.cz, null);
      this.popupAt(head.clone().add(new THREE.Vector3(0, 0.9, 0)), 'GLACÉ !', 'ice');
      this.audio.shatter();
      this.fx.shards(v.base.x, v.base.y + 0.9, v.base.z, 22);
      if (source && source.team !== v.team) source.stats.kills++;
      this.ui.log(`${v.name} est complètement gelé !`, v.team);
    }
    this.uiDirty = true;
  }

  giantImpact(shooter, hit) {
    const R = AMMO.giant.blastRadius;
    this.audio.boom();
    this.cam.shake(0.9);
    this.fx.puff(hit.x, hit.y, hit.z, { count: 40, speed: 6, size: 0.7, life: 1.1, up: 5 });
    this.fx.shards(hit.x, hit.y + 0.3, hit.z, 14);
    const destroyed = this.arena.destroyInRadius(hit.x, hit.y, hit.z, R);
    let hitEnemy = false;
    for (const v of this.units) {
      if (!v.alive) continue;
      const c = v.chestPos();
      const d = Math.hypot(c[0] - hit.x, c[1] - hit.y, c[2] - hit.z);
      if (d > R + 0.35) continue;
      const dx = v.base.x - hit.x;
      const dz = v.base.z - hit.z;
      const dmg = this.blastDamage(d);
      this.applyDamage(v, dmg, { source: shooter, dir: [dx || 0.01, dz || 0.01], status: 'stunned' });
      if (v.team !== shooter.team) hitEnemy = true;
      if (v.alive) this.knockUnit(v, dx, dz, d < 1.3 ? 2 : 1);
    }
    if (hitEnemy) {
      shooter.stats.hits++;
      this.stats.hits[shooter.team]++;
    }
    this.units.forEach((u) => u.alive && u.settleOnGround());
    this.popupAt(
      new THREE.Vector3(hit.x, hit.y + 1.6, hit.z),
      destroyed > 0 ? `${destroyed} BLOCS PULVÉRISÉS !` : 'BOUM !',
      'crit',
    );
    this.ui.log(`La Boule Géante pulvérise ${destroyed} bloc(s) !`, shooter.team);
  }

  knockUnit(v, dx, dz, cells) {
    const d = DIRS8[dirIndex(dx, dz)];
    let cx = v.cell.cx;
    let cz = v.cell.cz;
    for (let i = 0; i < cells; i++) {
      const nx = cx + d[0];
      const nz = cz + d[1];
      if (!inBounds(nx, nz)) break;
      if (this.arena.stepCost(cx, cz, nx, nz) === Infinity) break;
      cx = nx;
      cz = nz;
    }
    if (cx !== v.cell.cx || cz !== v.cell.cz) {
      this.arena.setOccupant(v.cell.cx, v.cell.cz, null);
      this.arena.setOccupant(cx, cz, v);
      v.teleportTo(cx, cz);
      v.crouched = false;
    }
  }

  flareImpact(shooter, hit) {
    const zone = this.zoneAt(hit.x, hit.z);
    this.pendingAvalanche = { team: shooter.team, ...zone };
    this.overlay.showAvalancheZone(zone.x0, zone.z0, 4, 4);
    this.audio.flare();
    this.fx.puff(hit.x, hit.y + 0.2, hit.z, { count: 16, speed: 2.4, size: 0.4, life: 1.0, color: [1, 0.35, 0.25] });
    this.popupAt(new THREE.Vector3(hit.x, hit.y + 1.5, hit.z), 'AVALANCHE IMMINENTE !', 'warn');
    this.ui.log('Fusée rouge ! Une avalanche va s’abattre au prochain tour.', shooter.team);
  }

  async resolveAvalanche() {
    const p = this.pendingAvalanche;
    if (!p) return;
    this.pendingAvalanche = null;
    this.creditTeam = p.team;
    const cx = p.x0 + 2;
    const cz = p.z0 + 2;
    const wx = cellToWorldX(0) - 0.5 + cx;
    const wz = cellToWorldZ(0) - 0.5 + cz;
    this.cam.focusOn(wx, 1, wz, { dist: 19, pitch: 0.62 });
    this.ui.showBanner('AVALANCHE !', p.team, 'La neige dévale sur la zone marquée');
    this.audio.rumble(3.2);
    await this.delay(0.9);
    if (this.disposed) return;
    for (let k = 0; k < 4; k++) {
      this.fx.avalancheRain(p.x0 + cellToWorldX(0) - 0.5, p.z0 + cellToWorldZ(0) - 0.5, 4, 4, 28);
      this.cam.shake(0.35);
      await this.delay(0.28);
      if (this.disposed) return;
    }
    // ensevelissement
    this.cam.shake(1.1);
    this.arena.clearZone(p.x0, p.z0, 4, 4);
    for (const v of this.units) {
      if (!v.alive) continue;
      if (v.cell.cx >= p.x0 && v.cell.cx < p.x0 + 4 && v.cell.cz >= p.z0 && v.cell.cz < p.z0 + 4) {
        const shooterRef = { team: p.team, stats: { damage: 0, kills: 0, hits: 0, shots: 0 } };
        this.applyDamage(v, AMMO.avalanche.damage, { source: shooterRef, dir: [0.01, 0.01], status: 'stunned' });
        if (v.team !== p.team) {
          this.stats.hits[p.team]++;
        }
        this.fx.puff(v.base.x, v.base.y + 0.5, v.base.z, { count: 20, speed: 3.5, size: 0.5, life: 1.0, up: 4 });
      }
    }
    // dépôt de neige : petits tas là où personne ne se trouve
    for (let z = p.z0; z < p.z0 + 4; z++) {
      for (let x = p.x0; x < p.x0 + 4; x++) {
        const i = z * GRID_W + x;
        if (this.arena.occupant[i] || this.arena.navBlocked[i] || this.arena.obstacle[i]) continue;
        if (Math.random() < 0.6) this.arena.addBlock(x, z, 0, true);
      }
    }
    this.units.forEach((u) => u.alive && u.settleOnGround());
    this.overlay.hideAvalancheZone();
    this.ui.log('L’avalanche ensevelit la zone !', p.team);
    this.coverDirty = true;
    this.uiDirty = true;
    await this.delay(1.3);
  }

  // ------------------------------------------------------------------ victoire
  checkVictory() {
    if (this.over) return true;
    const r = this.liveUnits(0).length;
    const b = this.liveUnits(1).length;
    if (r > 0 && b > 0) return false;
    const winner = r === 0 && b === 0 ? -1 : r > 0 ? 0 : 1;
    this.endMatch(winner);
    return true;
  }

  endMatch(winner) {
    if (this.over) return;
    this.over = true;
    this.save = recordResult(this.save, { winner, shots: this.stats.shots[0], hits: this.stats.hits[0] });
    this.save = writeSave(this.save);
    this.ui.setRecord(this.save.stats);
    this.setState(STATE.VICTORY_SCREEN);
    this.overlay.clearAll();
    this.overlay.hideAvalancheZone();
    this.ballistics.hidePreview();
    this.aim = null;
    this.selected = null;
    this.units.forEach((u) => u.setSelected(false));
    const winners = winner < 0 ? [] : this.liveUnits(winner);
    winners.forEach((u) => u.celebrate());
    const c = winner < 0 ? new THREE.Vector3() : this.teamCenter(winner);
    this.cam.focusOn(c.x, 1.3, c.z, { mode: 'victory' });
    this.audio.bell();
    this.confettiTimer = 0;
    this.ui.showBanner(
      winner < 0 ? 'ÉGALITÉ !' : winner === 0 ? 'VICTOIRE ROUGE !' : 'VICTOIRE BLEUE !',
      winner,
      'DRIIIING ! FIN DE LA RÉCRÉ',
    );
    this.delay(2.2).then(() => {
      if (this.disposed || this.state !== STATE.VICTORY_SCREEN) return;
      this.ui.showHUD(false);
      this.ui.showVictory(winner, this.stats, this.units);
    });
  }

  // ------------------------------------------------------------------ cover
  refreshCover() {
    const a = this.arena;
    const reds = this.liveUnits(0);
    const blues = this.liveUnits(1);
    const nearest = (u, list) => {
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
    };
    this.units.forEach((u) => {
      if (!u.alive) {
        u.coverLevel = 0;
        return;
      }
      let ref;
      if (u.team === 0) ref = nearest(u, blues);
      else if (this.aim) ref = this.aim.unit;
      else if (this.selected && this.selected.team === 0 && this.selected.alive) ref = this.selected;
      else ref = nearest(u, reds);
      if (!ref) {
        u.coverLevel = 0;
        return;
      }
      let lvl = a.getCover(u.cell.cx, u.cell.cz, ref.cell.cx, ref.cell.cz).level;
      if (u.crouched && lvl > 0) lvl = 2;
      u.coverLevel = lvl;
    });
  }

  // ------------------------------------------------------------------ entrées
  onKeyDown(e) {
    if (this.disposed) return;
    const code = e.code;
    if (code === 'Escape' && this.ui.settingsOpen) {
      this.ui.toggleSettings(false);
      return;
    }
    this.keys.add(code);
    if (code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.onEndTurnPressed();
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.onTab(e.shiftKey);
      return;
    }
    if (e.repeat) return;
    if (this.state === STATE.TITLE) {
      if (code === 'Enter') this.startMatch(this.ui.selectedMap);
      return;
    }
    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }
    if (code === 'Escape') {
      this.onCancel();
      return;
    }
    if (!this.isPlayerState()) return;
    const digit = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[code];
    if (digit !== undefined) {
      this.onAction(AMMO_KEYS[digit]);
      return;
    }
    if (code === 'KeyB') this.onAction('build');
    else if (code === 'KeyG') this.onAction('cover');
    else if (code === 'KeyV' && this.state === STATE.PLAYER_AIM) this.cam.toggleWide();
    else if ((code === 'Enter' || code === 'NumpadEnter' || code === 'KeyF') && this.state === STATE.PLAYER_AIM) this.fireAim();
  }

  handleKeys(dt) {
    if (this.state === STATE.TITLE || this.state === STATE.PLAYER_AIM) return;
    if (this.state === STATE.PROJECTILE_FLIGHT || this.state === STATE.VICTORY_SCREEN) return;
    const k = this.keys;
    let dx = 0;
    let dz = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) dz += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) dz -= 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) dx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) dx += 1;
    if (dx || dz) {
      const s = this.cam.orbit.dist * 0.9 * dt;
      this.cam.pan(dx * s, dz * s);
    }
    if (k.has('KeyQ')) this.cam.orbitBy(-1.6 * dt, 0);
    if (k.has('KeyE')) this.cam.orbitBy(1.6 * dt, 0);
  }

  onPointerDown(e) {
    const p = this.pointer;
    p.down = e.button;
    p.sx = p.lx = e.clientX;
    p.sy = p.ly = e.clientY;
    p.moved = false;
    p.shift = e.shiftKey;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
  }

  onPointerMove(e) {
    if (this.disposed) return;
    const p = this.pointer;
    p.x = e.clientX;
    p.y = e.clientY;
    if (p.down >= 0) {
      const dx = e.clientX - p.lx;
      const dy = e.clientY - p.ly;
      p.lx = e.clientX;
      p.ly = e.clientY;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 5) p.moved = true;
      if (!p.moved) return;
      if (p.down === 2 && this.state !== STATE.TITLE) {
        this.cam.orbitBy(-dx * 0.006, dy * 0.005);
        if (this.cam.mode !== 'tactical' && this.state !== STATE.PLAYER_AIM && this.state !== STATE.PROJECTILE_FLIGHT) this.cam.mode = 'tactical';
      } else if (p.down === 1 || (p.down === 0 && p.shift)) {
        const s = this.cam.orbit.dist * 0.0016;
        this.cam.pan(-dx * s, dy * s);
      } else if (p.down === 0 && this.state === STATE.PLAYER_AIM && this.aim) {
        const fine = p.shift ? 0.3 : 1;
        this.aim.az -= dx * 0.0032 * fine;
        this.aim.el -= dy * 0.0028 * fine;
      }
      return;
    }
    this.updateHover();
  }

  onPointerUp(e) {
    const p = this.pointer;
    const was = p.down;
    p.down = -1;
    if (this.disposed) return;
    if (was === 0 && !p.moved && e.target === this.canvas) this.onClick(e.clientX, e.clientY);
  }

  onWheel(e) {
    e.preventDefault();
    if (this.state === STATE.PLAYER_AIM && this.aim) {
      this.aim.power = clamp(this.aim.power - Math.sign(e.deltaY) * 0.03, 0.05, 1);
      return;
    }
    if (this.state === STATE.PROJECTILE_FLIGHT) return;
    this.cam.zoom(e.deltaY > 0 ? 1.1 : 0.9);
  }

  pick(cx, cy) {
    const rect = this.canvas.getBoundingClientRect();
    this._ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this._ndc, this.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;
    const cell = this.arena.pickCell(o.x, o.y, o.z, d.x, d.y, d.z);
    let best = null;
    let bt = cell ? cell.t : Infinity;
    for (const u of this.units) {
      if (!u.alive) continue;
      const c = u.chestPos();
      const r = 0.72 * u.cls.scale;
      const ox = c[0] - o.x;
      const oy = c[1] - o.y;
      const oz = c[2] - o.z;
      const tca = ox * d.x + oy * d.y + oz * d.z;
      if (tca < 0) continue;
      const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
      if (d2 > r * r) continue;
      const t = tca - Math.sqrt(r * r - d2);
      if (t < bt) {
        bt = t;
        best = u;
      }
    }
    return { cell, unit: best };
  }

  updateHover() {
    if (this.state === STATE.TITLE || this.over) return;
    const ov = this.overlay;
    if (![STATE.PLAYER_SELECT, STATE.PLAYER_MOVE, STATE.PLAYER_BUILD, STATE.PLAYER_AIM].includes(this.state)) {
      ov.setHover(null);
      return;
    }
    const pk = this.pick(this.pointer.x, this.pointer.y);
    let cursor = '';
    if (this.state === STATE.PLAYER_MOVE) {
      const u = this.selected;
      if (pk.unit) {
        ov.setHover(pk.unit.cell, pk.unit.team === 0 ? 0xffe36a : 0xff6a5a);
        ov.clearPath();
        cursor = 'pointer';
      } else if (pk.cell && this.moveCells.has(pk.cell.cz * GRID_W + pk.cell.cx) && u) {
        const c = { cx: pk.cell.cx, cz: pk.cell.cz };
        ov.setHover(c, 0x7fe0ff);
        const path = this.arena.findPath(u.cell, c, u.moveRange);
        if (path) ov.showPath(path);
        cursor = 'pointer';
      } else {
        ov.setHover(null);
        ov.clearPath();
      }
    } else if (this.state === STATE.PLAYER_BUILD) {
      const b = pk.cell ? this.buildSet.get(pk.cell.cz * GRID_W + pk.cell.cx) : null;
      if (b) {
        ov.setHover({ cx: b.cx, cz: b.cz }, 0xffc060);
        ov.showGhost(this.arena.wallCells(b.cx, b.cz, b.dx, b.dz, 2));
        cursor = 'pointer';
      } else {
        ov.setHover(null);
        ov.clearGhost();
      }
    } else if (this.state === STATE.PLAYER_AIM) {
      ov.setHover(null);
      if (pk.unit && pk.unit.team !== 0) cursor = 'crosshair';
    } else {
      if (pk.unit) {
        ov.setHover(pk.unit.cell, pk.unit.team === 0 ? 0xffe36a : 0xff6a5a);
        cursor = 'pointer';
      } else ov.setHover(null);
    }
    this.canvas.style.cursor = cursor;
  }

  onClick(cx, cy) {
    if (this.over || this.state === STATE.TITLE) return;
    if (!this.isPlayerState()) return;
    const pk = this.pick(cx, cy);
    switch (this.state) {
      case STATE.PLAYER_SELECT:
      case STATE.PLAYER_MOVE: {
        if (pk.unit) {
          this.selectUnit(pk.unit);
          return;
        }
        const u = this.selected;
        if (this.state === STATE.PLAYER_MOVE && u && pk.cell) {
          const key = pk.cell.cz * GRID_W + pk.cell.cx;
          if (this.moveCells.has(key)) {
            this.audio.click();
            this.actMove(u, { cx: pk.cell.cx, cz: pk.cell.cz });
          }
        }
        break;
      }
      case STATE.PLAYER_BUILD: {
        const b = pk.cell ? this.buildSet.get(pk.cell.cz * GRID_W + pk.cell.cx) : null;
        if (b && this.selected) {
          this.audio.click();
          this.actBuild(this.selected, { cx: b.cx, cz: b.cz });
        }
        break;
      }
      case STATE.PLAYER_AIM:
        if (pk.unit && pk.unit.team !== 0 && this.aim) {
          this.audio.click();
          this.autoAim(pk.unit);
        }
        break;
      default:
    }
  }

  // ------------------------------------------------------------------ boucle
  runTasks() {
    const now = performance.now();
    for (let i = this.tasks.length - 1; i >= 0; i--) {
      const t = this.tasks[i];
      if (now >= t.until) {
        this.tasks.splice(i, 1);
        t.res();
      }
    }
  }

  loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.lastT) / 1000, 0.05);
    this.lastT = now;
    this.time += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  update(dt) {
    this.runTasks(dt);
    this.audio.update(dt);
    const wind = this.ballistics.wind;
    this.arena.update(dt);
    for (const u of this.units) u.update(dt, this.time, wind);
    this.ballistics.update(dt);
    this.fx.update(dt);
    this.env.update(dt, this.time, wind);
    this.overlay.update(dt, this.time);
    this.handleKeys(dt);

    if (this.state === STATE.PLAYER_AIM) this.updateAim(dt);
    if (this.state === STATE.PROJECTILE_FLIGHT || this.ballistics.live.length) {
      const p = this.ballistics.firstLive();
      if (p) this.cam.follow(p);
    }
    if (this.followUnit) {
      const f = this.followUnit.group.position;
      this.cam.orbit.goal.set(f.x, f.y + 0.5, f.z);
    }
    if (this.pendingAvalanche) {
      this.flareTimer -= dt;
      if (this.flareTimer <= 0) {
        this.flareTimer = 0.06;
        const p = this.pendingAvalanche;
        const x = cellToWorldX(0) - 0.5 + p.x0 + 2 + (Math.random() - 0.5) * 0.6;
        const z = cellToWorldZ(0) - 0.5 + p.z0 + 2 + (Math.random() - 0.5) * 0.6;
        this.fx.smoke(x, 0.6 + Math.random() * 6, z, [1, 0.3, 0.22], 0.4);
      }
    }
    if (this.state === STATE.VICTORY_SCREEN) {
      this.confettiTimer -= dt;
      if (this.confettiTimer <= 0) {
        this.confettiTimer = 0.55;
        this.liveUnits().forEach((u) => {
          if (u.victory) this.fx.confetti(u.base.x, u.base.y + 2, u.base.z, 8);
        });
      }
    }
    if (this.coverDirty) {
      this.refreshCover();
      this.coverDirty = false;
    }
    this.cam.update(dt);
    this.camera.updateMatrixWorld(true);

    if (this.uiDirty) {
      this.uiDirty = false;
      const sel = this.selected;
      this.ui.updateRoster(this.units, sel, this.currentTeam);
      this.ui.updateUnitCard(this.state === STATE.TITLE || this.over ? null : sel);
      this.ui.updateDock(sel, {
        charges: this.charges[0],
        activeAction: this.aim ? this.aim.ammoKey : this.state === STATE.PLAYER_BUILD ? 'build' : null,
        playerTurn: this.isPlayerState(),
      });
      this.env.setScore(this.liveUnits(0).length, this.liveUnits(1).length, Math.max(1, this.turn), this.currentTeam);
    }
    this.ui.updateFloaters(this.units, this.camera, this.w, this.h, dt, {
      selected: this.selected,
      currentTeam: this.currentTeam,
    });
  }

  // ------------------------------------------------------------------ fin de vie
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this._on.forEach(([t, ty, fn, o]) => t.removeEventListener(ty, fn, o));
    this._on = [];
    this.tasks.length = 0;
    this.units.forEach((u) => u.dispose());
    this.ui.dispose();
    this.overlay.dispose();
    this.fx.dispose();
    this.ballistics.dispose();
    this.env.dispose();
    this.arena.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas);
    if (this.uiRoot.parentNode) this.uiRoot.parentNode.removeChild(this.uiRoot);
  }
}

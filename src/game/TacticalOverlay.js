// ============================================================================
//  TacticalOverlay — grille de déplacement bleue, cases de construction,
//  survol, chemin A*, mur fantôme et zone d'avalanche (fusée rouge).
// ============================================================================
import * as THREE from 'three';
import { cellToWorldX, cellToWorldZ } from './constants.js';
import { getGlowTexture } from './BallisticsAndWindEngine.js';

class TileLayer {
  constructor(scene, fillColor, frameColor, cap, fillOpacity = 0.4) {
    this.scene = scene;
    const fillGeo = new THREE.PlaneGeometry(0.94, 0.94);
    fillGeo.rotateX(-Math.PI / 2);
    const shape = new THREE.Shape();
    shape.moveTo(-0.47, -0.47);
    shape.lineTo(0.47, -0.47);
    shape.lineTo(0.47, 0.47);
    shape.lineTo(-0.47, 0.47);
    shape.lineTo(-0.47, -0.47);
    const hole = new THREE.Path();
    hole.moveTo(-0.41, -0.41);
    hole.lineTo(-0.41, 0.41);
    hole.lineTo(0.41, 0.41);
    hole.lineTo(0.41, -0.41);
    hole.lineTo(-0.41, -0.41);
    shape.holes.push(hole);
    const frameGeo = new THREE.ShapeGeometry(shape);
    frameGeo.rotateX(-Math.PI / 2);
    this.fillMat = new THREE.MeshBasicMaterial({
      color: fillColor,
      transparent: true,
      opacity: fillOpacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    this.frameMat = new THREE.MeshBasicMaterial({
      color: frameColor,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      toneMapped: false,
    });
    this.fill = new THREE.InstancedMesh(fillGeo, this.fillMat, cap);
    this.frame = new THREE.InstancedMesh(frameGeo, this.frameMat, cap);
    [this.fill, this.frame].forEach((m) => {
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 5;
      scene.add(m);
    });
    this.geos = [fillGeo, frameGeo];
    this._d = new THREE.Object3D();
  }

  set(cells, arena) {
    const d = this._d;
    cells.forEach((c, i) => {
      d.position.set(cellToWorldX(c.cx), arena.surfaceH(c.cx, c.cz) + 0.04, cellToWorldZ(c.cz));
      d.updateMatrix();
      this.fill.setMatrixAt(i, d.matrix);
      this.frame.setMatrixAt(i, d.matrix);
    });
    this.fill.count = this.frame.count = cells.length;
    this.fill.instanceMatrix.needsUpdate = true;
    this.frame.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.fill.count = this.frame.count = 0;
  }

  pulse(t, base) {
    this.fillMat.opacity = base + Math.sin(t * 4) * 0.06;
  }

  dispose() {
    this.scene.remove(this.fill, this.frame);
    this.fill.dispose();
    this.frame.dispose();
    this.geos.forEach((g) => g.dispose());
    this.fillMat.dispose();
    this.frameMat.dispose();
  }
}

export class TacticalOverlay {
  constructor(scene, arena) {
    this.scene = scene;
    this.arena = arena;
    this.move = new TileLayer(scene, 0x2e8cff, 0x8fd6ff, 300, 0.36);
    this.build = new TileLayer(scene, 0xffa430, 0xffd68a, 120, 0.34);

    // survol
    const ringGeo = new THREE.RingGeometry(0.36, 0.47, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.hoverMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.hover = new THREE.Mesh(ringGeo, this.hoverMat);
    this.hover.visible = false;
    this.hover.renderOrder = 8;
    scene.add(this.hover);
    this.ringGeo = ringGeo;

    // chemin
    this.dotGeo = new THREE.SphereGeometry(0.11, 10, 8);
    this.dotMat = new THREE.MeshBasicMaterial({ color: 0xcdeeff, toneMapped: false, depthTest: false, transparent: true, opacity: 0.95 });
    this.dots = new THREE.InstancedMesh(this.dotGeo, this.dotMat, 40);
    this.dots.count = 0;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 9;
    scene.add(this.dots);

    // mur fantôme
    this.ghostGeo = new THREE.BoxGeometry(0.96, 1, 0.96);
    this.ghostMat = new THREE.MeshBasicMaterial({
      color: 0xffc060,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      toneMapped: false,
    });
    this.ghost = new THREE.InstancedMesh(this.ghostGeo, this.ghostMat, 12);
    this.ghost.count = 0;
    this.ghost.frustumCulled = false;
    this.ghost.renderOrder = 6;
    scene.add(this.ghost);

    // zone d'avalanche
    this.zone = new THREE.Group();
    this.zoneFillMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      toneMapped: false,
    });
    this.zoneFill = new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), this.zoneFillMat);
    this.zoneFill.position.y = 0.1;
    const edge = new THREE.EdgesGeometry(new THREE.BoxGeometry(4, 0.01, 4));
    this.zoneEdge = new THREE.LineSegments(edge, new THREE.LineBasicMaterial({ color: 0xff7a5a, toneMapped: false }));
    this.zoneEdge.position.y = 0.12;
    this.beamMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2a,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.35, 14, 12, 1, true), this.beamMat);
    this.beam.position.y = 7;
    this.glowMat = new THREE.SpriteMaterial({
      map: getGlowTexture(),
      color: 0xff4a30,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.scale.setScalar(6);
    this.glow.position.y = 0.6;
    this.zone.add(this.zoneFill, this.zoneEdge, this.beam, this.glow);
    this.zone.visible = false;
    scene.add(this.zone);
    this._d = new THREE.Object3D();
  }

  showMoveGrid(cells) {
    this.move.set(cells, this.arena);
  }

  clearMoveGrid() {
    this.move.clear();
    this.clearPath();
  }

  showBuildCells(cells) {
    this.build.set(cells, this.arena);
  }

  clearBuild() {
    this.build.clear();
    this.clearGhost();
  }

  showGhost(cells) {
    const d = this._d;
    cells.forEach((c, i) => {
      const s = this.arena.surfaceH(c.cx, c.cz);
      d.position.set(cellToWorldX(c.cx), s + c.add / 2, cellToWorldZ(c.cz));
      d.scale.set(1, c.add, 1);
      d.updateMatrix();
      this.ghost.setMatrixAt(i, d.matrix);
    });
    d.scale.set(1, 1, 1);
    this.ghost.count = Math.min(12, cells.length);
    this.ghost.instanceMatrix.needsUpdate = true;
  }

  clearGhost() {
    this.ghost.count = 0;
  }

  setHover(cell, color = 0xffffff) {
    if (!cell) {
      this.hover.visible = false;
      return;
    }
    this.hover.visible = true;
    this.hover.position.set(cellToWorldX(cell.cx), this.arena.surfaceH(cell.cx, cell.cz) + 0.07, cellToWorldZ(cell.cz));
    this.hoverMat.color.setHex(color);
  }

  showPath(cells) {
    const d = this._d;
    const n = Math.min(40, cells.length);
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      d.position.set(cellToWorldX(c.cx), this.arena.surfaceH(c.cx, c.cz) + 0.16, cellToWorldZ(c.cz));
      d.updateMatrix();
      this.dots.setMatrixAt(i, d.matrix);
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
  }

  clearPath() {
    this.dots.count = 0;
  }

  showAvalancheZone(x0, z0, w, d) {
    const cx = x0 + w / 2;
    const cz = z0 + d / 2;
    const wx = cellToWorldX(0) - 0.5 + cx;
    const wz = cellToWorldZ(0) - 0.5 + cz;
    let maxH = 0;
    for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) maxH = Math.max(maxH, this.arena.surfaceH(x, z));
    this.zone.position.set(wx, maxH, wz);
    this.zone.visible = true;
  }

  hideAvalancheZone() {
    this.zone.visible = false;
  }

  clearAll() {
    this.clearMoveGrid();
    this.clearBuild();
    this.setHover(null);
  }

  update(dt, time) {
    this.move.pulse(time, 0.36);
    this.build.pulse(time, 0.34);
    if (this.hover.visible) this.hover.scale.setScalar(1 + 0.08 * Math.sin(time * 7));
    if (this.zone.visible) {
      this.zoneFillMat.opacity = 0.2 + 0.14 * (0.5 + 0.5 * Math.sin(time * 6));
      this.beamMat.opacity = 0.25 + 0.15 * Math.sin(time * 9);
      this.glow.scale.setScalar(5 + Math.sin(time * 8) * 0.9);
    }
  }

  dispose() {
    this.move.dispose();
    this.build.dispose();
    [this.hover, this.dots, this.ghost].forEach((m) => this.scene.remove(m));
    this.scene.remove(this.zone);
    this.ringGeo.dispose();
    this.hoverMat.dispose();
    this.dotGeo.dispose();
    this.dotMat.dispose();
    this.ghostGeo.dispose();
    this.ghostMat.dispose();
    this.dots.dispose();
    this.ghost.dispose();
    this.zoneFill.geometry.dispose();
    this.zoneFillMat.dispose();
    this.zoneEdge.geometry.dispose();
    this.zoneEdge.material.dispose();
    this.beam.geometry.dispose();
    this.beamMat.dispose();
    this.glowMat.dispose();
  }
}

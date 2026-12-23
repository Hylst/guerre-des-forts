import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript du moteur
import {
  AMMO,
  AMMO_KEYS,
  CLASSES,
  CLASS_ORDER,
  COMPASS,
  DIRS8,
  GRID_D,
  GRID_W,
  MAPS,
  bearingName,
  cellToWorldX,
  cellToWorldZ,
  clamp,
  dirIndex,
  angleDiff,
  inBounds,
  mulberry32,
  worldToCellX,
  worldToCellZ,
} from "../src/game/constants.js";

describe("constantes de La Guerre des Forts", () => {
  it("decrit une grille et des classes coherentes", () => {
    expect(GRID_W).toBe(24);
    expect(GRID_D).toBe(18);
    expect(CLASS_ORDER).toHaveLength(4);
    for (const id of CLASS_ORDER) {
      expect(CLASSES[id].hp).toBeGreaterThan(0);
      expect(CLASSES[id].moveRange).toBeGreaterThan(0);
    }
  });

  it("propose trois terrains uniques et quatre munitions", () => {
    expect(new Set(MAPS.map((m) => m.id)).size).toBe(3);
    expect(MAPS[0].id).toBe("schoolyard");
    expect(AMMO_KEYS).toEqual(["classic", "ice", "giant", "avalanche"]);
    expect(AMMO.classic.charges).toBe(Infinity);
    expect(AMMO.giant.tankOnly).toBe(true);
  });

  it("convertit les cellules en monde et inversement", () => {
    for (const [cx, cz] of [[0, 0], [5, 7], [GRID_W - 1, GRID_D - 1]]) {
      expect(worldToCellX(cellToWorldX(cx))).toBe(cx);
      expect(worldToCellZ(cellToWorldZ(cz))).toBe(cz);
    }
    expect(inBounds(0, 0)).toBe(true);
    expect(inBounds(-1, 0)).toBe(false);
    expect(inBounds(GRID_W, 0)).toBe(false);
  });

  it("indexe les huit directions cardinales et diagonales", () => {
    DIRS8.forEach(([dx, dz], index) => {
      expect(dirIndex(dx, dz)).toBe(index);
    });
  });

  it("normalise les ecarts angulaires dans [-PI, PI]", () => {
    expect(angleDiff(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(0.2, 5);
    expect(Math.abs(angleDiff(0, Math.PI * 3))).toBeLessThanOrEqual(Math.PI);
  });

  it("borne et interpole les valeurs", () => {
    expect(clamp(-4, 0, 10)).toBe(0);
    expect(clamp(14, 0, 10)).toBe(10);
    expect(clamp(4, 0, 10)).toBe(4);
  });

  it("genere une suite deterministe avec mulberry32", () => {
    const a = mulberry32(20261223);
    const b = mulberry32(20261223);
    const c = mulberry32(20261224);
    const seqA = Array.from({ length: 6 }, () => a());
    const seqB = Array.from({ length: 6 }, () => b());
    const seqC = Array.from({ length: 6 }, () => c());
    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("nomme les directions du vent en francais", () => {
    expect(COMPASS).toHaveLength(8);
    expect(bearingName(0)).toBe("Nord");
    expect(bearingName(Math.PI / 2)).toBe("Est");
    expect(bearingName(Math.PI)).toBe("Sud");
    expect(bearingName(-Math.PI / 2)).toBe("Ouest");
  });
});

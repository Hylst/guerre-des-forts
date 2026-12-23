import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript du moteur
import { DIFFICULTIES, DIFFICULTY_ORDER, MAPS } from "../src/game/constants.js";
// @ts-expect-error module JavaScript du moteur
import {
  DEFAULT_SAVE,
  STORAGE_KEY,
  normalizeSave,
  readSave,
  recordResult,
  writeSave,
} from "../src/game/storage.js";

function memoryStorage(initial?: string) {
  const values = new Map<string, string>();
  if (initial !== undefined) values.set(STORAGE_KEY, initial);
  return {
    getItem: (key: string) => (values.has(key) ? values.get(key)! : null),
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe("difficultes de l'IA", () => {
  it("propose trois niveaux ordonnes du plus indulgent au plus precis", () => {
    expect(DIFFICULTY_ORDER).toEqual(["easy", "normal", "hard"]);
    expect(DIFFICULTY_ORDER.map((id) => DIFFICULTIES[id].name)).toEqual(["Recrue", "Confirmé", "Vétéran"]);
    expect(DIFFICULTIES.easy.aimMul).toBeGreaterThan(DIFFICULTIES.normal.aimMul);
    expect(DIFFICULTIES.normal.aimMul).toBeGreaterThan(DIFFICULTIES.hard.aimMul);
    expect(DIFFICULTIES.easy.powerErr).toBeGreaterThan(DIFFICULTIES.normal.powerErr);
    expect(DIFFICULTIES.normal.powerErr).toBeGreaterThan(DIFFICULTIES.hard.powerErr);
    expect(DIFFICULTIES.easy.windErr).toBeGreaterThan(DIFFICULTIES.normal.windErr);
    expect(DIFFICULTIES.normal.windErr).toBeGreaterThan(DIFFICULTIES.hard.windErr);
    expect(DIFFICULTIES.easy.minScore).toBeGreaterThan(DIFFICULTIES.normal.minScore);
    expect(DIFFICULTIES.normal.minScore).toBeGreaterThan(DIFFICULTIES.hard.minScore);
  });
});

describe("sauvegarde La Guerre des Forts", () => {
  it("retombe sur les valeurs par defaut sans sauvegarde", () => {
    const save = readSave(memoryStorage());
    expect(save).toEqual(DEFAULT_SAVE);
    expect(save.difficulty).toBe("normal");
    expect(save.mapId).toBe(MAPS[0].id);
    expect(save.stats.matches).toBe(0);
  });

  it("tolere un JSON abime ou une forme inattendue", () => {
    expect(readSave(memoryStorage("{broken"))).toEqual(DEFAULT_SAVE);
    expect(readSave(memoryStorage("[]"))).toEqual(DEFAULT_SAVE);
    expect(normalizeSave("pas un objet")).toEqual(DEFAULT_SAVE);
  });

  it("normalise les preferences et statistiques invalides", () => {
    const save = normalizeSave({
      version: 99,
      difficulty: "triche",
      mapId: "inconnue",
      muted: "oui",
      stats: { matches: -3, wins: 2.8, losses: "x", draws: null, shots: 10, hits: 25 },
    });
    expect(save).toEqual({
      version: 1,
      difficulty: "normal",
      mapId: MAPS[0].id,
      muted: false,
      music: 0.7,
      sfx: 0.85,
      quality: "auto",
      stats: { matches: 0, wins: 2, losses: 0, draws: 0, shots: 10, hits: 10 },
    });
  });

  it("conserve une sauvegarde valide et la relit", () => {
    const storage = memoryStorage();
    const written = writeSave(
      {
        version: 1,
        difficulty: "hard",
        mapId: "glacier",
        muted: true,
        music: 0.4,
        sfx: 0.6,
        quality: "low",
        stats: { matches: 3, wins: 2, losses: 1, draws: 0, shots: 14, hits: 9 },
      },
      storage,
    );
    expect(written.difficulty).toBe("hard");
    expect(written.music).toBe(0.4);
    expect(written.sfx).toBe(0.6);
    expect(written.quality).toBe("low");
    expect(readSave(storage)).toEqual(written);
  });

  it("normalise les volumes entre 0 et 1 et la qualite graphique", () => {
    const save = normalizeSave({ music: 2, sfx: -1, quality: "ultra" });
    expect(save.music).toBe(1);
    expect(save.sfx).toBe(0);
    expect(save.quality).toBe("auto");
    const kept = normalizeSave({ music: 0.25, sfx: 0.5, quality: "high" });
    expect([kept.music, kept.sfx, kept.quality]).toEqual([0.25, 0.5, "high"]);
  });

  it("compte les victoires, defaites, egalites et la precision", () => {
    const base = normalizeSave(null);
    const win = recordResult(base, { winner: 0, shots: 4, hits: 3 });
    expect(win.stats).toEqual({ matches: 1, wins: 1, losses: 0, draws: 0, shots: 4, hits: 3 });
    const loss = recordResult(win, { winner: 1, shots: 5, hits: 2 });
    expect(loss.stats).toEqual({ matches: 2, wins: 1, losses: 1, draws: 0, shots: 9, hits: 5 });
    const draw = recordResult(loss, { winner: -1, shots: 0, hits: 0 });
    expect(draw.stats).toEqual({ matches: 3, wins: 1, losses: 1, draws: 1, shots: 9, hits: 5 });
    expect(recordResult(draw, { winner: 0, shots: 2, hits: 9 }).stats.hits).toBe(7);
  });
});

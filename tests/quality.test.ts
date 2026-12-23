import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript du moteur
import { QUALITY_ORDER, resolveQuality } from "../src/game/quality.js";

describe("qualite graphique de La Guerre des Forts", () => {
  it("propose Auto, Basse et Haute", () => {
    expect(QUALITY_ORDER).toEqual(["auto", "low", "high"]);
  });

  it("applique les presets Basse et Haute", () => {
    expect(resolveQuality("low")).toMatchObject({ id: "low", pixelRatioCap: 1, shadows: false });
    expect(resolveQuality("high")).toMatchObject({ id: "high", pixelRatioCap: 1.75, shadows: true });
  });

  it("choisit Basse en mode economie de donnees ou sur appareil modeste", () => {
    expect(resolveQuality("auto", { hardwareConcurrency: 8, deviceMemory: 8 }).id).toBe("high");
    expect(resolveQuality("auto", { hardwareConcurrency: 8, deviceMemory: 8, saveData: true }).id).toBe("low");
    expect(resolveQuality("auto", { hardwareConcurrency: 2, deviceMemory: 8 }).id).toBe("low");
    expect(resolveQuality("auto", { hardwareConcurrency: 8, deviceMemory: 1 }).id).toBe("low");
    expect(resolveQuality("inconnue", { hardwareConcurrency: 4, deviceMemory: 4 }).id).toBe("high");
  });
});

import { describe, expect, it } from "vitest";
// @ts-expect-error module JavaScript du moteur
import { ProceduralAudioSynth } from "../src/game/ProceduralAudioSynth.js";

describe("audio de La Guerre des Forts", () => {
  it("borne les volumes separes Musique et Effets et gere la sourdine", () => {
    const audio = new ProceduralAudioSynth();
    audio.setVolumes(2, -1, true);
    expect(audio.musicVolume).toBe(1);
    expect(audio.sfxVolume).toBe(0);
    expect(audio.muted).toBe(true);
    audio.setVolumes(0.4, 0.6, false);
    expect(audio.musicVolume).toBe(0.4);
    expect(audio.sfxVolume).toBe(0.6);
    expect(audio.muted).toBe(false);
    expect(audio.toggleMute()).toBe(true);
    expect(audio.toggleMute()).toBe(false);
  });

  it("planifie la melodie sans contexte audio sans lever d'erreur", () => {
    const audio = new ProceduralAudioSynth();
    expect(() => audio.update(0.016)).not.toThrow();
    expect(audio.musicNext).toBe(0);
  });
});

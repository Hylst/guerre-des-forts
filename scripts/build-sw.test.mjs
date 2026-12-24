import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildServiceWorker, listPrecacheFiles } from "./build-sw.mjs";

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture() {
  const dist = mkdtempSync(join(tmpdir(), "sw-test-"));
  dirs.push(dist);
  mkdirSync(join(dist, "icons"));
  mkdirSync(join(dist, "audio"));
  mkdirSync(join(dist, "fonts"));
  writeFileSync(join(dist, "index.html"), "<!doctype html><title>Test</title>");
  writeFileSync(join(dist, "manifest.webmanifest"), "{}");
  writeFileSync(join(dist, "icons", "icon-192.png"), "png192");
  writeFileSync(join(dist, "icons", "icon-512.png"), "png512");
  writeFileSync(join(dist, "audio", "musique.mp3"), "mp3");
  writeFileSync(join(dist, "fonts", "fonts.css"), "body{}");
  writeFileSync(join(dist, "og-image.png"), "og");
  writeFileSync(join(dist, "sw.js"), "ancien");
  return dist;
}

describe("service worker PWA", () => {
  it("precache le jeu, les icones, les polices et l'audio sans l'image sociale ni sw.js", () => {
    const dist = fixture();
    const files = listPrecacheFiles(dist);
    expect(files).toContain("index.html");
    expect(files).toContain("manifest.webmanifest");
    expect(files).toContain("icons/icon-192.png");
    expect(files).toContain("audio/musique.mp3");
    expect(files).toContain("fonts/fonts.css");
    expect(files).not.toContain("og-image.png");
    expect(files).not.toContain("sw.js");
  });

  it("nomme le cache avec le contenu du build et change quand le jeu change", () => {
    const dist = fixture();
    const first = buildServiceWorker({ dist, name: "jeu-test" });
    expect(first.cacheName).toMatch(/^jeu-test-[0-9a-f]{12}$/);
    expect(first.worker).toContain(`const CACHE_NAME = '${first.cacheName}';`);
    expect(first.worker).toContain("const CACHE_PREFIX = 'jeu-test-';");
    expect(first.worker).toContain("self.addEventListener('install'");
    expect(first.worker).toContain("self.addEventListener('fetch'");
    writeFileSync(join(dist, "index.html"), "<!doctype html><title>Test v2</title>");
    const second = buildServiceWorker({ dist, name: "jeu-test" });
    expect(second.cacheName).not.toBe(first.cacheName);
  });

  it("refuse un build sans index ou sans manifeste", () => {
    const dist = mkdtempSync(join(tmpdir(), "sw-test-"));
    dirs.push(dist);
    expect(() => buildServiceWorker({ dist, name: "jeu-test" })).toThrow();
    writeFileSync(join(dist, "index.html"), "<!doctype html>");
    expect(() => buildServiceWorker({ dist, name: "jeu-test" })).toThrow(/manifest/);
  });

  it("le manifeste public declare les icones et le mode plein ecran", () => {
    const manifest = JSON.parse(readFileSync(resolve("public/manifest.webmanifest"), "utf8"));
    expect(manifest.display).toBe("fullscreen");
    expect(manifest.display_override[0]).toBe("fullscreen");
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });
});

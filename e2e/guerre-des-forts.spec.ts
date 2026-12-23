import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

interface GuerreState {
  state: string;
  turn: number;
  currentTeam: number;
  selected: string | null;
  aim: { az: number; el: number; power: number; ammoKey: string } | null;
  shots: number;
}

async function gameState(page: Page): Promise<GuerreState> {
  return page.evaluate(() => {
    const api = (window as unknown as { __guerre?: Record<string, unknown> }).__guerre;
    if (!api) throw new Error("API de debug absente");
    const aim = api.aim as { az: number; el: number; power: number; ammoKey: string } | null;
    const stats = api.stats as { shots: number[] };
    const selected = api.selected as { name?: string } | null;
    return {
      state: String(api.state),
      turn: Number(api.turn),
      currentTeam: Number(api.currentTeam),
      selected: selected?.name ?? null,
      aim: aim ? { az: aim.az, el: aim.el, power: aim.power, ammoKey: aim.ammoKey } : null,
      shots: Number(stats?.shots?.[0] ?? 0),
    };
  });
}

async function waitForState(page: Page, expected: string[], timeout = 20_000): Promise<GuerreState> {
  let last: GuerreState | null = null;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    last = await gameState(page);
    if (expected.includes(last.state)) return last;
    await page.waitForTimeout(150);
  }
  throw new Error(`Etat ${expected.join(" ou ")} non atteint, dernier etat : ${last?.state}`);
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  const external: string[] = [];
  const base = test.info().project.use.baseURL;
  const allowed = base ? new URL(base).origin : "http://127.0.0.1:4175";
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    try {
      if (new URL(url).origin !== allowed) external.push(url);
    } catch {
      external.push(url);
    }
  });
  return { errors, external };
}

async function expectAxeClean(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const summary = results.violations.map(
    (violation) => `${violation.id} [${violation.impact}] ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
  expect(summary, `${label} : ${summary.join(" ; ")}`).toEqual([]);
}

test("accueil, credits et accessibilite", async ({ page }) => {
  test.slow();
  const tracked = trackErrors(page);
  await page.goto("./");
  await expect(page).toHaveTitle(/La Guerre des Forts/);
  await expect(page.getByRole("button", { name: /COMMENCER LA BATAILLE/i })).toBeVisible();
  await expect(page.locator(".st-credits").first()).toContainText("Geoffroy Streit (Hylst)");
  await expect(page.locator(".st-credits").first()).toContainText("Graphismes générés par IA");
  await expectAxeClean(page, "accueil 1440 x 900");
  expect(tracked.errors).toEqual([]);
  expect(tracked.external).toEqual([]);
});

test("partie, visee, fin de bataille et retour au menu", async ({ page }) => {
  test.slow();
  const tracked = trackErrors(page);
  await page.goto("./?debug=1");
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).click();
  const started = await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"]);
  expect(started.turn).toBe(1);
  expect(started.currentTeam).toBe(0);
  expect(started.selected).toBe("Gaspard");
  await expect(page.locator(".st-hud")).toBeVisible();
  await expectAxeClean(page, "partie 1440 x 900");

  await page.locator(".st-act", { hasText: "Boule Classique" }).click();
  const aiming = await waitForState(page, ["PLAYER_AIM"]);
  expect(aiming.aim?.ammoKey).toBe("classic");
  await expect(page.locator(".st-aim")).toBeVisible();
  await page.locator(".st-power-track input").evaluate((input) => {
    const range = input as HTMLInputElement;
    range.value = "85";
    range.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const power = (await gameState(page)).aim?.power ?? 0;
  expect(power).toBeCloseTo(0.85, 2);
  await page.locator(".st-btn-fire").click();
  await expect.poll(async () => (await gameState(page)).shots, { timeout: 20_000 }).toBeGreaterThanOrEqual(1);
  // Tour complet reel : attendre la fin du projectile et le retour au tour du
  // joueur avant de cliquer Fin du tour (sinon le clic est refuse pendant
  // l'animation et le tour n'avance jamais, surtout en WebGL logiciel).
  await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"], 90_000);
  const endTurn = page.locator(".st-endturn");
  await expect(endTurn).toBeEnabled();
  await endTurn.click();
  await expect
    .poll(async () => {
      const state = await gameState(page);
      return state.turn > started.turn && ["PLAYER_SELECT", "PLAYER_MOVE"].includes(state.state);
    }, { timeout: 120_000 })
    .toBe(true);
  expect(tracked.errors).toEqual([]);
  expect(tracked.external).toEqual([]);
});

// Limite assumee : l'ecran de bilan est exerce par l'API de debug, pas par une
// bataille gagnee. Le tour complet ci-dessus couvre la boucle de jeu reelle.
test("bilan de victoire via l'API de debug", async ({ page }) => {
  test.slow();
  const tracked = trackErrors(page);
  await page.goto("./?debug=1");
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).click();
  await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"]);
  await page.evaluate(() => {
    const api = (window as unknown as { __guerre: { endMatch: (winner: number) => void } }).__guerre;
    api.endMatch(0);
  });
  await expect(page.locator(".st-victory")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".st-victory")).toContainText("VICTOIRE DES BONNETS ROUGES");
  await expect(page.locator(".st-victory .st-credits")).toContainText("Geoffroy Streit (Hylst)");
  await expectAxeClean(page, "bilan 1440 x 900");
  await page.getByRole("button", { name: "Menu principal" }).click();
  await expect(page.locator(".st-title")).toBeVisible();
  expect(tracked.errors).toEqual([]);
  expect(tracked.external).toEqual([]);
});

test("mobile 390 x 844 : tactile, visee au doigt et commandes de 44 px", async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const tracked = trackErrors(page);
  await page.goto("./?debug=1");
  const overflowMenu = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(overflowMenu.sw).toBeLessThanOrEqual(overflowMenu.cw + 1);
  await expect(page.getByRole("button", { name: /COMMENCER LA BATAILLE/i })).toBeVisible();
  await expectAxeClean(page, "accueil 390 x 844");
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).tap();
  await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"]);
  const overflowGame = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(overflowGame.sw).toBeLessThanOrEqual(overflowGame.cw + 1);

  const boxes = await page.evaluate(() => {
    const rect = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
    };
    return {
      top: rect(".st-top"),
      dock: rect(".st-dock"),
      endTurn: rect(".st-endturn"),
      acts: [...document.querySelectorAll<HTMLElement>(".st-act")].map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height, disabled: (el as HTMLButtonElement).disabled };
      }),
    };
  });
  expect(boxes.top!.left).toBeGreaterThanOrEqual(0);
  expect(boxes.top!.right).toBeLessThanOrEqual(390);
  expect(boxes.dock!.left).toBeGreaterThanOrEqual(0);
  expect(boxes.dock!.right).toBeLessThanOrEqual(390);
  expect(boxes.endTurn!.height).toBeGreaterThanOrEqual(44);
  for (const act of boxes.acts) {
    expect(act.width).toBeGreaterThanOrEqual(44);
    expect(act.height).toBeGreaterThanOrEqual(44);
  }

  // Camera tactile : boutons de 44 px qui orbitent et zooment.
  const camBox = await page.locator('[data-cam="in"]').boundingBox();
  expect(camBox).not.toBeNull();
  expect(camBox!.width).toBeGreaterThanOrEqual(44);
  expect(camBox!.height).toBeGreaterThanOrEqual(44);
  const distBefore = await page.evaluate(() => Number((window as unknown as { __guerre: { cam: { orbit: { dist: number } } } }).__guerre.cam.orbit.dist));
  await page.locator('[data-cam="in"]').tap();
  await expect
    .poll(async () => page.evaluate(() => Number((window as unknown as { __guerre: { cam: { orbit: { dist: number } } } }).__guerre.cam.orbit.dist)))
    .toBeLessThan(distBefore);
  const yawBefore = await page.evaluate(() => Number((window as unknown as { __guerre: { cam: { orbit: { yaw: number } } } }).__guerre.cam.orbit.yaw));
  await page.locator('[data-cam="left"]').tap();
  await expect
    .poll(async () => page.evaluate(() => Number((window as unknown as { __guerre: { cam: { orbit: { yaw: number } } } }).__guerre.cam.orbit.yaw)))
    .toBeGreaterThan(yawBefore);

  await page.locator(".st-act", { hasText: "Boule Classique" }).tap();
  const aiming = await waitForState(page, ["PLAYER_AIM"]);
  expect(aiming.aim?.ammoKey).toBe("classic");
  const aimBox = await page.locator(".st-aim").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });
  expect(aimBox.left).toBeGreaterThanOrEqual(0);
  expect(aimBox.right).toBeLessThanOrEqual(390);
  expect(aimBox.top).toBeGreaterThanOrEqual(0);
  expect(aimBox.bottom).toBeLessThanOrEqual(844);
  const fireBox = await page.locator(".st-btn-fire").evaluate((el) => el.getBoundingClientRect().height);
  expect(fireBox).toBeGreaterThanOrEqual(44);

  const canvas = page.locator("canvas");
  const canvasBox = await canvas.boundingBox();
  expect(canvasBox).not.toBeNull();
  const cx = canvasBox!.x + canvasBox!.width * 0.5;
  const cy = canvasBox!.y + canvasBox!.height * 0.45;
  const before = (await gameState(page)).aim!.az;
  const cdp = await context.newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy, id: 1 }] });
  for (let step = 1; step <= 5; step += 1) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: cx + step * 12, y: cy + step * 2, id: 1 }],
    });
    await page.waitForTimeout(30);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(250);
  const after = (await gameState(page)).aim!.az;
  expect(Math.abs(after - before)).toBeGreaterThan(0.02);

  await page.locator(".st-btn-fire").tap();
  await expect.poll(async () => (await gameState(page)).shots, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  expect(tracked.errors).toEqual([]);
  expect(tracked.external).toEqual([]);
  await context.close();
});

test("mobile 320 x 568 : accueil sans debordement", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto("./?debug=1");
  const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(overflow.sw).toBeLessThanOrEqual(overflow.cw + 1);
  await expect(page.getByRole("button", { name: /COMMENCER LA BATAILLE/i })).toBeVisible();
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).tap();
  await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"]);
  const overflowGame = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(overflowGame.sw).toBeLessThanOrEqual(overflowGame.cw + 1);
  await context.close();
});

test("mouvement reduit : attribut pose, aucune erreur", async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tracked = trackErrors(page);
  await page.goto("./?debug=1");
  await expect(page.locator('[data-reduced-motion="true"]')).toHaveCount(1);
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).click();
  await waitForState(page, ["PLAYER_SELECT", "PLAYER_MOVE"]);
  await expectAxeClean(page, "mouvement reduit");
  expect(tracked.errors).toEqual([]);
  expect(tracked.external).toEqual([]);
});

import { expect, test, type Browser, type Page } from "@playwright/test";

const MOBILE_VIEWPORTS = [
  { name: "360x640", width: 360, height: 640 },
  { name: "412x915", width: 412, height: 915 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "844x390", width: 844, height: 390 },
  { name: "915x412", width: 915, height: 412 },
];

async function expectNoOverflow(page: Page, label: string) {
  const layout = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(layout.scroll, `${label} : debordement horizontal (${layout.scroll} > ${layout.inner})`).toBeLessThanOrEqual(
    layout.inner + 1,
  );
}

async function expectStartReachable(page: Page, label: string) {
  const start = page.getByRole("button", { name: /COMMENCER LA BATAILLE/i });
  await expect(start).toBeVisible();
  await start.scrollIntoViewIfNeeded();
  await page.waitForTimeout(50);
  const box = await start.boundingBox();
  expect(box, `${label} : bouton de depart absent`).not.toBeNull();
  if (!box) return;
  const viewport = page.viewportSize()!;
  expect(box.x, `${label} : bouton de depart hors ecran a gauche`).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width, `${label} : bouton de depart hors ecran a droite`).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height, `${label} : bouton de depart hors ecran en haut`).toBeGreaterThan(0);
  expect(box.y, `${label} : bouton de depart hors ecran en bas`).toBeLessThan(viewport.height);
}


async function waitPlaying(page: Page) {
  await page.waitForFunction(() => Boolean(["PLAYER_SELECT", "PLAYER_MOVE"].includes(window.__guerre?.state)), null, { timeout: 30_000 });
}

test("matrice mobile, paysage et commandes tactiles dans l'ecran", async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("./?debug=1");
  for (const viewport of MOBILE_VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.waitForTimeout(150);
    await expectNoOverflow(page, `accueil ${viewport.name}`);
    await expectStartReachable(page, `accueil ${viewport.name}`);
  }
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(150);
  const start = page.getByRole("button", { name: /COMMENCER LA BATAILLE/i });
  await start.tap();
  await waitPlaying(page);
  for (const viewport of MOBILE_VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.waitForTimeout(300);
    const label = `jeu ${viewport.name}`;
    await expectNoOverflow(page, label);
    const viewportBox = page.viewportSize()!;
    const groups = await page.evaluate(() => {
      const grab = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
        })
        .map((el) => {
          const r = el.getBoundingClientRect();
          return { selector, w: r.width, h: r.height, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
      return { acts: grab(".st-dock .st-act"), cam: grab(".st-cam-btn"), end: grab(".st-endturn"), settings: grab("#st-settings-open, #st-settings-btn") };
    });
    expect(groups.acts.length, `${label} : actions tactiles`).toBeGreaterThanOrEqual(4);
    expect(groups.cam.length, `${label} : camera tactile`).toBe(4);
    expect(groups.end.length, `${label} : fin du tour`).toBe(1);
    expect(groups.settings.length, `${label} : reglages`).toBe(1);
    for (const item of [...groups.acts, ...groups.cam, ...groups.end, ...groups.settings]) {
      expect(item.w, `${label} : ${item.selector} largeur`).toBeGreaterThanOrEqual(44);
      expect(item.h, `${label} : ${item.selector} hauteur`).toBeGreaterThanOrEqual(44);
      expect(item.left, `${label} : ${item.selector} gauche`).toBeGreaterThanOrEqual(-1);
      expect(item.right, `${label} : ${item.selector} droite`).toBeLessThanOrEqual(viewportBox.width + 1);
      expect(item.top, `${label} : ${item.selector} haut`).toBeGreaterThanOrEqual(-1);
      expect(item.bottom, `${label} : ${item.selector} bas`).toBeLessThanOrEqual(viewportBox.height + 1);
    }
  }
  expect(errors).toEqual([]);
  await context.close();
});

test("bureau 1280x720 et 1920x1080 sans debordement", async ({ browser }) => {
  test.slow();
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("./?debug=1");
  await expectNoOverflow(page, "accueil 1280x720");
  await expectStartReachable(page, "accueil 1280x720");
  await page.getByRole("button", { name: /COMMENCER LA BATAILLE/i }).click();
  await waitPlaying(page);
  await expectNoOverflow(page, "jeu 1280x720");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(300);
  await expectNoOverflow(page, "jeu 1920x1080");
  expect(errors).toEqual([]);
  await context.close();
});

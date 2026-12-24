import { expect, test } from "@playwright/test";

test("PWA : manifeste, service worker et relance hors ligne", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  const baseURL = test.info().project.use.baseURL ?? "http://127.0.0.1:4175/";
  const parsed = new URL(baseURL);
  const isLocal = /^(127\.0\.0\.1|localhost)$/.test(parsed.hostname);
  await page.goto(isLocal ? `${parsed.origin}/` : baseURL);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) throw new Error("lien manifeste absent");
    const response = await fetch(link.href);
    return { status: response.status, type: response.headers.get("content-type") ?? "", data: await response.json() };
  });
  expect(manifest.status).toBe(200);
  expect(manifest.type).toContain("application/manifest+json");
  expect(manifest.data.display).toBe("fullscreen");
  expect(manifest.data.display_override[0]).toBe("fullscreen");
  expect(manifest.data.start_url).toBe("./");
  expect(manifest.data.scope).toBe("./");
  expect(manifest.data.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  expect(manifest.data.icons.some((icon: { purpose?: string }) => icon.purpose === "maskable")).toBe(true);

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 30_000 }).toBe(true);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const cache = await caches.open(keys.find((key) => key.startsWith("guerre-des-forts-")) ?? "");
    const requests = await cache.keys();
    return { keys, urls: requests.map((request) => new URL(request.url).pathname) };
  });
  expect(cached.keys.some((key) => /^guerre-des-forts-[0-9a-f]{12}$/.test(key))).toBe(true);
  expect(cached.urls.some((url) => url.endsWith("/index.html"))).toBe(true);
  expect(cached.urls.some((url) => url.endsWith("/manifest.webmanifest"))).toBe(true);

  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const root = document.querySelector("#root");
          return document.readyState !== "loading" && !!root && root.children.length > 0;
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
  await expect(page.locator("#root")).not.toBeEmpty();
  expect(errors).toEqual([]);
  await context.close();
});

// Garden view offline (issue #38). The dev server has no service worker, so
// this test makes production builds and serves them itself.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { preview, type PreviewServer } from "vite";
import { expect as baseExpect, STATUS_SELECTOR, test } from "./fixtures.ts";
import { enterGarden, gardenReady, SAMPLE } from "./gardenPlan.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const expect = baseExpect.configure({ timeout: 60_000 });

test.describe.configure({ timeout: 400_000 });
test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, contextOptions: { reducedMotion: "reduce" } });

let server: PreviewServer | null = null;

/** Builds the app and serves it. A port other than 0 replaces an earlier build at the same address. */
async function serve(outDir: string, port: number): Promise<number> {
  execFileSync("node_modules/.bin/vite", ["build", "--outDir", outDir], { cwd: root, stdio: "pipe" });
  server = await preview({ root, build: { outDir }, preview: { port, strictPort: port !== 0 }, logLevel: "warn" });
  const address = server.httpServer.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return address.port;
}

async function stopServer(): Promise<void> {
  if (!server) return;
  const closing = server.close();
  // Open connections of the browser would keep it up.
  (server.httpServer as { closeAllConnections?: () => void }).closeAllConnections?.();
  await closing;
  server = null;
}

test.afterEach(stopServer);

const gardenCache = (page: Page) =>
  page.evaluate(async () => {
    const cache = await caches.open("webhome3d-garden");
    return (await cache.keys()).map((request) => new URL(request.url).pathname).sort();
  });

const precache = (page: Page) =>
  page.evaluate(async () => {
    const paths: string[] = [];
    for (const name of await caches.keys()) {
      if (name === "webhome3d-garden") continue;
      for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
    }
    return paths;
  });

async function openSample(page: Page): Promise<void> {
  await page.setInputFiles("file-picker-screen input[type=file]", {
    name: "sample.sh3d",
    mimeType: "application/octet-stream",
    buffer: SAMPLE,
  });
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
}

const isGardenFile = (path: string) => /\/gardenView-|\/(gravel|bark|leaf-ash)-/.test(path);

test("Garden view works offline after the first opening, also after an update", async ({ page, context }, testInfo) => {
  const port = await serve(testInfo.outputPath("first"), 0);
  await page.goto(`http://localhost:${port}/`);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));

  // At install, the app is cached and Garden view is not.
  await expect.poll(async () => (await precache(page)).some((path) => /\/index-.*\.js$/.test(path))).toBe(true);
  expect((await precache(page)).filter(isGardenFile)).toEqual([]);
  expect(await page.evaluate(() => caches.has("webhome3d-garden"))).toBe(false);

  await openSample(page);
  await enterGarden(page);
  await expect.poll(async () => (await gardenCache(page)).length).toBeGreaterThan(10);
  const first = await gardenCache(page);
  expect(first.filter((path) => /\/gardenView-.*\.js$/.test(path))).toHaveLength(1);

  const goOffline = async () => {
    await stopServer();
    await context.setOffline(true);
  };
  const openOffline = async () => {
    await page.reload();
    await openSample(page);
    await enterGarden(page);
    await expect(page.locator("plan-viewer-screen .viewer__garden-message")).toBeEmpty();
    await gardenReady(page);
  };

  // Without the browser's own cache, only the service worker can answer.
  const session = await context.newCDPSession(page);
  await session.send("Network.clearBrowserCache");
  await goOffline();
  await openOffline();

  // A new version replaces the cached files before Garden view opens again.
  await context.setOffline(false);
  await serve(testInfo.outputPath("second"), port);
  await page.reload();
  await expect
    .poll(
      async () => {
        const files = await gardenCache(page);
        const chunks = files.filter((path) => /\/gardenView-.*\.js$/.test(path));
        return chunks.length === 1 && !first.includes(chunks[0]!);
      },
      { timeout: 120_000 },
    )
    .toBe(true);
  expect(await gardenCache(page)).toHaveLength(first.length);

  await session.send("Network.clearBrowserCache");
  await goOffline();
  await openOffline();
});

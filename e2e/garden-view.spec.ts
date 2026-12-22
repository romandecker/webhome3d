// Garden view (issue #34): the plan's house in three.js. These tests read the
// scene through the Garden view test seam, because WebGL pixels tell little.
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures.ts";

const GARDEN_BUTTON = "plan-viewer-screen .viewer__garden";
const GARDEN_CANVAS = "plan-viewer-screen .viewer__garden-view canvas";

// Headless Chromium draws WebGL in software. One frame of the house takes
// seconds there when other tests run at the same time.
test.describe.configure({ timeout: 120_000 });

/** Waits until the house is on screen and returns what the renderer drew. */
async function gardenStats(page: Page) {
  const handle = await page.waitForFunction(
    () => {
      const stats = document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats();
      return stats && stats.triangles > 0 ? stats : null;
    },
    undefined,
    { timeout: 90_000 },
  );
  return (await handle.jsonValue())!;
}

test("the view switch offers 2D, 3D and Garden", async ({ loadedPage }) => {
  const toggle = loadedPage.locator("plan-viewer-screen .viewer__toggle");
  const to3D = loadedPage.locator("plan-viewer-screen .viewer__to3d");

  await expect(toggle).toHaveText("3D");
  await loadedPage.click(GARDEN_BUTTON);

  await expect(loadedPage.locator(GARDEN_CANVAS)).toBeVisible();
  await expect(loadedPage.locator("#home-plan")).toBeHidden();
  await expect(toggle).toHaveText("2D");
  await to3D.click();
  await expect(loadedPage.locator("#home-3d-view")).toBeVisible();
  await expect(loadedPage.locator(GARDEN_CANVAS)).toHaveCount(0);

  await loadedPage.click(GARDEN_BUTTON);
  await toggle.click();
  await expect(loadedPage.locator("#home-plan")).toBeVisible();
});

function levelVisibility(page: Page) {
  return page.evaluate(() => {
    const home = document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home;
    return home.getLevels().map((level) => level.isViewableAndVisible());
  });
}

test("Garden view builds the whole house and keeps the plan unchanged", async ({ loadedPage }) => {
  const levelsBefore = await levelVisibility(loadedPage);

  await loadedPage.click(GARDEN_BUTTON);
  const stats = await gardenStats(loadedPage);

  expect(stats.failures).toBe(0);
  expect(stats.triangles).toBeGreaterThan(10_000);
  expect(await levelVisibility(loadedPage)).toEqual(levelsBefore);

  // The house is at the place and scale of the plan. It covers all walls, and
  // does not reach beyond the walls and furniture.
  const plan = await loadedPage.evaluate(() => {
    const home = document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home;
    const walls = home
      .getWalls()
      .flatMap((wall) => [
        [wall.getXStart(), wall.getYStart()],
        [wall.getXEnd(), wall.getYEnd()],
      ]);
    const furniture = home.getFurniture().flatMap((piece) => {
      const reach = Math.hypot(piece.getWidth(), piece.getDepth()) / 2;
      return [
        [piece.getX() - reach, piece.getY() - reach],
        [piece.getX() + reach, piece.getY() + reach],
      ];
    });
    const extent = (points: number[][]) => ({
      min: [0, 1].map((i) => Math.min(...points.map((point) => point[i]!))),
      max: [0, 1].map((i) => Math.max(...points.map((point) => point[i]!))),
    });
    return { walls: extent(walls), all: extent([...walls, ...furniture]) };
  });
  // Wall thickness reaches beyond the wall centre lines.
  const margin = 50;
  // Plan x is the scene's x axis, plan y is its z axis.
  for (const [planAxis, sceneAxis] of [
    [0, 0],
    [1, 2],
  ] as const) {
    expect(stats.min[sceneAxis]).toBeLessThanOrEqual(plan.walls.min[planAxis]!);
    expect(stats.min[sceneAxis]).toBeGreaterThan(plan.all.min[planAxis]! - margin);
    expect(stats.max[sceneAxis]).toBeGreaterThanOrEqual(plan.walls.max[planAxis]!);
    expect(stats.max[sceneAxis]).toBeLessThan(plan.all.max[planAxis]! + margin);
  }
});

test("the walking camera moves with the keyboard and turns on drag", async ({ loadedPage }) => {
  await loadedPage.click(GARDEN_BUTTON);
  await gardenStats(loadedPage);
  const pose = () =>
    loadedPage.evaluate(() =>
      document.querySelector("plan-viewer-screen")!.getGardenView()!.getPose(),
    );
  const start = await pose();

  await loadedPage.keyboard.down("KeyW");
  await expect.poll(async () => (await pose()).z).toBeLessThan(start.z - 20);
  await loadedPage.keyboard.up("KeyW");

  const box = (await loadedPage.locator(GARDEN_CANVAS).boundingBox())!;
  await loadedPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await loadedPage.mouse.down();
  await loadedPage.mouse.move(box.x + box.width / 2 + 100, box.y + box.height / 2);
  await loadedPage.mouse.up();
  expect((await pose()).yaw).toBeLessThan(start.yaw);
});

test("scratch edits made in 2D show in Garden view", async ({ loadedPage }) => {
  await loadedPage.click(GARDEN_BUTTON);
  const before = (await gardenStats(loadedPage)).triangles;
  await loadedPage.click("plan-viewer-screen .viewer__toggle");

  // Delete every piece of furniture, the cheapest edit with a sure effect.
  await loadedPage.evaluate(() => {
    const home = document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home;
    for (const piece of [...home.getFurniture()]) home.deletePieceOfFurniture(piece);
  });
  await loadedPage.click(GARDEN_BUTTON);

  expect((await gardenStats(loadedPage)).triangles).toBeLessThan(before);
});

// The ten visits prove that the contexts and the memory go. The picture does
// not matter, so it is small and it stands still. In software WebGL this takes
// a fraction of the time of a phone picture with three pixels per point.
test.describe("many visits", () => {
  test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, contextOptions: { reducedMotion: "reduce" } });

  test("Garden view frees its WebGL context and opens ten times in a row", async ({ loadedPage }) => {
    test.setTimeout(300_000);
    let firstTriangles = 0;
    for (let visit = 1; visit <= 10; visit++) {
      await loadedPage.click(GARDEN_BUTTON);
      const { triangles } = await gardenStats(loadedPage);
      firstTriangles ||= triangles;
      expect(triangles).toBe(firstTriangles);

      const canvas = await loadedPage.locator(GARDEN_CANVAS).elementHandle();
      await loadedPage.click("plan-viewer-screen .viewer__toggle");
      await expect(loadedPage.locator(GARDEN_CANVAS)).toHaveCount(0);
      expect(
        await canvas!.evaluate((el) => (el as HTMLCanvasElement).getContext("webgl2")!.isContextLost()),
      ).toBe(true);
    }
  });
});

test("leaving while Garden view still loads leaves nothing behind", async ({ loadedPage }) => {
  await loadedPage.click(GARDEN_BUTTON);
  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await loadedPage.click(GARDEN_BUTTON);
  await gardenStats(loadedPage);

  await expect(loadedPage.locator(GARDEN_CANVAS)).toHaveCount(1);
});

test("three.js loads only when the user opens Garden view", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  const gardenRequests = () => requests.filter((path) => /\/three|\/garden\//.test(path));

  await page.goto("/");
  await page.setInputFiles("file-picker-screen input[type=file]", "fixtures/sample.sh3d");
  await expect(page.locator("plan-viewer-screen .viewer__status")).toContainText("Loaded");
  await page.click("plan-viewer-screen .viewer__toggle");
  expect(gardenRequests()).toEqual([]);

  await page.click(GARDEN_BUTTON);
  await expect.poll(() => gardenRequests().length).toBeGreaterThan(0);
});

test("going back to the file picker frees Garden view", async ({ loadedPage }) => {
  await loadedPage.click(GARDEN_BUTTON);
  await gardenStats(loadedPage);
  const canvas = await loadedPage.locator(GARDEN_CANVAS).elementHandle();

  await loadedPage.click("plan-viewer-screen .viewer__back");
  await expect(loadedPage.locator("file-picker-screen")).toBeVisible();

  expect(
    await canvas!.evaluate((el) => (el as HTMLCanvasElement).getContext("webgl2")!.isContextLost()),
  ).toBe(true);
});

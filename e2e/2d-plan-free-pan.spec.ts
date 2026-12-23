// The plan can move away from each edge of the screen, but never out of sight.
import type { Page } from "@playwright/test";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";
import { boundingBoxOf } from "./helpers.ts";

/** Screen pixels, from the top left corner of the plan view. */
const layout = (page: Page) =>
  page.evaluate(() => {
    const { planView } = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const bounds = planView.getPlanBounds();
    return {
      left: planView.convertXModelToPixel(bounds.getMinX()),
      right: planView.convertXModelToPixel(bounds.getMaxX()),
      top: planView.convertYModelToPixel(bounds.getMinY()),
      bottom: planView.convertYModelToPixel(bounds.getMaxY()),
      width: planView.canvas.clientWidth,
      height: planView.canvas.clientHeight,
    };
  });

test("the plan can move away from all edges and stays in view at each zoom", async ({ loadedPage }) => {
  const box = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  await loadedPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  // Half the screen, and the margin of the engine around the plan.
  const slack = 45;

  for (const scale of [0.1, 0.5, 2]) {
    await loadedPage.evaluate((scale) => {
      document.querySelector("plan-viewer-screen")!.getMountedViewer()!.planView.setScale(scale);
    }, scale);

    await loadedPage.mouse.wheel(-20_000, -20_000);
    await expect.poll(async () => (await layout(loadedPage)).left, `scale ${scale}`).toBeGreaterThan(150);
    const right = await layout(loadedPage);
    expect(right.top).toBeGreaterThan(right.height / 2 - 1);
    expect(right.left).toBeLessThan(right.width / 2 + slack * scale + 1);
    expect(right.top).toBeLessThan(right.height / 2 + slack * scale + 1);

    await loadedPage.mouse.wheel(20_000, 20_000);
    await expect.poll(async () => (await layout(loadedPage)).right, `scale ${scale}`).toBeLessThan(right.width / 2 + 1);
    const left = await layout(loadedPage);
    expect(left.right).toBeGreaterThan(left.width / 2 - slack * scale - 1);
    expect(left.bottom).toBeGreaterThan(left.height / 2 - slack * scale - 1);
  }
});

test("the plan keeps its place when the strip opens and after a visit to 3D", async ({ loadedPage }) => {
  const box = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  await loadedPage.evaluate(() => {
    document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home.setSelectedItems([]);
  });
  await loadedPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await loadedPage.mouse.wheel(-20_000, -20_000);
  // The browser merges scrolls that follow each other at once.
  await expect.poll(async () => (await layout(loadedPage)).left).toBeGreaterThan(box.width / 2 - 1);
  await loadedPage.mouse.wheel(300, 500);
  await expect.poll(async () => (await layout(loadedPage)).left).toBeLessThan(box.width / 2 - 50);
  const { left, top, height } = await layout(loadedPage);

  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await expect.poll(() => layout(loadedPage)).toMatchObject({ left, top, height });

  await loadedPage.evaluate(() => {
    const { home, planView } = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const x = planView.convertXPixelToModel(planView.canvas.clientWidth / 2);
    const y = planView.convertYPixelToModel(planView.canvas.clientHeight / 2);
    const distance = (piece: { getX(): number; getY(): number }) => Math.hypot(piece.getX() - x, piece.getY() - y);
    // One that is on the screen, because the engine scrolls to a selection outside it.
    home.setSelectedItems([[...home.getFurniture()].sort((a, b) => distance(a) - distance(b))[0]!]);
  });
  await expect.poll(async () => (await layout(loadedPage)).height).toBeLessThan(height);
  expect(await layout(loadedPage)).toMatchObject({ left, top });
});

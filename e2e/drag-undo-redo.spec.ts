// Drag, scratch-edit indicator, and undo/redo (#15, #21, #22). Each test
// picks its own furniture[0] selection fresh (no reliance on any prior
// selection or edit) so it's safe to run alone or in any order.
import type { Page } from "@playwright/test";
import { dispatchTouchDrag } from "./helpers.ts";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

const SCRATCH_INDICATOR_SELECTOR = "plan-viewer-screen .viewer__scratch-indicator";

function isIndicatorVisible(page: Page) {
  return page.evaluate((selector) => {
    const el = document.querySelector(selector);
    return el != null && !el.classList.contains("is-hidden");
  }, SCRATCH_INDICATOR_SELECTOR);
}

function readFurniturePosition(page: Page) {
  return page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const furniture = mounted.home.getFurniture()[0]!;
    return { x: furniture.getX(), y: furniture.getY() };
  });
}

function sameRoundedPosition(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y);
}

async function selectFirstFurniture(page: Page) {
  const hasFurniture = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getFurniture().length > 0;
  });
  test.skip(!hasFurniture, "fixture has no furniture");

  await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    mounted.home.setSelectedItems([mounted.home.getFurniture()[0]!]);
  });
  await page.waitForTimeout(100);
}

async function dragFirstFurniture(page: Page) {
  const before = await readFurniturePosition(page);
  const screenPoint = await page.evaluate((point) => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return {
      x: mounted.planView.convertXModelToScreen(point.x),
      y: mounted.planView.convertYModelToScreen(point.y),
    };
  }, before);

  await dispatchTouchDrag(page, PLAN_CANVAS_SELECTOR, screenPoint.x, screenPoint.y, screenPoint.x + 60, screenPoint.y + 40);
  await page.waitForTimeout(300);

  return before;
}

test("dragging furniture shows the scratch indicator; keyboard undo/redo toggle it", async ({ loadedPage }) => {
  await selectFirstFurniture(loadedPage);

  expect(await isIndicatorVisible(loadedPage)).toBe(false);

  const beforeDrag = await dragFirstFurniture(loadedPage);
  const afterDrag = await readFurniturePosition(loadedPage);
  expect(sameRoundedPosition(afterDrag, beforeDrag)).toBe(false);
  expect(await isIndicatorVisible(loadedPage)).toBe(true);

  // Mirrors the app's own Mac-detection expression (see undoRedo.ts/
  // viewerScreen.ts) so this test sends whichever shortcut the app itself
  // will actually be listening for, regardless of the host running this
  // suite vs. the device Playwright is emulating.
  const isMac = await loadedPage.evaluate(() => /Mac|iPhone|iPod|iPad/.test(navigator.platform || navigator.userAgent));
  const undoKey = isMac ? "Meta+z" : "Control+z";
  const redoKey = isMac ? "Meta+Shift+z" : "Control+Shift+z";

  await loadedPage.keyboard.press(undoKey);
  await loadedPage.waitForTimeout(300);
  expect(sameRoundedPosition(await readFurniturePosition(loadedPage), beforeDrag)).toBe(true);
  expect(await isIndicatorVisible(loadedPage)).toBe(false);

  await loadedPage.keyboard.press(redoKey);
  await loadedPage.waitForTimeout(300);
  expect(sameRoundedPosition(await readFurniturePosition(loadedPage), afterDrag)).toBe(true);
  expect(await isIndicatorVisible(loadedPage)).toBe(true);

  await test.info().attach("after-keyboard-undo-redo", { body: await loadedPage.screenshot(), contentType: "image/png" });
});

test("dragging furniture shows the floating undo/redo control; its buttons undo/redo the move", async ({
  loadedPage,
}) => {
  await selectFirstFurniture(loadedPage);

  const undoButtonSelector = "undo-redo-control .undo-redo__undo";
  const redoButtonSelector = "undo-redo-control .undo-redo__redo";
  const isControlVisible = () =>
    loadedPage.evaluate(() => {
      const el = document.querySelector("undo-redo-control .undo-redo");
      return el != null && !el.classList.contains("is-hidden");
    });

  const beforeDrag = await dragFirstFurniture(loadedPage);
  const afterDrag = await readFurniturePosition(loadedPage);
  expect(await isControlVisible()).toBe(true);

  await loadedPage.click(undoButtonSelector);
  await loadedPage.waitForTimeout(300);
  expect(sameRoundedPosition(await readFurniturePosition(loadedPage), beforeDrag)).toBe(true);

  await loadedPage.click(redoButtonSelector);
  await loadedPage.waitForTimeout(300);
  expect(sameRoundedPosition(await readFurniturePosition(loadedPage), afterDrag)).toBe(true);

  await test.info().attach("after-control-undo-redo", { body: await loadedPage.screenshot(), contentType: "image/png" });
});

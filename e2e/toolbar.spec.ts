// The views start below the toolbar, whatever height it wraps to. Edits must
// not change that height: the plan would move under the finger.
import { test, expect } from "./fixtures.ts";
import { boundingBoxOf } from "./helpers.ts";

test("the plan starts below the toolbar and stays there after an edit", async ({ loadedPage }) => {
  const bar = "plan-viewer-screen .viewer__bar";
  const planTopMinusBarBottom = async () => {
    const box = await boundingBoxOf(loadedPage, bar);
    return (await boundingBoxOf(loadedPage, "#home-plan")).y - (box.y + box.height);
  };
  await expect.poll(planTopMinusBarBottom).toBe(0);
  const height = (await boundingBoxOf(loadedPage, bar)).height;

  // Edits show this note. It must float over the plan.
  await loadedPage.evaluate(() => {
    document.querySelector(".viewer__scratch-indicator")!.classList.remove("is-hidden");
  });

  expect((await boundingBoxOf(loadedPage, bar)).height).toBe(height);
  expect(await planTopMinusBarBottom()).toBe(0);
});

test("a phone has one row of buttons, and the plan details are in the settings", async ({ loadedPage }) => {
  const bar = "plan-viewer-screen .viewer__bar";
  // As for a Drive plan with several levels.
  await loadedPage.evaluate(() => {
    for (const name of ["reload", "level"]) document.querySelector(`.viewer__${name}`)!.classList.remove("is-hidden");
  });
  for (const width of [320, 360, 390]) {
    await loadedPage.setViewportSize({ width, height: 700 });
    for (const view of [".viewer__toggle", ".viewer__garden", ".viewer__to3d", ".viewer__toggle"]) {
      expect((await boundingBoxOf(loadedPage, bar)).height, `${width}px, before ${view}`).toBeLessThanOrEqual(50);
      await loadedPage.click(`plan-viewer-screen ${view}`);
    }
  }
  await expect(loadedPage.locator("plan-viewer-screen .viewer__status")).toBeHidden();
  await loadedPage.click("plan-viewer-screen .viewer__settings");
  await expect(loadedPage.locator("settings-dialog .plan-info")).toContainText("floor area");
});

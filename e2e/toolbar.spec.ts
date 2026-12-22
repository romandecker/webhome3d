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

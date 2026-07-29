import { boundingBoxOf, closeInspectorIfOpen, dispatchTouchDrag, dispatchTouchTap } from "./helpers.ts";
import { PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

test("tap-to-select and single-finger pan on the 2D plan don't error", async ({ loadedPage }) => {
  const planBox = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  const tapX = planBox.x + planBox.width / 2;
  const tapY = planBox.y + planBox.height / 2;

  await test.info().attach("before-tap", { body: await loadedPage.screenshot(), contentType: "image/png" });
  await dispatchTouchTap(loadedPage, PLAN_CANVAS_SELECTOR, tapX, tapY);
  await loadedPage.waitForTimeout(300);
  await test.info().attach("after-tap", { body: await loadedPage.screenshot(), contentType: "image/png" });

  // The pan drag below starts right where the preceding tap landed; if that
  // point happens to be on a piece of furniture, the engine's own
  // click-tracking can read the tap-then-press pair as a double-click and
  // open the furniture inspector on its own (see issue #12).
  await closeInspectorIfOpen(loadedPage);

  await dispatchTouchDrag(loadedPage, PLAN_CANVAS_SELECTOR, tapX, tapY, tapX + 80, tapY + 60);
  await loadedPage.waitForTimeout(300);
  await test.info().attach("after-pan", { body: await loadedPage.screenshot(), contentType: "image/png" });

  await closeInspectorIfOpen(loadedPage);
});

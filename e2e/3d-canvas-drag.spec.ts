import { boundingBoxOf, dispatchTouchDrag } from "./helpers.ts";
import { test } from "./fixtures.ts";

test("drag/orbit gesture on the 3D canvas doesn't error", async ({ loadedPage }) => {
  // 3D view is hidden by default (2D-first, per decision #12) — toggle to it.
  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await loadedPage.waitForSelector("#home-3d-view:not(.is-hidden)");

  const box = await boundingBoxOf(loadedPage, "#home-3d-view");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await test.info().attach("before-drag", { body: await loadedPage.screenshot(), contentType: "image/png" });

  await dispatchTouchDrag(loadedPage, "#home-3d-view", cx, cy, cx - 120, cy - 40);
  await loadedPage.waitForTimeout(300);

  await test.info().attach("after-drag", { body: await loadedPage.screenshot(), contentType: "image/png" });
});

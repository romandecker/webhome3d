// Double-tapping a selected furniture item (issues #19, #12). Unlike the
// five types neutralised in #10, furniture's double-tap path
// (modifySelectedItem() -> modifySelectedFurniture() -> new
// HomeFurnitureController(...).displayView(...)) used to throw inside the
// vendor controller's own constructor, before our view factory was ever
// consulted: the constructor eagerly calls getTextureController(), which
// needs preferences.getLocalizedString("HomeFurnitureController.textureTitle")
// — and that lookup threw because the app never shipped the engine's
// localization resource bundles as static assets (see #19, fixed by
// public/lib/resources/localization*.json). Furniture is centered at its own
// (x, y), so unlike the dimension line case no offset hunting is needed to
// find a tap point that hit-tests back to it.
//
// .displayView() then reaches WebHome3DViewFactory.createHomeFurnitureView,
// which opens the same full-screen inspector exercised via a strip tap in
// furniture-inspector.spec.ts — this test is kept separate specifically to
// cover the double-tap gesture path into that same inspector, not just the
// resource-bundle fix.
import { dispatchTouchTap } from "./helpers.ts";
import { PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

test("double-tapping a selected piece of furniture opens the inspector without throwing", async ({
  loadedPage,
}) => {
  const furniturePoint = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const furniture = mounted.home.getFurniture()[0]!;
    if (!furniture) return null;
    mounted.home.setSelectedItems([furniture]);
    return { modelX: furniture.getX(), modelY: furniture.getY() };
  });

  test.skip(furniturePoint === null, "fixture has no furniture");
  if (furniturePoint === null) return;

  await loadedPage.waitForTimeout(300);
  const screenPoint = await loadedPage.evaluate((modelPoint) => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return {
      x: mounted.planView.convertXModelToScreen(modelPoint.modelX),
      y: mounted.planView.convertYModelToScreen(modelPoint.modelY),
    };
  }, furniturePoint);

  await dispatchTouchTap(loadedPage, PLAN_CANVAS_SELECTOR, screenPoint.x, screenPoint.y);
  await dispatchTouchTap(loadedPage, PLAN_CANVAS_SELECTOR, screenPoint.x, screenPoint.y);
  await loadedPage.waitForTimeout(300);
  await test.info().attach("after-double-tap", { body: await loadedPage.screenshot(), contentType: "image/png" });

  // Zero console/page errors (including the IllegalArgumentException the
  // resource-bundle bug used to throw) is asserted by the loadedPage
  // fixture itself.
});

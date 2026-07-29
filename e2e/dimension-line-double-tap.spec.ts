// Double-tapping a selected dimension line (issue #10). modifySelectedItem()
// used to throw for dimension lines/labels/polylines/compass/observer
// cameras because WebHome3DViewFactory had no create*View for them (see
// docs/adr/0002). A single tap (clickCount === 1) re-selects whatever
// SelectionState.pressMouse hit-tests at the tap point before the second
// tap's clickCount === 2 reaches modifySelectedItem() — so the tap must land
// on the dimension line's own drawn position or the gesture ends up
// modifying whatever else is under the tap instead. Dimension lines are
// drawn offset perpendicular to their raw start/end points by getOffset()
// (see DimensionLineController), so the raw midpoint usually misses; this
// picks the first dimension line in the fixture whose offset-drawn position
// actually hit-tests back to itself.
import { dispatchTouchTap } from "./helpers.ts";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

// DimensionLine is intentionally opaque in vendor-types.d.ts (see ADR-0002 —
// app code narrows it only via `instanceof`, never reads its geometry). This
// test is the one exception: it needs the dimension line's own drawn
// position to land a tap on it, so it declares just the raw geometry
// accessors it needs locally instead of widening the shared opaque type.
type DimensionLineGeometry = {
  getXStart(): number;
  getYStart(): number;
  getXEnd(): number;
  getYEnd(): number;
  getOffset(): number;
};

test("double-tapping a selected dimension line doesn't throw, and the strip neutralises it", async ({
  loadedPage,
}) => {
  const tapPoint = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const planController = mounted.controller.getPlanController();

    for (const rawDimensionLine of mounted.home.getDimensionLines()) {
      const dimensionLine = rawDimensionLine as unknown as DimensionLineGeometry;
      const xStart = dimensionLine.getXStart();
      const yStart = dimensionLine.getYStart();
      const xEnd = dimensionLine.getXEnd();
      const yEnd = dimensionLine.getYEnd();
      const length = Math.hypot(xEnd - xStart, yEnd - yStart);
      if (length === 0) continue;
      const dx = (xEnd - xStart) / length;
      const dy = (yEnd - yStart) / length;
      const offset = dimensionLine.getOffset();
      const midX = (xStart + xEnd) / 2;
      const midY = (yStart + yEnd) / 2;
      const offsetDirections: Array<[number, number]> = [
        [-dy, dx],
        [dy, -dx],
      ];
      for (const [ox, oy] of offsetDirections) {
        const x = midX + ox * offset;
        const y = midY + oy * offset;
        if (planController.getSelectableItemAt(x, y) === rawDimensionLine) {
          mounted.home.setSelectedItems([rawDimensionLine]);
          return { modelX: x, modelY: y };
        }
      }
    }
    return null;
  });

  test.skip(tapPoint === null, "no dimension line in the fixture hit-tests to itself at its drawn position");
  if (tapPoint === null) return;

  // Selecting an off-screen item scrolls it into view asynchronously —
  // model-to-screen coordinate conversion must happen after that settles,
  // not right after setSelectedItems, or the tap lands at a stale position.
  await loadedPage.waitForTimeout(300);

  // While it's selected: the strip shows one of #10's five neutralised
  // types by type name only, never tappable (issue #11).
  const strip = {
    label: await loadedPage.textContent("selection-strip .selection-strip__label"),
    measurement: await loadedPage.textContent("selection-strip .selection-strip__measurement"),
    chevronHidden: await loadedPage.$eval("selection-strip .selection-strip__chevron", (el) =>
      el.classList.contains("is-hidden"),
    ),
  };
  expect(strip).toEqual({ label: "Dimension line", measurement: "", chevronHidden: true });

  const screenPoint = await loadedPage.evaluate((modelPoint) => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return {
      x: mounted.planView.convertXModelToScreen(modelPoint.modelX),
      y: mounted.planView.convertYModelToScreen(modelPoint.modelY),
    };
  }, tapPoint);

  await dispatchTouchTap(loadedPage, PLAN_CANVAS_SELECTOR, screenPoint.x, screenPoint.y);
  await dispatchTouchTap(loadedPage, PLAN_CANVAS_SELECTOR, screenPoint.x, screenPoint.y);
  await loadedPage.waitForTimeout(300);
  await test.info().attach("after-double-tap", { body: await loadedPage.screenshot(), contentType: "image/png" });

  // Zero console/page errors is asserted by the loadedPage fixture itself.
});

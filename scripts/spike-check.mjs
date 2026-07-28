// Playwright regression check for the vendored SweetHome3DTS engine —
// drives the real app (not a throwaway spike page) so it exercises
// production code paths. Kept around (see docs/adr/0006) so a future
// vendor/sweethome3dts submodule upgrade can be re-validated without
// re-discovering the same rendering/touch bugs from scratch.
import { chromium, devices } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT_DIR = fileURLToPath(new URL("../.spike-check-out", import.meta.url));
const FIXTURE_PATH = fileURLToPath(
  new URL("../fixtures/sample.sh3d", import.meta.url),
);
mkdirSync(OUT_DIR, { recursive: true });

const iPhone = devices["iPhone 13"];

const browser = await chromium.launch();
const context = await browser.newContext({ ...iPhone });
const page = await context.newPage();

const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

await page.goto("http://localhost:5183/", { waitUntil: "load" });

// The input is visually hidden (its <label> is the clickable surface), so
// wait for "attached" rather than Playwright's default "visible" state.
await page.waitForSelector("file-picker-screen input[type=file]", {
  state: "attached",
});
await page.setInputFiles("file-picker-screen input[type=file]", FIXTURE_PATH);

const statusSelector = "plan-viewer-screen .viewer__status";

// Wait for either a successful load or an error message in the status bar.
try {
  await page.waitForFunction(
    (selector) => {
      const el = document.querySelector(selector);
      return el && (el.textContent?.includes("Loaded") || el.textContent?.includes("Error"));
    },
    statusSelector,
    { timeout: 30000 },
  );
} catch (timeoutErr) {
  console.error("TIMEOUT waiting for status to settle:", timeoutErr.message);
  console.error("console messages so far:", consoleErrors);
  await page.screenshot({ path: `${OUT_DIR}/spike-00-timeout.png` });
}

const statusText = await page.textContent(statusSelector);
await page.screenshot({ path: `${OUT_DIR}/spike-01-loaded.png` });

const result = {
  statusText,
  consoleErrorsAfterLoad: [...consoleErrors],
};

// The plan container (#home-plan) is a plain <div>: PlanComponent creates its
// own inner <canvas id="home-plan.canvas"> and appends it as a sibling of the
// scroll pane (see PlanComponent.js's constructor). Touch listeners are bound
// to that inner canvas, not the container, so events must target it directly
// — dispatching on #home-plan itself doesn't bubble down to its descendant.
const planCanvasSelector = '[id="home-plan.canvas"]';

if (statusText?.includes("Loaded")) {
  // --- Touch test 1: drag/orbit on the 3D canvas ---
  // 3D view is hidden by default (2D-first, per decision #12) — toggle to it.
  await page.click("plan-viewer-screen .viewer__toggle");
  await page.waitForSelector("#home-3d-view:not(.is-hidden)");

  const canvas = await page.$("#home-3d-view");
  const box = await canvas.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.screenshot({ path: `${OUT_DIR}/spike-02-before-3d-drag.png` });

  await dispatchTouchDrag(page, "#home-3d-view", cx, cy, cx - 120, cy - 40);

  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-03-after-3d-drag.png` });

  // --- Touch test 2: tap-to-select on the 2D plan ---
  // Toggle back to 2D.
  await page.click("plan-viewer-screen .viewer__toggle");
  await page.waitForSelector("#home-plan:not(.is-hidden)");

  const planBox = await (await page.$(planCanvasSelector)).boundingBox();
  const tapX = planBox.x + planBox.width / 2;
  const tapY = planBox.y + planBox.height / 2;

  await page.screenshot({ path: `${OUT_DIR}/spike-04-before-plan-tap.png` });
  await dispatchTouchTap(page, planCanvasSelector, tapX, tapY);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-05-after-plan-tap.png` });

  // --- Touch test 3: single-finger pan drag on the 2D plan ---
  await dispatchTouchDrag(page, planCanvasSelector, tapX, tapY, tapX + 80, tapY + 60);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-06-after-plan-pan.png` });

  result.consoleErrorsAfterTouch = [...consoleErrors];

  // --- Selection strip: name + headline measurement for a known wall, room
  // and piece of furniture (issue #11) ---
  // Selection is driven programmatically via the model's own selection
  // setter, per the parent spec's testing decisions — not through a tap,
  // which is exercised separately by the touch tests above and below.
  const round1 = (value) => Math.round(value * 10) / 10;
  const stripLabelSelector = "selection-strip .selection-strip__label";
  const stripMeasurementSelector = "selection-strip .selection-strip__measurement";
  const stripChevronSelector = "selection-strip .selection-strip__chevron";

  async function readSelectionStrip() {
    return {
      label: await page.textContent(stripLabelSelector),
      measurement: await page.textContent(stripMeasurementSelector),
      chevronHidden: await page.$eval(stripChevronSelector, (el) =>
        el.classList.contains("is-hidden"),
      ),
    };
  }

  function assertStrip(name, actual, expected) {
    const mismatch =
      actual.label !== expected.label ||
      actual.measurement !== expected.measurement ||
      actual.chevronHidden !== expected.chevronHidden;
    result.selectionStrip ??= {};
    result.selectionStrip[name] = { actual, expected };
    if (mismatch) {
      console.error(`FAILED: selection strip text for ${name} didn't match`, {
        actual,
        expected,
      });
      process.exitCode = 1;
    }
  }

  // Empty selection: strip hidden entirely.
  await page.evaluate(() => {
    document.querySelector("plan-viewer-screen").getMountedViewer().home.setSelectedItems([]);
  });
  await page.waitForTimeout(100);
  assertStrip(
    "empty",
    await readSelectionStrip(),
    { label: "", measurement: "", chevronHidden: true },
  );

  // A known wall: length x thickness, tappable.
  const wallDims = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const wall = mounted.home.getWalls()[0];
    mounted.home.setSelectedItems([wall]);
    return { lengthCm: wall.getLength(), thicknessCm: wall.getThickness() };
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT_DIR}/spike-09-selection-strip-wall.png` });
  assertStrip("wall", await readSelectionStrip(), {
    label: "Wall",
    measurement: `${round1(wallDims.lengthCm)} cm × ${round1(wallDims.thicknessCm)} cm`,
    chevronHidden: false,
  });

  // A known room: name-or-type + area, tappable.
  const roomDims = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const room = mounted.home.getRooms()[0];
    mounted.home.setSelectedItems([room]);
    return { name: room.getName(), areaCm2: room.getArea() };
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT_DIR}/spike-10-selection-strip-room.png` });
  assertStrip("room", await readSelectionStrip(), {
    label: roomDims.name ?? "Room",
    measurement: `${round1(roomDims.areaCm2 / 10_000)} m²`,
    chevronHidden: false,
  });

  // A known piece of furniture: name-or-type + width x depth x height, tappable.
  const furnitureDims = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const piece = mounted.home.getFurniture()[0];
    mounted.home.setSelectedItems([piece]);
    return {
      name: piece.getName(),
      widthCm: piece.getWidth(),
      depthCm: piece.getDepth(),
      heightCm: piece.getHeight(),
    };
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: `${OUT_DIR}/spike-11-selection-strip-furniture.png` });
  assertStrip("furniture", await readSelectionStrip(), {
    label: furnitureDims.name || "Furniture",
    measurement:
      `${round1(furnitureDims.widthCm)} cm × ${round1(furnitureDims.depthCm)} cm` +
      ` × ${round1(furnitureDims.heightCm)} cm`,
    chevronHidden: false,
  });

  // Multiple items: a non-tappable count, no measurement.
  await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    mounted.home.setSelectedItems(mounted.home.getWalls().slice(0, 2));
  });
  await page.waitForTimeout(100);
  assertStrip("multiple", await readSelectionStrip(), {
    label: "2 items selected",
    measurement: "",
    chevronHidden: true,
  });

  // --- Touch test 4: double-tap a selected dimension line (issue #10) ---
  // modifySelectedItem() used to throw for dimension lines/labels/polylines/
  // compass/observer cameras because WebHome3DViewFactory had no create*View
  // for them (see docs/adr/0002). A single tap (clickCount === 1) re-selects
  // whatever SelectionState.pressMouse hit-tests at the tap point before the
  // second tap's clickCount === 2 reaches modifySelectedItem() — so the tap
  // must land on the dimension line's own drawn position or the gesture ends
  // up modifying whatever else is under the tap instead. Dimension lines are
  // drawn offset perpendicular to their raw start/end points by getOffset()
  // (see DimensionLineController), so the raw midpoint usually misses; this
  // picks the first dimension line in the fixture whose offset-drawn
  // position actually hit-tests back to itself.
  const dimensionLineTapPoint = await page.evaluate(() => {
    const screen = document.querySelector("plan-viewer-screen");
    const mounted = screen.getMountedViewer();
    const planController = mounted.controller.getPlanController();

    for (const dimensionLine of mounted.home.getDimensionLines()) {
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
      for (const [ox, oy] of [[-dy, dx], [dy, -dx]]) {
        const x = midX + ox * offset;
        const y = midY + oy * offset;
        if (planController.getSelectableItemAt(x, y) === dimensionLine) {
          mounted.home.setSelectedItems([dimensionLine]);
          return { modelX: x, modelY: y };
        }
      }
    }
    return null;
  });

  if (dimensionLineTapPoint) {
    // Selecting an off-screen item scrolls it into view asynchronously —
    // model-to-screen coordinate conversion must happen after that settles,
    // not right after setSelectedItems, or the tap lands at a stale position.
    await page.waitForTimeout(300);

    // While it's selected: the strip shows one of #10's five neutralised
    // types by type name only, never tappable (issue #11).
    assertStrip("dimensionLine", await readSelectionStrip(), {
      label: "Dimension line",
      measurement: "",
      chevronHidden: true,
    });

    const screenPoint = await page.evaluate(({ modelX, modelY }) => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      return {
        x: mounted.planView.convertXModelToScreen(modelX),
        y: mounted.planView.convertYModelToScreen(modelY),
      };
    }, dimensionLineTapPoint);

    const errorsBeforeDoubleTap = consoleErrors.length;
    await dispatchTouchTap(page, planCanvasSelector, screenPoint.x, screenPoint.y);
    await dispatchTouchTap(page, planCanvasSelector, screenPoint.x, screenPoint.y);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT_DIR}/spike-07-after-dimension-line-double-tap.png` });
    result.consoleErrorsAfterDimensionLineDoubleTap = consoleErrors.slice(errorsBeforeDoubleTap);
  } else {
    result.consoleErrorsAfterDimensionLineDoubleTap =
      "SKIPPED: no dimension line in the fixture hit-tests to itself at its drawn position";
  }

  // --- Touch test 5: double-tap a selected furniture item (issue #19) ---
  // Unlike the five types neutralised in #10, furniture's double-tap path
  // (modifySelectedItem() -> modifySelectedFurniture() -> new
  // HomeFurnitureController(...).displayView(...)) used to throw inside the
  // vendor controller's own constructor, before our view factory was ever
  // consulted: the constructor eagerly calls getTextureController(), which
  // needs preferences.getLocalizedString("HomeFurnitureController.textureTitle")
  // — and that lookup threw because the app never shipped the engine's
  // localization resource bundles as static assets (see #19, fixed by
  // public/lib/resources/localization*.json). Furniture is centered at its
  // own (x, y), so unlike the dimension line case above no offset hunting is
  // needed to find a tap point that hit-tests back to it.
  //
  // Construction now succeeds, but the very same line goes on to call
  // .displayView(), which needs WebHome3DViewFactory.createHomeFurnitureView
  // — a real inspector view that doesn't exist yet (that's #12's job, itself
  // blocked on #11). So this check only asserts the #19 resource-bundle
  // error is gone; it deliberately tolerates (and logs) the
  // createHomeFurnitureView gap until #12 lands.
  const furniturePoint = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const furniture = mounted.home.getFurniture()[0];
    if (!furniture) return null;
    mounted.home.setSelectedItems([furniture]);
    return { modelX: furniture.getX(), modelY: furniture.getY() };
  });

  if (furniturePoint) {
    await page.waitForTimeout(300);
    const screenPoint = await page.evaluate(({ modelX, modelY }) => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      return {
        x: mounted.planView.convertXModelToScreen(modelX),
        y: mounted.planView.convertYModelToScreen(modelY),
      };
    }, furniturePoint);

    const errorsBeforeFurnitureDoubleTap = consoleErrors.length;
    await dispatchTouchTap(page, planCanvasSelector, screenPoint.x, screenPoint.y);
    await dispatchTouchTap(page, planCanvasSelector, screenPoint.x, screenPoint.y);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT_DIR}/spike-08-after-furniture-double-tap.png` });
    result.consoleErrorsAfterFurnitureDoubleTap = consoleErrors.slice(errorsBeforeFurnitureDoubleTap);
  } else {
    result.consoleErrorsAfterFurnitureDoubleTap = "SKIPPED: fixture has no furniture";
  }
}

writeFileSync(`${OUT_DIR}/spike-result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

await browser.close();

// The rest of this file's checks are diagnostic (read the JSON/screenshots
// by hand) — this one specifically has to assert, per issue #10's acceptance
// criteria, so a regression fails the script rather than just being logged.
if (Array.isArray(result.consoleErrorsAfterDimensionLineDoubleTap) && result.consoleErrorsAfterDimensionLineDoubleTap.length > 0) {
  console.error("FAILED: double-tapping the dimension line logged console errors:", result.consoleErrorsAfterDimensionLineDoubleTap);
  process.exitCode = 1;
}

if (Array.isArray(result.consoleErrorsAfterFurnitureDoubleTap)) {
  // vendor/sweethome3dts/src/core.js's IllegalArgumentException doesn't
  // extend Error, so Playwright's pageerror handler can't surface its
  // .message ("Can't find resource bundle for HomeFurnitureController.
  // textureTitle") the way it does for real Error subclasses — thrown
  // uncaught, it shows up here as just the bare constructor name. That bare
  // name is still a reliable, distinctive signal for this exact regression.
  const resourceBundleErrors = result.consoleErrorsAfterFurnitureDoubleTap.filter((message) =>
    message.includes("IllegalArgumentException"),
  );
  if (resourceBundleErrors.length > 0) {
    console.error(
      "FAILED: double-tapping furniture still can't find its resource bundle:",
      resourceBundleErrors,
    );
    process.exitCode = 1;
  }
  const otherErrors = result.consoleErrorsAfterFurnitureDoubleTap.filter(
    (message) => !message.includes("IllegalArgumentException"),
  );
  if (otherErrors.length > 0) {
    // Expected until #12 ships createHomeFurnitureView — see the comment above.
    console.log("(expected until #12 lands) other errors after furniture double-tap:", otherErrors);
  }
}

/** Dispatches a synthetic single-finger tap (touchstart+touchend, no movement). */
async function dispatchTouchTap(page, selector, x, y) {
  await page.evaluate(
    ({ selector, x, y }) => {
      const el = document.querySelector(selector);
      const touch = (id) =>
        new Touch({ identifier: id, target: el, clientX: x, clientY: y });
      el.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch(1)],
          targetTouches: [touch(1)],
          changedTouches: [touch(1)],
        }),
      );
      el.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [touch(1)],
        }),
      );
    },
    { selector, x, y },
  );
}

/** Dispatches a synthetic single-finger drag from (x1,y1) to (x2,y2). */
async function dispatchTouchDrag(page, selector, x1, y1, x2, y2) {
  const steps = 8;
  await page.evaluate(
    ({ selector, x1, y1 }) => {
      const el = document.querySelector(selector);
      const touch = new Touch({ identifier: 1, target: el, clientX: x1, clientY: y1 });
      el.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch],
          targetTouches: [touch],
          changedTouches: [touch],
        }),
      );
    },
    { selector, x1, y1 },
  );

  for (let i = 1; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    await page.evaluate(
      ({ selector, x, y }) => {
        const el = document.querySelector(selector);
        const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(
          new TouchEvent("touchmove", {
            bubbles: true,
            cancelable: true,
            touches: [touch],
            targetTouches: [touch],
            changedTouches: [touch],
          }),
        );
      },
      { selector, x, y },
    );
    await page.waitForTimeout(16);
  }

  await page.evaluate(
    ({ selector, x2, y2 }) => {
      const el = document.querySelector(selector);
      const touch = new Touch({ identifier: 1, target: el, clientX: x2, clientY: y2 });
      el.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [touch],
        }),
      );
    },
    { selector, x2, y2 },
  );
}

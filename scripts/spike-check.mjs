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
  // Checked here, immediately after load and before any other touch test
  // runs — later checks unwind via undo() to reach a "clean" (canUndo-false)
  // baseline, but that leaves a populated redo stack, which the control
  // (#22) correctly stays visible for. Absence is only guaranteed at this
  // true, never-edited starting point.
  result.undoRedoControlAbsentBeforeAnyEdit = await page.evaluate(() => {
    const el = document.querySelector("undo-redo-control .undo-redo");
    return el != null && el.classList.contains("is-hidden");
  });
  if (!result.undoRedoControlAbsentBeforeAnyEdit) {
    console.error("FAILED: the undo/redo control was visible before any edit had ever been made");
    process.exitCode = 1;
  }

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

  // The pan drag above starts right where the preceding tap landed; if that
  // point happens to be on a piece of furniture, the engine's own
  // click-tracking can read the tap-then-press pair as a double-click and
  // open the furniture inspector on its own (see issue #12). Close it here
  // so the assertions below always start from a known (closed) state.
  await closeInspectorIfOpen(page);

  // --- Touch test 4: drag, scratch-edit indicator, undo/redo shortcut (#15, #21) ---
  // Deliberately runs here, before any of the selection-strip/inspector
  // sections below post their own edits, so a single undo press can be
  // asserted to land exactly back on the plan's pristine, just-loaded state
  // (per #15's "back to the loaded state" acceptance criterion) — later in
  // the script, several other edits are already on the same shared undo
  // stack (see docs/adr/0001), and one undo would only unwind the most
  // recent of those, not this drag specifically.
  const hasFurniture = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getFurniture().length > 0;
  });

  if (hasFurniture) {
    const scratchIndicatorSelector = "plan-viewer-screen .viewer__scratch-indicator";
    const isIndicatorVisible = () =>
      page.evaluate((selector) => {
        const el = document.querySelector(selector);
        return el != null && !el.classList.contains("is-hidden");
      }, scratchIndicatorSelector);
    const readFurniturePosition = () =>
      page.evaluate(() => {
        const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
        const furniture = mounted.home.getFurniture()[0];
        return { x: furniture.getX(), y: furniture.getY() };
      });
    const sameRoundedPosition = (a, b) =>
      Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y);

    // Touch test 3's pan drag starts exactly where touch test 2's tap
    // landed — if that point happened to hit a wall or piece of furniture,
    // the tap will have selected it and the "pan" drag actually moves it
    // (same mechanism this test exercises deliberately below), leaving a
    // real edit on the undo stack. Unwind back to the loaded state first so
    // this test's own single undo press has a known-clean baseline to
    // return to, regardless of what the earlier touch tests happened to hit.
    // Undoing also restores whatever selection was active before that edit
    // (typically the item that got moved) — reselect furniture[0] afterwards,
    // not before, so the drag below is guaranteed to grab it.
    await page.evaluate(async () => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      let guard = 0;
      while (!mounted.undoRedo.isClean() && guard++ < 50) {
        mounted.undoRedo.undo();
      }
      mounted.home.setSelectedItems([mounted.home.getFurniture()[0]]);
    });
    await page.waitForTimeout(100);

    result.scratchIndicatorHiddenBeforeEdit = !(await isIndicatorVisible());
    if (!result.scratchIndicatorHiddenBeforeEdit) {
      console.error("FAILED: scratch-edit indicator was already visible before any edit");
      process.exitCode = 1;
    }

    const beforeDrag = await readFurniturePosition();
    const screenPoint = await page.evaluate(({ x, y }) => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      return {
        x: mounted.planView.convertXModelToScreen(x),
        y: mounted.planView.convertYModelToScreen(y),
      };
    }, beforeDrag);

    await dispatchTouchDrag(
      page,
      planCanvasSelector,
      screenPoint.x,
      screenPoint.y,
      screenPoint.x + 60,
      screenPoint.y + 40,
    );
    await page.waitForTimeout(300);

    const afterDrag = await readFurniturePosition();
    result.dragMovedFurniture = !sameRoundedPosition(afterDrag, beforeDrag);
    if (!result.dragMovedFurniture) {
      console.error("FAILED: dragging furniture didn't change its position", { beforeDrag, afterDrag });
      process.exitCode = 1;
    }

    result.scratchIndicatorVisibleAfterDrag = await isIndicatorVisible();
    if (!result.scratchIndicatorVisibleAfterDrag) {
      console.error("FAILED: scratch-edit indicator didn't appear after a drag");
      process.exitCode = 1;
    }

    // Mirrors the app's own Mac-detection expression (see undoRedo.ts/
    // viewerScreen.ts) so this test sends whichever shortcut the app itself
    // will actually be listening for, regardless of the host running this
    // script vs. the device Playwright is emulating.
    const isMac = await page.evaluate(() =>
      /Mac|iPhone|iPod|iPad/.test(navigator.platform || navigator.userAgent),
    );
    const undoKey = isMac ? "Meta+z" : "Control+z";
    const redoKey = isMac ? "Meta+Shift+z" : "Control+Shift+z";

    await page.keyboard.press(undoKey);
    await page.waitForTimeout(300);

    const afterUndo = await readFurniturePosition();
    result.undoRestoredFurniturePosition = sameRoundedPosition(afterUndo, beforeDrag);
    if (!result.undoRestoredFurniturePosition) {
      console.error("FAILED: the undo shortcut didn't restore the dragged furniture's position", {
        beforeDrag,
        afterUndo,
      });
      process.exitCode = 1;
    }

    result.scratchIndicatorHiddenAfterUndo = !(await isIndicatorVisible());
    if (!result.scratchIndicatorHiddenAfterUndo) {
      console.error("FAILED: scratch-edit indicator didn't clear after undoing back to the loaded state");
      process.exitCode = 1;
    }

    await page.keyboard.press(redoKey);
    await page.waitForTimeout(300);

    const afterRedo = await readFurniturePosition();
    result.redoReappliedFurnitureMove = sameRoundedPosition(afterRedo, afterDrag);
    if (!result.redoReappliedFurnitureMove) {
      console.error("FAILED: the redo shortcut didn't reapply the furniture move", { afterDrag, afterRedo });
      process.exitCode = 1;
    }

    result.scratchIndicatorVisibleAfterRedo = await isIndicatorVisible();
    if (!result.scratchIndicatorVisibleAfterRedo) {
      console.error("FAILED: scratch-edit indicator didn't reappear after redo");
      process.exitCode = 1;
    }

    await page.screenshot({ path: `${OUT_DIR}/spike-03b-after-undo-redo.png` });

    // --- Touch test 5: floating undo/redo control (#22) ---
    // Mirrors touch test 4 above but drives the floating control's buttons
    // instead of the keyboard shortcut, per #22's own acceptance criteria.
    // "Absent before any edit" is checked once, right after load, above —
    // unwinding to canUndo-false via undo() (as done here for a known
    // baseline) leaves a populated redo stack, which correctly keeps the
    // control visible, so that assertion can't be repeated at this point.
    const undoButtonSelector = "undo-redo-control .undo-redo__undo";
    const redoButtonSelector = "undo-redo-control .undo-redo__redo";
    const isControlVisible = () =>
      page.evaluate(() => {
        const el = document.querySelector("undo-redo-control .undo-redo");
        return el != null && !el.classList.contains("is-hidden");
      });

    await page.evaluate(() => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      let guard = 0;
      while (!mounted.undoRedo.isClean() && guard++ < 50) {
        mounted.undoRedo.undo();
      }
      mounted.home.setSelectedItems([mounted.home.getFurniture()[0]]);
    });
    await page.waitForTimeout(100);

    const beforeControlDrag = await readFurniturePosition();
    const controlScreenPoint = await page.evaluate(({ x, y }) => {
      const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
      return {
        x: mounted.planView.convertXModelToScreen(x),
        y: mounted.planView.convertYModelToScreen(y),
      };
    }, beforeControlDrag);

    await dispatchTouchDrag(
      page,
      planCanvasSelector,
      controlScreenPoint.x,
      controlScreenPoint.y,
      controlScreenPoint.x + 60,
      controlScreenPoint.y + 40,
    );
    await page.waitForTimeout(300);

    const afterControlDrag = await readFurniturePosition();
    result.undoRedoControlVisibleAfterDrag = await isControlVisible();
    if (!result.undoRedoControlVisibleAfterDrag) {
      console.error("FAILED: the undo/redo control didn't appear after a drag");
      process.exitCode = 1;
    }

    await page.click(undoButtonSelector);
    await page.waitForTimeout(300);

    const afterControlUndo = await readFurniturePosition();
    result.undoButtonRestoredFurniturePosition = sameRoundedPosition(afterControlUndo, beforeControlDrag);
    if (!result.undoButtonRestoredFurniturePosition) {
      console.error("FAILED: tapping the undo button didn't restore the dragged furniture's position", {
        beforeControlDrag,
        afterControlUndo,
      });
      process.exitCode = 1;
    }

    await page.click(redoButtonSelector);
    await page.waitForTimeout(300);

    const afterControlRedo = await readFurniturePosition();
    result.redoButtonReappliedFurnitureMove = sameRoundedPosition(afterControlRedo, afterControlDrag);
    if (!result.redoButtonReappliedFurnitureMove) {
      console.error("FAILED: tapping the redo button didn't reapply the furniture move", {
        afterControlDrag,
        afterControlRedo,
      });
      process.exitCode = 1;
    }

    await page.screenshot({ path: `${OUT_DIR}/spike-03c-after-undo-redo-control.png` });
  } else {
    result.undoRedoAndScratchIndicatorCheck = "SKIPPED: fixture has no furniture";
  }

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
      xCm: piece.getX(),
      yCm: piece.getY(),
      elevationCm: piece.getElevation(),
      // The model stores angle in radians; the inspector's field model
      // converts to degrees the same way the desktop furniture table does
      // (see FurnitureTablePanel.js's angle column).
      angleDeg: (((piece.getAngle() * 180) / Math.PI) + 360) % 360,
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

  // --- Furniture inspector, opened via a strip tap (issue #12) ---
  // The piece selected just above stays selected; a tap on the strip (not
  // a double-tap — that gesture is exercised separately below) should open
  // the full-screen inspector with its fields pre-filled from the
  // controller, Cancel should leave the model untouched (ADR-0001), and
  // Apply should write the edited field back and hide the inspector again
  // (restoring the plan/3D containers it hid while open).
  const inspectorFieldInputSelector = (key) =>
    `furniture-inspector [data-key="${key}"] .inspector__field-input`;

  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("furniture-inspector .inspector:not(.is-hidden)");
  await page.screenshot({ path: `${OUT_DIR}/spike-12-inspector-open.png` });

  const inspectorFields = {
    name: await page.inputValue(inspectorFieldInputSelector("name")),
    x: await page.inputValue(inspectorFieldInputSelector("x")),
    y: await page.inputValue(inspectorFieldInputSelector("y")),
    elevation: await page.inputValue(inspectorFieldInputSelector("elevation")),
    angle: await page.inputValue(inspectorFieldInputSelector("angle")),
    width: await page.inputValue(inspectorFieldInputSelector("width")),
    depth: await page.inputValue(inspectorFieldInputSelector("depth")),
    height: await page.inputValue(inspectorFieldInputSelector("height")),
  };
  const expectedInspectorFields = {
    name: furnitureDims.name ?? "",
    x: String(round1(furnitureDims.xCm)),
    y: String(round1(furnitureDims.yCm)),
    elevation: String(round1(furnitureDims.elevationCm)),
    angle: String(round1(furnitureDims.angleDeg)),
    width: String(round1(furnitureDims.widthCm)),
    depth: String(round1(furnitureDims.depthCm)),
    height: String(round1(furnitureDims.heightCm)),
  };
  result.inspectorFields = { actual: inspectorFields, expected: expectedInspectorFields };
  if (JSON.stringify(inspectorFields) !== JSON.stringify(expectedInspectorFields)) {
    console.error("FAILED: furniture inspector field values didn't match the selected piece", {
      actual: inspectorFields,
      expected: expectedInspectorFields,
    });
    process.exitCode = 1;
  }

  // Cancel: edit a field, close via Cancel, model must be untouched.
  await page.fill(inspectorFieldInputSelector("width"), "999");
  await page.click("furniture-inspector .inspector__cancel");
  await page.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");

  const widthAfterCancel = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getFurniture()[0].getWidth();
  });
  result.inspectorCancelLeftModelUntouched = round1(widthAfterCancel) === round1(furnitureDims.widthCm);
  if (!result.inspectorCancelLeftModelUntouched) {
    console.error("FAILED: Cancel mutated the model's width", {
      widthAfterCancel,
      originalWidth: furnitureDims.widthCm,
    });
    process.exitCode = 1;
  }

  // Plan view must be visible and correctly sized again after Cancel closes
  // the inspector (see viewerScreen.ts's #openFurnitureInspector).
  const planCanvasBoxAfterCancel = await (await page.$(planCanvasSelector)).boundingBox();
  if (!planCanvasBoxAfterCancel || planCanvasBoxAfterCancel.width === 0 || planCanvasBoxAfterCancel.height === 0) {
    console.error("FAILED: plan view didn't resize back after Cancel closed the inspector", {
      planCanvasBoxAfterCancel,
    });
    process.exitCode = 1;
  }

  // Apply: re-open, edit the same field, close via Apply, model must change.
  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("furniture-inspector .inspector:not(.is-hidden)");
  await page.fill(inspectorFieldInputSelector("width"), "42");
  await page.click("furniture-inspector .inspector__apply");
  await page.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");
  await page.screenshot({ path: `${OUT_DIR}/spike-13-after-inspector-apply.png` });

  const widthAfterApply = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getFurniture()[0].getWidth();
  });
  result.inspectorApplyMutatedModel = widthAfterApply === 42;
  if (!result.inspectorApplyMutatedModel) {
    console.error("FAILED: Apply didn't write the edited width back to the model", { widthAfterApply });
    process.exitCode = 1;
  }

  // --- Wall inspector, opened via a strip tap (issue #13) ---
  // Same shape as the furniture inspector check above: expected field values
  // are computed from the raw model (not the controller, which we don't
  // reach into from here) using the same rules as wallFieldModel.ts —
  // rectangular vs. sloping height, and distance derived from the end
  // points — so this passes regardless of which wall happens to be first in
  // the fixture.
  const wallInspectorFieldSelector = (key) =>
    `wall-inspector [data-key="${key}"] .inspector__field-input`;

  const wallForInspector = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const wall = mounted.home.getWalls()[0];
    mounted.home.setSelectedItems([wall]);
    const arcExtentRad = wall.getArcExtent();
    return {
      xStart: wall.getXStart(),
      yStart: wall.getYStart(),
      xEnd: wall.getXEnd(),
      yEnd: wall.getYEnd(),
      thickness: wall.getThickness(),
      heightCm: wall.getHeight(),
      heightAtEndCm: wall.getHeightAtEnd(),
      isTrapezoidal: wall.isTrapezoidal(),
      arcExtentDeg: arcExtentRad != null ? (arcExtentRad * 180) / Math.PI : 0,
    };
  });
  await page.waitForTimeout(100);

  const expectedWallFields = {
    xStart: String(round1(wallForInspector.xStart)),
    yStart: String(round1(wallForInspector.yStart)),
    xEnd: String(round1(wallForInspector.xEnd)),
    yEnd: String(round1(wallForInspector.yEnd)),
    distance: String(
      round1(
        Math.hypot(
          wallForInspector.xEnd - wallForInspector.xStart,
          wallForInspector.yEnd - wallForInspector.yStart,
        ),
      ),
    ),
    thickness: String(round1(wallForInspector.thickness)),
  };
  if (wallForInspector.isTrapezoidal) {
    expectedWallFields.heightAtStart = String(round1(wallForInspector.heightCm));
    expectedWallFields.heightAtEnd = String(round1(wallForInspector.heightAtEndCm));
  } else {
    // A null height means the wall inherits the plan's default — shown as an
    // empty field rather than the resolved number (issue #13's acceptance
    // criteria), so the expectation is "" here too.
    expectedWallFields.height =
      wallForInspector.heightCm == null ? "" : String(round1(wallForInspector.heightCm));
  }

  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("wall-inspector .inspector:not(.is-hidden)");
  await page.screenshot({ path: `${OUT_DIR}/spike-14-wall-inspector-open.png` });

  const wallInspectorFields = {};
  for (const key of Object.keys(expectedWallFields)) {
    wallInspectorFields[key] = await page.inputValue(wallInspectorFieldSelector(key));
  }
  result.wallInspectorFields = { actual: wallInspectorFields, expected: expectedWallFields };
  if (JSON.stringify(wallInspectorFields) !== JSON.stringify(expectedWallFields)) {
    console.error("FAILED: wall inspector field values didn't match the selected wall", {
      actual: wallInspectorFields,
      expected: expectedWallFields,
    });
    process.exitCode = 1;
  }

  // Arc extent: read-only, shown only when non-zero.
  const arcExtentFieldHidden = await page.$eval('wall-inspector [data-key="arc-extent"]', (el) => el.hidden);
  const expectedArcExtentHidden = round1(wallForInspector.arcExtentDeg) === 0;
  result.wallInspectorArcExtentHidden = { actual: arcExtentFieldHidden, expected: expectedArcExtentHidden };
  if (arcExtentFieldHidden !== expectedArcExtentHidden) {
    console.error("FAILED: wall inspector arc-extent visibility didn't match", {
      actual: arcExtentFieldHidden,
      expected: expectedArcExtentHidden,
    });
    process.exitCode = 1;
  }

  // Cancel: edit a field, close via Cancel, model must be untouched.
  await page.fill(wallInspectorFieldSelector("thickness"), "999");
  await page.click("wall-inspector .inspector__cancel");
  await page.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");

  const thicknessAfterCancel = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getWalls()[0].getThickness();
  });
  result.wallInspectorCancelLeftModelUntouched =
    round1(thicknessAfterCancel) === round1(wallForInspector.thickness);
  if (!result.wallInspectorCancelLeftModelUntouched) {
    console.error("FAILED: Cancel mutated the wall's thickness", {
      thicknessAfterCancel,
      originalThickness: wallForInspector.thickness,
    });
    process.exitCode = 1;
  }

  // Plan view must be visible and correctly sized again after Cancel closes
  // the inspector.
  const planCanvasBoxAfterWallCancel = await (await page.$(planCanvasSelector)).boundingBox();
  if (
    !planCanvasBoxAfterWallCancel ||
    planCanvasBoxAfterWallCancel.width === 0 ||
    planCanvasBoxAfterWallCancel.height === 0
  ) {
    console.error("FAILED: plan view didn't resize back after Cancel closed the wall inspector", {
      planCanvasBoxAfterWallCancel,
    });
    process.exitCode = 1;
  }

  // Apply: re-open, edit the same field, close via Apply, model must change.
  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("wall-inspector .inspector:not(.is-hidden)");
  await page.fill(wallInspectorFieldSelector("thickness"), "22");
  await page.click("wall-inspector .inspector__apply");
  await page.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");
  await page.screenshot({ path: `${OUT_DIR}/spike-15-after-wall-inspector-apply.png` });

  const thicknessAfterApply = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getWalls()[0].getThickness();
  });
  result.wallInspectorApplyMutatedModel = thicknessAfterApply === 22;
  if (!result.wallInspectorApplyMutatedModel) {
    console.error("FAILED: Apply didn't write the edited thickness back to the model", { thicknessAfterApply });
    process.exitCode = 1;
  }

  // --- Inherited height survives Apply (issue #13) ---
  // No wall in the fixture has a null (inherited) height, so one is forced
  // here — this is the end-to-end seam for a real bug caught during review:
  // WallController resolves a null height to the plan's default the moment
  // it's constructed (see WallController.updateProperties()), so its own
  // modifyWalls() always writes that resolved value back unless the field
  // model explicitly resets it to null first (see wallFieldModel.ts's
  // heightWasInherited handling). Editing an unrelated field (thickness) and
  // pressing Apply must still leave the height inherited.
  const inheritedHeightWall = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const wall = mounted.home.getWalls()[1];
    wall.setHeight(null);
    mounted.home.setSelectedItems([wall]);
    return { thickness: wall.getThickness() };
  });
  await page.waitForTimeout(100);

  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("wall-inspector .inspector:not(.is-hidden)");

  const heightFieldValueWhenInherited = await page.inputValue(wallInspectorFieldSelector("height"));
  result.wallInspectorInheritedHeightShownEmpty = heightFieldValueWhenInherited === "";
  if (!result.wallInspectorInheritedHeightShownEmpty) {
    console.error("FAILED: inherited height wasn't shown as an empty field", {
      heightFieldValueWhenInherited,
    });
    process.exitCode = 1;
  }

  await page.fill(wallInspectorFieldSelector("thickness"), String(round1(inheritedHeightWall.thickness) + 1));
  await page.click("wall-inspector .inspector__apply");
  await page.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");

  const heightAfterUnrelatedApply = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getWalls()[1].getHeight();
  });
  result.wallInspectorInheritedHeightSurvivedApply = heightAfterUnrelatedApply === null;
  if (!result.wallInspectorInheritedHeightSurvivedApply) {
    console.error(
      "FAILED: applying an unrelated field edit baked the plan's default height into an inherited wall",
      { heightAfterUnrelatedApply },
    );
    process.exitCode = 1;
  }

  // --- Room inspector, opened via a strip tap (issue #14) ---
  // Mostly read-only (see ADR-0002: RoomController exposes no geometry at
  // all), so unlike wall/furniture there's only one field worth an Apply
  // round-trip. Expected values are computed from the raw model the same way
  // dimensions.ts's getRoomDimensions does — perimeter summed over the point
  // list, bounding box from the engine's own bounds accessors — so this
  // passes regardless of which room happens to be first in the fixture.
  const roomInspectorFieldSelector = (key) =>
    `room-inspector [data-key="${key}"] .inspector__field-input`;

  const roomForInspector = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    const room = mounted.home.getRooms()[0];
    mounted.home.setSelectedItems([room]);
    const points = room.getPoints();
    let perimeterCm = 0;
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      perimeterCm += Math.hypot(x2 - x1, y2 - y1);
    }
    const [minX, minY] = room.getBoundsMinimumCoordinates();
    const [maxX, maxY] = room.getBoundsMaximumCoordinates();
    return {
      name: room.getName(),
      areaCm2: room.getArea(),
      perimeterCm,
      boundingWidthCm: maxX - minX,
      boundingDepthCm: maxY - minY,
      pointCount: room.getPointCount(),
    };
  });
  await page.waitForTimeout(100);

  const expectedRoomFields = {
    name: roomForInspector.name ?? "",
    area: `${round1(roomForInspector.areaCm2 / 10_000)} m²`,
    perimeter: `${round1(roomForInspector.perimeterCm)} cm`,
    boundingWidth: `${round1(roomForInspector.boundingWidthCm)} cm`,
    boundingDepth: `${round1(roomForInspector.boundingDepthCm)} cm`,
    pointCount: String(roomForInspector.pointCount),
  };

  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("room-inspector .inspector:not(.is-hidden)");
  await page.screenshot({ path: `${OUT_DIR}/spike-16-room-inspector-open.png` });

  const roomInspectorFields = {};
  for (const key of Object.keys(expectedRoomFields)) {
    roomInspectorFields[key] = await page.inputValue(roomInspectorFieldSelector(key));
  }
  result.roomInspectorFields = { actual: roomInspectorFields, expected: expectedRoomFields };
  if (JSON.stringify(roomInspectorFields) !== JSON.stringify(expectedRoomFields)) {
    console.error("FAILED: room inspector field values didn't match the selected room", {
      actual: roomInspectorFields,
      expected: expectedRoomFields,
    });
    process.exitCode = 1;
  }

  // Every derived measurement is read-only; only name is editable.
  const readOnlyKeys = ["area", "perimeter", "boundingWidth", "boundingDepth", "pointCount"];
  const readOnlyDisabled = {};
  for (const key of readOnlyKeys) {
    readOnlyDisabled[key] = await page.$eval(roomInspectorFieldSelector(key), (el) => el.disabled);
  }
  result.roomInspectorReadOnlyFieldsDisabled = readOnlyDisabled;
  if (Object.values(readOnlyDisabled).some((disabled) => !disabled)) {
    console.error("FAILED: a derived room measurement field wasn't read-only", readOnlyDisabled);
    process.exitCode = 1;
  }

  // Cancel: edit the name, close via Cancel, model must be untouched.
  await page.fill(roomInspectorFieldSelector("name"), "Should not stick");
  await page.click("room-inspector .inspector__cancel");
  await page.waitForSelector("room-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");

  const nameAfterCancel = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getRooms()[0].getName();
  });
  result.roomInspectorCancelLeftModelUntouched = nameAfterCancel === roomForInspector.name;
  if (!result.roomInspectorCancelLeftModelUntouched) {
    console.error("FAILED: Cancel mutated the room's name", {
      nameAfterCancel,
      originalName: roomForInspector.name,
    });
    process.exitCode = 1;
  }

  // Plan view must be visible and correctly sized again after Cancel closes
  // the inspector.
  const planCanvasBoxAfterRoomCancel = await (await page.$(planCanvasSelector)).boundingBox();
  if (
    !planCanvasBoxAfterRoomCancel ||
    planCanvasBoxAfterRoomCancel.width === 0 ||
    planCanvasBoxAfterRoomCancel.height === 0
  ) {
    console.error("FAILED: plan view didn't resize back after Cancel closed the room inspector", {
      planCanvasBoxAfterRoomCancel,
    });
    process.exitCode = 1;
  }

  // Apply: re-open, edit the name, close via Apply, model must change.
  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("room-inspector .inspector:not(.is-hidden)");
  await page.fill(roomInspectorFieldSelector("name"), "Renamed Room");
  await page.click("room-inspector .inspector__apply");
  await page.waitForSelector("room-inspector .inspector.is-hidden", { state: "attached" });
  await page.waitForSelector(".viewer:not(.inspector-open)");
  await page.screenshot({ path: `${OUT_DIR}/spike-17-after-room-inspector-apply.png` });

  const nameAfterApply = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen").getMountedViewer();
    return mounted.home.getRooms()[0].getName();
  });
  result.roomInspectorApplyMutatedModel = nameAfterApply === "Renamed Room";
  if (!result.roomInspectorApplyMutatedModel) {
    console.error("FAILED: Apply didn't write the edited name back to the model", { nameAfterApply });
    process.exitCode = 1;
  }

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

  // --- Touch test 5: double-tap a selected furniture item (issues #19, #12) ---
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
  // .displayView() then reaches WebHome3DViewFactory.createHomeFurnitureView,
  // which opens the same full-screen inspector exercised via a strip tap
  // above (#12) — this check is kept as a separate assertion specifically to
  // cover the double-tap gesture path into that same inspector, not just the
  // resource-bundle fix.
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
    console.error("FAILED: double-tapping furniture logged console errors:", otherErrors);
    process.exitCode = 1;
  }
}

/** Closes the furniture inspector if it happens to already be open. */
async function closeInspectorIfOpen(page) {
  const isOpen = await page.evaluate(() => {
    const inspector = document.querySelector("furniture-inspector .inspector");
    return inspector != null && !inspector.classList.contains("is-hidden");
  });
  if (!isOpen) return;
  await page.click("furniture-inspector .inspector__cancel");
  // The closed inspector has display:none, so it never satisfies
  // waitForSelector's default "visible" state — wait for the class instead.
  await page.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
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

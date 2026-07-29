// Wall inspector, opened via a strip tap (issue #13). Expected field values
// are computed from the raw model using the same rules as wallFieldModel.ts
// — rectangular vs. sloping height, distance derived from the end points —
// so these pass regardless of which wall happens to be first in the fixture.
import type { Page } from "@playwright/test";
import { boundingBoxOf } from "./helpers.ts";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

const round1 = (value: number) => Math.round(value * 10) / 10;

const fieldInput = (key: string) => `wall-inspector [data-key="${key}"] .inspector__field-input`;

async function selectWallAndComputeExpectedFields(page: Page, wallIndex: number) {
  const wall = await page.evaluate((index) => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const w = mounted.home.getWalls()[index]!;
    mounted.home.setSelectedItems([w]);
    const arcExtentRad = w.getArcExtent();
    return {
      xStart: w.getXStart(),
      yStart: w.getYStart(),
      xEnd: w.getXEnd(),
      yEnd: w.getYEnd(),
      thickness: w.getThickness(),
      heightCm: w.getHeight(),
      heightAtEndCm: w.getHeightAtEnd(),
      isTrapezoidal: w.isTrapezoidal(),
      arcExtentDeg: arcExtentRad != null ? (arcExtentRad * 180) / Math.PI : 0,
    };
  }, wallIndex);
  await page.waitForTimeout(100);

  const expectedFields: Record<string, string> = {
    xStart: String(round1(wall.xStart)),
    yStart: String(round1(wall.yStart)),
    xEnd: String(round1(wall.xEnd)),
    yEnd: String(round1(wall.yEnd)),
    distance: String(round1(Math.hypot(wall.xEnd - wall.xStart, wall.yEnd - wall.yStart))),
    thickness: String(round1(wall.thickness)),
  };
  if (wall.isTrapezoidal) {
    // Wall.isTrapezoidal() requires both start and end heights to be
    // non-null (see the vendored engine's own definition) — guaranteed
    // non-null in this branch.
    expectedFields["heightAtStart"] = String(round1(wall.heightCm!));
    expectedFields["heightAtEnd"] = String(round1(wall.heightAtEndCm!));
  } else {
    // A null height means the wall inherits the plan's default — shown as an
    // empty field rather than the resolved number (issue #13's acceptance
    // criteria).
    expectedFields["height"] = wall.heightCm == null ? "" : String(round1(wall.heightCm));
  }

  return { wall, expectedFields };
}

test("prefills fields from the selected wall, and hides arc-extent when it's zero", async ({ loadedPage }) => {
  const { wall, expectedFields } = await selectWallAndComputeExpectedFields(loadedPage, 0);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("wall-inspector .inspector:not(.is-hidden)");
  await test.info().attach("wall-inspector-open", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const actualFields: Record<string, string> = {};
  for (const key of Object.keys(expectedFields)) {
    actualFields[key] = await loadedPage.inputValue(fieldInput(key));
  }
  expect(actualFields).toEqual(expectedFields);

  const arcExtentFieldHidden = await loadedPage.$eval('wall-inspector [data-key="arc-extent"]', (el) => (el as HTMLElement).hidden);
  expect(arcExtentFieldHidden).toBe(round1(wall.arcExtentDeg) === 0);
});

test("Cancel leaves the model untouched and restores the plan view", async ({ loadedPage }) => {
  const { wall } = await selectWallAndComputeExpectedFields(loadedPage, 0);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("wall-inspector .inspector:not(.is-hidden)");

  await loadedPage.fill(fieldInput("thickness"), "999");
  await loadedPage.click("wall-inspector .inspector__cancel");
  await loadedPage.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");

  const thicknessAfterCancel = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getWalls()[0]!.getThickness();
  });
  expect(round1(thicknessAfterCancel)).toBe(round1(wall.thickness));

  const planCanvasBox = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  expect(planCanvasBox.width).toBeGreaterThan(0);
  expect(planCanvasBox.height).toBeGreaterThan(0);
});

test("Apply writes the edited field back to the model", async ({ loadedPage }) => {
  await selectWallAndComputeExpectedFields(loadedPage, 0);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("wall-inspector .inspector:not(.is-hidden)");
  await loadedPage.fill(fieldInput("thickness"), "22");
  await loadedPage.click("wall-inspector .inspector__apply");
  await loadedPage.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");
  await test.info().attach("after-apply", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const thicknessAfterApply = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getWalls()[0]!.getThickness();
  });
  expect(thicknessAfterApply).toBe(22);
});

test("an inherited (null) height survives Apply-ing an unrelated field", async ({ loadedPage }) => {
  // No wall in the fixture has a null (inherited) height, so one is forced
  // here — this is the end-to-end seam for a real bug caught during review:
  // WallController resolves a null height to the plan's default the moment
  // it's constructed (see WallController.updateProperties()), so its own
  // modifyWalls() always writes that resolved value back unless the field
  // model explicitly resets it to null first (see wallFieldModel.ts's
  // heightWasInherited handling).
  const wallThickness = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const wall = mounted.home.getWalls()[1]!;
    wall.setHeight(null);
    mounted.home.setSelectedItems([wall]);
    return wall.getThickness();
  });
  await loadedPage.waitForTimeout(100);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("wall-inspector .inspector:not(.is-hidden)");

  const heightFieldValue = await loadedPage.inputValue(fieldInput("height"));
  expect(heightFieldValue).toBe("");

  await loadedPage.fill(fieldInput("thickness"), String(round1(wallThickness) + 1));
  await loadedPage.click("wall-inspector .inspector__apply");
  await loadedPage.waitForSelector("wall-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");

  const heightAfterUnrelatedApply = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getWalls()[1]!.getHeight();
  });
  expect(heightAfterUnrelatedApply).toBeNull();
});

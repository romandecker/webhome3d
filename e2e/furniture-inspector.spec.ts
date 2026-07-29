// Furniture inspector, opened via a strip tap (issue #12). Expected field
// values are computed from the raw model using the same conversion rules as
// the inspector's own field model (e.g. angle stored in radians, shown in
// degrees — see FurnitureTablePanel.js's angle column), so these pass
// regardless of which piece happens to be first in the fixture.
import type { Page } from "@playwright/test";
import { boundingBoxOf } from "./helpers.ts";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

const round1 = (value: number) => Math.round(value * 10) / 10;

const fieldInput = (key: string) => `furniture-inspector [data-key="${key}"] .inspector__field-input`;

async function selectFirstFurnitureAndOpenInspector(page: Page) {
  const dims = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const piece = mounted.home.getFurniture()[0]!;
    mounted.home.setSelectedItems([piece]);
    return {
      name: piece.getName(),
      xCm: piece.getX(),
      yCm: piece.getY(),
      elevationCm: piece.getElevation(),
      angleDeg: (((piece.getAngle() * 180) / Math.PI) + 360) % 360,
      widthCm: piece.getWidth(),
      depthCm: piece.getDepth(),
      heightCm: piece.getHeight(),
    };
  });
  await page.waitForTimeout(100);
  await page.click("selection-strip .selection-strip");
  await page.waitForSelector("furniture-inspector .inspector:not(.is-hidden)");
  return dims;
}

test("prefills fields from the selected piece", async ({ loadedPage }) => {
  const furnitureDims = await selectFirstFurnitureAndOpenInspector(loadedPage);
  await test.info().attach("inspector-open", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const fields = {
    name: await loadedPage.inputValue(fieldInput("name")),
    x: await loadedPage.inputValue(fieldInput("x")),
    y: await loadedPage.inputValue(fieldInput("y")),
    elevation: await loadedPage.inputValue(fieldInput("elevation")),
    angle: await loadedPage.inputValue(fieldInput("angle")),
    width: await loadedPage.inputValue(fieldInput("width")),
    depth: await loadedPage.inputValue(fieldInput("depth")),
    height: await loadedPage.inputValue(fieldInput("height")),
  };
  expect(fields).toEqual({
    name: furnitureDims.name ?? "",
    x: String(round1(furnitureDims.xCm)),
    y: String(round1(furnitureDims.yCm)),
    elevation: String(round1(furnitureDims.elevationCm)),
    angle: String(round1(furnitureDims.angleDeg)),
    width: String(round1(furnitureDims.widthCm)),
    depth: String(round1(furnitureDims.depthCm)),
    height: String(round1(furnitureDims.heightCm)),
  });
});

test("Cancel leaves the model untouched and restores the plan view", async ({ loadedPage }) => {
  const furnitureDims = await selectFirstFurnitureAndOpenInspector(loadedPage);

  await loadedPage.fill(fieldInput("width"), "999");
  await loadedPage.click("furniture-inspector .inspector__cancel");
  await loadedPage.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");

  const widthAfterCancel = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getFurniture()[0]!.getWidth();
  });
  expect(round1(widthAfterCancel)).toBe(round1(furnitureDims.widthCm));

  const planCanvasBox = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  expect(planCanvasBox.width).toBeGreaterThan(0);
  expect(planCanvasBox.height).toBeGreaterThan(0);
});

test("Apply writes the edited field back to the model", async ({ loadedPage }) => {
  await selectFirstFurnitureAndOpenInspector(loadedPage);

  await loadedPage.fill(fieldInput("width"), "42");
  await loadedPage.click("furniture-inspector .inspector__apply");
  await loadedPage.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");
  await test.info().attach("after-apply", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const widthAfterApply = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getFurniture()[0]!.getWidth();
  });
  expect(widthAfterApply).toBe(42);
});

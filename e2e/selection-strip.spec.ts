// Selection strip: name + headline measurement for a known wall, room and
// piece of furniture (issue #11). Selection is driven programmatically via
// the model's own selection setter, per the parent spec's testing
// decisions — tap-driven selection is exercised separately by the touch
// drag/tap specs.
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";

const round1 = (value: number) => Math.round(value * 10) / 10;

const LABEL_SELECTOR = "selection-strip .selection-strip__label";
const MEASUREMENT_SELECTOR = "selection-strip .selection-strip__measurement";
const CHEVRON_SELECTOR = "selection-strip .selection-strip__chevron";

async function readSelectionStrip(page: Page) {
  return {
    label: await page.textContent(LABEL_SELECTOR),
    measurement: await page.textContent(MEASUREMENT_SELECTOR),
    chevronHidden: await page.$eval(CHEVRON_SELECTOR, (el) => el.classList.contains("is-hidden")),
  };
}

test("empty selection hides the strip entirely", async ({ loadedPage }) => {
  await loadedPage.evaluate(() => {
    document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home.setSelectedItems([]);
  });
  await loadedPage.waitForTimeout(100);
  expect(await readSelectionStrip(loadedPage)).toEqual({ label: "", measurement: "", chevronHidden: true });
});

test("a selected wall shows length x thickness and is tappable", async ({ loadedPage }) => {
  const wallDims = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const wall = mounted.home.getWalls()[0]!;
    mounted.home.setSelectedItems([wall]);
    return { lengthCm: wall.getLength(), thicknessCm: wall.getThickness() };
  });
  await loadedPage.waitForTimeout(100);
  await test.info().attach("selection-strip-wall", { body: await loadedPage.screenshot(), contentType: "image/png" });

  expect(await readSelectionStrip(loadedPage)).toEqual({
    label: "Wall",
    measurement: `${round1(wallDims.lengthCm)} cm × ${round1(wallDims.thicknessCm)} cm`,
    chevronHidden: false,
  });
});

test("a selected room shows name-or-type + area and is tappable", async ({ loadedPage }) => {
  const roomDims = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const room = mounted.home.getRooms()[0]!;
    mounted.home.setSelectedItems([room]);
    return { name: room.getName(), areaCm2: room.getArea() };
  });
  await loadedPage.waitForTimeout(100);
  await test.info().attach("selection-strip-room", { body: await loadedPage.screenshot(), contentType: "image/png" });

  expect(await readSelectionStrip(loadedPage)).toEqual({
    label: roomDims.name ?? "Room",
    measurement: `${round1(roomDims.areaCm2 / 10_000)} m²`,
    chevronHidden: false,
  });
});

test("a selected piece of furniture shows name-or-type + dimensions and is tappable", async ({ loadedPage }) => {
  const furnitureDims = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const piece = mounted.home.getFurniture()[0]!;
    mounted.home.setSelectedItems([piece]);
    return { name: piece.getName(), widthCm: piece.getWidth(), depthCm: piece.getDepth(), heightCm: piece.getHeight() };
  });
  await loadedPage.waitForTimeout(100);
  await test.info().attach("selection-strip-furniture", {
    body: await loadedPage.screenshot(),
    contentType: "image/png",
  });

  expect(await readSelectionStrip(loadedPage)).toEqual({
    label: furnitureDims.name || "Furniture",
    measurement:
      `${round1(furnitureDims.widthCm)} cm × ${round1(furnitureDims.depthCm)} cm` +
      ` × ${round1(furnitureDims.heightCm)} cm`,
    chevronHidden: false,
  });
});

test("multiple selected items show a non-tappable count with no measurement", async ({ loadedPage }) => {
  await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    mounted.home.setSelectedItems(mounted.home.getWalls().slice(0, 2));
  });
  await loadedPage.waitForTimeout(100);
  expect(await readSelectionStrip(loadedPage)).toEqual({
    label: "2 items selected",
    measurement: "",
    chevronHidden: true,
  });
});

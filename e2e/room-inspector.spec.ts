// Room inspector, opened via a strip tap (issue #14). Mostly read-only (see
// ADR-0002: RoomController exposes no geometry at all), so unlike wall/
// furniture there's only one field worth an Apply round-trip. Expected
// values are computed from the raw model the same way dimensions.ts's
// getRoomDimensions does, so these pass regardless of which room happens to
// be first in the fixture.
import type { Page } from "@playwright/test";
import { boundingBoxOf } from "./helpers.ts";
import { expect, PLAN_CANVAS_SELECTOR, test } from "./fixtures.ts";

const round1 = (value: number) => Math.round(value * 10) / 10;

const fieldInput = (key: string) => `room-inspector [data-key="${key}"] .inspector__field-input`;

async function selectFirstRoomAndComputeExpectedFields(page: Page) {
  const room = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const r = mounted.home.getRooms()[0]!;
    mounted.home.setSelectedItems([r]);
    const points = r.getPoints();
    let perimeterCm = 0;
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i]!;
      const [x2, y2] = points[(i + 1) % points.length]!;
      perimeterCm += Math.hypot(x2 - x1, y2 - y1);
    }
    const [minX, minY] = r.getBoundsMinimumCoordinates();
    const [maxX, maxY] = r.getBoundsMaximumCoordinates();
    return {
      name: r.getName(),
      areaCm2: r.getArea(),
      perimeterCm,
      boundingWidthCm: maxX - minX,
      boundingDepthCm: maxY - minY,
      pointCount: r.getPointCount(),
    };
  });
  await page.waitForTimeout(100);

  const expectedFields = {
    name: room.name ?? "",
    area: `${round1(room.areaCm2 / 10_000)} m²`,
    perimeter: `${round1(room.perimeterCm)} cm`,
    boundingWidth: `${round1(room.boundingWidthCm)} cm`,
    boundingDepth: `${round1(room.boundingDepthCm)} cm`,
    pointCount: String(room.pointCount),
  };

  return { room, expectedFields };
}

test("prefills fields from the selected room, with derived measurements read-only", async ({ loadedPage }) => {
  const { expectedFields } = await selectFirstRoomAndComputeExpectedFields(loadedPage);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("room-inspector .inspector:not(.is-hidden)");
  await test.info().attach("room-inspector-open", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const actualFields: Record<string, string> = {};
  for (const key of Object.keys(expectedFields)) {
    actualFields[key] = await loadedPage.inputValue(fieldInput(key));
  }
  expect(actualFields).toEqual(expectedFields);

  const readOnlyKeys = ["area", "perimeter", "boundingWidth", "boundingDepth", "pointCount"];
  for (const key of readOnlyKeys) {
    const disabled = await loadedPage.$eval(fieldInput(key), (el) => (el as HTMLInputElement).disabled);
    expect(disabled, `${key} should be read-only`).toBe(true);
  }
});

test("Cancel leaves the model untouched and restores the plan view", async ({ loadedPage }) => {
  const { room } = await selectFirstRoomAndComputeExpectedFields(loadedPage);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("room-inspector .inspector:not(.is-hidden)");

  await loadedPage.fill(fieldInput("name"), "Should not stick");
  await loadedPage.click("room-inspector .inspector__cancel");
  await loadedPage.waitForSelector("room-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");

  const nameAfterCancel = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getRooms()[0]!.getName();
  });
  expect(nameAfterCancel).toBe(room.name);

  const planCanvasBox = await boundingBoxOf(loadedPage, PLAN_CANVAS_SELECTOR);
  expect(planCanvasBox.width).toBeGreaterThan(0);
  expect(planCanvasBox.height).toBeGreaterThan(0);
});

test("Apply writes the edited name back to the model", async ({ loadedPage }) => {
  await selectFirstRoomAndComputeExpectedFields(loadedPage);

  await loadedPage.click("selection-strip .selection-strip");
  await loadedPage.waitForSelector("room-inspector .inspector:not(.is-hidden)");
  await loadedPage.fill(fieldInput("name"), "Renamed Room");
  await loadedPage.click("room-inspector .inspector__apply");
  await loadedPage.waitForSelector("room-inspector .inspector.is-hidden", { state: "attached" });
  await loadedPage.waitForSelector(".viewer:not(.inspector-open)");
  await test.info().attach("after-apply", { body: await loadedPage.screenshot(), contentType: "image/png" });

  const nameAfterApply = await loadedPage.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    return mounted.home.getRooms()[0]!.getName();
  });
  expect(nameAfterApply).toBe("Renamed Room");
});

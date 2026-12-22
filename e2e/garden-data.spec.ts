// Garden data (issue #35): a plan keeps it after load and Save in webhome3d.
// All Google traffic is stubbed.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { expect, PLAN_CANVAS_SELECTOR, STATUS_SELECTOR, test } from "./fixtures.ts";
import { dispatchTouchDrag } from "./helpers.ts";

const SAMPLE = readFileSync(fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url)));

/** Characters that need care in an XML attribute. */
const GARDEN_DATA = JSON.stringify({
  version: 1,
  viewpoints: [{ name: `Hütte <"A" & 'B'> <"C" & &quot;>\n2`, x: 1, y: 2, lookAt: [3, 4] }],
});

function withGardenData(plan: Buffer): Buffer {
  const zip = new JSZip(plan);
  const attribute = GARDEN_DATA.replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&apos;")
    .replace(/"/g, "&quot;");
  const xml = zip
    .file("Home.xml")!
    .asText()
    .replace(/<home [^>]*>/, `$&\n  <property name='webhome3d.gardenData' value='${attribute}'/>`);
  zip.file("Home.xml", xml);
  zip.remove("Home");
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

test("a plan keeps its garden data after load and Save", async ({ page }) => {
  const plan = withGardenData(SAMPLE);
  let upload: Buffer | null = null;
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.route("https://www.googleapis.com/**", (route) => {
    const request = route.request();
    if (request.url().includes("/upload/")) {
      upload = request.postDataBuffer();
      return route.fulfill({ json: { modifiedTime: "2026-02-01T00:00:00.000Z" } });
    }
    if (request.url().includes("alt=media")) return route.fulfill({ body: plan });
    return route.fulfill({
      json: { id: "p1", name: "House.sh3d", modifiedTime: "2026-01-01T00:00:00.000Z" },
    });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "webhome3d.driveToken.v1",
      JSON.stringify({ value: "fake", expiresAt: Date.now() + 3_600_000 }),
    );
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "p1", name: "House.sh3d", lastOpened: 1 }]),
    );
  });

  await page.goto("/");
  await page.click("file-picker-screen .picker__recent .picker__item");
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });

  // Any edit enables Save. Drag a piece of furniture.
  const point = await page.evaluate(() => {
    const mounted = document.querySelector("plan-viewer-screen")!.getMountedViewer()!;
    const furniture = mounted.home.getFurniture()[0]!;
    mounted.home.setSelectedItems([furniture]);
    return {
      x: mounted.planView.convertXModelToScreen(furniture.getX()),
      y: mounted.planView.convertYModelToScreen(furniture.getY()),
    };
  });
  await page.waitForTimeout(100);
  await dispatchTouchDrag(page, PLAN_CANVAS_SELECTOR, point.x, point.y, point.x + 60, point.y + 40);
  await page.click("plan-viewer-screen .viewer__save");
  await expect.poll(() => upload?.length ?? 0).toBeGreaterThan(0);

  const xml = new JSZip(upload!).file("Home.xml")!.asText();
  const value = await page.evaluate(
    (text) =>
      new DOMParser()
        .parseFromString(text, "text/xml")
        .querySelector('property[name="webhome3d.gardenData"]')
        ?.getAttribute("value"),
    xml,
  );
  expect(value).toBe(GARDEN_DATA);
});

// Issue #41: furniture with a .dae model showed as a red box. The plan here has
// only one piece, with a small invented model, so the extent of the Garden view
// scene is the extent of that piece.
import JSZip from "jszip";
import { test, expect } from "@playwright/test";
import { CRATE_DAE, WOOD_PNG_BASE64 } from "../src/engine/testModels/crateDae.ts";

// Headless Chromium draws WebGL in software, which is slow.
test.describe.configure({ timeout: 120_000 });

const HOME_XML = `<?xml version='1.0'?>
<home version='7200' name='crate.sh3d' wallHeight='250'>
  <pieceOfFurniture name='Crate' model='1/model.dae' x='300' y='400' width='200' depth='100' height='50'/>
</home>`;

function cratePlan(): Buffer {
  const zip = new JSZip();
  zip.file("Home.xml", HOME_XML);
  zip.file("1/model.dae", CRATE_DAE);
  zip.file("1/model/wood.png", WOOD_PNG_BASE64, { base64: true });
  return Buffer.from(zip.generate({ type: "uint8array" }));
}

test("a .dae model shows with its size and texture", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/");
  await page.setInputFiles("file-picker-screen input[type=file]", {
    name: "crate.sh3d",
    mimeType: "application/zip",
    buffer: cratePlan(),
  });
  await expect(page.locator("plan-viewer-screen .viewer__status")).toContainText("Loaded");
  await page.click("plan-viewer-screen .viewer__garden");
  const handle = await page.waitForFunction(
    () => {
      const stats = document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats();
      return stats && stats.triangles > 0 ? stats : null;
    },
    undefined,
    { timeout: 90_000 },
  );
  const stats = (await handle.jsonValue())!;

  // The red box has the same extent as the piece, so check the model cache
  // too. The engine does not keep a model that it could not load.
  const model = await page.evaluate(() => {
    const home = document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home;
    const url = home.getFurniture()[0]!.getModel().getURL();
    const manager = (window as unknown as { ModelManager: { getInstance(): { loadedModelNodes: object } } })
      .ModelManager.getInstance();
    return url in manager.loadedModelNodes;
  });
  expect(model).toBe(true);
  // Plan x, height and plan y are the scene's x, y and z axes.
  [200, 0, 350].forEach((value, i) => expect(stats.min[i]).toBeCloseTo(value, 0));
  [400, 50, 450].forEach((value, i) => expect(stats.max[i]).toBeCloseTo(value, 0));
  // The crate has 12 triangles. Its textured top is a separate draw call.
  expect(stats.drawCalls).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

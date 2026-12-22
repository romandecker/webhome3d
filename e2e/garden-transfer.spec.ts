// Garden view (issue #38): export and import of garden data.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import JSZip from "jszip";
import { expect as baseExpect, STATUS_SELECTOR, test } from "./fixtures.ts";
import { enterGarden, gardenReady, openPlan, SAMPLE, withGardenData } from "./gardenPlan.ts";

const VIEW = "plan-viewer-screen .viewer__garden-view";
const DIALOG = "garden-data-dialog dialog";
const NOTE = "plan-viewer-screen .viewer__scratch-indicator";

// A new Garden view takes seconds in software WebGL when other tests run.
const expect = baseExpect.configure({ timeout: 60_000 });

// A small still picture keeps each frame short.
test.describe.configure({ timeout: 300_000 });
test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1, contextOptions: { reducedMotion: "reduce" } });

const DATA = {
  version: 1,
  stages: [
    { id: "moveIn", label: "Move-in" },
    { id: "target", label: "Target" },
  ],
  defaultStage: "target",
  viewpoints: [{ name: "Front", x: 500, y: 1300, lookAt: [500, 0] }],
};

const view = (page: Page) =>
  page.evaluate(() => {
    const garden = document.querySelector("plan-viewer-screen")!.getGardenView()!;
    return {
      stages: garden.getStages().map((stage) => stage.label),
      stage: garden.getStage(),
      month: garden.getMonth(),
      pose: garden.getPose(),
    };
  });

const storedData = (page: Page) =>
  page.evaluate(() =>
    document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home.getProperty("webhome3d.gardenData"),
  );

async function menu(page: Page, action: "Export garden data" | "Import garden data"): Promise<void> {
  await page.click(`${VIEW} .gv-more`);
  await page.getByRole("button", { name: action }).click();
}

async function importFile(page: Page, content: string): Promise<void> {
  const chooser = page.waitForEvent("filechooser");
  await menu(page, "Import garden data");
  await (await chooser).setFiles({ name: "new.json", mimeType: "application/json", buffer: Buffer.from(content) });
  await expect(page.locator(DIALOG)).toBeVisible();
}

const press = (page: Page, name: string) => page.locator(DIALOG).getByRole("button", { name }).click();

async function exportFile(page: Page): Promise<{ name: string; text: string }> {
  const download = page.waitForEvent("download");
  await menu(page, "Export garden data");
  const file = await download;
  const text = readFileSync(await file.path(), "utf8");
  await press(page, "Close");
  return { name: file.suggestedFilename(), text };
}

test("Garden view with garden data changes stage and month, and closes", async ({ page }) => {
  await openPlan(page, withGardenData(DATA));
  await enterGarden(page);

  await page.locator(`${VIEW} .gv-stages label`, { hasText: "Move-in" }).click();
  await page.locator(`${VIEW} input.gv-month`).fill("10");
  await expect.poll(() => view(page)).toMatchObject({ stage: "moveIn", month: 10 });
  await expect(page.locator(`${VIEW} .gv-busy`)).toBeHidden();

  await page.click("plan-viewer-screen .viewer__toggle");
  await expect(page.locator(`${VIEW} canvas`)).toHaveCount(0);
  await expect(page.locator("#home-plan")).toBeVisible();
});

test("an export and an import of the same file change nothing", async ({ page }) => {
  await openPlan(page, withGardenData(DATA), "My House.sh3d");
  await enterGarden(page);

  const file = await exportFile(page);
  expect(file.name).toBe("My House-garden.json");
  expect(JSON.parse(file.text)).toEqual(DATA);

  await importFile(page, file.text);
  await expect(page.locator(DIALOG)).toContainText("Nothing to import");
  await expect(page.locator(`${DIALOG} li`)).toHaveCount(0);
  await press(page, "Close");
  await expect(page.locator(NOTE)).toBeHidden();
});

test("a rejected file lists all problems and changes nothing", async ({ page }) => {
  await openPlan(page, withGardenData(DATA));
  await enterGarden(page);
  const before = await storedData(page);

  await importFile(page, '{ "version": 1, "stages": 1, "lights": [{ "type": "<img src=x>" }] }');
  await expect(page.locator(DIALOG)).toContainText("Not imported");
  await expect(page.locator(`${DIALOG} li`)).toHaveText([
    "stages: expected a list",
    "lights[0].x: missing",
    "lights[0].y: missing",
  ]);
  await press(page, "Close");

  await importFile(page, "not json");
  await expect(page.locator(`${DIALOG} li`)).toContainText("Invalid JSON");
  await press(page, "Close");

  expect(await storedData(page)).toBe(before);
  await expect(page.locator(NOTE)).toBeHidden();
});

test("an import shows at once, marks the plan as modified, and undo restores the old data", async ({ page }) => {
  await openPlan(page, withGardenData(DATA));
  await enterGarden(page);
  await page.locator(`${VIEW} input.gv-month`).fill("10");
  await expect.poll(async () => (await view(page)).month).toBe(10);
  await page.evaluate(() => {
    const garden = document.querySelector("plan-viewer-screen")!.getGardenView()!;
    garden.setPose({ x: 700, z: 1200, yaw: 1, pitch: 0 });
  });
  const before = await storedData(page);
  const changed = {
    ...DATA,
    stages: [...DATA.stages, { id: "later", label: "Later <b>" }],
    objects: { gone: {} },
  };

  // Cancel keeps the plan.
  await importFile(page, JSON.stringify(changed));
  await expect(page.locator(`${DIALOG} li`)).toHaveText(["objects.gone: the object is not in the plan"]);
  await press(page, "Cancel");
  expect(await storedData(page)).toBe(before);
  await expect(page.locator(NOTE)).toBeHidden();

  await importFile(page, JSON.stringify(changed));
  await press(page, "Import");
  await expect(page.locator(DIALOG)).toContainText("The import is lost when you close the plan");
  // Keys do not change the plan behind a dialog.
  await page.keyboard.press(process.platform === "darwin" ? "Meta+Z" : "Control+Z");
  await expect(page.locator(NOTE)).toBeVisible();
  await press(page, "OK");
  await gardenReady(page);
  expect(await view(page)).toMatchObject({
    stages: ["Move-in", "Target", "Later <b>"],
    stage: "target",
    month: 10,
    pose: { x: 700, z: 1200, yaw: 1 },
  });
  await expect(page.locator(NOTE)).toBeVisible();

  await page.locator(`${VIEW}`).getByRole("button", { name: "Undo" }).click();
  await gardenReady(page);
  expect(await storedData(page)).toBe(before);
  expect((await view(page)).stages).toEqual(["Move-in", "Target"]);
  await expect(page.locator(NOTE)).toBeHidden();

  await page.keyboard.press(process.platform === "darwin" ? "Meta+Shift+Z" : "Control+Shift+Z");
  await gardenReady(page);
  expect((await view(page)).stages).toHaveLength(3);
  await expect(page.locator(NOTE)).toBeVisible();
});

test("a plan without garden data opens in Garden view and exports a start file", async ({ page }) => {
  await openPlan(page, SAMPLE, "Sample.sh3d");
  await enterGarden(page);
  await expect(page.locator(`${VIEW} .gv-stages`)).toBeHidden();
  await expect(page.locator("plan-viewer-screen .viewer__garden-message")).toBeEmpty();

  const file = await exportFile(page);
  const start = JSON.parse(file.text);
  expect(start).toMatchObject({ version: 1, objects: {} });
  expect(start.planObjects.walls).toHaveLength(44);
  expect(start.planObjects.rooms).toHaveLength(15);

  await importFile(page, file.text);
  await expect(page.locator(DIALOG)).toContainText("Garden data imported");
  await expect(page.locator(`${DIALOG} li`)).toHaveCount(0);
});

test("Save writes the imported garden data to Drive", async ({ page }) => {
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
    if (request.url().includes("alt=media")) return route.fulfill({ body: SAMPLE });
    return route.fulfill({ json: { id: "p1", name: "House.sh3d", modifiedTime: "2026-01-01T00:00:00.000Z" } });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "webhome3d.driveToken.v1",
      JSON.stringify({ value: "fake", expiresAt: Date.now() + 3_600_000 }),
    );
    localStorage.setItem("webhome3d.recentFiles.v1", JSON.stringify([{ id: "p1", name: "House.sh3d", lastOpened: 1 }]));
  });
  await page.goto("/");
  await page.click("file-picker-screen .picker__recent .picker__item");
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
  await enterGarden(page);

  // Texts that need care in the XML of a plan.
  const data = { version: 1, viewpoints: [{ name: `Hütte 🌳 <"A" & 'B'> &quot;\n2`, x: 1, y: 2, lookAt: [3, 4] }] };
  await importFile(page, JSON.stringify(data));
  await expect(page.locator(DIALOG)).toContainText("Save the plan");
  await press(page, "OK");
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
  expect(JSON.parse(value!)).toEqual(data);
});

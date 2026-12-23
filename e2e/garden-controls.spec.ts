// Garden view (issue #37): the controls on screen, with touch and with mouse.
// The plan is the sample plan with invented garden data.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import JSZip from "jszip";
import { expect as baseExpect, STATUS_SELECTOR, test } from "./fixtures.ts";

const SAMPLE = readFileSync(fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url)));
const VIEW = "plan-viewer-screen .viewer__garden-view";
const CANVAS = `${VIEW} canvas`;

// A rebuild of the garden takes seconds in software WebGL when other tests run.
const expect = baseExpect.configure({ timeout: 30_000 });

// Software WebGL is slow. A small picture keeps each frame short.
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });

const GARDEN_DATA = {
  version: 1,
  stages: [
    { id: "moveIn", label: "Move-in" },
    { id: "target", label: "Target" },
  ],
  defaultStage: "target",
  viewpoints: [
    { name: "Front", x: 500, y: 1300, lookAt: [500, 0] },
    { name: "Side", x: 1400, y: 100, lookAt: [500, 100] },
    { name: "Above", x: 500, y: 1300, lookAt: [500, 0], height: 1500 },
  ],
};

/** The sample plan with garden data. Its first piece of furniture becomes a mower station. */
function samplePlanWithGarden(): Buffer {
  const zip = new JSZip(SAMPLE);
  const xml = zip.file("Home.xml")!.asText();
  const data = JSON.stringify({ ...GARDEN_DATA, objects: { "e2e-mower": { type: "mowerStation" } } });
  const attribute = data.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  zip.file(
    "Home.xml",
    xml
      .replace("<pieceOfFurniture ", `<pieceOfFurniture id="e2e-mower" `)
      .replace(/<home [^>]*>/, `$&\n  <property name="webhome3d.gardenData" value="${attribute}"/>`),
  );
  zip.remove("Home");
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

async function openGarden(page: Page, plan: Buffer = samplePlanWithGarden()): Promise<void> {
  await page.goto("/");
  await page.setInputFiles("file-picker-screen input[type=file]", {
    name: "house.sh3d",
    mimeType: "application/octet-stream",
    buffer: plan,
  });
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
  await enterGarden(page);
}

async function enterGarden(page: Page): Promise<void> {
  await page.click("plan-viewer-screen .viewer__garden");
  await page.waitForFunction(
    () => (document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats()?.triangles ?? 0) > 0,
    undefined,
    { timeout: 120_000 },
  );
}

const read = (page: Page) =>
  page.evaluate(() => {
    const view = document.querySelector("plan-viewer-screen")!.getGardenView()!;
    return {
      pose: view.getPose(),
      stage: view.getStage(),
      month: view.getMonth(),
      hour: view.getHour(),
      eye: view.getEyeHeight(),
      mower: view.getMower(),
      problem: view.getProblem(),
    };
  });

/** Sends real touches, so that the browser makes its pointer events. `fingers` are all that touch. */
async function touches(page: Page) {
  const session = await page.context().newCDPSession(page);
  return (type: "touchStart" | "touchMove" | "touchEnd", fingers: { id: number; x: number; y: number }[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: fingers });
}

test("the screen offers stages, viewpoints and the sliders", async ({ page }) => {
  await openGarden(page);
  expect((await read(page)).problem).toBeNull();

  await page.getByRole("button", { name: "Got it" }).click();
  await expect(page.getByRole("button", { name: "Got it" })).toBeHidden();

  await page.getByRole("radio", { name: "Move-in" }).check();
  await expect.poll(async () => (await read(page)).stage).toBe("moveIn");

  await page.getByRole("slider", { name: "Month" }).fill("6");
  await expect.poll(async () => (await read(page)).month).toBe(6);
  await expect(page.locator(VIEW)).toContainText("June");

  await page.getByRole("slider", { name: "Time" }).fill("22");
  await expect.poll(async () => (await read(page)).hour).toBe(22);
  await expect(page.locator(VIEW)).toContainText("22:00");

  await page.getByRole("button", { name: "Side" }).click();
  await expect.poll(async () => (await read(page)).pose.x).toBeCloseTo(1400, -1);

  // A new visit does not show the hint again.
  await page.click("plan-viewer-screen .viewer__toggle");
  await enterGarden(page);
  await expect(page.getByRole("button", { name: "Got it" })).toBeHidden();
});

test("one thumb walks while the other one looks around", async ({ page }) => {
  await openGarden(page);
  await page.getByRole("button", { name: "Got it" }).click();
  const box = (await page.locator(CANVAS).boundingBox())!;
  const left = { id: 1, x: box.x + 60, y: box.y + 250 };
  const right = { id: 2, x: box.x + box.width - 60, y: box.y + 250 };
  const start = (await read(page)).pose;

  const touch = await touches(page);
  const walking = { ...left, y: left.y - 50 };
  const looking = { ...right, x: right.x - 40 };

  await touch("touchStart", [left]);
  await touch("touchStart", [left, right]);
  await touch("touchMove", [walking, right]);
  await touch("touchMove", [walking, looking]);

  await expect.poll(async () => (await read(page)).pose.z).toBeLessThan(start.z - 30);
  expect((await read(page)).pose.yaw).not.toBeCloseTo(start.yaw, 2);
  await touch("touchEnd", []);
});

test("two fingers change the height of the view from above", async ({ page }) => {
  await openGarden(page);
  await page.getByRole("button", { name: "Got it" }).click();
  await page.getByRole("button", { name: "Above" }).click();
  const box = (await page.locator(CANVAS).boundingBox())!;
  const fingers = (dy: number) => [
    { id: 1, x: box.x + 120, y: box.y + 250 + dy },
    { id: 2, x: box.x + 240, y: box.y + 250 + dy },
  ];
  const start = (await read(page)).pose;
  expect(start.height).toBe(1500);

  const touch = await touches(page);
  await touch("touchStart", fingers(0));
  for (const dy of [-20, -40, -60]) await touch("touchMove", fingers(dy));
  await touch("touchEnd", []);
  const high = (await read(page)).pose;
  expect(high.height).toBeGreaterThan(1900);
  // It neither walks, nor turns, nor lands.
  expect(high).toMatchObject({ x: start.x, z: start.z, yaw: start.yaw, pitch: start.pitch });

  await touch("touchStart", fingers(0));
  for (const dy of [30, 60, 90]) await touch("touchMove", fingers(dy));
  await touch("touchEnd", []);
  expect((await read(page)).pose.height).toBeLessThan(1500);

  // Two fingers that only touch do not land.
  await touch("touchStart", fingers(0));
  await touch("touchEnd", []);
  expect((await read(page)).pose.height).toBeDefined();
});

test("a tap on the ground walks there", async ({ page }) => {
  await openGarden(page);
  await page.getByRole("button", { name: "Got it" }).click();
  const box = (await page.locator(CANVAS).boundingBox())!;
  const start = (await read(page)).pose;
  const finger = { id: 1, x: box.x + box.width / 2, y: box.y + box.height * 0.7 };

  const touch = await touches(page);
  await touch("touchStart", [finger]);
  await touch("touchEnd", []);

  await expect.poll(async () => (await read(page)).pose.z).toBeLessThan(start.z - 30);
});

test("the mower drives, and stands still with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 240, height: 360 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openGarden(page);
  const parked = (await read(page)).mower;
  expect(parked).not.toBeNull();
  await page.waitForTimeout(1_500);
  expect((await read(page)).mower).toEqual(parked);

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect.poll(async () => (await read(page)).mower).not.toEqual(parked);
});

test("leaving Garden view removes its controls and listeners", async ({ page }) => {
  // Counts the listeners on the window and the document that are still active.
  await page.addInitScript(() => {
    const active: { target: EventTarget; type: string; listener: unknown; signal?: AbortSignal | undefined }[] = [];
    const { addEventListener, removeEventListener } = EventTarget.prototype;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      if (this === window || this === document) {
        const signal = typeof options === "object" ? options.signal : undefined;
        active.push({ target: this, type, listener, signal });
      }
      addEventListener.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
      const found = active.findIndex(
        (entry) => entry.target === this && entry.type === type && entry.listener === listener,
      );
      if (found >= 0) active.splice(found, 1);
      removeEventListener.call(this, type, listener, options);
    };
    Object.assign(window, {
      activeListeners: () =>
        active
          .filter((entry) => !entry.signal?.aborted && /^(key|pointer|mouse|touch|blur|visibility)/.test(entry.type))
          .map((entry) => entry.type)
          .sort(),
    });
  });
  const listeners = () =>
    page.evaluate(() => (window as unknown as { activeListeners(): string[] }).activeListeners());

  await openGarden(page);
  await page.click("plan-viewer-screen .viewer__toggle");
  const before = await listeners();

  await enterGarden(page);
  expect((await listeners()).length).toBeGreaterThan(before.length);
  await page.click("plan-viewer-screen .viewer__to3d");

  await expect(page.locator(VIEW).locator("canvas, input, button")).toHaveCount(0);
  expect(await listeners()).toEqual(before);
});

test("without garden data there is no stage switch and no viewpoint", async ({ page }) => {
  await openGarden(page, SAMPLE);

  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Front" })).toHaveCount(0);
  await expect(page.getByRole("slider", { name: "Month" })).toBeVisible();
  await expect(page.getByRole("slider", { name: "Time" })).toBeVisible();
});

test.describe("with mouse and keyboard", () => {
  test.use({ viewport: { width: 960, height: 600 }, hasTouch: false, isMobile: false });

  test("number keys jump to viewpoints, N shows names, the map and the child height work", async ({
    page,
  }) => {
    await openGarden(page);

    await page.keyboard.press("Digit2");
    await expect.poll(async () => (await read(page)).pose.x).toBeCloseTo(1400, -1);
    await page.keyboard.press("Digit1");
    await expect.poll(async () => (await read(page)).pose.x).toBeCloseTo(500, -1);

    // The keys work again after a control had the focus.
    await page.getByRole("radio", { name: "Move-in" }).check();
    const picture = (await page.locator(CANVAS).boundingBox())!;
    await page.mouse.move(picture.x + picture.width / 2, picture.y + picture.height / 2);
    await page.mouse.down();
    await page.mouse.move(picture.x + picture.width / 2 + 40, picture.y + picture.height / 2);
    await page.mouse.up();
    await page.keyboard.press("Digit2");
    await expect.poll(async () => (await read(page)).pose.x).toBeCloseTo(1400, -1);
    await page.keyboard.press("Digit1");

    const names = page.getByRole("button", { name: "Names" });
    await page.keyboard.press("KeyN");
    await expect(names).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("KeyN");
    await expect(names).toHaveAttribute("aria-pressed", "false");

    const before = (await read(page)).pose;
    await page.getByRole("button", { name: /^Map/ }).click({ position: { x: 20, y: 20 } });
    await expect.poll(async () => (await read(page)).pose.x).not.toBeCloseTo(before.x, 0);

    const standing = (await read(page)).eye;
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: /child/i }).click();
    await expect.poll(async () => (await read(page)).eye).toBeLessThan(standing - 40);
  });
});

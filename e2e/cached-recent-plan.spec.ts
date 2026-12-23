// Recent plans open from the cached copy first (docs/adr/0015). All Google
// traffic is stubbed: a fake sign-in token, and routes for the Drive API.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, PLAN_CANVAS_SELECTOR, STATUS_SELECTOR, test } from "./fixtures.ts";
import { dispatchTouchDrag } from "./helpers.ts";

const PLAN = readFileSync(fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url)));
const NOTICE = "freshness-notice";
const RECENT_ITEM = "file-picker-screen .picker__recent .picker__item";

interface FakeDrive {
  modifiedTime: string;
  status: number;
  /** The Drive error reason of a failed request. */
  reason?: string;
  /** Fails only the uploads, as for a user who may not edit the file. */
  readOnly?: boolean;
  downloads: number;
  uploads: number;
  /** Holds back the bytes of a download, so a test can act while it runs. */
  downloadGate: Promise<void>;
}

async function stubDrive(page: Page): Promise<FakeDrive> {
  const drive: FakeDrive = { modifiedTime: "2026-01-01T00:00:00.000Z", status: 200, downloads: 0, uploads: 0, downloadGate: Promise.resolve() };
  await page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const failWith = (status: number, reason?: string) =>
      route.fulfill({ status, json: { error: { code: status, errors: [{ reason }] } } });
    if (drive.status !== 200) return failWith(drive.status, drive.reason);
    if (drive.readOnly && request.url().includes("/upload/")) {
      return failWith(403, "insufficientFilePermissions");
    }
    if (request.url().includes("/upload/")) {
      drive.uploads++;
      drive.modifiedTime = `2026-05-0${drive.uploads}T00:00:00.000Z`;
      return route.fulfill({ json: { modifiedTime: drive.modifiedTime } });
    }
    if (request.url().includes("alt=media")) {
      drive.downloads++;
      await drive.downloadGate;
      return route.fulfill({ body: PLAN });
    }
    return route.fulfill({ json: { id: "p1", name: "House.sh3d", modifiedTime: drive.modifiedTime } });
  });
  await page.addInitScript(() => {
    localStorage.setItem(
      "webhome3d.driveToken.v1",
      JSON.stringify({ value: "fake", expiresAt: Date.now() + 3_600_000 }),
    );
    if (!localStorage.getItem("webhome3d.recentFiles.v1")) {
      localStorage.setItem(
        "webhome3d.recentFiles.v1",
        JSON.stringify([{ id: "p1", name: "House.sh3d", lastOpened: 1 }]),
      );
    }
  });
  return drive;
}

async function openRecent(page: Page): Promise<void> {
  await page.click(RECENT_ITEM);
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
}

async function backToPicker(page: Page): Promise<void> {
  await page.click("plan-viewer-screen .viewer__back");
  await expect(page.locator(RECENT_ITEM)).toBeVisible();
}

/** Drags a piece of furniture, so the plan has unsaved edits. */
async function editPlan(page: Page): Promise<void> {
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
  await expect(page.locator("plan-viewer-screen .viewer__save")).toBeEnabled();
}

function cachedModifiedTime(page: Page): Promise<string | undefined> {
  return page.evaluate(
    () =>
      new Promise<string | undefined>((resolve) => {
        const open = indexedDB.open("webhome3d-file-cache");
        open.onsuccess = () => {
          const get = open.result.transaction("files").objectStore("files").get("p1");
          get.onsuccess = () => resolve((get.result as { modifiedTime?: string })?.modifiedTime);
        };
      }),
  );
}

/** Opens the plan once, so the cache holds it, and returns to the picker. */
async function openedOnce(page: Page): Promise<FakeDrive> {
  const drive = await stubDrive(page);
  await page.goto("/");
  await openRecent(page);
  await expect.poll(() => cachedModifiedTime(page)).toBe(drive.modifiedTime);
  await backToPicker(page);
  return drive;
}

test("opens from the cache without a download, and restores the last view", async ({ page }) => {
  const drive = await openedOnce(page);
  await openRecent(page);
  await page.click("plan-viewer-screen .viewer__toggle");
  await backToPicker(page);

  await openRecent(page);

  await expect(page.locator('[id="home-3d-view"]')).toBeVisible();
  await expect(page.locator(`${NOTICE} .freshness`)).toHaveCount(0);
  expect(drive.downloads).toBe(1);
});

test("offers a reload for a newer version and warns about unsaved edits", async ({ page }) => {
  const drive = await openedOnce(page);
  drive.modifiedTime = "2026-02-01T00:00:00.000Z";

  await openRecent(page);
  await expect(page.locator(NOTICE)).toContainText("Newer version available");
  expect(drive.downloads).toBe(1);

  await editPlan(page);
  await page.click(`${NOTICE} .reload`);
  await expect(page.locator(NOTICE)).toContainText("discards your unsaved edits");
  let release = () => {};
  drive.downloadGate = new Promise((resolve) => (release = resolve));
  await page.click(`${NOTICE} .discard`);
  // A Save must not run against a viewer that the reload is about to replace.
  await expect(page.locator("plan-viewer-screen .viewer__save")).toBeDisabled();
  release();

  await expect(page.locator("plan-viewer-screen .viewer__save")).toBeDisabled();
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
  await expect(page.locator(`${NOTICE} .freshness`)).toHaveCount(0);
  expect(drive.downloads).toBe(2);
  await expect.poll(() => cachedModifiedTime(page)).toBe(drive.modifiedTime);
});

test("guards a Save of a cached copy, then keeps the cache current", async ({ page }) => {
  const drive = await openedOnce(page);
  drive.modifiedTime = "2026-02-01T00:00:00.000Z";
  await openRecent(page);
  await editPlan(page);

  await page.click("plan-viewer-screen .viewer__save");
  await expect(page.locator("save-conflict-dialog dialog")).toBeVisible();
  expect(drive.uploads).toBe(0);
  await page.click("save-conflict-dialog .overwrite");

  await expect.poll(() => cachedModifiedTime(page)).toBe("2026-05-01T00:00:00.000Z");
  await expect(page.locator(`${NOTICE} .freshness`)).toHaveCount(0);

  await backToPicker(page);
  await openRecent(page);
  await expect(page.locator(`${NOTICE} .freshness`)).toHaveCount(0);
  expect(drive.downloads).toBe(1);
});

test("keeps the plan open when the check fails or the file is gone", async ({ page }) => {
  const drive = await openedOnce(page);

  drive.status = 500;
  await openRecent(page);
  await expect(page.locator(NOTICE)).toContainText("Could not check for a newer version");
  await backToPicker(page);

  drive.status = 404;
  await openRecent(page);
  await expect(page.locator(NOTICE)).toContainText("removed from Recent");
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded");
  await page.click("plan-viewer-screen .viewer__back");
  await expect(page.locator(RECENT_ITEM)).toHaveCount(0);
});

test("removes a plan from Recent when a reload finds it gone, and keeps it open", async ({ page }) => {
  const drive = await openedOnce(page);
  drive.modifiedTime = "2026-02-01T00:00:00.000Z";
  await openRecent(page);
  await expect(page.locator(NOTICE)).toContainText("Newer version available");

  drive.status = 404;
  await page.click(`${NOTICE} .reload`);

  await expect(page.locator(NOTICE)).toContainText("Could not load the newer version");
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded");
  expect(await page.evaluate(() => localStorage.getItem("webhome3d.recentFiles.v1"))).toBe("[]");
});

test("keeps the plan and its cached copy on a 403 rate limit", async ({ page }) => {
  const drive = await openedOnce(page);
  drive.status = 403;
  drive.reason = "userRateLimitExceeded";

  await openRecent(page);
  await expect(page.locator(NOTICE)).toContainText("Could not check for a newer version");
  await editPlan(page);
  await page.click("plan-viewer-screen .viewer__save");
  await expect(page.locator("plan-viewer-screen .viewer__save-error")).toContainText(
    "limit was reached. Try again later.",
  );

  await backToPicker(page);
  expect(await cachedModifiedTime(page)).toBe(drive.modifiedTime);
});

test("keeps a read-only plan in Recent when a Save gets 403", async ({ page }) => {
  const drive = await openedOnce(page);
  drive.readOnly = true;

  await openRecent(page);
  await editPlan(page);
  await page.click("plan-viewer-screen .viewer__save");
  await expect(page.locator("plan-viewer-screen .viewer__save-error")).toContainText(
    "you do not have permission to change this file",
  );

  await backToPicker(page);
  expect(await cachedModifiedTime(page)).toBe(drive.modifiedTime);
});

test("remembers Garden view only after it has loaded", async ({ page }) => {
  // Headless WebGL is slow, as in garden-view.spec.ts.
  test.setTimeout(120_000);
  const gardenLoaded = () =>
    page.waitForFunction(
      () => document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats() != null,
      undefined,
      { timeout: 90_000 },
    );
  await openedOnce(page);

  // Stop the load, as if the page crashed. The plan then opens in 2D.
  await page.route(/\/garden\/|gardenView/, (route) => route.abort());
  await openRecent(page);
  await page.click("plan-viewer-screen .viewer__garden");
  await expect(page.locator("plan-viewer-screen .viewer__garden-message")).toContainText("failed");
  await page.unroute(/\/garden\/|gardenView/);
  await page.reload();
  await openRecent(page);
  await expect(page.locator("#home-plan")).toBeVisible();

  await page.click("plan-viewer-screen .viewer__garden");
  await gardenLoaded();
  await page.reload();
  await openRecent(page);
  await gardenLoaded();
  await expect(page.locator("#home-plan")).toBeHidden();
});

test("the reload button loads a changed plan without a new page", async ({ page }) => {
  const drive = await openedOnce(page);
  await openRecent(page);
  await expect(page.locator(`${NOTICE} .freshness`)).toHaveCount(0);
  await page.evaluate(() => Object.assign(window, { samePage: true }));
  const reload = page.getByRole("button", { name: "Reload from Google Drive" });

  await reload.click();
  await expect(page.locator(NOTICE)).toContainText("latest version");
  expect(drive.downloads).toBe(1);

  drive.modifiedTime = "2026-02-01T00:00:00.000Z";
  await reload.click();
  await expect.poll(() => cachedModifiedTime(page)).toBe(drive.modifiedTime);
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
  expect(drive.downloads).toBe(2);
  expect(await page.evaluate(() => "samePage" in window)).toBe(true);

  // On a phone, Save takes the place of the button while the plan has edits.
  await editPlan(page);
  await expect(reload).toBeHidden();
});

test("Garden view goes on at the same place and time after a page reload and a plan reload", async ({ page }) => {
  test.setTimeout(180_000);
  const loaded = () =>
    page.waitForFunction(
      () => document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats() != null,
      undefined,
      { timeout: 90_000 },
    );
  const state = () =>
    page.evaluate(() => document.querySelector("plan-viewer-screen")!.getGardenView()!.getState());
  const drive = await openedOnce(page);
  await openRecent(page);
  await page.click("plan-viewer-screen .viewer__garden");
  await loaded();
  await page.evaluate(() => {
    const view = document.querySelector("plan-viewer-screen")!.getGardenView()!;
    view.setMonth(10);
    view.setHour(9.5);
    view.setPose({ x: 700, z: 1500, yaw: 0.7, pitch: -0.5, height: 1200 });
  });
  const before = await state();

  await page.reload();
  await openRecent(page);
  await loaded();
  expect(await state()).toEqual(before);

  drive.modifiedTime = "2026-02-01T00:00:00.000Z";
  await page.evaluate(() => Object.assign(document.querySelector("plan-viewer-screen")!, { old: true }));
  await page.getByRole("button", { name: "Reload from Google Drive" }).click();
  await page.waitForFunction(() => !("old" in document.querySelector("plan-viewer-screen")!));
  await loaded();
  expect(await state()).toEqual(before);
});

import { test as base, expect } from "@playwright/test";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";

const FIXTURE_PATH = fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url));

export const STATUS_SELECTOR = "plan-viewer-screen .viewer__status";
export const PLAN_CANVAS_SELECTOR = '[id="home-plan.canvas"]';

type Fixtures = {
  loadedPage: Page;
};

/**
 * Navigates to the app, uploads fixtures/sample.sh3d through the file
 * picker, and waits for the viewer's status bar to report a load. Fails the
 * test if any console error or uncaught page error is observed at any point
 * during the test — callers that expect a specific error must assert on it
 * themselves before it would otherwise reach this check.
 */
export const test = base.extend<Fixtures>({
  loadedPage: async ({ page }, use) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

    await page.goto("/");

    // The input is visually hidden (its <label> is the clickable surface), so
    // wait for "attached" rather than Playwright's default "visible" state.
    await page.waitForSelector("file-picker-screen input[type=file]", {
      state: "attached",
    });
    await page.setInputFiles("file-picker-screen input[type=file]", FIXTURE_PATH);

    // Wait for either a successful load or an error message in the status bar.
    await page.waitForFunction(
      (selector) => {
        const el = document.querySelector(selector);
        return el != null && (el.textContent?.includes("Loaded") || el.textContent?.includes("Error"));
      },
      STATUS_SELECTOR,
      { timeout: 30000 },
    );

    const statusText = await page.textContent(STATUS_SELECTOR);
    expect(statusText).toContain("Loaded");

    await use(page);

    expect(consoleErrors, "unexpected console/page errors during test").toEqual([]);
  },
});

export { expect };

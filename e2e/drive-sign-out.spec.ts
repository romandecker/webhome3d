// Sign out of Google Drive in the settings dialog (docs/adr/0009). All Google
// traffic is stubbed.
import { fileURLToPath } from "node:url";
import { expect, STATUS_SELECTOR, test } from "./fixtures.ts";

const SAMPLE = fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url));
const SIGN_OUT = "settings-dialog .sign-out";

test("the settings dialog signs out of Google Drive", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem(
      "webhome3d.driveToken.v1",
      JSON.stringify({ value: "fake", expiresAt: Date.now() + 3_600_000 }),
    );
    localStorage.setItem("webhome3d.driveAccount.v1", "gardener@example.com");
  });
  await page.setInputFiles("file-picker-screen input[type=file]", SAMPLE);
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });

  await page.click("plan-viewer-screen .viewer__settings");
  await page.click(SIGN_OUT);
  await expect(page.locator(SIGN_OUT)).toBeHidden();

  const left = await page.evaluate(() => [
    localStorage.getItem("webhome3d.driveToken.v1"),
    localStorage.getItem("webhome3d.driveAccount.v1"),
  ]);
  expect(left).toEqual([null, null]);

  // Nothing to clear, so the action stays away.
  await page.click("settings-dialog .close");
  await page.click("plan-viewer-screen .viewer__settings");
  await expect(page.locator("settings-dialog .close")).toBeVisible();
  await expect(page.locator(SIGN_OUT)).toBeHidden();
});

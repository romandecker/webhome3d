// Aerial/Visitor camera toggle (issue #3): button is 3D-only and swaps
// camera state via HomeController3D#viewFromTop()/#viewFromObserver(). The
// fixture's own saved camera picks which label starts active, matching the
// spec's "file's own saved state is the source of truth on load" — this
// test asserts the swap behavior symmetrically rather than assuming which
// camera the fixture starts on.
import { test, expect } from "./fixtures.ts";

test("camera toggle is hidden in 2D and swaps Aerial/Visitor in 3D", async ({ loadedPage }) => {
  const cameraButton = loadedPage.locator("plan-viewer-screen .viewer__camera");

  await expect(cameraButton).toBeHidden();

  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await loadedPage.waitForSelector("#home-3d-view:not(.is-hidden)");

  await expect(cameraButton).toBeVisible();
  const initialLabel = await cameraButton.textContent();
  const otherLabel = initialLabel === "Aerial" ? "Visitor" : "Aerial";

  await cameraButton.click();
  await expect(cameraButton).toHaveText(otherLabel);

  await cameraButton.click();
  await expect(cameraButton).toHaveText(initialLabel ?? "");

  await loadedPage.click("plan-viewer-screen .viewer__toggle");
  await expect(cameraButton).toBeHidden();
});

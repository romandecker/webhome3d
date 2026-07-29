// Level switcher (issue #7): a toolbar dropdown listing each level in the
// loaded home, wired to Home#setSelectedLevel(). fixtures/sample.sh3d has 6
// levels, so it exercises both the "more than one level" visibility rule and
// the switching behavior itself.
import { test, expect } from "./fixtures.ts";

test("level switcher lists every level and switches the selected level", async ({ loadedPage }) => {
  const levelSelect = loadedPage.locator("plan-viewer-screen .viewer__level");

  await expect(levelSelect).toBeVisible();
  await expect(levelSelect.locator("option")).toHaveText([
    "Basement",
    "Ground floor",
    "False ceiling",
    "1st floor",
    "Attic",
    "Roof",
  ]);
  await expect(levelSelect).toHaveValue("1"); // fixture's own saved selection: "Ground floor"

  await levelSelect.selectOption({ label: "Attic" });

  const selectedLevelName = await loadedPage.evaluate(() =>
    document.querySelector("plan-viewer-screen")!.getMountedViewer()!.home.getSelectedLevel().getName(),
  );
  expect(selectedLevelName).toBe("Attic");
});

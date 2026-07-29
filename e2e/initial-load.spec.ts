import { expect, STATUS_SELECTOR, test } from "./fixtures.ts";

test("loads the fixture and reports a populated status bar", async ({ loadedPage }) => {
  const statusText = await loadedPage.textContent(STATUS_SELECTOR);
  expect(statusText).toContain("Loaded");
  await test.info().attach("loaded", { body: await loadedPage.screenshot(), contentType: "image/png" });
});

test("undo/redo control is absent before any edit has ever been made", async ({ loadedPage }) => {
  // Checked immediately after load, before any other test has a chance to
  // edit the model — once an edit has happened and been undone, the redo
  // stack stays populated and the control (#22) correctly stays visible, so
  // this "absent" state is only guaranteed at this true, never-edited start.
  const isHidden = await loadedPage.evaluate(() => {
    const el = document.querySelector("undo-redo-control .undo-redo");
    return el != null && el.classList.contains("is-hidden");
  });
  expect(isHidden).toBe(true);
});

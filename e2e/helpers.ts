import { expect, type Page } from "@playwright/test";

/** Resolves an element's bounding box, failing the test if the element isn't found or isn't laid out. */
export async function boundingBoxOf(page: Page, selector: string) {
  const handle = await page.$(selector);
  expect(handle, `expected an element for ${selector}`).not.toBeNull();
  const box = await handle!.boundingBox();
  expect(box, `expected a layout box for ${selector}`).not.toBeNull();
  return box!;
}

/** Closes the furniture inspector if it happens to already be open. */
export async function closeInspectorIfOpen(page: Page): Promise<void> {
  const isOpen = await page.evaluate(() => {
    const inspector = document.querySelector("furniture-inspector .inspector");
    return inspector != null && !inspector.classList.contains("is-hidden");
  });
  if (!isOpen) return;
  await page.click("furniture-inspector .inspector__cancel");
  // The closed inspector has display:none, so it never satisfies
  // waitForSelector's default "visible" state — wait for the class instead.
  await page.waitForSelector("furniture-inspector .inspector.is-hidden", { state: "attached" });
}

/** Dispatches a synthetic single-finger tap (touchstart+touchend, no movement). */
export async function dispatchTouchTap(page: Page, selector: string, x: number, y: number): Promise<void> {
  await page.evaluate(
    ({ selector, x, y }) => {
      const el = document.querySelector(selector) as Element;
      const touch = (id: number) =>
        new Touch({ identifier: id, target: el, clientX: x, clientY: y });
      el.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch(1)],
          targetTouches: [touch(1)],
          changedTouches: [touch(1)],
        }),
      );
      el.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [touch(1)],
        }),
      );
    },
    { selector, x, y },
  );
}

/** Dispatches a synthetic single-finger drag from (x1,y1) to (x2,y2). */
export async function dispatchTouchDrag(
  page: Page,
  selector: string,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Promise<void> {
  const steps = 8;
  await page.evaluate(
    ({ selector, x1, y1 }) => {
      const el = document.querySelector(selector) as Element;
      const touch = new Touch({ identifier: 1, target: el, clientX: x1, clientY: y1 });
      el.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch],
          targetTouches: [touch],
          changedTouches: [touch],
        }),
      );
    },
    { selector, x1, y1 },
  );

  for (let i = 1; i <= steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    await page.evaluate(
      ({ selector, x, y }) => {
        const el = document.querySelector(selector) as Element;
        const touch = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
        el.dispatchEvent(
          new TouchEvent("touchmove", {
            bubbles: true,
            cancelable: true,
            touches: [touch],
            targetTouches: [touch],
            changedTouches: [touch],
          }),
        );
      },
      { selector, x, y },
    );
    await page.waitForTimeout(16);
  }

  await page.evaluate(
    ({ selector, x2, y2 }) => {
      const el = document.querySelector(selector) as Element;
      const touch = new Touch({ identifier: 1, target: el, clientX: x2, clientY: y2 });
      el.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [touch],
        }),
      );
    },
    { selector, x2, y2 },
  );
}

import { chromium, devices } from "playwright";
import { writeFileSync } from "node:fs";

const OUT_DIR =
  "/private/tmp/claude-501/-Users-romande-projects-webhome3d/f25f13c3-3da2-4ef6-ae06-7c2866feacca/scratchpad";

const iPhone = devices["iPhone 13"];

const browser = await chromium.launch();
const context = await browser.newContext({ ...iPhone });
const page = await context.newPage();

const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

await page.goto("http://localhost:5183/", { waitUntil: "load" });

// Wait for either a successful load or an error message in #status.
try {
  await page.waitForFunction(
    () => {
      const el = document.getElementById("status");
      return el && (el.textContent?.includes("Loaded") || el.textContent?.includes("Error"));
    },
    { timeout: 30000 },
  );
} catch (timeoutErr) {
  console.error("TIMEOUT waiting for status to settle:", timeoutErr.message);
  console.error("console messages so far:", consoleErrors);
  await page.screenshot({ path: `${OUT_DIR}/spike-00-timeout.png` });
}

const statusText = await page.textContent("#status");
await page.screenshot({ path: `${OUT_DIR}/spike-01-loaded.png` });

const result = {
  statusText,
  consoleErrorsAfterLoad: [...consoleErrors],
};

if (statusText?.includes("Loaded")) {
  // --- Touch test 1: drag/orbit on the 3D canvas ---
  const canvas = await page.$("#home-3d-view");
  const box = await canvas.boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  await page.screenshot({ path: `${OUT_DIR}/spike-02-before-3d-drag.png` });

  await dispatchTouchDrag(page, "#home-3d-view", cx, cy, cx - 120, cy - 40);

  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-03-after-3d-drag.png` });

  // --- Touch test 2: tap-to-select on the 2D plan ---
  const planBox = await (await page.$("#home-plan")).boundingBox();
  const tapX = planBox.x + planBox.width / 2;
  const tapY = planBox.y + planBox.height / 2;

  await page.screenshot({ path: `${OUT_DIR}/spike-04-before-plan-tap.png` });
  await dispatchTouchTap(page, "#home-plan", tapX, tapY);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-05-after-plan-tap.png` });

  // --- Touch test 3: single-finger pan drag on the 2D plan ---
  await dispatchTouchDrag(page, "#home-plan", tapX, tapY, tapX + 80, tapY + 60);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/spike-06-after-plan-pan.png` });

  result.consoleErrorsAfterTouch = [...consoleErrors];
}

writeFileSync(`${OUT_DIR}/spike-result.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));

await browser.close();

/** Dispatches a synthetic single-finger tap (touchstart+touchend, no movement). */
async function dispatchTouchTap(page, selector, x, y) {
  await page.evaluate(
    ({ selector, x, y }) => {
      const el = document.querySelector(selector);
      const touch = (id) =>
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
async function dispatchTouchDrag(page, selector, x1, y1, x2, y2) {
  const steps = 8;
  await page.evaluate(
    ({ selector, x1, y1 }) => {
      const el = document.querySelector(selector);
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
        const el = document.querySelector(selector);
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
      const el = document.querySelector(selector);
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

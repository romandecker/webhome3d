// Plans and steps for the Garden view tests. The garden data is invented.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import JSZip from "jszip";
import { expect, STATUS_SELECTOR } from "./fixtures.ts";

export const SAMPLE = readFileSync(fileURLToPath(new URL("../fixtures/sample.sh3d", import.meta.url)));

/** The sample plan with this garden data. */
export function withGardenData(data: object): Buffer {
  const zip = new JSZip(SAMPLE);
  const attribute = JSON.stringify(data).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const xml = zip
    .file("Home.xml")!
    .asText()
    .replace(/<home [^>]*>/, `$&\n  <property name="webhome3d.gardenData" value="${attribute}"/>`);
  zip.file("Home.xml", xml);
  zip.remove("Home");
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}

/** Opens a plan from a local file. */
export async function openPlan(page: Page, plan: Buffer, name = "house.sh3d"): Promise<void> {
  await page.goto("/");
  await page.setInputFiles("file-picker-screen input[type=file]", {
    name,
    mimeType: "application/octet-stream",
    buffer: plan,
  });
  await expect(page.locator(STATUS_SELECTOR)).toContainText("Loaded", { timeout: 30_000 });
}

/** Waits until Garden view has drawn the house. */
export async function gardenReady(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (document.querySelector("plan-viewer-screen")!.getGardenView()?.getStats()?.triangles ?? 0) > 0,
    undefined,
    { timeout: 120_000 },
  );
}

export async function enterGarden(page: Page): Promise<void> {
  await page.click("plan-viewer-screen .viewer__garden");
  await gardenReady(page);
}

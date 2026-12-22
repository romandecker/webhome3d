import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SYNCED_RESOURCE_DIRS, syncVendorResources } from "./syncVendorResources.js";

let root: string;
let vendorResourcesDir: string;
let publicResourcesDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "webhome3d-sync-test-"));
  vendorResourcesDir = join(root, "vendor-resources");
  publicResourcesDir = join(root, "public-resources");
  for (const dir of SYNCED_RESOURCE_DIRS) {
    mkdirSync(join(vendorResourcesDir, dir), { recursive: true });
    writeFileSync(join(vendorResourcesDir, dir, "example.png"), `fake-${dir}`);
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("syncVendorResources", () => {
  it("copies every synced resource directory into the destination", () => {
    syncVendorResources(vendorResourcesDir, publicResourcesDir);

    for (const dir of SYNCED_RESOURCE_DIRS) {
      const copied = readFileSync(
        join(publicResourcesDir, dir, "example.png"),
        "utf8",
      );
      expect(copied).toBe(`fake-${dir}`);
    }
  });

  it("leaves a current copy untouched", () => {
    syncVendorResources(vendorResourcesDir, publicResourcesDir);
    const copy = join(publicResourcesDir, SYNCED_RESOURCE_DIRS[0]!, "example.png");
    const written = statSync(copy, { bigint: true }).ino;

    syncVendorResources(vendorResourcesDir, publicResourcesDir);

    expect(statSync(copy, { bigint: true }).ino).toBe(written);
  });

  it("overwrites stale files already present at the destination", () => {
    mkdirSync(join(publicResourcesDir, SYNCED_RESOURCE_DIRS[0]!), {
      recursive: true,
    });
    writeFileSync(
      join(publicResourcesDir, SYNCED_RESOURCE_DIRS[0]!, "stale.png"),
      "stale",
    );

    syncVendorResources(vendorResourcesDir, publicResourcesDir);

    expect(() =>
      readFileSync(
        join(publicResourcesDir, SYNCED_RESOURCE_DIRS[0]!, "stale.png"),
        "utf8",
      ),
    ).toThrow();
  });

  it("throws with a submodule-init hint when a source directory is missing", () => {
    rmSync(join(vendorResourcesDir, SYNCED_RESOURCE_DIRS[0]!), {
      recursive: true,
      force: true,
    });

    expect(() => syncVendorResources(vendorResourcesDir, publicResourcesDir)).toThrow(
      /git submodule update --init/,
    );
  });
});

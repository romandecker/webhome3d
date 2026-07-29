import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { syncVendorResources } from "./syncVendorResources.js";

/**
 * Vite plugin that copies the vendor/sweethome3dts resource directories the
 * engine needs (see syncVendorResources.ts) into this app's public/ tree.
 * Runs on `buildStart`, which fires once for both `vite` (dev server) and
 * `vite build`, so the copy is always fresh relative to whatever commit the
 * vendor submodule is checked out at — those directories are gitignored
 * rather than committed.
 */
export function syncVendorResourcesPlugin(): Plugin {
  return {
    name: "webhome3d:sync-vendor-resources",
    buildStart() {
      const vendorResourcesDir = fileURLToPath(
        new URL(
          "../../vendor/sweethome3dts/public/lib/resources",
          import.meta.url,
        ),
      );
      const publicResourcesDir = fileURLToPath(
        new URL("../../public/lib/resources", import.meta.url),
      );
      syncVendorResources(vendorResourcesDir, publicResourcesDir);
    },
  };
}

import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";

/**
 * These are the only vendor/sweethome3dts/public/lib/resources subfolders
 * requested via hardcoded paths in the currently-used engine code paths
 * (wall patterns: UserPreferences/DefaultPatternTexture.js; touch-rotation
 * cursors: PlanComponent.js). Other subfolders (textures/models/actions) are
 * only reachable through furniture/texture catalog JSON this app doesn't
 * wire up, so they're intentionally left out.
 */
export const SYNCED_RESOURCE_DIRS = ["patterns", "cursors"];

/**
 * Copies the resource directories the vendored SweetHome3DTS engine expects
 * to fetch at runtime from `vendorResourcesDir` (vendor submodule) into
 * `publicResourcesDir` (this app's served public/ tree). Without this, the
 * engine's texture loader 404s and silently falls back to a solid red fill
 * (TextureManager.getErrorImage) instead of the real hatch pattern.
 */
export function syncVendorResources(
  vendorResourcesDir: string,
  publicResourcesDir: string,
): void {
  for (const dir of SYNCED_RESOURCE_DIRS) {
    const source = join(vendorResourcesDir, dir);
    if (!existsSync(source)) {
      throw new Error(
        `syncVendorResources: missing ${source}. Run "git submodule update --init" to check out the vendor/sweethome3dts submodule.`,
      );
    }

    const destination = join(publicResourcesDir, dir);
    rmSync(destination, { recursive: true, force: true });
    cpSync(source, destination, { recursive: true });
  }
}

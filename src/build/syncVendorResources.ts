import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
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
    // A build can run while a dev server serves these files, for example in the
    // browser tests. So a current copy stays untouched.
    if (isSame(source, destination)) continue;
    rmSync(destination, { recursive: true, force: true });
    cpSync(source, destination, { recursive: true });
  }
}

function isSame(source: string, destination: string): boolean {
  if (!existsSync(destination)) return false;
  const filesOf = (root: string): string[] =>
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(root.length))
      .sort();
  const files = filesOf(source);
  return (
    files.join("\n") === filesOf(destination).join("\n") &&
    files.every((file) => readFileSync(join(source, file)).equals(readFileSync(join(destination, file))))
  );
}

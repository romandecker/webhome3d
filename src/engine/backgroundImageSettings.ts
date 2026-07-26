import type { BackgroundImage, Home, Level } from "sweethome3dts/SweetHome3D";

export interface BackgroundImageDisplaySettings {
  visible: boolean;
  /** 0 (fully transparent) to 1 (fully opaque). */
  opacity: number;
}

const displaySettings: BackgroundImageDisplaySettings = {
  visible: false,
  opacity: 0.7,
};

export function setBackgroundImageDisplaySettings(
  settings: BackgroundImageDisplaySettings,
): void {
  displaySettings.visible = settings.visible;
  displaySettings.opacity = Math.min(1, Math.max(0, settings.opacity));
}

export function getBackgroundImageDisplaySettings(): BackgroundImageDisplaySettings {
  return { ...displaySettings };
}

/**
 * Picks which BackgroundImage (if any) should be painted for the given
 * level, replicating the vendor's own level-stacking priority (a background
 * image can be set per level as well as on the whole Home; the highest
 * viewable level at or below the current one wins — see
 * vendor/sweethome3dts/src/PlanComponent.js's paintBackgroundImage) but
 * gated on our own app-level `visible` setting instead of each
 * BackgroundImage's own immutable `isVisible()` flag — see
 * backgroundImageOverride.ts's module comment for why. Kept in this
 * separate, vendor-import-free file (only type-only imports from the
 * engine, erased at compile time) so it's unit-testable without a browser —
 * the vendored engine itself only loads in one (see
 * vendorGlobalCompat.ts) — same DOM-free seam as dimensions.ts.
 */
export function selectBackgroundImageToPaint(
  home: Home,
  level: Level | null,
  settings: BackgroundImageDisplaySettings,
): BackgroundImage | null {
  if (!settings.visible) {
    return null;
  }

  let backgroundImageLevel: Level | null = null;
  if (level != null) {
    const levels = home.getLevels();
    for (let i = levels.length - 1; i >= 0; i--) {
      const homeLevel = levels[i];
      if (
        homeLevel !== undefined &&
        homeLevel.getElevation() === level.getElevation() &&
        homeLevel.getElevationIndex() <= level.getElevationIndex() &&
        homeLevel.isViewable() &&
        homeLevel.getBackgroundImage() != null
      ) {
        backgroundImageLevel = homeLevel;
        break;
      }
    }
  }

  return backgroundImageLevel == null
    ? home.getBackgroundImage()
    : backgroundImageLevel.getBackgroundImage();
}

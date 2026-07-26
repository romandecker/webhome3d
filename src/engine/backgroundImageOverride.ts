import { PlanComponent } from "sweethome3dts/PlanComponent";
import type { Level } from "sweethome3dts/SweetHome3D";
import {
  getBackgroundImageDisplaySettings,
  selectBackgroundImageToPaint,
} from "./backgroundImageSettings.js";

export {
  setBackgroundImageDisplaySettings,
  type BackgroundImageDisplaySettings,
} from "./backgroundImageSettings.js";

/**
 * The vendored `PlanComponent.paintBackgroundImage` (see
 * vendor/sweethome3dts/src/PlanComponent.js) always draws a home's/level's
 * background image at a hardcoded 70% opacity whenever
 * `BackgroundImage.isVisible()` is true, with no way to configure that
 * opacity and no independent "hide without touching the file" switch —
 * `isVisible()` is baked into the immutable `BackgroundImage` value loaded
 * from the .sh3d file itself. We want an app-level display setting instead
 * (hidden by default regardless of what's stored in the file, with a
 * user-configurable opacity), which isn't achievable by calling the
 * original method with different arguments. So this fully replaces the
 * method — applied as a side effect on import, same pattern as
 * vendorGlobalCompat.ts — delegating the "which image, if any" decision to
 * backgroundImageSettings.ts's selectBackgroundImageToPaint (kept in a
 * separate, vendor-import-free file so that logic is unit-testable; this
 * file touches the vendored engine directly, so it isn't) and using the
 * configured opacity in place of the hardcoded 0.7. Call
 * `setBackgroundImageDisplaySettings` to change visibility/opacity — the
 * caller is responsible for triggering a repaint afterwards (e.g.
 * `planView.repaint()`) since this override, like the original, is read
 * only at paint time.
 */
PlanComponent.prototype.paintBackgroundImage = function (
  this: PlanComponent,
  g2DArg: unknown,
  level: Level | null,
): boolean {
  const settings = getBackgroundImageDisplaySettings();
  const backgroundImage = selectBackgroundImageToPaint(
    this.home,
    level,
    settings,
  );
  if (backgroundImage == null) {
    return false;
  }
  const g2D = g2DArg as Graphics2DLike;

  const previousTransform = g2D.getTransform();
  g2D.translate(-backgroundImage.getXOrigin(), -backgroundImage.getYOrigin());
  const backgroundImageScale = backgroundImage.getScale();
  g2D.scale(backgroundImageScale, backgroundImageScale);
  const oldAlpha = this.setTransparency(g2D, settings.opacity);
  g2D.drawImage(
    this.backgroundImageCache != null
      ? this.backgroundImageCache
      : this.readBackgroundImage(backgroundImage.getImage()),
    0,
    0,
  );
  g2D.setAlpha(oldAlpha);
  g2D.setTransform(previousTransform);
  return true;
};

/**
 * Minimal ambient shape of the Graphics2D-like object the engine's Java-port
 * canvas abstraction passes to paint methods (not a real
 * CanvasRenderingContext2D). Scoped to this file since it's only needed to
 * type the paintBackgroundImage override above.
 */
interface Graphics2DLike {
  getTransform(): unknown;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  setAlpha(alpha: unknown): void;
  setTransform(transform: unknown): void;
  drawImage(image: unknown, x: number, y: number): void;
}

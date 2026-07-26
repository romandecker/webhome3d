import "./vendorGlobalCompat.js";
import { DefaultUserPreferences } from "sweethome3dts/UserPreferences";
import {
  HomeController,
  type Home,
  type PlanController,
} from "sweethome3dts/SweetHome3D";
import type { PlanComponent } from "sweethome3dts/PlanComponent";
import { WebHome3DViewFactory } from "./viewFactory.js";

export interface MountedViewer {
  home: Home;
  controller: HomeController;
  planElement: HTMLElement;
  view3DElement: HTMLElement;
}

/**
 * Mounts the 2D plan and 3D views for an already-loaded Home into the given
 * container ids. Uses the real editing-capable HomeController/PlanController
 * stack (selection + pan/zoom are inseparable from it in this engine) so
 * that read-only viewing today shares the exact object graph a future
 * editing feature would drive — no separate "viewer-only" controller exists.
 */
export function mountViewer(
  home: Home,
  planContainerId: string,
  view3DContainerId: string,
): MountedViewer {
  const preferences = new DefaultUserPreferences();
  const viewFactory = new WebHome3DViewFactory(
    planContainerId,
    view3DContainerId,
  );
  const controller = new HomeController(
    home,
    null,
    preferences,
    viewFactory,
    null,
  );

  const planController = controller.getPlanController();
  const planView = planController.getView() as PlanComponent;
  const planElement = planView.getHTMLElement();
  const view3DElement = controller
    .getHomeController3D()
    .getView()
    .getHTMLElement();

  attachTrackpadGestures(planElement, planController, planView);

  return { home, controller, planElement, view3DElement };
}

/**
 * The engine's own wheel handling (PlanComponent's internal
 * mouseWheelMoved, bound directly on the inner <canvas>) is built for a
 * physical mouse wheel plus an explicit modifier key: it collapses
 * deltaX + deltaY into a single scalar applied to one axis only (vertical,
 * unless Shift swaps it to horizontal), and its Mac zoom shortcut checks
 * `metaKey`. Trackpads don't fit that model — a two-finger pan reports real
 * deltaX *and* deltaY simultaneously (so the engine's collapsed scalar only
 * ever pans vertically), and browsers report pinch-to-zoom as a wheel event
 * with a synthesized `ctrlKey: true` regardless of platform or whether a
 * physical Ctrl/Cmd key is held (so the Mac `metaKey` check never fires for
 * it). We intercept in the capture phase — before the event ever reaches
 * the engine's own canvas listener — and fully replace the translate/zoom
 * handling with logic that treats deltaX/deltaY as a real 2D pan (the same
 * two-axis `moveView` call touch drag already uses) and ctrlKey as "this is
 * a pinch, zoom instead."
 */
function attachTrackpadGestures(
  planElement: HTMLElement,
  planController: PlanController,
  planView: PlanComponent,
): void {
  planElement.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey) {
        // Matches the engine's own sensitivity calibration (PlanComponent.js's
        // mouseWheelMoved divides the raw wheel delta by 4 before applying
        // it as an exponent) — using the raw delta directly makes a single
        // pinch tick zoom by orders of magnitude.
        const wheelRotation = event.deltaY / 4;
        const factor =
          wheelRotation < 0
            ? Math.pow(1.05, -wheelRotation)
            : Math.pow(0.95, wheelRotation);
        planController.zoom(factor);
        return;
      }
      planView.moveView(
        planView.convertPixelToLength(event.deltaX),
        planView.convertPixelToLength(event.deltaY),
      );
    },
    { capture: true, passive: false },
  );
}

import "./vendorGlobalCompat.js";
import { DefaultUserPreferences } from "sweethome3dts/UserPreferences";
import { HomeController, type Home } from "sweethome3dts/SweetHome3D";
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

  const planElement = controller
    .getPlanController()
    .getView()
    .getHTMLElement();
  const view3DElement = controller
    .getHomeController3D()
    .getView()
    .getHTMLElement();

  return { home, controller, planElement, view3DElement };
}

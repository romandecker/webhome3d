import { PlanComponent } from "sweethome3dts/PlanComponent";
import { HomeComponent3D } from "sweethome3dts/HomeComponent3D";
import type {
  DialogView,
  Home,
  HomeController3D,
  PlanController,
  ViewFactory,
} from "sweethome3dts/SweetHome3D";
import type { UserPreferences } from "sweethome3dts/UserPreferences";

// Shared by the five no-op views below (see ADR-0002): these selectable
// types have no inspector, so displaying them does nothing.
const NO_OP_DIALOG_VIEW: DialogView = {
  displayView(): void {},
};

/**
 * Minimal ViewFactory that mounts the plan and 3D views into fixed container
 * ids, instead of SweetHome3DTS's own JSViewFactory which hardcodes
 * "home-plan"/"home-3D-view" for its full editor shell.
 */
export class WebHome3DViewFactory implements ViewFactory {
  // JSweet-transpiled classes like HomeController don't use TypeScript
  // structural typing for overload resolution at runtime — SweetHome3D.ts's
  // HomeController constructor manually dispatches between its several
  // overloads by checking
  // `viewFactory.constructor["__interfaces"].indexOf("com.eteks.sweethome3d.viewcontroller.ViewFactory")`.
  // Without these two static tags (mirroring exactly what the vendor's own
  // vendor/sweethome3dts/src/JSViewFactory.js does for itself), every
  // HomeController overload guard fails to match and the constructor throws
  // a bare "invalid overload" with no indication of why.
  static readonly __class = "WebHome3DViewFactory";
  static readonly __interfaces = [
    "com.eteks.sweethome3d.viewcontroller.ViewFactory",
  ];

  constructor(
    private readonly planContainerId: string,
    private readonly view3DContainerId: string,
  ) {}

  createPlanView(
    home: Home,
    preferences: UserPreferences,
    controller: PlanController,
  ): PlanComponent {
    return new PlanComponent(
      this.planContainerId,
      home,
      preferences,
      controller,
    );
  }

  createView3D(
    home: Home,
    preferences: UserPreferences,
    controller: HomeController3D,
  ): HomeComponent3D {
    return new HomeComponent3D(
      this.view3DContainerId,
      home,
      preferences,
      null,
      controller,
    );
  }

  createPolylineView(): DialogView {
    return NO_OP_DIALOG_VIEW;
  }

  createDimensionLineView(): DialogView {
    return NO_OP_DIALOG_VIEW;
  }

  createLabelView(): DialogView {
    return NO_OP_DIALOG_VIEW;
  }

  createCompassView(): DialogView {
    return NO_OP_DIALOG_VIEW;
  }

  createObserverCameraView(): DialogView {
    return NO_OP_DIALOG_VIEW;
  }
}

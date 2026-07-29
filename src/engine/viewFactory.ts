import { PlanComponent } from "sweethome3dts/PlanComponent";
import { HomeComponent3D } from "sweethome3dts/HomeComponent3D";
import type {
  DialogView,
  EngineView,
  Home,
  HomeController,
  HomeController3D,
  HomeFurnitureController,
  HomeView,
  PlanController,
  RoomController,
  ViewFactory,
  WallController,
} from "sweethome3dts/SweetHome3D";
import type { UserPreferences } from "sweethome3dts/UserPreferences";
import type { LengthUnitValue } from "sweethome3dts/LengthUnit";
import { createUndoRedoController, type UndoRedoController } from "./undoRedo.js";

// Shared by the five no-op views below (see ADR-0002): these selectable
// types have no inspector, so displaying them does nothing.
const NO_OP_DIALOG_VIEW: DialogView = {
  displayView(): void {},
};

// Shared by createFurnitureCatalogView/createFurnitureView (see ADR-0010's
// sanity-check note): never displayed, only ever identity-compared against
// HomeController's focusedView, which this element can never be.
const NO_OP_ENGINE_VIEW: EngineView = {
  getHTMLElement: () => document.createElement("div"),
};

/**
 * Called every time the furniture inspector should open for the given
 * controller — a fresh HomeFurnitureController is constructed by the
 * vendor's PlanController.modifySelectedFurniture() on every double-tap/strip
 * tap (see ADR-0002), so this fires once per open, already scoped to the
 * current selection.
 */
export type OpenFurnitureInspector = (
  controller: HomeFurnitureController,
  lengthUnit: LengthUnitValue,
) => void;

/**
 * Called every time the wall inspector should open for the given controller
 * — a fresh WallController is constructed by the vendor's
 * PlanController.modifySelectedWalls() on every double-tap/strip tap (see
 * ADR-0002), so this fires once per open, already scoped to the current
 * selection.
 */
export type OpenWallInspector = (
  controller: WallController,
  lengthUnit: LengthUnitValue,
) => void;

/**
 * Called every time the room inspector should open for the given controller
 * — a fresh RoomController is constructed by the vendor's
 * PlanController.modifySelectedRooms() on every double-tap/strip tap (see
 * ADR-0002), so this fires once per open, already scoped to the current
 * selection. No length unit is passed through: unlike wall/furniture, the
 * room inspector has no editable length field to validate against a unit's
 * bounds (see roomFieldModel.ts — name is its only writable field).
 */
export type OpenRoomInspector = (controller: RoomController) => void;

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

  #undoRedo: UndoRedoController | null = null;

  constructor(
    private readonly planContainerId: string,
    private readonly view3DContainerId: string,
    private readonly openFurnitureInspector: OpenFurnitureInspector,
    private readonly openWallInspector: OpenWallInspector,
    private readonly openRoomInspector: OpenRoomInspector,
  ) {}

  createFurnitureCatalogView(): EngineView {
    return NO_OP_ENGINE_VIEW;
  }

  createFurnitureView(): EngineView {
    return NO_OP_ENGINE_VIEW;
  }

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

  createHomeFurnitureView(
    preferences: UserPreferences,
    controller: HomeFurnitureController,
  ): DialogView {
    return {
      displayView: () => {
        this.openFurnitureInspector(controller, preferences.getLengthUnit());
      },
    };
  }

  createWallView(preferences: UserPreferences, controller: WallController): DialogView {
    return {
      displayView: () => {
        this.openWallInspector(controller, preferences.getLengthUnit());
      },
    };
  }

  createRoomView(preferences: UserPreferences, controller: RoomController): DialogView {
    return {
      displayView: () => {
        this.openRoomInspector(controller);
      },
    };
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

  /**
   * Called once, lazily, the first time HomeController.getView() runs (see
   * ADR-0010) — mountViewer.ts forces that eagerly right after construction
   * so the very first drag/edit is already tracked, rather than only edits
   * made after the first undo/redo keypress.
   */
  createHomeView(
    _home: Home,
    _preferences: unknown,
    controller: HomeController,
  ): HomeView {
    const { homeView, undoRedo } = createUndoRedoController(controller);
    this.#undoRedo = undoRedo;
    return homeView;
  }

  /** Test/mount seam: only set once createHomeView() has run. */
  getUndoRedo(): UndoRedoController {
    if (!this.#undoRedo) {
      throw new Error("WebHome3DViewFactory: getUndoRedo() called before createHomeView()");
    }
    return this.#undoRedo;
  }
}

import { describe, expect, it, vi } from "vitest";
import type {
  HomeController,
  HomeFurnitureController,
  RoomController,
  WallController,
} from "sweethome3dts/SweetHome3D";
import type { UserPreferences } from "sweethome3dts/UserPreferences";
import type { LengthUnitValue } from "sweethome3dts/LengthUnit";

// PlanComponent/HomeComponent3D transitively import vendor modules (e.g.
// Label3D.js) that touch `document` at module-load time, which the "node"
// vitest environment doesn't provide. Only createPlanView/createView3D need
// the real classes, and this test doesn't exercise either.
vi.mock("sweethome3dts/PlanComponent", () => ({ PlanComponent: class {} }));
vi.mock("sweethome3dts/HomeComponent3D", () => ({ HomeComponent3D: class {} }));

const { WebHome3DViewFactory } = await import("./viewFactory.js");

describe("WebHome3DViewFactory no-op dialog views", () => {
  const factory = new WebHome3DViewFactory("home-plan", "home-3d-view", vi.fn(), vi.fn(), vi.fn());

  it.each([
    ["createPolylineView", () => factory.createPolylineView()],
    ["createDimensionLineView", () => factory.createDimensionLineView()],
    ["createLabelView", () => factory.createLabelView()],
    ["createCompassView", () => factory.createCompassView()],
    ["createObserverCameraView", () => factory.createObserverCameraView()],
  ] as const)("%s returns a view whose displayView() is a no-op", (_name, createView) => {
    const view = createView();
    expect(() => view.displayView(null)).not.toThrow();
  });
});

describe("WebHome3DViewFactory createHomeFurnitureView", () => {
  it("doesn't call the open callback until the view is displayed", () => {
    const openFurnitureInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      openFurnitureInspector,
      vi.fn(),
      vi.fn(),
    );
    const controller = {} as HomeFurnitureController;
    const preferences = { getLengthUnit: () => ({}) as LengthUnitValue } as UserPreferences;

    factory.createHomeFurnitureView(preferences, controller);

    expect(openFurnitureInspector).not.toHaveBeenCalled();
  });

  it("calls the open callback with the controller and active length unit on displayView()", () => {
    const openFurnitureInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      openFurnitureInspector,
      vi.fn(),
      vi.fn(),
    );
    const controller = {} as HomeFurnitureController;
    const lengthUnit = {} as LengthUnitValue;
    const preferences = { getLengthUnit: () => lengthUnit } as UserPreferences;

    const view = factory.createHomeFurnitureView(preferences, controller);
    view.displayView(null);

    expect(openFurnitureInspector).toHaveBeenCalledWith(controller, lengthUnit);
  });
});

describe("WebHome3DViewFactory createWallView", () => {
  it("doesn't call the open callback until the view is displayed", () => {
    const openWallInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      vi.fn(),
      openWallInspector,
      vi.fn(),
    );
    const controller = {} as WallController;
    const preferences = { getLengthUnit: () => ({}) as LengthUnitValue } as UserPreferences;

    factory.createWallView(preferences, controller);

    expect(openWallInspector).not.toHaveBeenCalled();
  });

  it("calls the open callback with the controller and active length unit on displayView()", () => {
    const openWallInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      vi.fn(),
      openWallInspector,
      vi.fn(),
    );
    const controller = {} as WallController;
    const lengthUnit = {} as LengthUnitValue;
    const preferences = { getLengthUnit: () => lengthUnit } as UserPreferences;

    const view = factory.createWallView(preferences, controller);
    view.displayView(null);

    expect(openWallInspector).toHaveBeenCalledWith(controller, lengthUnit);
  });
});

describe("WebHome3DViewFactory createRoomView", () => {
  it("doesn't call the open callback until the view is displayed", () => {
    const openRoomInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      vi.fn(),
      vi.fn(),
      openRoomInspector,
    );
    const controller = {} as RoomController;
    const preferences = { getLengthUnit: () => ({}) as LengthUnitValue } as UserPreferences;

    factory.createRoomView(preferences, controller);

    expect(openRoomInspector).not.toHaveBeenCalled();
  });

  it("calls the open callback with just the controller on displayView() — no length unit, unlike wall/furniture", () => {
    const openRoomInspector = vi.fn();
    const factory = new WebHome3DViewFactory(
      "home-plan",
      "home-3d-view",
      vi.fn(),
      vi.fn(),
      openRoomInspector,
    );
    const controller = {} as RoomController;
    const preferences = { getLengthUnit: () => ({}) as LengthUnitValue } as UserPreferences;

    const view = factory.createRoomView(preferences, controller);
    view.displayView(null);

    expect(openRoomInspector).toHaveBeenCalledWith(controller);
  });
});

describe("WebHome3DViewFactory createHomeView", () => {
  it("getUndoRedo() throws before createHomeView() has run", () => {
    const factory = new WebHome3DViewFactory("home-plan", "home-3d-view", vi.fn(), vi.fn(), vi.fn());

    expect(() => factory.getUndoRedo()).toThrow();
  });

  it("returns a stub HomeView and exposes the resulting UndoRedoController via getUndoRedo()", () => {
    const factory = new WebHome3DViewFactory("home-plan", "home-3d-view", vi.fn(), vi.fn(), vi.fn());
    const controller = {
      getUndoableEditSupport: () => ({ addUndoableEditListener: vi.fn() }),
      undo: vi.fn(),
      redo: vi.fn(),
    } as unknown as HomeController;

    const homeView = factory.createHomeView(null!, null, controller);

    expect(typeof homeView.setEnabled).toBe("function");
    expect(typeof homeView.setUndoRedoName).toBe("function");
    expect(factory.getUndoRedo()).toBe(factory.getUndoRedo());
    expect(factory.getUndoRedo().isClean()).toBe(true);
  });
});
